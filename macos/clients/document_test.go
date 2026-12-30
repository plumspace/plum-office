package clients

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDocument(t *testing.T) {
	w := t.TempDir()
	x := &Tools{Work: w}
	_ = os.Mkdir(filepath.Join(w, "paper folds"), 0700)
	_ = os.WriteFile(filepath.Join(w, "paper folds", "card 1.png"), []byte("\x89PNG\r\n\x1a\n0000"), 0600)
	_ = os.WriteFile(filepath.Join(w, "paper folds", "index.html"), []byte(`<!doctype html><img alt="a" src="card%201.png"><img src="https://x/y.png"><img src="../../etc.png">`), 0600)
	got := x.document("Done.\nPLUM_FILE: paper folds/index.html\n")
	if !strings.HasPrefix(got, "<!doctype html>") || !strings.Contains(got, "data:image/png;base64,") || !strings.Contains(got, "https://x/y.png") || !strings.Contains(got, "../../etc.png") {
		t.Error(got)
	}
	_ = os.Symlink("/etc/passwd", filepath.Join(w, "x.html"))
	for _, s := range []string{"PLUM_FILE: x.html", "PLUM_FILE: /etc/a.html", "PLUM_FILE: ../a.html", "plain answer"} {
		if x.document(s) != s {
			t.Error(s)
		}
	}
}
