// PlumBridge lives only for its parent app's two pipes. No sockets, shell or API keys.
package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"plumoffice/clients"
	"plumoffice/meter"
)

const parallel = 3
const stepLimit = 10 * time.Minute
const sourceLimit = 10 * time.Second
const frameLimit = 320000

type message = map[string]any
type service interface {
	Probe(context.Context, bool) message
	Enable(bool, bool, bool)
	Models() []string
	Run(context.Context, string, string, string, string, string, func(string)) (string, any, error)
	ReadUsage(context.Context, string, int64) any
}

var idPattern = regexp.MustCompile("^[a-zA-Z0-9._:-]{1,100}$")
var sources = []string{"codex", "chatgpt", "antigravity"}

type observer func(context.Context, int64) any
type snapshot struct {
	at      int64
	cancel  context.CancelFunc
	waiting []string
	reports message
}
type bridge struct {
	backend service
	local   observer
	send    func(message)
	ctx     context.Context
	stop    context.CancelFunc
	workers sync.WaitGroup
	mu      sync.Mutex // Serializes all outbound events, revocations and ID transitions.
	active  map[string]context.CancelFunc
	used    map[string]bool
	lang    string
	probes  int
	read    *snapshot
}

func newBridge(s service, local observer, send func(message)) *bridge {
	ctx, cancel := context.WithCancel(context.Background())
	return &bridge{backend: s, local: local, send: send, ctx: ctx, stop: cancel, lang: "ko",
		active: make(map[string]context.CancelFunc), used: make(map[string]bool)}
}

func (b *bridge) close() {
	b.mu.Lock()
	b.stop()
	b.backend.Enable(false, false, false)
	b.read = nil
	b.mu.Unlock()
	b.workers.Wait()
}

func (b *bridge) ready(id string) {
	models := b.backend.Models()
	if models == nil {
		models = []string{}
	}
	m := message{"type": "ready", "models": models, "efforts": clients.Efforts(), "parallel": parallel,
		"available": len(models) > 0, "usageSources": true, "providers": true, "antigravity": true}
	if b.localTools() != nil {
		m["tools"] = true
	}
	if id != "" {
		m["id"] = id
		m["enabled"] = true
	}
	b.send(m)
}

func get(m message, k string) string { v, _ := m[k].(string); return v }
func (b *bridge) claim(id string) bool {
	if b.used[id] {
		return false
	}
	b.used[id] = true
	return true
}

