package quickjs

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestEmbeddedGraphics(t *testing.T) {
	engine, err := New(true)
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close()
	for _, source := range []string{
		"flowchart TD\n A[Fetch] --> B[Verify]",
		"sequenceDiagram\n A->>B: Fetch",
		"classDiagram\n Animal <|-- Dog",
		"stateDiagram-v2\n [*] --> Pending\n Pending --> [*]",
		"erDiagram\n ORDER ||--|{ LINE : contains",
		"xychart-beta\n x-axis [a, b]\n y-axis 0 --> 50\n bar [1, 45]",
	} {
		svg, err := engine.Render(source)
		if err != nil || !strings.HasPrefix(svg, "<svg") || !strings.HasSuffix(svg, "</svg>") {
			t.Fatalf("diagram %q: %v", source, err)
		}
	}
	const patch = "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-old\n+new\n"
	diff, err := New(false)
	if err != nil {
		t.Fatal(err)
	}
	defer diff.Close()
	raw, err := diff.Render(patch)
	var views []string
	if err != nil || json.Unmarshal([]byte(raw), &views) != nil || len(views) != 2 {
		t.Fatalf("diff: %v, %q", err, raw)
	}
	for _, view := range views {
		if !strings.Contains(view, "d2h-code-line-ctn") {
			t.Fatal("expected a rendered patch")
		}
	}
}
