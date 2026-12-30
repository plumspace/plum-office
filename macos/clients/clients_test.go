package clients

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func jsonText(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestProbeSelectionAndRevocation(t *testing.T) {
	c := fixture(t)
	ctx := t.Context()
	c.Enable(true, true, true)
	if len(c.Models()) != 0 {
		t.Fatal("implicit grant")
	}
	status := c.Probe(ctx, true)
	if status["antigravity"] != "unknown" || status["codex"] != "ready" || status["claude"] != "ready" || len(c.Models()) != 0 {
		t.Fatal(status)
	}
	c.Enable(true, false, true)
	if !slices.Equal(c.Models(), routes[codex]) {
		t.Fatal(c.Models())
	}
	status = c.Probe(ctx, false)
	if strings.Contains(jsonText(t, status), "private_") || !slices.Equal(status["geminiModels"].([]string), routes[antigravity][:3]) {
		t.Fatal(status)
	}
	c.Enable(true, true, true)
	if len(c.Models()) != 11 {
		t.Fatal(c.Models())
	}
	if _, _, err := c.Run(ctx, "en", "Team", "sample", "agy-gemini-4-hydrogen", "low", nil); err == nil {
		t.Fatal("unsupported family")
	}
	mode(t, c, "signedOut")
	status = c.Probe(ctx, true)
	if status["antigravity"] != "signedOut" || status["codex"] != "signedOut" || status["claude"] != "signedOut" || len(c.Models()) != 0 {
		t.Fatal(status)
	}
	mode(t, c, "noModels")
	if c.Probe(ctx, false)["antigravity"] != "unknown" || len(c.Models()) != 0 {
		t.Fatal("implicit access or missing effort")
	}
	mode(t, c, "oversize")
	if c.Probe(ctx, false)["antigravity"] != "unknown" {
		t.Fatal("truncated listing")
	}
	c.candidates[codex] = []string{"relative-program", filepath.Join(c.home, "missing")}
	c.verify = func(context.Context, provider, string) bool { return false }
	status = c.Probe(ctx, false)
	if status["codex"] != "missing" || status["claude"] != "unknown" || status["antigravity"] != "unknown" {
		t.Fatal(status)
	}
}

func TestOfflineSuccess(t *testing.T) {
	c := connected(t)
	for _, request := range []struct {
		model, effort, lang, team, prompt, text, usage string
	}{
		{"gpt-6-luna", "medium", "ko", "총괄", "private_request '😀'", "작업 단계는 총괄입니다.\n\nprivate_request '😀'\n", `{"cached_input_tokens":100,"cost_usd":0.02,"input_tokens":123,"model":"gpt-5-codex","output_tokens":19,"reasoning_output_tokens":3}`},
		{defaultModel, "high", "en", "CEO", "default-route", "Work step: CEO.\n\ndefault-route\n", `{"cached_input_tokens":100,"cost_usd":0.02,"input_tokens":123,"model":"gpt-5-codex","output_tokens":19,"reasoning_output_tokens":3}`},
		{"claude-sonnet", "low", "en", "Write", "private_request", "Work step: Write.\n\nprivate_request\n", `{"cache_creation_input_tokens":10,"cached_input_tokens":40,"input_tokens":100,"model":"claude-sonnet-4-6","output_tokens":8}`},
		{"agy-gemini-helium", "medium", "ko", "디자인", "private_request", "작업 단계는 디자인입니다.\n\nprivate_request", `{"cached_input_tokens":60,"input_tokens":100,"output_tokens":12,"reasoning_output_tokens":7}`},
	} {
		t.Run(request.model, func(t *testing.T) {
			var reports []string
			answer, usage, err := c.Run(t.Context(), request.lang, request.team, request.prompt, request.model, request.effort, func(s string) { reports = append(reports, s) })
			if err != nil || answer != request.text || jsonText(t, usage) != request.usage {
				t.Fatalf("reply=%q usage=%v err=%v", answer, usage, err)
			}
			if len(reports) == 0 || strings.Contains(strings.Join(reports, " "), "private_") {
				t.Fatal(reports)
			}
		})
	}
}

func TestBadResponsesAndRetry(t *testing.T) {
	c := connected(t)
	fail := func(model, prompt string) string {
		t.Helper()
		text, stats, err := c.Run(t.Context(), "en", "Team", prompt, model, "low", nil)
		if text != "" || stats != nil || err == nil || strings.Contains(err.Error(), "private_") {
			t.Errorf("unsafe reply for %s %s", model, prompt)
			return ""
		}
		return err.Error()
	}
	for _, m := range []string{"claude-opus", "agy-gemini-4-neon", "gpt-6-astra"} {
		if !strings.Contains(fail(m, "tool"), "tool") {
			t.Fatal(m)
		}
	}
	for _, prompt := range []string{"invalid", "missing", "empty", "huge", "trailing", "fail"} {
		fail(defaultModel, prompt)
	}
	if !strings.Contains(fail(defaultModel, "large"), "300,000") {
		t.Fatal("reply limit")
	}
	mode(t, c, "wrongModel")
	fail("agy-gemini-4-carbon", "private_request")
	mode(t, c, "")
	if answer, _, err := c.Run(t.Context(), "ko", "사무", "재시도", defaultModel, "low", nil); err != nil || !strings.Contains(answer, "재시도") {
		t.Fatal(err)
	}
	c.verify = func(context.Context, provider, string) bool { return false }
	fail(defaultModel, "retry after replacement")
	if c.ReadUsage(t.Context(), "chatgpt", 1).(object)["status"] != "unavailable" {
		t.Fatal("signature recheck")
	}
	c.Enable(false, false, false)
	fail("claude-haiku", "disabled")
}

func TestCancellationAndRevocation(t *testing.T) {
	c := connected(t)
	for _, revoke := range []bool{false, true} {
		ctx, stop := context.WithTimeout(t.Context(), 4*time.Second)
		started := time.Now()
		_, stats, err := c.Run(ctx, "en", "Team", "stall", defaultModel, "low", func(string) {
			if revoke {
				c.Enable(false, false, false)
			} else {
				stop()
			}
		})
		stop()
		if stats != nil || err == nil || !strings.Contains(err.Error(), "canceled") || time.Since(started) > 3*time.Second {
			t.Errorf("revoke=%v: %v", revoke, err)
		}
	}
}

func TestInputAndRouteLimits(t *testing.T) {
	c := fixture(t)
	model := defaultModel
	for _, args := range [][4]string{
		{"", "prompt", model, "low"}, {"a\nb", "prompt", model, "low"}, {"team", "", model, "low"}, {"team", "a\x00b", model, "low"},
		{"team", strings.Repeat("😀", 24001), model, "low"}, {"team", "prompt", "--version", "low"},
		{"team", "prompt", model, "low --model"}, {"team", "prompt", "agy-gemini-4-neon-low", "high"},
	} {
		_, _, err := c.Run(t.Context(), "en", args[0], args[1], args[2], args[3], nil)
		if err == nil || strings.Contains(err.Error(), "connection") {
			t.Fatal("invalid input reached a connection")
		}
	}
	for p, models := range routes {
		for _, name := range models {
			for _, level := range Efforts() {
				if !Allowed(name, level) {
					t.Fatal(name, level)
				}
				args, _ := arguments(provider(p), "ko", name, level)
				switch provider(p) {
				case codex:
					if !hasPair(args, "-c", "model_reasoning_effort="+level) ||
						(name != defaultModel && !hasPair(args, "--model", name)) ||
						(name == defaultModel && slices.Contains(args, "--model")) {
						t.Fatal(args)
					}
				case claude:
					if !hasPair(args, "--model", strings.TrimPrefix(name, "claude-")) || !hasPair(args, "--effort", level) {
						t.Fatal(args)
					}
				case antigravity:
					if !hasPair(args, "--model", strings.TrimPrefix(name, "agy-")+"-"+level) {
						t.Fatal(args)
					}
				}
			}
		}
	}
	base := []string{"PATH=/usr/bin:/bin:/usr/sbin:/sbin", "LANG=en_US.UTF-8", "HOME=" + c.home, "TMPDIR=private-tmp"}
	for user, want := range map[string][]string{
		"":             base,
		"plum-tester":  append(slices.Clone(base), "USER=plum-tester", "LOGNAME=plum-tester"),
		"a\nPATH=/tmp": base,
		"a=b":          base,
	} {
		t.Setenv("USER", user)
		if env := c.environment(codex, "private-tmp"); !slices.Equal(env, want) {
			t.Fatal("unexpected child environment", env)
		}
	}
}

func TestAccountReadIsolation(t *testing.T) {
	c := connected(t)
	ctx := t.Context()
	got := c.ReadUsage(ctx, "chatgpt", 100).(object)
	if jsonText(t, got) != `{"at":100,"days":[{"date":"2026-12-27","tokens":91}],"lifetime":4242,"limits":[{"minutes":300,"name":"Codex","reset":1800000000000,"used":7.5}],"peak":91,"status":"ok"}` {
		t.Fatal(got)
	}
	got = c.ReadUsage(ctx, "antigravity", 100).(object)
	if got["status"] != "ok" || strings.Contains(jsonText(t, got), "private_") {
		t.Fatal(got)
	}
	limits := got["limits"].([]object)
	if len(limits) != 3 || limits[0]["remaining"] != float64(75) || limits[0]["name"] != "Gemini" || limits[1]["count"] != int64(0) || limits[2]["disabled"] != true {
		t.Fatal(limits)
	}
	mode(t, c, "signedOut")
	if r := c.ReadUsage(ctx, "antigravity", 120).(object); r["reason"] != "login" {
		t.Fatal(r)
	}
	c.Enable(false, true, false)
	for _, source := range []string{"chatgpt", "antigravity", "codex", "claude", "unknown"} {
		if data := c.ReadUsage(ctx, source, 120).(object); data["status"] != "unavailable" {
			t.Fatal(source, data)
		}
	}
}

func TestSafeCleanup(t *testing.T) {
	tmp := t.TempDir()
	path := filepath.Join(tmp, ".agents", "agents", "plum-text.md")
	remove, err := writeDefinition(tmp, "demo")
	if err != nil {
		t.Fatal(err)
	}
	remove()
	if _, err = os.Stat(path); !os.IsNotExist(err) {
		t.Fatal(err)
	}
	remove, err = writeDefinition(tmp, "demo")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	remove()
	if data, err := os.ReadFile(path); err != nil || string(data) != "keep" {
		t.Fatal("changed file was removed")
	}
}

func TestAccountLifecycle(t *testing.T) {
	c := connected(t)
	mode(t, c, "partial")
	result := c.ReadUsage(t.Context(), "chatgpt", 3).(object)
	if result["status"] != "partial" || result["lifetime"] != int64(4242) {
		t.Fatal(result)
	}
	mode(t, c, "linger")
	ctx, stop := context.WithTimeout(t.Context(), 4*time.Second)
	defer stop()
	result = c.ReadUsage(ctx, "chatgpt", 5).(object)
	if result["status"] != "ok" {
		t.Fatal(result)
	}

	mode(t, c, "busy")
	done := make(chan object, 1)
	go func() { done <- c.ReadUsage(ctx, "chatgpt", 7).(object) }()
	for c.reads[codex].TryLock() {
		c.reads[codex].Unlock()
		if ctx.Err() != nil {
			t.Fatal("read did not start")
		}
		time.Sleep(time.Millisecond)
	}
	if second := c.ReadUsage(ctx, "chatgpt", 8).(object); second["reason"] != "busy" {
		t.Fatal(second)
	}
	c.Enable(false, true, true)
	select {
	case data := <-done:
		if len(data) != 1 || data["status"] != "unavailable" {
			t.Fatal(data)
		}
	case <-ctx.Done():
		t.Fatal("revocation did not interrupt account read")
	}
}