// The front end supplies ID and prompt data. Paths, tools and flags are never accepted.
func (b *bridge) receive(raw []byte) {
	var m message
	if len(raw) > frameLimit || !utf8.Valid(raw) || json.Unmarshal(raw, &m) != nil {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.ctx.Err() != nil {
		return
	}
	op, id := get(m, "op"), get(m, "id")
	switch op {
	case "ping":
		if len(m) == 1 {
			b.ready("")
		}
		return
	case "locale":
		lang := get(m, "lang")
		if len(m) == 2 && len(b.active) == 0 && (lang == "en" || lang == "ko") {
			b.lang = lang
		}
		return
	}
	if !idPattern.MatchString(id) {
		return
	}
	switch op {
	case "providers":
		skip, ok := m["skipAntigravity"].(bool)
		if (len(m) != 2 && (len(m) != 3 || !ok)) || b.probes >= 4 {
			return
		}
		b.probes++
		before := b.backend.Models()
		b.workers.Go(func() {
			report := b.backend.Probe(b.ctx, skip)
			b.mu.Lock()
			defer b.mu.Unlock()
			b.probes--
			if b.ctx.Err() != nil {
				return
			}
			if !slices.Equal(before, b.backend.Models()) {
				b.expire()
			}
			b.ready("")
			report["type"], report["id"] = "providers", id
			b.send(report)
		})
	case "enableProviders":
		a, ok := m["codex"].(bool)
		c, cok := m["claude"].(bool)
		g, gok := m["antigravity"].(bool)
		if !ok || !cok || (len(m) != 4 && (len(m) != 5 || !gok)) || !b.claim(id) {
			return
		}
		b.backend.Enable(a, c, g)
		b.expire()
		b.ready(id)
	case "tools", "setTools":
		b.tools(id, op, m)
	case "usageSources":
		if len(m) == 2 {
			b.watch(id)
		}
	case "cancel":
		if cancel, ok := b.active[id]; ok && len(m) == 2 {
			cancel()
		}
	case "start":
		b.start(id, m)
	}
}

func (b *bridge) fail(id, en, ko string) {
	if b.lang == "ko" {
		en = ko
	}
	b.send(message{"type": "error", "id": id, "message": en})
}
func units(s string) int { return len(utf16.Encode([]rune(s))) }
func (b *bridge) start(id string, m message) {
	if b.active[id] != nil {
		return
	}
	model, effort, team, prompt := get(m, "model"), get(m, "effort"), get(m, "team"), get(m, "prompt")
	if !clients.Allowed(model, effort) {
		b.fail(id, "Check the selected model and reasoning effort.", "모델과 추론 강도를 확인해 주세요.")
		return
	}
	invalid := func(r rune) bool { return unicode.IsControl(r) || r == 0x2028 || r == 0x2029 }
	if len(m) != 6 || strings.TrimSpace(team) == "" || units(team) > 40 || strings.ContainsFunc(team, invalid) ||
		strings.TrimSpace(prompt) == "" || strings.ContainsRune(prompt, 0) || units(prompt) > 48000 {
		b.fail(id, "Check the team and request. Each step can use up to 48,000 characters.", "팀 이름과 요청을 확인해 주세요. 한 단계는 48,000자까지 가능합니다.")
		return
	}
	if !slices.Contains(b.backend.Models(), model) {
		b.fail(id, "Check your sign-in and enable the provider in AI connections.", "AI 연결에서 로그인 상태와 선택한 서비스를 확인해 주세요.")
		return
	}
	if len(b.active) >= parallel {
		b.fail(id, "Wait for one of the three active steps to finish.", "진행 중인 세 단계 중 하나가 끝나면 다시 시도해 주세요.")
		return
	}
	if !b.claim(id) {
		b.fail(id, "This request has already run. Start another one.", "이미 처리한 요청입니다. 새로 시작해 주세요.")
		return
	}
	lang := b.lang
	limit := stepLimit
	if b.localTools() != nil {
		limit = 2 * stepLimit
	}
	ctx, cancel := context.WithTimeout(b.ctx, limit)
	b.active[id] = cancel
	b.send(message{"type": "started", "id": id})
	b.workers.Go(func() {
		defer cancel()
		text, usage, err := b.backend.Run(ctx, lang, team, prompt, model, effort, func(line string) {
			b.mu.Lock()
			defer b.mu.Unlock()
			if ctx.Err() == nil && b.active[id] != nil {
				b.send(message{"type": "progress", "id": id, "message": line})
			}
		})
		b.mu.Lock()
		defer b.mu.Unlock()
		delete(b.active, id)
		if b.ctx.Err() != nil {
			return
		}
		switch {
		case ctx.Err() == context.Canceled:
			b.send(message{"type": "canceled", "id": id})
		case ctx.Err() == context.DeadlineExceeded:
			minutes := int(limit.Minutes())
			b.fail(id, fmt.Sprintf("This step stopped after %d minutes.", minutes), fmt.Sprintf("%d분이 지나 이번 작업을 중단했습니다.", minutes))
		case err != nil:
			b.send(message{"type": "error", "id": id, "message": err.Error()}) // clients returns only public, localized messages.
		default:
			out := message{"type": "done", "id": id, "text": text}
			if usage != nil {
				out["usage"] = usage
			}
			b.send(out)
		}
	})
}

func serve(src io.Reader, out io.Writer, backend service, local observer) {
	enc := json.NewEncoder(out)
	b := newBridge(backend, local, func(m message) { _ = enc.Encode(m) })
	defer b.close()
	scanner := bufio.NewScanner(src)
	scanner.Buffer(make([]byte, 4096), frameLimit+2)
	for scanner.Scan() {
		b.receive(scanner.Bytes())
	}
}
func main() {
	if len(os.Args) != 2 || os.Args[1] != "--bridge" {
		return
	}
	serve(os.Stdin, os.Stdout, clients.New(), meter.Read)
}
