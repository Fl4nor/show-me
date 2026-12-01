package main

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

var errOutputLimit = errors.New("process output exceeded buffer limit")

type processBuffer struct {
	bytes.Buffer
	limit int
	full  bool
}

func (b *processBuffer) Write(data []byte) (int, error) {
	if len(data) > b.limit-b.Len() {
		b.full = true
		n, _ := b.Buffer.Write(data[:b.limit-b.Len()])
		return n, errOutputLimit
	}
	return b.Buffer.Write(data)
}

func (b *processBuffer) ReadFrom(source io.Reader) (int64, error) {
	return io.Copy(struct{ io.Writer }{b}, source)
}

func processOutput(cmd *exec.Cmd, limit int) (string, string, error) {
	out, stderr := processBuffer{limit: limit}, processBuffer{limit: limit}
	cmd.Stdout, cmd.Stderr = &out, &stderr
	err := cmd.Run()
	if out.full || stderr.full {
		err = errOutputLimit
	}
	return strings.ToValidUTF8(out.String(), "�"), strings.ToValidUTF8(stderr.String(), "�"), err
}

func git(cwd string, args ...string) (string, error) {
	cmd := exec.Command("git", append([]string{"-c", "core.fsmonitor=false", "-C", cwd}, args...)...)
	cmd.Env = append(os.Environ(), "GIT_OPTIONAL_LOCKS=0")
	out, stderr, err := processOutput(cmd, 64*1024*1024)
	if stderr = strings.TrimSpace(stderr); stderr != "" && err != nil && err != errOutputLimit {
		err = errors.New(stderr)
	}
	return out, err
}

func tokens(out string) []string {
	if out == "" {
		return nil
	}
	return strings.Split(strings.TrimSuffix(out, "\x00"), "\x00")
}

type gitInfo struct {
	Worktree string  `json:"worktree"`
	Branch   *string `json:"branch"`
	Commit   *string `json:"commit"`
}

func gitContext(cwd string) *gitInfo {
	out, err := git(cwd, "rev-parse", "--show-toplevel")
	if err != nil {
		return nil
	}
	path := strings.TrimSuffix(strings.TrimSuffix(out, "\n"), "\r")
	result := &gitInfo{Worktree: path}
	if branch, err := git(path, "symbolic-ref", "--quiet", "--short", "HEAD"); err == nil {
		text := strings.TrimRight(branch, " \t\r\n")
		result.Branch = &text
	}
	if commit, err := git(path, "rev-parse", "--verify", "HEAD"); err == nil {
		text := strings.TrimSpace(commit)
		result.Commit = &text
	}
	return result
}

type diffStat struct {
	Additions, Deletions int
	Counted, Binary      bool
}

type diffFile struct {
	diffStat
	Status, Path, From, Patch, Asset string
	Untracked                        bool
	Summary, Group                   string
	View                             patchView
}

type diffGroup struct {
	Label string
	Files []diffFile
}

type diffData struct {
	Groups    []diffGroup
	Untracked []string
}

func parseNumstat(out string) map[string]diffStat {
	stats := make(map[string]diffStat)
	parts := tokens(out)
	for i := 0; i < len(parts); i++ {
		fields := strings.SplitN(parts[i], "\t", 3)
		if len(fields) != 3 {
			continue
		}
		path := fields[2]
		if path == "" && i+2 < len(parts) {
			i += 2
			path = parts[i]
		}
		additions, _ := strconv.Atoi(fields[0])
		deletions, _ := strconv.Atoi(fields[1])
		binary := fields[0] == "-" || fields[1] == "-"
		stats[path] = diffStat{Additions: additions, Deletions: deletions, Counted: !binary, Binary: binary}
	}
	return stats
}

func buildUntrackedPatch(root, path string) (diffFile, error) {
	file := diffFile{Status: "?", Path: path, Untracked: true}
	full := filepath.Join(root, filepath.FromSlash(path))
	info, err := os.Lstat(full)
	if err != nil {
		return file, err
	}
	if !info.Mode().IsRegular() {
		return file, nil
	}
	const limit = 256 * 1024
	if info.Size() > limit {
		file.Binary = true
		return file, nil
	}
	input, err := os.Open(full)
	if err != nil {
		return file, err
	}
	defer input.Close()
	data, err := io.ReadAll(io.LimitReader(input, limit+1))
	if err != nil {
		return file, err
	}
	if len(data) > limit || bytes.Contains(data[:min(8192, len(data))], []byte{0}) {
		file.Binary = true
		return file, nil
	}
	var patch strings.Builder
	fmt.Fprintf(&patch, "diff --git a/%s b/%s\nnew file mode 100644\n--- /dev/null\n+++ b/%s\n", path, path, path)
	if len(data) > 0 {
		text := strings.ToValidUTF8(string(data), "�")
		lines := strings.Split(strings.TrimSuffix(text, "\n"), "\n")
		fmt.Fprintf(&patch, "@@ -0,0 +1,%d @@\n", len(lines))
		for _, line := range lines {
			patch.WriteString("+" + line + "\n")
		}
		file.Additions = len(lines)
	}
	file.Patch, file.Counted = patch.String(), true
	return file, nil
}

