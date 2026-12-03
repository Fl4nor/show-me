package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var reportAsset = regexp.MustCompile(`^assets/[1-9][0-9]*\.[a-z0-9]+$`)
var reportFolder = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

func viewReport(path string) error {
	dir := filepath.Dir(path)
	root := dir
	location := "index.html"
	if filepath.Base(filepath.Dir(dir)) == "reports" {
		root = filepath.Dir(filepath.Dir(dir))
		location = "reports/" + filepath.Base(dir) + "/index.html"
	}
	if filepath.Base(root) != ".showme" || filepath.Base(path) != "index.html" ||
		(location != "index.html" && !reportFolder.MatchString(filepath.Base(dir))) {
		return errors.New("expected an index.html generated under .showme")
	}
	files, err := os.OpenRoot(root)
	if err != nil {
		return err
	}
	defer files.Close()
	if info, err := files.Stat(filepath.FromSlash(location)); err != nil || !info.Mode().IsRegular() {
		return fmt.Errorf("cannot read report %s", path)
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	var token [16]byte
	rand.Read(token[:])
	host := listener.Addr().String()
	prefix := "/" + hex.EncodeToString(token[:]) + "/"
	origin := "http://" + host
	server := &http.Server{
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       30 * time.Second,
		Handler:           reportHandler(files, host, prefix, openSource),
	}
	address := origin + prefix + location
	fmt.Println(address)
	if err := openTarget(address); err != nil {
		fmt.Fprintln(os.Stderr, "showme:", err)
	}
	return server.Serve(listener)
}

func reportHandler(root *os.Root, host, prefix string, open func(string) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Cache-Control", "no-store")
		path, ok := strings.CutPrefix(r.URL.Path, prefix)
		if r.Host != host || !ok {
			http.NotFound(w, r)
			return
		}
		dir, file := ".", path
		if rest, ok := strings.CutPrefix(path, "reports/"); ok {
			report, name, ok := strings.Cut(rest, "/")
			if !ok || !reportFolder.MatchString(report) {
				http.NotFound(w, r)
				return
			}
			dir, file = filepath.Join("reports", report), name
		}

		switch {
		case file == "open" && dir != "." && r.Method == http.MethodPost:
			if r.Header.Get("Origin") != "http://"+host {
				http.Error(w, "Forbidden", http.StatusForbidden)
				return
			}
			key, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64*1024))
			if err != nil {
				http.Error(w, "Invalid source link", http.StatusBadRequest)
				return
			}
			data, err := root.ReadFile(filepath.Join(dir, "sources.json"))
			var sources map[string]string
			requested, parseErr := url.Parse(string(key))
			if err != nil || json.Unmarshal(data, &sources) != nil || parseErr != nil {
				http.Error(w, "Source file unavailable", http.StatusNotFound)
				return
			}
			requested.RawPath = ""
			source := sources[string(key)]
			if source == "" {
				source = sources[requested.String()]
			}
			if !filepath.IsAbs(source) || fileURL(source) != requested.String() {
				http.Error(w, "Source file unavailable", http.StatusNotFound)
				return
			}
			if err := open(source); err != nil {
				http.Error(w, err.Error(), http.StatusUnprocessableEntity)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		case file == "index.html" && (r.Method == http.MethodGet || r.Method == http.MethodHead):
			filePath := filepath.Join(dir, file)
			data, err := root.ReadFile(filePath)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			if dir != "." {
				data = bytes.Replace(data, []byte("<body>"), []byte("<body data-native-viewer>"), 1)
			}
			http.ServeContent(w, r, file, time.Time{}, bytes.NewReader(data))
		case dir != "." && reportAsset.MatchString(file) && (r.Method == http.MethodGet || r.Method == http.MethodHead):
			path := filepath.Join(dir, filepath.FromSlash(file))
			if info, err := root.Lstat(path); err != nil || !info.Mode().IsRegular() {
				http.NotFound(w, r)
				return
			}
			asset, err := root.Open(path)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			defer asset.Close()
			info, err := asset.Stat()
			if err != nil || !info.Mode().IsRegular() {
				http.NotFound(w, r)
				return
			}
			http.ServeContent(w, r, file, info.ModTime(), asset)
		default:
			http.NotFound(w, r)
		}
	}
}

func openSource(path string) error {
	if info, err := os.Stat(path); err != nil || !info.Mode().IsRegular() {
		return errors.New("source file is unavailable")
	}
	return openTarget(path)
}
