// Package clients runs signed local macOS CLIs with their own sign-in.
// The web view may select an allowed route but never a binary, path or flag.
package clients

import (
	"context"
	"errors"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

type provider int

const (
	codex provider = iota
	claude
	antigravity
	providerCount
)

const defaultModel = "gpt-codex-default"

var labels = [...]string{"Codex", "Claude Code", "Antigravity"}
var routes = [...][]string{
	codex:       {"gpt-6-luna", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-astra", defaultModel},
	claude:      {"claude-haiku", "claude-sonnet", "claude-opus"},
	antigravity: {"agy-gemini-4-neon", "agy-gemini-4-carbon", "agy-gemini-helium", "agy-gemini-4-hydrogen"},
}

func Efforts() []string { return []string{"low", "medium", "high"} }

func route(model string) provider {
	for p, names := range routes {
		if slices.Contains(names, model) {
			return provider(p)
		}
	}
	return providerCount
}

func Allowed(model, effort string) bool {
	return route(model) != providerCount && slices.Contains(Efforts(), effort)
}

type connection struct {
	status, path string
	models       []string
	// Revocation interrupts every invocation, including account usage RPCs.
	grant  context.Context
	revoke context.CancelFunc
}

type Clients struct {
	home       string
	candidates [providerCount][]string
	verify     func(context.Context, provider, string) bool
	Tools      *Tools

	mu     sync.Mutex
	links  [providerCount]connection
	probes [providerCount]sync.Mutex
	reads  [providerCount]sync.Mutex
}

// New starts disconnected. No provider is enabled by discovery.
func New() *Clients {
	c := &Clients{}
	platformSetup(c)
	c.Tools = LoadTools(filepath.Join(c.home, "Library", "Application Support", "Plum Office", "local-tools.json"))
	return c
}

// LocalTools is nil in the default text-only mode.
func (c *Clients) LocalTools() *Tools { return c.Tools }

func (c *Clients) get(p provider) connection {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.links[p]
}

// Enable grants access only to signed-in clients discovered in this process.
func (c *Clients) Enable(openAI, anthropic, google bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for i, use := range []bool{openAI, anthropic, google} {
		link := &c.links[i]
		if !use || link.status != "ready" {
			if link.revoke != nil {
				link.revoke()
			}
			link.revoke, link.grant = nil, nil
		} else if link.grant == nil {
			link.grant, link.revoke = context.WithCancel(context.Background())
		}
	}
}

func (c *Clients) Models() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	list := []string{}
	for _, link := range c.links {
		if link.grant != nil {
			list = append(list, link.models...)
		}
	}
	return list
}

// Probe returns only known state labels and model IDs. Credentials and CLI
// diagnostics are never captured, even when a status command fails.
func (c *Clients) Probe(ctx context.Context, skipAntigravity bool) map[string]any {
	var wg sync.WaitGroup
	var status [providerCount]string
	for p := codex; p < providerCount; p++ {
		if p == antigravity && skipAntigravity && c.get(p).grant == nil {
			status[p] = "unknown"
			continue
		}
		wg.Go(func() { status[p] = c.probe(ctx, p) })
	}
	wg.Wait()
	return map[string]any{"codex": status[codex], "claude": status[claude],
		"antigravity": status[antigravity], "geminiModels": append([]string{}, c.get(antigravity).models...)}
}

var loginArgs = [...][]string{
	codex:       {"login", "status"},
	claude:      {"auth", "status"},
	antigravity: {"login", "--status"},
}

func (c *Clients) probe(parent context.Context, p provider) string {
	gate := &c.probes[p]
	if !gate.TryLock() {
		gate.Lock()
		defer gate.Unlock()
		return c.get(p).status
	}
	defer gate.Unlock()
	limit := 8 * time.Second
	if p == antigravity {
		limit = 14500 * time.Millisecond
	}
	ctx, cancel := context.WithTimeout(parent, limit)
	defer cancel()

	next := connection{status: "missing"}
	for _, candidate := range c.candidates[p] {
		if ctx.Err() != nil {
			next.status = "unknown"
			break
		}
		path, exists := nativePath(candidate)
		if !exists {
			continue
		}
		next.status = "unknown"
		if path == "" {
			continue
		}
		if p == antigravity {
			path = agyNativePath(path)
		}
		// Probe is the sole caller allowed to start a CLI without a grant.
		err := c.invoke(ctx, p, connection{path: path}, loginArgs[p], "", nil)
		if errors.Is(err, errUntrusted) {
			continue
		}
		next.path = path
		if err != nil {
			var exit *exec.ExitError
			if errors.As(err, &exit) && exit.ExitCode() == 1 {
				next.status = "signedOut"
			}
			break
		}
		next.models = routes[p]
		if p == antigravity {
			list, err := c.listing(ctx, p, next, []string{"models"})
			next.models = geminiModels(string(list))
			if err != nil || len(next.models) == 0 {
				next.models = nil
				break
			}
		}
		next.status = "ready"
		break
	}
	if ctx.Err() != nil {
		next = connection{status: "unknown"}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	prev := c.links[p]
	if next.status == "ready" && prev.path == next.path && slices.Equal(prev.models, next.models) {
		next.grant, next.revoke = prev.grant, prev.revoke
	} else if prev.revoke != nil {
		prev.revoke()
	}
	c.links[p] = next
	return next.status
}

func geminiModels(list string) []string {
	found := map[string]bool{}
	for _, line := range strings.Split(list, "\n") {
		id := strings.TrimSpace(line)
		if i := strings.IndexAny(id, " \t"); i >= 0 {
			id = id[:i]
		}
		if strings.HasPrefix(id, "gemini-") {
			found["agy-"+id] = true
		}
	}
	var out []string
	for _, name := range routes[antigravity] {
		if found[name+"-low"] && found[name+"-medium"] && found[name+"-high"] {
			out = append(out, name)
		}
	}
	return out
}

func message(lang, en, ko string) string {
	if lang == "en" {
		return en
	}
	return ko
}

// The web view and the Windows host measure strings in UTF-16 code units.
func units(s string) int {
	n := 0
	for _, r := range s {
		n += utf16.RuneLen(r)
	}
	return n
}

func validTeam(team string) bool {
	return utf8.ValidString(team) && strings.TrimSpace(team) != "" && units(team) <= 40 &&
		strings.IndexFunc(team, func(r rune) bool {
			return unicode.IsControl(r) || r == '\u2028' || r == '\u2029'
		}) < 0
}

// Run performs one text-only task. Only localized, bounded status strings
// cross the bridge. Never propagate raw os/exec, JSON or file errors.
func (c *Clients) Run(parent context.Context, lang, team, prompt, model, effort string, progress func(string)) (string, any, error) {
	fail := func(en, ko string) (string, any, error) { return "", nil, errors.New(message(lang, en, ko)) }
	if !Allowed(model, effort) {
		return fail("Check the selected model and reasoning effort.", "선택한 모델과 추론 강도를 확인해 주세요.")
	}
	if !validTeam(team) || !utf8.ValidString(prompt) || strings.TrimSpace(prompt) == "" || strings.ContainsRune(prompt, 0) {
		return fail("Check the team name and request text.", "작업 단계와 내용을 확인해 주세요.")
	}
	if units(prompt) > 48000 {
		return fail("Shorten this step to 48,000 characters, including previous results.", "이전 결과를 포함한 작업 내용을 48,000자 이내로 줄여 주세요.")
	}
	p := route(model)
	label := labels[p]
	link := c.get(p)
	if link.grant == nil {
		return fail("Check the connection to "+label+" and enable it in AI connections.", label+" 연결을 확인하고 사용할 서비스로 선택해 주세요.")
	}
	if !slices.Contains(link.models, model) {
		return fail("This model is unavailable on the current Antigravity account. Check AI connections.", "현재 Antigravity 계정에서 이 모델을 사용할 수 없어요. AI 연결에서 다시 확인해 주세요.")
	}
	ctx, cancel := context.WithTimeout(parent, c.stepLimit(team))
	defer cancel()
	notify := func(en, ko string) {
		if progress != nil && ctx.Err() == nil && link.grant.Err() == nil {
			progress(message(lang, en, ko))
		}
	}
	task := message(lang, "Work step: "+team+".", "작업 단계는 "+team+"입니다.") + "\n\n" + prompt + "\n"
	args, agent := arguments(p, lang, model, effort)
	desk, config := c.desk(team), ""
	if desk != "" {
		args, agent = toolArguments(p, lang, model, effort, desk, c.Tools)
		if p == antigravity {
			config = c.Tools.config(desk, "timeoutSeconds")
		}
	}
	var answer string
	var stats any
	err := c.invokeWith(ctx, p, link, args, agent, config, desk != "", func(stream *pipes) error {
		var parseErr error
		answer, stats, parseErr = exchange(stream, p, model, effort, task, desk != "", desk != "" && c.Tools.web(desk), notify)
		return parseErr
	})
	switch {
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return fail("This step timed out.", "응답 시간이 초과되어 이번 작업을 중단했습니다.")
	case ctx.Err() != nil || link.grant.Err() != nil:
		return fail("This step was canceled.", "이번 작업을 취소했습니다.")
	case errors.Is(err, errTools):
		return fail("Stopped because the CLI requested a tool in text-only mode.", "텍스트 작업 이외의 도구 요청이 있어 중단했습니다.")
	case errors.Is(err, errTooLong):
		return fail("The reply exceeded 300,000 characters. Request a shorter result.", "답변이 30만 자를 넘었습니다. 더 짧은 결과를 요청해 주세요.")
	case err != nil:
		return fail(label+" could not finish the response. Check the CLI version, sign-in, model access and usage limits.",
			label+"에서 답변을 완료하지 못했습니다. CLI 업데이트와 로그인 상태, 모델 권한과 사용 한도를 확인해 주세요.")
	}
	if desk != "" {
		answer = c.Tools.document(answer)
	}
	return answer, stats, nil
}
