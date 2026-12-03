package main

import (
	"fmt"
	"html/template"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

func fileURL(path string) string {
	u := url.URL{Scheme: "file", Path: filepath.ToSlash(path)}
	if runtime.GOOS == "windows" {
		if strings.HasPrefix(u.Path, "//") {
			u.Host, u.Path, _ = strings.Cut(u.Path[2:], "/")
			u.Host = strings.ToLower(u.Host)
		}
		u.Path = "/" + u.Path
	}
	return u.String()
}

func criteria(spec object, sections []sectionView, source func(string) template.URL, base string, portable bool) []criterion {
	var rows []criterion
	for _, raw := range spec.list("items") {
		item := raw.(object)
		row := criterion{Requirement: item.text("requirement"), Status: item.text("status"), Note: item.text("note")}
		available := 0
		for _, raw := range item.list("evidence") {
			ref := raw.(object)
			link := criterionLink{Label: ref.text("label")}
			if path := ref.text("path"); path != "" {
				link.Source = source(path)
				if portable {
					if info, err := os.Stat(resolve(base, path)); err == nil && info.Mode().IsRegular() {
						link.State = "Local file"
					}
				}
			} else {
				link.Target = evidenceTarget(ref, sections)
			}
			if link.Source == "" && link.Target == "" && link.State == "" {
				link.State = "Unavailable"
			} else {
				available++
			}
			row.Evidence = append(row.Evidence, link)
		}
		if row.Status == "met" {
			if available == 0 {
				row.Status = "gap"
			} else if available < len(row.Evidence) {
				row.Status = "partial"
			}
		}
		rows = append(rows, row)
	}
	return rows
}

func evidenceTarget(ref object, sections []sectionView) string {
	var target *sectionView
	for _, section := range sections {
		if section.Title == ref.text("section") {
			if target != nil {
				return ""
			}
			target = &section
		}
	}
	if target == nil {
		return ""
	}
	if name := ref.text("check"); name != "" {
		match := ""
		for i, check := range target.Checks {
			if check.Spec.text("name") == name {
				if match != "" {
					return ""
				}
				match = fmt.Sprintf("%s-check-%d", target.ID, i+1)
			}
		}
		return match
	}
	if path := ref.text("file"); path != "" {
		match := ""
		hunk := int(ref.number("hunk"))
		for _, group := range target.Diff.Groups {
			for _, file := range group.Files {
				if file.Path == path && hunk <= file.View.Hunks {
					if match != "" {
						return ""
					}
					match = diffAnchor(target.ID, file)
				}
			}
		}
		for _, untracked := range target.Diff.Untracked {
			if untracked == path && hunk == 0 {
				match = diffAnchor(target.ID, diffFile{Path: path})
			}
		}
		if match != "" && hunk > 0 {
			match += fmt.Sprintf("-hunk-%d", hunk)
		}
		return match
	}
	return target.ID
}
