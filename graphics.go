package main

import (
	"encoding/json"
	"fmt"
	"html/template"
	"regexp"
	"strings"
	"unicode/utf16"

	"github.com/Fl4nor/show-me/internal/quickjs"
)

type reportGraphics struct {
	mermaid, diff *quickjs.Engine
}

func (g *reportGraphics) Close() {
	for _, engine := range []*quickjs.Engine{g.mermaid, g.diff} {
		if engine != nil {
			engine.Close()
		}
	}
}

var svgScript = regexp.MustCompile(`(?is)<script.*?</script>`)
var svgEvent = regexp.MustCompile(`(?i)\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)`)
var svgJavascript = regexp.MustCompile(`(?i)javascript:`)
var patchHunk = regexp.MustCompile(`(?m)^@@ .* @@`)

func (g *reportGraphics) diagram(format, source string) (template.HTML, error) {
	if format == "svg" {
		text := svgScript.ReplaceAllString(source, "")
		text = svgEvent.ReplaceAllString(text, "")
		return template.HTML(svgJavascript.ReplaceAllString(text, "")), nil
	}
	var err error
	if g.mermaid == nil {
		g.mermaid, err = quickjs.New(true)
		if err != nil {
			return "", err
		}
	}
	svg, err := g.mermaid.Render(source)
	if err != nil {
		return "", fmt.Errorf("render Mermaid: %w", err)
	}
	return template.HTML(svg), nil
}

func (g *reportGraphics) patch(patch string) (patchView, error) {
	view := patchView{Text: patch}
	if len(patch) > 160000 && len(utf16.Encode([]rune(patch))) > 160000 {
		view.Large = true
		lines := strings.SplitN(patch, "\n", 251)
		view.Text = strings.Join(lines[:min(250, len(lines))], "\n")
	}
	view.Hunks = len(patchHunk.FindAllStringIndex(view.Text, -1))
	var err error
	if g.diff == nil {
		g.diff, err = quickjs.New(false)
		if err != nil {
			return view, err
		}
	}
	raw, err := g.diff.Render(view.Text)
	if err != nil {
		return view, fmt.Errorf("render diff: %w", err)
	}
	err = json.Unmarshal([]byte(raw), &view.Views)
	if len(view.Views) > 0 {
		view.Text = ""
	}
	return view, err
}
