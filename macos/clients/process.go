package clients

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"time"
	"unicode/utf8"
)

const (
	maxListing  = 131072
	maxEvent    = 2097152
	maxResponse = 300000
	systemPath  = "PATH=/usr/bin:/bin:/usr/sbin:/sbin"
)

var (
	errUntrusted = errors.New("unverified client")
	errProtocol  = errors.New("invalid client response")
	errTools     = errors.New("unexpected tool")
	errTooLong   = errors.New("reply too long")
)

func nativePath(candidate string) (string, bool) {
	if !filepath.IsAbs(candidate) {
		return "", false
	}
	if _, err := os.Lstat(candidate); err != nil {
		return "", !os.IsNotExist(err)
	}
	path, err := filepath.EvalSymlinks(candidate)
	if err != nil || !filepath.IsAbs(path) {
		return "", true
	}
	return path, true
}

// No shell, inherited API keys, PATH lookup, endpoint overrides or plugin
// variables. A CLI may use its own sign-in through the native user profile.
func (c *Clients) environment(p provider, tmp string) []string {
	env := []string{systemPath, "LANG=en_US.UTF-8", "HOME=" + c.home, "TMPDIR=" + tmp}
	switch p {
	case claude:
		env = append(env, "CLAUDE_CODE_SAFE_MODE=1")
	case antigravity:
		env = append(env, "AGY_CLI_DISABLE_AUTO_UPDATE=true")
	}
	return env
}

// Recheck the resolved candidate immediately before each launch. Updates
// must pass signature checks too. Never follow a link rewritten after probe.
func sameBinary(path string, before os.FileInfo) bool {
	full, err := filepath.EvalSymlinks(path)
	if err != nil || full != path {
		return false
	}
	after, err := os.Lstat(path)
	return err == nil && after.Mode().IsRegular() && os.SameFile(before, after) &&
		after.Size() == before.Size() && after.ModTime().Equal(before.ModTime())
}

type pipes struct {
	ctx    context.Context
	grant  context.Context
	cancel context.CancelFunc
	input  io.WriteCloser
	output *bufio.Reader
}

func (s *pipes) send(line string) error {
	if err := s.ctx.Err(); err != nil {
		return err
	}
	if s.grant != nil && s.grant.Err() != nil {
		return context.Canceled
	}
	_, err := io.WriteString(s.input, line)
	return err
}

func (s *pipes) readLine() ([]byte, error) {
	if err := s.ctx.Err(); err != nil {
		return nil, err
	}
	// ReadSlice has a fixed allocation limit, even without a newline.
	line, err := s.output.ReadSlice('\n')
	if errors.Is(err, io.EOF) && len(line) > 0 {
		err = nil
	}
	if err != nil {
		return nil, err
	}
	line = bytes.TrimSuffix(line, []byte{'\n'})
	if len(line) > maxEvent || !utf8.Valid(line) {
		return nil, errProtocol
	}
	return bytes.TrimSpace(line), nil
}

func (c *Clients) invoke(parent context.Context, p provider, link connection, args []string, agent string, communicate func(*pipes) error) error {
	return c.invokeWith(parent, p, link, args, agent, "", false, communicate)
}

