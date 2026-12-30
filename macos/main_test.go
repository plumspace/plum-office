package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"plumoffice/clients"
)

type fake struct {
	enabled  atomic.Bool
	runs     atomic.Int32
	accounts atomic.Int32
	unblock  chan struct{}
}

func (f *fake) Enable(a, b, c bool) { f.enabled.Store(a) }
func (f *fake) Models() []string {
	if f.enabled.Load() {
		return []string{"gpt-6-luna"}
	}
	return nil
}
func (f *fake) Probe(ctx context.Context, skip bool) message {
	agy := "missing"
	if skip {
		agy = "unknown"
	}
	return message{"codex": "ready", "claude": "missing", "antigravity": agy, "geminiModels": []string{}}
}
func (f *fake) ReadUsage(ctx context.Context, source string, at int64) any {
	f.accounts.Add(1)
	select {
	case <-f.unblock:
	case <-ctx.Done():
	}
	return message{"status": "ready", "source": source}
}
func (f *fake) Run(ctx context.Context, lang, team, prompt, model, effort string, progress func(string)) (string, any, error) {
	f.runs.Add(1)
	progress("waiting")
	select {
	case <-f.unblock:
	case <-ctx.Done():
	}
	return lang + "/" + team + "/" + prompt, message{"input": 5}, nil
}
func start(id string) string {
	return fmt.Sprintf(`{"op":"start","id":"%s","team":"글쓰기","prompt":"literal\n🚀","model":"gpt-6-luna","effort":"low"}`, id)
}

const grant = `{"op":"enableProviders","id":"enabled","codex":true,"claude":false}`
const revoke = `{"op":"enableProviders","id":"disabled","codex":false,"claude":false}`

func testHost(t *testing.T, f *fake, local observer) (func(string), func(string) message) {
	events := make(chan message, 128)
	if local == nil {
		local = func(context.Context, int64) any { return message{"status": "local"} }
	}
	b := newBridge(f, local, func(m message) { events <- m })
	t.Cleanup(b.close)
	send := func(s string) { b.receive([]byte(s)) }
	next := func(kind string) message {
		t.Helper()
		select {
		case m := <-events:
			if m["type"] != kind {
				t.Fatalf("want %s, got %v", kind, m)
			}
			return m
		case <-time.After(3 * time.Second):
			t.Fatalf("no event: %s", kind)
		}
		return nil
	}
	return send, next
}
func TestOfflineHandshakeAndRejections(t *testing.T) {
	var out bytes.Buffer
	fakeClient := &fake{}
	// Neither malformed frames nor invented command/URL/path inputs are executable.
	serve(strings.NewReader(strings.Join([]string{"{", "[]", `{"op":"ping","excess":1}`,
		`{"op":"start","id":"x\nbad"}`, `{"op":"enableProviders","id":"x","codex":"true","claude":false}`,
		`{"op":"shell","path":"cmd"}`, `{"op":"ping"}`, start("no")}, "\n")), &out, fakeClient, nil)
	dec := json.NewDecoder(&out)
	var first, second message
	if dec.Decode(&first) != nil || dec.Decode(&second) != nil || dec.More() || first["type"] != "ready" || first["available"] != false || second["type"] != "error" || fakeClient.runs.Load() != 0 {
		t.Fatal(first, second)
	}
}
func TestProviderPlanAndUsage(t *testing.T) {
	f := &fake{unblock: make(chan struct{})}
	send, next := testHost(t, f, nil)
	send(`{"op":"providers","id":"p","skipAntigravity":true}`)
	if next("ready")["available"] != false || next("providers")["antigravity"] != "unknown" {
		t.Fatal("probe changed permissions")
	}
	send(`{"op":"locale","lang":"en"}`)
	send(grant)
	if next("ready")["available"] != true {
		t.Fatal("grant")
	}
	for _, wrong := range []string{
		strings.Replace(start("a"), "low", "fast", 1),
		strings.Replace(start("a"), "gpt-6-luna", "gpt-6-astra", 1),
		strings.Replace(start("a"), "글쓰기", "err"+string(rune(0x2028)), 1),
		strings.Replace(start("a"), "literal", strings.Repeat("🚀", 24000), 1),
		strings.Replace(start("a"), "literal", `\u0000`, 1),
		strings.Replace(start("a"), `"op"`, `"cmd":"x","op"`, 1),
	} {
		send(wrong)
		next("error")
	}
	send(start("a"))
	next("started")
	next("progress")
	send(start("a"))
	close(f.unblock)
	m := next("done")
	if m["text"] != "en/글쓰기/literal\n🚀" || m["usage"] == nil {
		t.Fatal(m)
	}
	send(start("a"))
	next("error")
	if f.runs.Load() != 1 {
		t.Fatal("duplicate run")
	}
}
func TestParallelLimitAndCancel(t *testing.T) {
	f := &fake{}
	send, next := testHost(t, f, nil)
	send(grant)
	next("ready")
	for _, id := range []string{"a", "b", "c"} {
		send(start(id))
		next("started")
		next("progress")
	}
	send(start("d"))
	next("error")
	send(`{"op":"cancel","id":"b"}`)
	if next("canceled")["id"] != "b" {
		t.Fatal("wrong cancellation")
	}
	send(start("d"))
	next("started")
	next("progress")
	// Test cleanup calls close even with three active workers.
}
func TestSnapshotRevokedOnChange(t *testing.T) {
	f := &fake{}
	started := make(chan struct{})
	killed := make(chan struct{})
	send, next := testHost(t, f, func(ctx context.Context, at int64) any {
		close(started)
		<-ctx.Done()
		close(killed)
		return message{"status": "private"}
	})
	send(`{"op":"usageSources","id":"a"}`)
	for range 3 {
		next("usagePartial")
	}
	next("usageSources")
	if f.accounts.Load() != 0 {
		t.Fatal("account read without a grant")
	}
	send(grant)
	next("ready")
	send(`{"op":"usageSources","id":"b"}`)
	if next("usagePartial")["source"] != "antigravity" {
		t.Fatal("missing provider not reported")
	}
	select {
	case <-started:
	case <-time.After(3 * time.Second):
		t.Fatal("not started")
	}
	send(`{"op":"usageSources","id":"c"}`)
	next("usagePartial")
	send(revoke)
	for _, id := range []string{"b", "c"} {
		report := next("usageSources")
		if report["id"] != id || report["codex"].(message)["status"] != "unavailable" {
			t.Fatal("stale data")
		}
	}
	next("ready")
	select {
	case <-killed:
	case <-time.After(3 * time.Second):
		t.Fatal("read was not canceled")
	}
}
func TestConnectedUsage(t *testing.T) {
	f := &fake{unblock: make(chan struct{})}
	close(f.unblock)
	send, next := testHost(t, f, nil)
	send(grant)
	next("ready")
	send(`{"op":"usageSources","id":"u"}`)
	for range 3 {
		next("usagePartial")
	}
	report := next("usageSources")
	if f.accounts.Load() != 1 || report["codex"].(message)["status"] != "local" || report["chatgpt"].(message)["status"] != "ready" || report["antigravity"].(message)["status"] != "unavailable" {
		t.Fatal(report)
	}
}

