package main

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"math"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
)

//go:embed templates/*.html assets/logo-*.svg packages/renderer/report.* packages/renderer/vendor/*.woff2 packages/renderer/vendor/*LICENSE* packages/renderer/vendor/diff2html.min.css
var renderFiles embed.FS

func resource(name string) []byte {
	content, err := renderFiles.ReadFile(name)
	if err != nil {
		panic(err)
	}
	return content
}

type document struct {
	Title, Home, ScriptHash string
	CSS                     template.CSS
	JS                      template.JS
	Notices, LogoDark       template.HTML
	LogoLight               template.HTML
	Body                    template.HTML
}

func documentHTML(title, home string, body []byte) ([]byte, error) {
	const prefix = "packages/renderer/"
	script := resource(prefix + "report.js")
	hash := sha256.Sum256(script)
	var css strings.Builder
	for _, face := range []string{"serif", "mono"} {
		fmt.Fprintf(&css, `@font-face { font-family: "Plex %s"; src: url("%s") format("woff2"); font-display: swap; }%s`,
			face, dataURL("font/woff2", resource(prefix+"vendor/ibm-plex-"+face+".woff2")), "\n")
	}
	css.Write(resource(prefix + "vendor/diff2html.min.css"))
	css.WriteByte('\n')
	css.Write(resource(prefix + "report.css"))
	var notices []string
	for _, name := range []string{"diff2html-LICENSE.md", "ibm-plex-serif-LICENSE.txt", "ibm-plex-mono-LICENSE.txt"} {
		notices = append(notices, string(resource(prefix+"vendor/"+name)))
	}
	data := document{
		Title: title, Home: home, ScriptHash: base64.StdEncoding.EncodeToString(hash[:]),
		CSS: template.CSS(css.String()), JS: template.JS(script),
		Notices:   template.HTML("<!-- Bundled asset notices\n" + strings.ReplaceAll(strings.Join(notices, "\n"), "--", "&#45;&#45;") + "\n-->"),
		LogoDark:  template.HTML(resource("assets/logo-dark.svg")),
		LogoLight: template.HTML(resource("assets/logo-light.svg")),
		Body:      template.HTML(body),
	}
	var out bytes.Buffer
	err := reportTemplates().ExecuteTemplate(&out, "document", data)
	return out.Bytes(), err
}

func dataURL(mime string, data []byte) string {
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)
}

var sectionTitles = map[string]string{
	"article": "Overview", "test-results": "Verification", "metrics": "Measurements",
	"data":                "Data",
	"acceptance-criteria": "Acceptance criteria",
	"image-compare":       "Image comparison", "video-compare": "Video comparison", "audio-compare": "Audio comparison",
	"diagram": "Diagram", "diagram-compare": "Architecture & flow comparison", "git-diff": "Changed files",
	"file-tree": "File tree", "worktrees": "Worktrees",
}

var sectionOrder = map[string]int{
	"article": 0, "acceptance-criteria": 1, "test-results": 2, "metrics": 3, "data": 3, "image-compare": 4, "video-compare": 4, "audio-compare": 4,
	"diagram": 5, "diagram-compare": 5, "git-diff": 6, "file-tree": 7, "worktrees": 8,
}

type link struct{ Href, Title string }

type sectionView struct {
	*section
	ID, Title, MediaKind, DiagramLabel string
	Paired, Mismatch                   bool
	URLs                               map[string]template.URL
	DiffGroups                         []diffGroupView
	Metrics                            []metricView
	Source                             func(string) template.URL
	TreePath                           string
	Criteria                           []criterion
	Citations                          []researchCitation
}

type criterion struct {
	Requirement, Status, Note string
	Evidence                  []criterionLink
}

type criterionLink struct {
	Label, Target, State string
	Source               template.URL
}

type reportView struct {
	report
	Entries     []sectionView
	Changed     []link
	Portable    bool
	ShowVerdict bool
}

type diffGroupView struct {
	Label string
	Tree  *diffFolder
}

type diffFolder struct {
	Name      string
	Count     int
	Additions int
	Deletions int
	Folders   []*diffFolder
	Files     []diffEntry
}

type diffEntry struct {
	diffFile
	Label, Search, Code, Tone, StatusName, Count, Anchor string
	URL, Source                                          template.URL
	Stub                                                 bool
}

func (f *diffFolder) child(name string) *diffFolder {
	for _, folder := range f.Folders {
		if folder.Name == name {
			return folder
		}
	}
	folder := &diffFolder{Name: name}
	f.Folders = append(f.Folders, folder)
	return folder
}

