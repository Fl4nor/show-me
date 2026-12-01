import { renderMermaidSVG } from "beautiful-mermaid";

export function renderMermaid(source: string) {
  return renderMermaidSVG(source, {
    bg: "var(--page)",
    fg: "var(--text)",
    line: "var(--line)",
    accent: "var(--accent)",
    muted: "var(--muted)",
    surface: "var(--panel)",
    border: "var(--line)",
    font: "var(--mono)",
    transparent: true,
  });
}
