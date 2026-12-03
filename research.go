package main

import (
	"html/template"
	"path/filepath"
)

type researchCitation struct {
	Title, Location string
	URL             template.URL
	Local           bool
}

func researchCitations(refs []any, sources object, git *gitInfo, source func(string) template.URL) []researchCitation {
	var citations []researchCitation
	for _, ref := range refs {
		spec := sources.obj(ref.(string))
		path, revision := spec.text("path"), spec.text("revision")
		citation := researchCitation{Title: spec.text("title"), Location: path, URL: template.URL(spec.text("url"))}
		for i, line := range spec.list("lines") {
			citation.Location += []string{":", "–"}[i] + jsNumber(line.(float64))
		}
		if revision != "" {
			citation.Location += " · " + revision
		}
		if citation.URL == "" && git != nil && (revision == "" || revision == "working-tree") {
			absolute, err := filepath.EvalSymlinks(filepath.Join(git.Worktree, filepath.FromSlash(path)))
			if err == nil {
				relative, err := filepath.Rel(git.Worktree, absolute)
				if err == nil && filepath.IsLocal(relative) {
					citation.URL = source(absolute)
					citation.Local = citation.URL != ""
				}
			}
		}
		citations = append(citations, citation)
	}
	return citations
}

func dataCell(value any) string {
	switch cell := value.(type) {
	case float64:
		return jsNumber(cell)
	case string:
		return cell
	default:
		return "Unavailable"
	}
}