var gitScope = []string{"--", ".", ":(top,exclude).showme"}
var diffFlags = []string{"diff", "--no-ext-diff", "--no-textconv", "--no-color", "--find-renames", "--submodule=short", "--ignore-submodules=none"}
var patchFlags = []string{"--patch", "--src-prefix=a/", "--dst-prefix=b/"}

func gitDiff(context *gitInfo, base string, includeUntracked, includePatches bool) (diffData, error) {
	var result diffData
	if context == nil {
		return result, errors.New("Git diff requires a working tree")
	}
	root := context.Worktree
	revision := ""
	if base != "HEAD" || context.Commit != nil {
		out, err := git(root, "rev-parse", "--verify", "--end-of-options", base+"^{commit}")
		if err != nil {
			return result, err
		}
		revision = strings.TrimSpace(out)
	}
	if includeUntracked {
		out, err := git(root, append([]string{"ls-files", "--others", "--exclude-standard", "-z"}, gitScope...)...)
		if err != nil {
			return result, err
		}
		result.Untracked = tokens(out)
	}
	groups := []struct {
		label      string
		comparison []string
	}{
		{"Empty baseline → index · staged changes", []string{"--cached"}},
		{"Index → worktree · unstaged changes", nil},
	}
	if revision != "" {
		groups = groups[:1]
		groups[0].label = fmt.Sprintf("%s (%s) → worktree · tracked changes", base, shortCommit(revision))
		groups[0].comparison = []string{revision}
	}
	for _, spec := range groups {
		group, err := collectDiffGroup(root, spec.label, spec.comparison)
		if err != nil {
			return result, err
		}
		result.Groups = append(result.Groups, group)
	}
	if includePatches && len(result.Untracked) > 0 {
		group := diffGroup{Label: "Worktree · untracked new files"}
		for _, path := range result.Untracked {
			file, err := buildUntrackedPatch(root, path)
			if err != nil {
				return result, err
			}
			group.Files = append(group.Files, file)
		}
		result.Groups = append(result.Groups, group)
		result.Untracked = nil
	}
	return result, nil
}

func collectDiffGroup(root, label string, comparison []string) (diffGroup, error) {
	group := diffGroup{Label: label}
	run := func(flags ...string) (string, error) {
		return git(root, slices.Concat(diffFlags, flags, comparison, gitScope)...)
	}
	out, err := run("--numstat", "-z")
	if err != nil {
		return group, err
	}
	stats := parseNumstat(out)
	out, err = run(append([]string{"--raw", "-z"}, patchFlags...)...)
	var names, chunks []string
	if err == errOutputLimit {
		out, err = run("--raw", "-z")
		names = tokens(out)
	} else if err == nil && out != "" {
		raw, patch, ok := strings.Cut(out, "\x00\x00")
		if !ok {
			return group, errors.New("Git produced an unsupported diff")
		}
		names = strings.Split(raw, "\x00")
		if patch != "" {
			chunks = strings.Split(patch, "\ndiff --git ")
			for i := 0; i < len(chunks)-1; i++ {
				chunks[i] += "\n"
				chunks[i+1] = "diff --git " + chunks[i+1]
			}
		}
	}
	if err != nil {
		return group, err
	}
	for i := 0; i < len(names); {
		fields := strings.Fields(names[i])
		if len(fields) == 0 || i+1 >= len(names) {
			return group, errors.New("Git produced an unsupported diff")
		}
		status, path, from := fields[len(fields)-1], names[i+1], ""
		i += 2
		if status[0] == 'R' || status[0] == 'C' {
			if i >= len(names) {
				return group, errors.New("Git produced an unsupported rename")
			}
			from, path = path, names[i]
			i++
		}
		patch := ""
		if len(chunks) == 0 {
			args := []string{"--", ":(top,literal)" + path}
			if from != "" {
				args = append(args, ":(top,literal)"+from)
			}
			patch, _ = git(root, slices.Concat(diffFlags, patchFlags, comparison, args)...)
		} else if len(group.Files) < len(chunks) {
			patch = chunks[len(group.Files)]
		}
		group.Files = append(group.Files, diffFile{Status: status, Path: path, From: from, Patch: patch, diffStat: stats[path]})
	}
	if len(chunks) > 0 && len(chunks) != len(group.Files) {
		return group, errors.New("Git produced an unsupported patch")
	}
	return group, nil
}