func sortDiff(folder *diffFolder) {
	sort.SliceStable(folder.Folders, func(i, j int) bool {
		return nameLess(folder.Folders[i].Name, folder.Folders[j].Name)
	})
	sort.SliceStable(folder.Files, func(i, j int) bool {
		return nameLess(filepath.Base(folder.Files[i].Path), filepath.Base(folder.Files[j].Path))
	})
	for _, child := range folder.Folders {
		sortDiff(child)
	}
}

func diffStatus(status string) (string, string, string) {
	switch code := status[:1]; code {
	case "A":
		return code, "Added", "ok"
	case "D":
		return code, "Deleted", "fail"
	case "R":
		return code, "Renamed", "warn"
	case "C":
		return code, "Copied", "warn"
	case "?":
		return code, "Untracked", "neutral"
	default:
		return code, "Modified", "accent"
	}
}

func assetAnchor(id, asset string) string {
	return id + "-" + strings.TrimPrefix(asset, "assets/")
}

func diffTree(files []diffFile, annotations object, id string, urls map[string]template.URL, source func(string) template.URL) *diffFolder {
	root := &diffFolder{}
	for _, file := range files {
		note := annotations.obj(file.Path)
		file.Summary, file.Group = note.text("summary"), note.text("group")
		parts := strings.Split(file.Path, "/")
		folder := root
		for i, part := range parts {
			folder.Count++
			folder.Additions += file.Additions
			folder.Deletions += file.Deletions
			if i != len(parts)-1 {
				folder = folder.child(part)
			}
		}
		label := parts[len(parts)-1]
		if file.From != "" {
			label = file.From + " → " + label
		}
		count := ""
		if file.Binary {
			count = "binary"
		} else if file.Counted {
			count = fmt.Sprintf("+%d / -%d", file.Additions, file.Deletions)
		}
		code, name, tone := diffStatus(file.Status)
		anchor := diffAnchor(id, file)
		parts = []string{file.Path, file.From, file.Summary, file.Group, name}
		search := nonempty(parts...)
		folder.Files = append(folder.Files, diffEntry{
			diffFile: file, Label: label, Search: strings.ToLower(strings.Join(search, " ")),
			Code: code, Tone: tone, StatusName: name, Count: count, Anchor: anchor, URL: urls[file.Asset],
			Stub:   file.Untracked && file.Asset == "",
			Source: source(file.Path),
		})
	}
	sortDiff(root)
	return root
}

func diffAnchor(id string, file diffFile) string {
	if file.Asset != "" {
		return assetAnchor(id, file.Asset)
	}
	hash := sha256.Sum256([]byte(file.Path))
	return fmt.Sprintf("%s-file-%x", id, hash[:8])
}

func nonempty(parts ...string) []string {
	var values []string
	for _, part := range parts {
		if part != "" {
			values = append(values, part)
		}
	}
	return values
}

type metricView struct {
	Name, Before, After, Delta, Percent, Unit, Tone, Target string
	Hit                                                     bool
	BeforeWidth, AfterWidth                                 int
}

func jsNumber(number float64) string {
	switch {
	case math.IsInf(number, 1):
		return "Infinity"
	case math.IsInf(number, -1):
		return "-Infinity"
	}
	if number == 0 {
		return "0"
	}
	if magnitude := math.Abs(number); magnitude >= 1e-6 && magnitude < 1e21 {
		return strconv.FormatFloat(number, 'f', -1, 64)
	}
	return strings.Replace(strconv.FormatFloat(number, 'e', -1, 64), "e-0", "e-", 1)
}

func oneDecimal(number float64) string {
	if math.Abs(number) >= 1e21 || math.IsNaN(number) {
		return jsNumber(number)
	}
	abs := math.Abs(number)
	tenths := math.Floor(abs * 10)
	if math.FMA(abs, 10, -tenths) >= 0.5 {
		tenths++
	}
	sign := ""
	if number < 0 {
		sign = "-"
	}
	return sign + strconv.FormatFloat(tenths/10, 'f', 1, 64)
}

func metricRow(item object) metricView {
	before, after, better := item.number("before"), item.number("after"), item.text("better")
	delta, _ := strconv.ParseFloat(strconv.FormatFloat(after-before, 'g', 12, 64), 64)
	m := metricView{
		Name: item.text("name"), Before: jsNumber(before), After: jsNumber(after),
		Delta: jsNumber(delta), Percent: "—", Unit: item.text("unit"), Tone: "neutral",
	}
	if before != 0 {
		m.Percent = oneDecimal((delta/math.Abs(before))*100) + "%"
	}
	if delta > 0 {
		m.Delta = "+" + m.Delta
		if before != 0 {
			m.Percent = "+" + m.Percent
		}
	}
	if delta != 0 && better != "neutral" {
		m.Tone = "fail"
		if better == "lower" && delta < 0 || better == "higher" && delta > 0 {
			m.Tone = "ok"
		}
	}
	if target, ok := item["target"].(float64); ok {
		m.Target = jsNumber(target)
		m.Hit = better == "lower" && after <= target || better == "higher" && after >= target || after == target
	}
	scale := max(math.Abs(before), math.Abs(after), 1e-9)
	m.BeforeWidth, m.AfterWidth = int(math.Round(math.Abs(before)/scale*100)), int(math.Round(math.Abs(after)/scale*100))
	return m
}