func (c *Clients) invokeWith(parent context.Context, p provider, link connection, args []string, agent, config string, tools bool, communicate func(*pipes) error) error {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	if link.grant != nil {
		stop := context.AfterFunc(link.grant, cancel)
		defer stop()
	} else if !(slices.Equal(args, loginArgs[p]) || (p == antigravity && slices.Equal(args, []string{"models"}))) {
		return errUntrusted
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	path := link.path
	if !filepath.IsAbs(path) || c.verify == nil || !filepath.IsAbs(c.home) {
		return errUntrusted
	}
	before, err := os.Lstat(path)
	if err != nil || !before.Mode().IsRegular() || !c.verify(ctx, p, path) {
		return errUntrusted
	}
	dir, err := os.MkdirTemp("", "plum-office-")
	if err != nil {
		return err
	}
	defer os.Remove(dir) // Never recursively delete CLI-created files.
	if agent != "" {
		clean, err := writeDefinition(dir, agent)
		if err != nil {
			return err
		}
		defer clean()
		if config != "" {
			extra := filepath.Join(dir, ".agents", "mcp_config.json")
			if os.WriteFile(extra, []byte(config), 0600) != nil {
				return errProtocol
			}
			defer os.Remove(extra)
		}
	}

	cmd := exec.CommandContext(ctx, path, args...)
	cmd.Dir, cmd.Env = dir, c.environment(p, dir)
	if tools && p == claude {
		// Safe mode would also disable the configured tool server. The
		// arguments turn off every other source one by one instead.
		cmd.Env = append(slices.DeleteFunc(cmd.Env, func(e string) bool { return e == "CLAUDE_CODE_SAFE_MODE=1" }),
			"CLAUDE_CODE_DISABLE_AUTO_MEMORY=1", "CLAUDE_CODE_DISABLE_CLAUDE_MDS=1", "MCP_TOOL_TIMEOUT=600000", "MCP_TIMEOUT=30000")
	}
	cmd.WaitDelay = time.Second
	isolate(cmd)
	var stream *pipes
	if communicate != nil {
		in, err := cmd.StdinPipe()
		if err != nil {
			return err
		}
		defer in.Close()
		out, err := cmd.StdoutPipe()
		if err != nil {
			return err
		}
		defer out.Close()
		// Close our pipe ends as well as killing the group. This interrupts
		// a blocked read/write even if an uncooperative child held a pipe.
		terminate := cmd.Cancel
		cmd.Cancel = func() error {
			err := terminate()
			in.Close()
			out.Close()
			return err
		}
		stream = &pipes{ctx: ctx, grant: link.grant, cancel: cancel, input: in, output: bufio.NewReaderSize(out, maxEvent+1)}
	}
	// No stdout capture for login probes and no stderr capture at all.
	c.mu.Lock()
	if !sameBinary(path, before) || (link.grant != nil &&
		(c.links[p].grant != link.grant || link.grant.Err() != nil || c.links[p].path != path)) {
		c.mu.Unlock()
		return errUntrusted
	}
	err = cmd.Start()
	c.mu.Unlock()
	if err != nil {
		return err
	}
	var protocolErr error
	if communicate != nil {
		if !sameBinary(path, before) {
			protocolErr = errUntrusted
		} else {
			protocolErr = communicate(stream)
		}
		if protocolErr != nil {
			cancel()
		}
		stream.input.Close()
	}
	err = cmd.Wait()
	if protocolErr != nil {
		return protocolErr
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	return err
}

// Bound discovery and account output; never parse a truncated list.
func (c *Clients) listing(ctx context.Context, p provider, link connection, args []string) ([]byte, error) {
	var data []byte
	err := c.invoke(ctx, p, link, args, "", func(stream *pipes) error {
		stream.input.Close()
		var err error
		data, err = io.ReadAll(io.LimitReader(stream.output, maxListing+1))
		if err != nil || len(data) > maxListing || !utf8.Valid(data) {
			return errProtocol
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return data, nil
}

func writeDefinition(dir, agent string) (func(), error) {
	parent := filepath.Join(dir, ".agents")
	folder := filepath.Join(parent, "agents")
	path := filepath.Join(folder, "plum-text.md")
	if err := os.Mkdir(parent, 0700); err != nil {
		return nil, err
	}
	if err := os.Mkdir(folder, 0700); err != nil {
		os.Remove(parent)
		return nil, err
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		os.Remove(folder)
		os.Remove(parent)
		return nil, err
	}
	_, err = io.WriteString(f, agent)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(path)
		os.Remove(folder)
		os.Remove(parent)
		return nil, err
	}
	return func() {
		for _, d := range []string{dir, parent, folder} {
			if info, err := os.Lstat(d); err != nil || !info.IsDir() {
				return
			}
		}
		if info, err := os.Lstat(path); err != nil || !info.Mode().IsRegular() || info.Size() != int64(len(agent)) {
			return
		}
		f, err := os.Open(path)
		if err != nil {
			return
		}
		data, err := io.ReadAll(io.LimitReader(f, int64(len(agent)+1)))
		f.Close()
		if err == nil && string(data) == agent {
			os.Remove(path)
			os.Remove(folder)
			os.Remove(parent)
		}
	}, nil
}
