package clients

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

type capture struct{ bytes.Buffer }

func (*capture) Close() error { return nil }

func TestNoPromptBeforeStrictInit(t *testing.T) {
	for _, first := range []string{
		`{"event":"init","init":{"agent":"plum-text","permission_mode":"relaxed","model":"gemini-helium-low"}}`,
		`{"event":"init","init":{"agent":"plum-text","permission_mode":"relaxed","permission_mode":"strict","model":"gemini-helium-low"}}`,
		`{"event":"init","init":{"agent":"plum-text","permission_mode":"strict","model":"gemini-helium-high"}}`,
		`{"event":"init","init":{"agent":"other","permission_mode":"strict","model":"gemini-helium-low"}}`,
		`{"event":"init","init":{"agent":"plum-text","permission_mode":"strict","model":"gemini-helium-low"}}{}`,
		"not json", "",
	} {
		t.Run(fmt.Sprint(len(first)), func(t *testing.T) {
			in := new(capture)
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			s := &pipes{ctx: ctx, cancel: cancel, input: in, output: bufio.NewReader(strings.NewReader(first + "\n"))}
			_, _, err := exchange(s, antigravity, "agy-gemini-helium", "low", "private_request", func(string, string) { t.Error("unexpected progress") })
			if !errors.Is(err, errProtocol) || in.Len() != 0 {
				t.Fatal("prompt released before a valid init")
			}
		})
	}
}

func TestConcurrentIO(t *testing.T) {
	c := connected(t)
	mode(t, c, "verbose")
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	// Both directions exceed the normal pipe size. All three steps run
	// concurrently and still return their own text, model and usage.
	var wg sync.WaitGroup
	for i := range 3 {
		wg.Go(func() {
			prompt := strings.Repeat("한", 47999) + fmt.Sprint(i)
			reply, usage, err := c.Run(ctx, "ko", "팀", prompt, defaultModel, "low", nil)
			if err != nil || !strings.Contains(reply, prompt) || usage == nil {
				t.Errorf("large request %d failed: %v", i, err)
			}
		})
	}
	wg.Wait()
}

func TestAccounting(t *testing.T) {
	for _, tt := range []struct {
		name    string
		parse   func(object) any
		in, out string
	}{
		{"nested", codexUsage, `{"usage":{"input_tokens":20,"input_tokens_details":{"cached_tokens":5,"cache_write_tokens":3},"output_tokens":10,"output_tokens_details":{"reasoning_tokens":1}}}`,
			`{"cache_creation_input_tokens":3,"cached_input_tokens":5,"input_tokens":20,"output_tokens":10,"reasoning_output_tokens":1}`},
		{"zero", codexUsage, `{"cost_usd":0,"usage":{"input_tokens":4000000000,"output_tokens":0,"cached_input_tokens":"99"}}`, `{"cost_usd":0,"input_tokens":4000000000,"output_tokens":0}`},
		{"bad subset", codexUsage, `{"usage":{"input_tokens":10,"cached_input_tokens":9,"cache_write_tokens":2,"output_tokens":1,"reasoning_output_tokens":2}}`,
			`{"cache_creation_input_tokens":"","cached_input_tokens":9,"input_tokens":10,"output_tokens":1}`},
		{"bad cache", codexUsage, `{"usage":{"input_tokens":1,"cached_input_tokens":99}}`, `{"input_tokens":1}`},
		{"conflicting ID", codexUsage, `{"model":"gpt-6-luna","usage":{"input_tokens":12,"model":"gpt-6.1-sol"}}`, `{"input_tokens":12,"model":""}`},
		{"non-text ID", codexUsage, `{"model":{},"usage":{"output_tokens":7,"model":[]}}`, `{"model":"","output_tokens":7}`},
		{"default", codexUsage, `{"model":"gpt-codex-default","usage":{"input_tokens":1}}`, `{"input_tokens":1}`},
		{"irrelevant", codexUsage, `{"usage":{"input_tokens":-1,"cached_input_tokens":true,"output_tokens":2.2,"cache_creation_input_tokens":9007199254740992,"cost_usd":-0.5,"model":"private_id"}}`, "null"},
		{"claude ID", claudeUsage, `{"model":"claude-3-5-haiku-20241022","usage":{"output_tokens":2}}`, `{"model":"claude-3-5-haiku-20241022","output_tokens":2}`},
		{"ambiguous", claudeUsage, `{"modelUsage":{"claude-sonnet":{},"claude-haiku":{}},"usage":{"output_tokens":4}}`, `{"model":"","output_tokens":4}`},
		{"incomplete", claudeUsage, `{"total_cost_usd":3,"usage":{"input_tokens":5,"cache_read_input_tokens":4}}`, "null"},
		{"overflow", claudeUsage, `{"usage":{"input_tokens":9007199254740991,"cache_read_input_tokens":1,"cache_creation_input_tokens":0}}`, "null"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			event, err := decode([]byte(tt.in), 48)
			if err != nil {
				t.Fatal(err)
			}
			if result := jsonText(t, tt.parse(event)); result != tt.out {
				t.Fatalf("%s, want %s", result, tt.out)
			}
		})
	}
}

