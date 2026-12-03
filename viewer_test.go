package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestViewerOpensOnlyReportSources(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "reports", "session")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	source := filepath.Join(root, "capture #1's.png")
	data, err := json.Marshal(map[string]string{fileURL(source): source})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "sources.json"), data, 0600); err != nil {
		t.Fatal(err)
	}

	const host = "127.0.0.1:8000"
	const prefix = "/token/"
	files, err := os.OpenRoot(root)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { files.Close() })
	var opened []string
	handler := reportHandler(files, host, prefix, func(path string) error {
		opened = append(opened, path)
		return nil
	})
	tests := []struct {
		method, route, origin, source string
		want                          int
	}{
		{http.MethodPost, prefix + "reports/session/open", "http://" + host, strings.ReplaceAll(fileURL(source), "'", "%27"), http.StatusNoContent},
		{http.MethodPost, prefix + "reports/session/open", "https://example.com", fileURL(source), http.StatusForbidden},
		{http.MethodPost, prefix + "reports/session/open", "", fileURL(source), http.StatusForbidden},
		{http.MethodPost, prefix + "reports/session/open", "http://" + host, fileURL(filepath.Join(root, "other.txt")), http.StatusNotFound},
		{http.MethodGet, prefix + "reports/session/open", "http://" + host, fileURL(source), http.StatusNotFound},
		{http.MethodGet, prefix + "reports/session/sources.json", "http://" + host, "", http.StatusNotFound},
		{http.MethodPost, "/other/reports/session/open", "http://" + host, fileURL(source), http.StatusNotFound},
	}
	for _, test := range tests {
		request := httptest.NewRequest(test.method, "http://"+host+test.route, strings.NewReader(test.source))
		request.Header.Set("Origin", test.origin)
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != test.want {
			t.Errorf("%s %s (origin %q) returned %d, want %d", test.method, test.route, test.origin, response.Code, test.want)
		}
	}
	if len(opened) != 1 || opened[0] != source {
		t.Fatalf("opened %q, want %q", opened, source)
	}
}

func TestViewerKeepsReportReadsInRoot(t *testing.T) {
	dir := t.TempDir()
	index := filepath.Join(t.TempDir(), "index.html")
	if err := os.WriteFile(index, []byte("outside report"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(index, filepath.Join(dir, "index.html")); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	const host = "127.0.0.1:8000"
	request := httptest.NewRequest(http.MethodGet, "http://"+host+"/token/index.html", nil)
	response := httptest.NewRecorder()
	reportHandler(root, host, "/token/", nil).ServeHTTP(response, request)
	if response.Code != http.StatusNotFound {
		t.Fatalf("outside report returned %d, want %d", response.Code, http.StatusNotFound)
	}
}

func TestWindowsViewerRejectsExecutableSources(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("Windows file associations")
	}
	path := filepath.Join(t.TempDir(), "evidence.exe")
	if err := os.WriteFile(path, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if err := openSource(path); err == nil || !strings.Contains(err.Error(), "unsafe to open") {
		t.Fatalf("opening an executable returned %v, want an unsafe file type error", err)
	}
}
