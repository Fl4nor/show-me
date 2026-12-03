import { renderMermaidSVG } from "beautiful-mermaid";

export function renderMermaid(source: string) {
  // Use local font fallbacks in the offline report.
  return renderMermaidSVG(source, {
    bg: "var(--page)",
    fg: "var(--text)",
    line: "var(--diagram-line)",
    accent: "var(--diagram-accent)",
    muted: "var(--text)",
    surface: "var(--diagram-surface)",
    border: "var(--diagram-line)",
    font: "system-ui",
    padding: 24,
    transparent: true,
  }).replaceAll(/^ +@import [^\n]+\n/gm, "");
}