func TestAccountRedaction(t *testing.T) {
	for _, example := range []struct{ input, status string }{
		{`{"status":"SUCCESS","command":{"name":"usage","data":{"groups":[]}}}`, "empty"},
		{`{"status":"SUCCESS","command":{"name":"usage","data":{"groups":[{"name":"private@name","buckets":[{"window":"5h","remaining_fraction":0.5}]}]}}}`, "unavailable"},
		{`{"status":"SUCCESS","command":{"name":"usage","data":{"groups":[{"name":"OK","buckets":[{"window":"5h","remaining_fraction":0.5,"reset_time":"invalid"},{"window":"weekly","remaining_fraction":1.1}]}]}}}`, "partial"},
		{`{"status":"SUCCESS","command":{"name":"run","data":{"groups":[]}}}`, "unavailable"},
		{"\xff", "unavailable"},
	} {
		got := googleSnapshot([]byte(example.input), 42)
		if got["status"] != example.status || strings.Contains(jsonText(t, got), "private") {
			t.Fatal(got)
		}
	}
	quota, err := decode([]byte(`{"rateLimits":{"limitName":"private@example.org","primary":{"windowDurationMins":300,"usedPercent":0,"resetsAt":253402300800},"secondary":{"usedPercent":-1}}}`), 32)
	if err != nil {
		t.Fatal(err)
	}
	info := snapshot(quota, nil, 42)
	if info["status"] != "partial" || strings.Contains(jsonText(t, info), "private") || info["limits"].([]object)[0]["reset"] != nil {
		t.Fatal(info)
	}
}

func TestMacCandidates(t *testing.T) {
	home := t.TempDir()
	for _, prefix := range []string{"/opt/homebrew", "/usr/local"} {
		staged := filepath.Join(prefix, "Caskroom", "antigravity-cli", "1.6.1,123456")
		wrapper := filepath.Join(staged, ".homebrew-command-wrappers", "agy")
		if agyNativePath(wrapper) != filepath.Join(staged, "antigravity") {
			t.Fatal("cask native CLI not resolved")
		}
	}
	untrusted := filepath.Join(home, "Caskroom", "antigravity-cli", "1.2.3", ".homebrew-command-wrappers", "agy")
	if agyNativePath(untrusted) != untrusted {
		t.Fatal("unsupported wrapper remapped")
	}
	for arch, target := range map[string]string{"arm64": "aarch64-apple-darwin", "amd64": "x86_64-apple-darwin"} {
		paths := macPaths(home, arch)
		for p, name := range []string{"codex", "claude", "agy"} {
			if !slices.Contains(paths[p], filepath.Join(home, ".local", "bin", name)) {
				t.Fatal("native install not found")
			}
		}
		if !strings.Contains(strings.Join(paths[codex], "\n"), target) {
			t.Fatal("native npm route missing")
		}
		// Codex moved its npm executable from codex/ to bin/. Keep both, newest first.
		pkg := filepath.Join(home, ".npm-global", "lib", "node_modules", "@openai", "codex", "vendor", target)
		current := slices.Index(paths[codex], filepath.Join(pkg, "bin", "codex"))
		if older := slices.Index(paths[codex], filepath.Join(pkg, "codex", "codex")); current < 0 || older < current {
			t.Fatal("npm executable layouts missing or out of order")
		}
	}
}
