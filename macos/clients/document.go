package clients

import (
	"encoding/base64"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var (
	fileReply = regexp.MustCompile(`(?m)^[\s>*「` + "`" + `]*PLUM_FILE:\s*(.+?\.html)[\s*」` + "`" + `]*$`)
	imageTag  = regexp.MustCompile(`(?i)(<img\b[^>]*?\bsrc=")([^":]+?)(")`)
)

// within returns a regular file inside the work folder. Links that lead out
// of the folder are rejected.
func (t *Tools) within(base, name string) string {
	root, err := filepath.EvalSymlinks(t.Work)
	if err != nil || filepath.IsAbs(name) {
		return ""
	}
	full, err := filepath.EvalSymlinks(filepath.Join(base, name))
	if err != nil || !strings.HasPrefix(full, root+string(filepath.Separator)) {
		return ""
	}
	if info, err := os.Stat(full); err != nil || !info.Mode().IsRegular() {
		return ""
	}
	return full
}

// document passes a page that the model saved in the work folder to the app's
// preview, so the model does not have to write the same HTML twice. Small local
// images are embedded because the preview has no file access.
func (t *Tools) document(text string) string {
	m := fileReply.FindStringSubmatch(text)
	if m == nil {
		return text
	}
	path := t.within(t.Work, strings.TrimSpace(m[1]))
	if path == "" {
		return text
	}
	data, err := os.ReadFile(path)
	if err != nil || units(string(data)) > maxResponse || !strings.Contains(strings.ToLower(string(data[:min(len(data), 400)])), "<!doctype html") {
		return text
	}
	page := string(data)
	return imageTag.ReplaceAllStringFunc(page, func(tag string) string {
		part := imageTag.FindStringSubmatch(tag)
		name, err := url.PathUnescape(part[2])
		if err != nil {
			return tag
		}
		img, err := os.ReadFile(t.within(filepath.Dir(path), name))
		kind := ""
		if err == nil {
			kind = http.DetectContentType(img)
		}
		if !strings.HasPrefix(kind, "image/") || len(img) > 180000 || units(page)+len(img)*4/3 > maxResponse {
			return tag
		}
		return part[1] + "data:" + kind + ";base64," + base64.StdEncoding.EncodeToString(img) + part[3]
	})
}
