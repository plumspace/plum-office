package main

// The optional panel for local tools. It lists what the user's tool server
// offers and stores on/off switches. No path or command crosses this bridge.

import (
	"bytes"
	"encoding/json"
	"io"
	"os"

	"plumoffice/clients"
)

const (
	catalogLimit = 512 * 1024
	logTail      = 64 * 1024
)

func (b *bridge) localTools() *clients.Tools {
	if c, ok := b.backend.(interface{ LocalTools() *clients.Tools }); ok {
		return c.LocalTools()
	}
	return nil
}

func (b *bridge) tools(id, op string, m message) {
	t := b.localTools()
	if t == nil {
		b.send(message{"type": "tools", "id": id, "ready": false})
		return
	}
	if op == "setTools" {
		on, ok := m["on"].(bool)
		if len(m) != 5 || !ok || !t.Allow(get(m, "desk"), get(m, "name"), on) {
			b.send(message{"type": "tools", "id": id, "ready": true, "failed": true})
			return
		}
	} else if len(m) != 2 {
		return
	}
	b.send(message{"type": "tools", "id": id, "ready": true, "tools": catalog(t.Catalog), "recent": recent(t.Log),
		"perms": t.Allowed(), "desks": clients.Desks, "switches": clients.Switches})
}

func catalog(file string) []map[string]any {
	list := []map[string]any{}
	info, err := os.Stat(file)
	if err != nil || info.Size() > catalogLimit {
		return list
	}
	data, err := os.ReadFile(file)
	if err != nil || json.Unmarshal(data, &list) != nil {
		return []map[string]any{}
	}
	return list
}

// recent reads the end of the server's JSON Lines log. A cut first line fails
// to parse and is skipped.
func recent(file string) []map[string]any {
	rows := []map[string]any{}
	f, err := os.Open(file)
	if err != nil {
		return rows
	}
	defer f.Close()
	if info, err := f.Stat(); err == nil && info.Size() > logTail {
		_, _ = f.Seek(-logTail, io.SeekEnd)
	}
	data, _ := io.ReadAll(io.LimitReader(f, logTail))
	for _, line := range bytes.Split(data, []byte("\n")) {
		var row map[string]any
		if json.Unmarshal(line, &row) == nil && row != nil {
			rows = append(rows, row)
		}
	}
	return rows[max(0, len(rows)-6):]
}