func renderReport(r report, dir, filename string, portable bool) error {
	urls := make(map[string]template.URL, len(r.Assets))
	for _, asset := range r.Assets {
		location := asset.Path
		if portable {
			b, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(location)))
			if err != nil {
				return err
			}
			location = dataURL(asset.MIME, b)
		}
		urls[asset.Path] = template.URL(location)
	}
	if r.Template == "session" {
		sort.SliceStable(r.Sections, func(i, j int) bool {
			return sectionOrder[r.Sections[i].Kind] < sectionOrder[r.Sections[j].Kind]
		})
	}
	sources := make(map[string]string)
	source := func(path string) template.URL {
		if portable || path == "" {
			return ""
		}
		absolute := resolve(r.Base, path)
		if info, err := os.Stat(absolute); err != nil || !info.Mode().IsRegular() {
			return ""
		}
		href := fileURL(absolute)
		sources[href] = absolute
		return template.URL(href)
	}
	view := reportView{report: r, Portable: portable}
	view.ShowVerdict = r.Template == "session" || r.Session != nil || r.Stats.CheckTotal() > 0 || r.Stats.FilesChanged > 0
	for i, section := range r.Sections {
		id, title := fmt.Sprintf("section-%d", i+1), section.Spec.text("title")
		if title == "" {
			title = sectionTitles[section.Kind]
		}
		s := sectionView{section: section, ID: id, Title: title, URLs: urls, Source: source}
		s.Citations = researchCitations(section.Spec.list("sourceRefs"), r.Sources, r.Git, source)
		switch section.Kind {
		case "image-compare", "video-compare", "audio-compare":
			s.MediaKind = strings.TrimSuffix(section.Kind, "-compare")
			before, after := section.Media[0], section.Media[1]
			s.Paired = before.Asset != "" && after.Asset != ""
			s.Mismatch = before.Dimensions != nil && after.Dimensions != nil && *before.Dimensions != *after.Dimensions
		case "diagram", "diagram-compare":
			s.DiagramLabel = map[string]string{"architecture": "Architecture", "sequence": "Sequence", "data-flow": "Data flow", "state": "State", "class": "Class", "er": "Entity relationship"}[section.Spec.text("kind")]
			s.Paired = len(section.Diagrams) == 2 && section.Diagrams[0].Source != "" && section.Diagrams[1].Source != ""
		case "git-diff":
			diffSource := func(path string) template.URL {
				return source(resolve(r.Git.Worktree, path))
			}
			var stubs []diffFile
			for _, name := range section.Diff.Untracked {
				stubs = append(stubs, diffFile{Path: name, Status: "?", Untracked: true})
			}
			for _, group := range section.Diff.Groups {
				for _, file := range group.Files {
					if file.Asset != "" {
						view.Changed = append(view.Changed, link{assetAnchor(id, file.Asset), file.Path})
					}
				}
				files := group.Files
				if len(section.Diff.Groups) == 1 {
					files = append(files, stubs...)
				}
				s.DiffGroups = append(s.DiffGroups, diffGroupView{group.Label, diffTree(files, section.Spec.obj("annotations"), id, urls, diffSource)})
			}
			if len(section.Diff.Groups) > 1 && len(stubs) > 0 {
				s.DiffGroups = append(s.DiffGroups, diffGroupView{
					fmt.Sprintf("Untracked files (%d)", len(stubs)), diffTree(stubs, section.Spec.obj("annotations"), id, urls, diffSource),
				})
			}
		case "file-tree":
			s.TreePath = resolve(r.Base, section.Spec.text("path"))
		case "metrics":
			for _, item := range s.Spec.list("items") {
				s.Metrics = append(s.Metrics, metricRow(item.(object)))
			}
		}
		view.Entries = append(view.Entries, s)
	}
	for i := range view.Entries {
		entry := &view.Entries[i]
		if entry.Kind == "acceptance-criteria" {
			entry.Criteria = criteria(entry.Spec, view.Entries, source, r.Base, portable)
		}
	}

	body, err := renderTemplate("report", view)
	if err != nil {
		return err
	}
	html, err := documentHTML(r.Title, "#report", body)
	if err != nil {
		return err
	}
	if !portable && len(sources) > 0 {
		content, err := marshal(sources)
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(dir, "sources.json"), content, 0600); err != nil {
			return err
		}
	}
	return os.WriteFile(filepath.Join(dir, filename), html, 0644)
}

