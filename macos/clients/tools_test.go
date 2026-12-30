package clients

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func localTools(t *testing.T) (string, *Tools) {
	t.Helper()
	dir := t.TempDir()
	x := &Tools{Command: filepath.Join(dir, "server"), Args: []string{"hub file"}, Work: dir, Permissions: filepath.Join(dir, "permissions.json")}
	if os.WriteFile(x.Command, []byte("x"), 0700) != nil {
		t.Fatal("fixture")
	}
	file := filepath.Join(dir, "local-tools.json")
	data, _ := json.Marshal(x)
	if os.WriteFile(file, data, 0600) != nil {
		t.Fatal("fixture")
	}
	return file, x
}

func TestToolsStayOffWithoutACompletePrivateFile(t *testing.T) {
	file, x := localTools(t)
	if LoadTools(file) == nil {
		t.Fatal("valid setup rejected")
	}
	if LoadTools(file+".missing") != nil {
		t.Fatal("missing file accepted")
	}
	_ = os.Chmod(file, 0620)
	if LoadTools(file) != nil {
		t.Fatal("group-writable file accepted")
	}
	_ = os.Chmod(file, 0600)
	link := file + ".link"
	if os.Symlink(file, link) == nil && LoadTools(link) != nil {
		t.Fatal("link accepted")
	}
	for _, change := range []func(*Tools){
		func(y *Tools) { y.Command = "node" },
		func(y *Tools) { y.Command = y.Work },
		func(y *Tools) { y.Work = "work" },
		func(y *Tools) { y.Work += "/missing" },
		func(y *Tools) { y.Permissions = "permissions.json" },
	} {
		y := *x
		change(&y)
		data, _ := json.Marshal(y)
		_ = os.WriteFile(file, data, 0600)
		if LoadTools(file) != nil {
			t.Fatal("incomplete setup accepted", y)
		}
	}
	c := &Clients{}
	if c.desk("디자인") != "" || c.stepLimit("디자인").Minutes() != 10 {
		t.Fatal("tools enabled without setup")
	}
}

func TestToolDesks(t *testing.T) {
	c := &Clients{Tools: &Tools{}}
	for team, want := range map[string]string{
		"CEO": "", "CEO review": "", "총괄 · 주제 분류": "", "디자인": "design", "Design": "design", "소셜 미디어": "social",
		"제품개발": "product", "Office": "office", "빠른 답변": "office", "나만의 팀": "other",
	} {
		if got := c.desk(team); got != want {
			t.Errorf("%s: %q", team, got)
		}
	}
}

func TestPermissionsDefaultToOff(t *testing.T) {
	_, x := localTools(t)
	if x.web("design") {
		t.Fatal("web on by default")
	}
	if !x.Allow("design", "web", true) || !x.web("design") || x.web("office") {
		t.Fatal("switch not stored for one team")
	}
	if x.Allow("../design", "web", true) || x.Allow("design", "sudo", true) {
		t.Fatal("unknown switch stored")
	}
	if !x.Allow("design", "web", false) || x.web("design") {
		t.Fatal("switch not cleared")
	}
}

func TestToolArgumentsKeepOtherSourcesOff(t *testing.T) {
	_, x := localTools(t)
	_ = x.Allow("office", "web", true)
	for p, model := range map[provider]string{codex: "gpt-6-luna", claude: "claude-haiku", antigravity: "agy-gemini-helium"} {
		off, _ := toolArguments(p, "en", model, "low", "design", x)
		on, _ := toolArguments(p, "en", model, "low", "office", x)
		text := strings.Join(off, "\n")
		switch p {
		case codex:
			if !strings.Contains(text, "web_search=disabled") || !strings.Contains(strings.Join(on, "\n"), "web_search=live") ||
				!slices.Contains(off, "--ignore-user-config") || !hasPair(off, "--sandbox", "read-only") || strings.Contains(text, "mcp_servers={}") {
				t.Error("codex", off)
			}
		case claude:
			if !hasPair(off, "--allowedTools", "mcp__office") || !hasPair(on, "--allowedTools", "mcp__office,WebSearch") || !hasPair(off, "--tools", "") ||
				!hasPair(off, "--setting-sources", "") || !slices.Contains(off, "--strict-mcp-config") || !hasPair(off, "--permission-mode", "dontAsk") {
				t.Error("claude", off)
			}
		case antigravity:
			if !strings.Contains(text, `"allow":["mcp(office/*)"]`) || !strings.Contains(text, `"command(*)"`) || !strings.Contains(x.config("design", "timeoutSeconds"), `"hub file","--team","design","--work"`) {
				t.Error("antigravity", off)
			}
		}
	}
}

func TestOnlyTheConfiguredServerMayRun(t *testing.T) {
	say := func(string, string) {}
	off, on, web := &response{notify: say}, &response{notify: say, tools: true}, &response{notify: say, tools: true, web: true}
	check := func(name string, got, want error) {
		if got != want {
			t.Errorf("%s: %v", name, got)
		}
	}
	use := func(name string) object {
		return object{"type": "assistant", "message": object{"content": []any{object{"type": "tool_use", "name": name, "input": object{"tool": "x"}}}}}
	}
	check("claude server", on.claude(use("mcp__office__files")), nil)
	check("claude server off", off.claude(use("mcp__office__files")), errTools)
	check("claude other server", on.claude(use("mcp__other__files")), errTools)
	check("claude shell", web.claude(use("Bash")), errTools)
	check("claude search", web.claude(use("WebSearch")), nil)
	check("claude search off", on.claude(use("WebSearch")), errTools)
	item := func(v object) object { return object{"type": "item.started", "item": v} }
	check("codex server", on.codex(item(object{"type": "mcp_tool_call", "server": "office", "tool": "files"})), nil)
	check("codex server off", off.codex(item(object{"type": "mcp_tool_call", "server": "office", "tool": "files"})), errTools)
	check("codex other server", on.codex(item(object{"type": "mcp_tool_call", "server": "other", "tool": "files"})), errTools)
	check("codex shell", web.codex(item(object{"type": "command_execution"})), errTools)
	check("codex patch", web.codex(item(object{"type": "file_change"})), errTools)
	check("codex search off", on.codex(item(object{"type": "web_search"})), errTools)
	step := func(name, state string) object {
		return object{"event": "step_update", "step_update": object{"step_type": "tool", "tool_name": name, "state": state}}
	}
	check("google server", on.google(step("mcp_office_files", "ACTIVE")), nil)
	check("google server off", off.google(step("mcp_office_files", "ACTIVE")), errTools)
	check("google refused shell", on.google(step("run_command", "ERROR")), nil)
	check("google completed shell", on.google(step("run_command", "DONE")), errTools)
	check("google unknown tool", web.google(step("generate_image", "ACTIVE")), errTools)
	check("google search", web.google(step("search_web", "ACTIVE")), nil)
	check("google search off", on.google(step("search_web", "ACTIVE")), errTools)
}
