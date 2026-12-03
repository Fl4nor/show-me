---
name: show-me
description: Generate readable HTML reports for research, codebase investigations, and agent session reviews.
compatibility: Requires the showme CLI on PATH for collected evidence.
---

# Show Me

## Research and investigations

1. Open [sample.html](references/reading/sample.html) and read [theme.css](references/reading/theme.css) before writing HTML. Copy `theme.css`, `layout.css`, `palette.css`, `logo.png`, and `fonts/` beside your report.
2. Write HTML directly. Use the sample’s masthead, title and summary, and add the contents rail for a long report. Choose sections and visuals around the reader’s question. Keep prose at reading width and use the available width for charts and tables. Cite sources near claims and label units, exact values, and missing data.
3. Open the report and check light and dark modes, a narrow viewport, and local assets. Return the answer and the HTML path. Keep the logo, stylesheets, and font directory with the HTML when sharing.

For research manifests, use `showme help article` and `showme help data`, then render with `showme render`.

## Session reviews

1. Run real checks with the CLI so results carry exit codes and logs:
   `showme verify --cmd "<command>" --name "<label>" --out .showme/checks.json --append`
2. For a single comparison or view, run `showme diff`, `showme image`, `showme video`, `showme audio`, `showme tree`, or `showme worktrees`.
3. For a session review, write `report.yaml` using the canonical `session` template (`showme schema` or `showme help <section>` for fields):
   - Include `session` (`task`, `verdict`, `risks`, `gaps`).
   - Use the manifest’s `summary` for the outcome and impact.
   - Add an `acceptance-criteria` item for each requirement. Link to a named check, diff hunk, report section, or original file that demonstrates it. Use `partial` or `gap` when coverage is incomplete.
   - Reference `.showme/checks.json` in `test-results` (`checksFile`) and use `metrics` with `better: lower|higher` when measured.
   - Add `image-compare` / `video-compare` / `audio-compare` for UI or runtime impact, following [references/evidence.md](references/evidence.md). If you read this skill from stdout, run `showme skill show references/evidence.md` for the guide.
   - Add `diagram-compare` or `diagram` (Mermaid `architecture`, `sequence`, `data-flow`, `state`) for structural, API, or flow changes.
   - Add `git-diff` with `annotations` explaining *why* key files changed.
4. Run `showme render report.yaml --open` (or `--no-open` headless). Return the generated `index.html` path and state any gaps. Use `showme view <index.html>` when the reviewer needs to open original files in their OS default app.
