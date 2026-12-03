package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestUpdateRelease(t *testing.T) {
	dir := t.TempDir()
	source := filepath.Join(dir, "fixture.go")
	err := os.WriteFile(source, []byte(`package main
import "fmt"
var version string
func main() { fmt.Println(version) }
`), 0600)
	if err != nil {
		t.Fatal(err)
	}
	name, extension := "showme", ".tar.gz"
	if runtime.GOOS == "windows" {
		name, extension = "showme.exe", ".zip"
	}
	target := filepath.Join(dir, name)
	for path, version := range map[string]string{target: "1.0.0", filepath.Join(dir, "next-"+name): "1.1.0"} {
		if output, err := exec.Command("go", "build", "-ldflags=-X main.version="+version, "-o", path, source).CombinedOutput(); err != nil {
			t.Fatalf("build test executable: %v\n%s", err, output)
		}
	}
	next, err := os.ReadFile(filepath.Join(dir, "next-"+name))
	if err != nil {
		t.Fatal(err)
	}
	archive := updateTestArchive(t, name, next)
	arch := runtime.GOARCH
	if arch == "amd64" {
		arch = "x64"
	}
	asset := "showme-" + runtime.GOOS + "-" + arch + extension

	for _, step := range []struct {
		current, checksum, wantVersion, wantMessage string
	}{
		{"1.0.0", strings.Repeat("0", 64), "1.0.0", "checksum mismatch"},
		{"1.0.0", fmt.Sprintf("%x", sha256.Sum256(archive)), "1.1.0", "Updated showme"},
		{"1.1.0", "", "1.1.0", "already up to date"},
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/latest":
				fmt.Fprint(w, `{"tag_name":"v1.1.0"}`)
			case "/download/v1.1.0/checksums.txt":
				fmt.Fprintf(w, "%s  %s\n", step.checksum, asset)
			case "/download/v1.1.0/" + asset:
				w.Write(archive)
			default:
				http.NotFound(w, r)
			}
		}))
		message, err := updateRelease(server.Client(), server.URL+"/latest", server.URL+"/download", target, step.current)
		server.Close()
		if err != nil {
			message = err.Error()
		}
		if !strings.Contains(message, step.wantMessage) {
			t.Fatalf("update reported %q, want %q", message, step.wantMessage)
		}
		got, err := executableVersion(target)
		if err != nil || got != step.wantVersion {
			t.Fatalf("installed version %q, want %q, error %v", got, step.wantVersion, err)
		}
	}
}

func updateTestArchive(t *testing.T, name string, binary []byte) []byte {
	t.Helper()
	var archive bytes.Buffer
	var entry io.Writer
	var closers []io.Closer
	if name == "showme.exe" {
		writer := zip.NewWriter(&archive)
		var err error
		entry, err = writer.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		closers = []io.Closer{writer}
	} else {
		gz := gzip.NewWriter(&archive)
		writer := tar.NewWriter(gz)
		if err := writer.WriteHeader(&tar.Header{Name: name, Mode: 0755, Size: int64(len(binary))}); err != nil {
			t.Fatal(err)
		}
		entry = writer
		closers = []io.Closer{writer, gz}
	}
	if _, err := entry.Write(binary); err != nil {
		t.Fatal(err)
	}
	for _, closer := range closers {
		if err := closer.Close(); err != nil {
			t.Fatal(err)
		}
	}
	return archive.Bytes()
}