type toolFake struct {
	*fake
	setup *clients.Tools
}

func (f toolFake) LocalTools() *clients.Tools { return f.setup }

func TestLocalToolsPanel(t *testing.T) {
	events := make(chan message, 8)
	open := func(f service) *bridge {
		b := newBridge(f, func(context.Context, int64) any { return nil }, func(m message) { events <- m })
		t.Cleanup(b.close)
		return b
	}
	plain := open(&fake{unblock: make(chan struct{})})
	plain.receive([]byte(`{"op":"ping"}`))
	if _, on := (<-events)["tools"]; on {
		t.Fatal("text-only host reported tools")
	}
	plain.receive([]byte(`{"op":"setTools","id":"a","desk":"design","name":"run","on":true}`))
	if m := <-events; m["ready"] != false {
		t.Fatal(m)
	}

	dir := t.TempDir()
	setup := &clients.Tools{Work: dir, Catalog: filepath.Join(dir, "catalog.json"), Log: filepath.Join(dir, "log.jsonl"), Permissions: filepath.Join(dir, "permissions.json")}
	_ = os.WriteFile(setup.Catalog, []byte(`[{"name":"poster","teams":["design"]}]`), 0600)
	_ = os.WriteFile(setup.Log, []byte(strings.Repeat("{\"team\":\"design\",\"tool\":\"x\"}\n", 9000)+"broken"), 0600)
	b := open(toolFake{&fake{unblock: make(chan struct{})}, setup})
	b.receive([]byte(`{"op":"ping"}`))
	if m := <-events; m["tools"] != true {
		t.Fatal(m)
	}
	b.receive([]byte(`{"op":"setTools","id":"b","desk":"design","name":"write","on":true}`))
	m := <-events
	if m["failed"] != nil || !m["perms"].(map[string]map[string]bool)["design"]["write"] || len(m["tools"].([]map[string]any)) != 1 || len(m["recent"].([]map[string]any)) != 6 {
		t.Fatal(m)
	}
	for _, bad := range []string{
		`{"op":"setTools","id":"c","desk":"design","name":"sudo","on":true}`,
		`{"op":"setTools","id":"d","desk":"design","name":"run","on":"yes"}`,
		`{"op":"setTools","id":"e","desk":"design","name":"run","on":true,"command":"/bin/sh"}`,
	} {
		b.receive([]byte(bad))
		if m := <-events; m["failed"] != true {
			t.Fatal(m)
		}
	}
	if len(setup.Allowed()["design"]) != 1 {
		t.Fatal("rejected switch was stored")
	}
}