func shortCommit(value string) string {
	return value[:min(len(value), 12)]
}

func worktrees(cwd string) ([][]string, error) {
	out, err := git(cwd, "worktree", "list", "--porcelain", "-z")
	if err != nil {
		return nil, err
	}
	var items [][]string
	for _, record := range strings.Split(out, "\x00\x00") {
		if record == "" {
			continue
		}
		fields := strings.Split(record, "\x00")
		path := strings.TrimPrefix(fields[0], "worktree ")
		bare, prunable := false, false
		branch, commit, changes, state := "Detached", "—", "—", "—"
		for _, field := range fields[1:] {
			switch {
			case field == "bare":
				bare, branch = true, "Bare"
			case strings.HasPrefix(field, "branch refs/heads/"):
				branch = strings.TrimPrefix(field, "branch refs/heads/")
			case strings.HasPrefix(field, "HEAD "):
				raw := strings.TrimPrefix(field, "HEAD ")
				if strings.Trim(raw, "0") != "" {
					commit = shortCommit(raw)
				}
			case strings.HasPrefix(field, "prunable"):
				prunable, state = true, "Prunable"
			case strings.HasPrefix(field, "locked") && !prunable:
				state = "Locked"
			}
		}
		if !bare && !prunable {
			out, err := git(path, append([]string{"status", "--porcelain=v1", "-z", "--untracked-files=all"}, gitScope...)...)
			if err == nil {
				records := tokens(out)
				count := 0
				for i := 0; i < len(records); i++ {
					count++
					if len(records[i]) >= 2 && strings.ContainsAny(records[i][:2], "RC") {
						i++
					}
				}
				changes = strconv.Itoa(count)
			}
		}
		items = append(items, []string{path, branch, commit, changes, state})
	}
	return items, nil
}

type treeNode struct {
	Name, Kind string
	Children   []*treeNode
}

var ignored = strings.Fields(".git .showme node_modules dist build .next target .venv __pycache__")

// shortcut: case-folded filename order differs from ICU for some names, use collation data if identical ordering is required.
func nameLess(a, b string) bool {
	lowerA, lowerB := strings.ToLower(a), strings.ToLower(b)
	if lowerA != lowerB {
		return lowerA < lowerB
	}
	return a > b
}

func fileTree(root string, depth int) ([]*treeNode, bool, error) {
	const limit = 4000
	var nodes []*treeNode
	worktree, _ := git(root, "rev-parse", "--is-inside-work-tree")
	if out, err := git(root, "ls-files", "--cached", "--others", "--exclude-standard", "-z"); worktree == "true\n" && err == nil {
		seen, index := make(map[string]bool), make(map[string]*treeNode)
		truncated := false
		for _, path := range tokens(out) {
			if strings.HasPrefix(path, ".showme/") {
				continue
			}
			parts := strings.Split(path, "/")
			bound := parts[:min(depth, len(parts))]
			key := strings.Join(bound, "/")
			if seen[key] {
				continue
			}
			if len(seen) == limit {
				truncated = true
				break
			}
			seen[key] = true
			level := &nodes
			for i, name := range bound {
				key := strings.Join(bound[:i+1], "/")
				node := index[key]
				if node == nil {
					kind := "directory"
					if i == len(parts)-1 {
						kind = "file"
					}
					node = &treeNode{Name: name, Kind: kind}
					*level = append(*level, node)
					index[key] = node
				}
				level = &node.Children
			}
		}
		var sortNodes func([]*treeNode)
		sortNodes = func(nodes []*treeNode) {
			sort.SliceStable(nodes, func(i, j int) bool {
				a, b := nodes[i], nodes[j]
				if (a.Kind == "directory") != (b.Kind == "directory") {
					return a.Kind == "directory"
				}
				return nameLess(a.Name, b.Name)
			})
			for _, node := range nodes {
				sortNodes(node.Children)
			}
		}
		sortNodes(nodes)
		return nodes, truncated, nil
	}

	remaining, truncated := limit, false
	var collect func(string, int) ([]*treeNode, error)
	collect = func(path string, levels int) ([]*treeNode, error) {
		entries, err := os.ReadDir(path)
		if err != nil {
			return nil, err
		}
		sort.SliceStable(entries, func(i, j int) bool {
			a, b := entries[i], entries[j]
			if a.IsDir() != b.IsDir() {
				return a.IsDir()
			}
			return nameLess(a.Name(), b.Name())
		})
		var nodes []*treeNode
		for _, entry := range entries {
			if slices.Contains(ignored, entry.Name()) {
				continue
			}
			if remaining == 0 {
				truncated = true
				break
			}
			remaining--
			node := &treeNode{Name: entry.Name(), Kind: "file"}
			if entry.IsDir() {
				node.Kind = "directory"
				if levels > 1 {
					node.Children, err = collect(filepath.Join(path, node.Name), levels-1)
					if err != nil {
						return nil, err
					}
				}
			} else if entry.Type()&os.ModeSymlink != 0 {
				node.Kind = "link"
			}
			nodes = append(nodes, node)
		}
		return nodes, nil
	}
	nodes, err := collect(root, depth)
	return nodes, truncated, err
}