var reportTemplates = sync.OnceValue(func() *template.Template {
	return template.Must(template.New("showme").Funcs(template.FuncMap{
		"capitalize": capitalize,
		"none": func(fallback, value string) string {
			if value == "" {
				return fallback
			}
			return value
		},
		"join":     func(sep string, values ...string) string { return strings.Join(nonempty(values...), sep) },
		"number":   jsNumber,
		"dataCell": dataCell,
		"seconds":  func(value float64) string { return oneDecimal(value / 1000) },
		"present":  func(o object, key string) bool { _, ok := o[key]; return ok },
		"text":     func(o object, key string) string { return o.text(key) },
		"checkTone": func(status string) string {
			return map[string]string{"passed": "ok", "failed": "fail", "skipped": "warn"}[status]
		},
		"mode":     func(i int) string { return []string{"unified", "split"}[i] },
		"oneBased": func(i int) int { return i + 1 },
		"ifSide":   func(i int) string { return []string{"before", "after"}[i] },
		"original": func(path template.URL, label string) sourceView { return sourceView{path, label} },
		"treeArgs": func(nodes []*treeNode, path string, source func(string) template.URL) treeView {
			return treeView{nodes, path, source}
		},
		"diffArgs": func(folder *diffFolder, layout string) diffTreeView { return diffTreeView{folder, layout} },
		"patchArgs": func(entry diffEntry, layout string) struct {
			diffEntry
			Layout string
		} {
			return struct {
				diffEntry
				Layout string
			}{entry, layout}
		},
		"diffCount": func(groups []diffGroupView) int {
			count := 0
			for _, group := range groups {
				count += group.Tree.Count
			}
			return count
		},
		"timeLabel": func(value string) string { return strings.Replace(value[:min(19, len(value))], "T", " ", 1) },
	}).ParseFS(renderFiles, "templates/*.html"))
})

type sourceView struct {
	URL   template.URL
	Label string
}

type treeView struct {
	Nodes  []*treeNode
	Path   string
	Source func(string) template.URL
}

func (t treeView) Child(name string) string { return filepath.Join(t.Path, name) }

type diffTreeView struct {
	*diffFolder
	Layout string
}

func renderTemplate(name string, data any) ([]byte, error) {
	var html bytes.Buffer
	err := reportTemplates().ExecuteTemplate(&html, name, data)
	return html.Bytes(), err
}

type hubEntry struct {
	metadata
	Link, Branch, Search string
	path                 string
}

func rebuildHub(root string) (string, error) {
	err := locked(filepath.Join(root, ".publish.lock"), func() error { return refreshHub(root) })
	return filepath.Join(root, "index.html"), err
}

func loadReportEntries(root string) ([]hubEntry, error) {
	dir := filepath.Join(root, "reports")
	dirs, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	var entries []hubEntry
	for _, item := range dirs {
		if !item.IsDir() {
			continue
		}
		path := filepath.Join(dir, item.Name())
		if _, err := os.Stat(filepath.Join(path, "index.html")); err != nil {
			continue
		}
		content, err := os.ReadFile(filepath.Join(path, "metadata.json"))
		if err != nil {
			continue
		}
		entry := hubEntry{path: filepath.Join(path, "index.html")}
		if err := json.Unmarshal(content, &entry.metadata); err != nil {
			continue
		}
		href := url.URL{Path: "reports/" + item.Name() + "/index.html"}
		entry.Link = href.String()
		if entry.Title == "" {
			entry.Title = item.Name()
		}
		if entry.Stats.Verdict == "" {
			entry.Stats.Verdict = "unverified"
		}
		if entry.Git != nil && entry.Git.Branch != nil {
			entry.Branch = *entry.Git.Branch
		}
		entry.Search = strings.ToLower(strings.Join(nonempty(entry.Title, entry.Summary, entry.Branch, entry.Stats.Verdict, entry.CreatedAt), " "))
		entries = append(entries, entry)
	}
	sort.SliceStable(entries, func(i, j int) bool { return entries[i].CreatedAt > entries[j].CreatedAt })
	return entries, nil
}

func refreshHub(root string) error {
	entries, err := loadReportEntries(root)
	if err != nil {
		return err
	}
	body, err := renderTemplate("hub", struct {
		Entries []hubEntry
		Version string
	}{entries, version})
	if err != nil {
		return err
	}
	html, err := documentHTML("Session Reports", "index.html", body)
	if err != nil {
		return err
	}
	return replaceFile(filepath.Join(root, "index.html"), html)
}