type dimensions struct{ Width, Height uint32 }

func probeImage(path string) *dimensions {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, 65536))
	if err != nil {
		return nil
	}
	be16 := func(i int) uint32 { return uint32(binary.BigEndian.Uint16(data[i:])) }
	le16 := func(i int) uint32 { return uint32(binary.LittleEndian.Uint16(data[i:])) }
	switch {
	case len(data) >= 24 && bytes.HasPrefix(data, []byte("\x89PNG")):
		return &dimensions{binary.BigEndian.Uint32(data[16:]), binary.BigEndian.Uint32(data[20:])}
	case len(data) >= 10 && bytes.HasPrefix(data, []byte("GIF")):
		return &dimensions{le16(6), le16(8)}
	case len(data) >= 30 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		switch string(data[12:16]) {
		case "VP8 ":
			return &dimensions{le16(26) & 0x3fff, le16(28) & 0x3fff}
		case "VP8L":
			bits := binary.LittleEndian.Uint32(data[21:])
			return &dimensions{(bits & 0x3fff) + 1, (bits>>14)&0x3fff + 1}
		case "VP8X":
			size := func(i int) uint32 { return uint32(data[i]) | uint32(data[i+1])<<8 | uint32(data[i+2])<<16 }
			return &dimensions{size(24) + 1, size(27) + 1}
		}
	case len(data) >= 4 && bytes.HasPrefix(data, []byte("\xff\xd8")):
		for i := 2; i+9 < len(data) && data[i] == 0xff; {
			marker, length := data[i+1], int(be16(i+2))
			if marker >= 0xc0 && marker <= 0xc3 {
				return &dimensions{be16(i + 7), be16(i + 5)}
			}
			if marker == 0xd9 || marker == 0xda || length < 2 {
				break
			}
			i += 2 + length
		}
	}
	return nil
}

func runCheck(cwd, command, name string) map[string]any {
	start := time.Now()
	cmd := shellCommand(command)
	cmd.Dir = cwd
	stdout, stderr, err := processOutput(cmd, 8*1024*1024)
	code, message := 0, ""
	if err != nil {
		var exit *exec.ExitError
		if errors.As(err, &exit) {
			code = max(exit.ExitCode(), 1)
		} else {
			code, message = 1, err.Error()
		}
	}
	parts := slices.DeleteFunc([]string{stdout, stderr, message}, func(s string) bool { return s == "" })
	output := strings.TrimSpace(strings.Join(parts, "\n"))
	if units := utf16.Encode([]rune(output)); len(units) > 64*1024 {
		output = string(utf16.Decode(units[:64*1024])) + "\n... [truncated]"
	}
	duration := time.Since(start).Round(time.Millisecond).Milliseconds()
	status := "passed"
	if code != 0 {
		status = "failed"
	}
	item := map[string]any{
		"name": name, "command": command, "status": status, "exitCode": code,
		"durationMs": duration, "executedAt": start.UTC().Format(timestampLayout),
		"detail": fmt.Sprintf("Exited %d in %dms", code, duration), "source": "collected",
	}
	if output != "" {
		item["output"] = output
	}
	return item
}
