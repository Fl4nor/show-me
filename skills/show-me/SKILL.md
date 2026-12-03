---
name: show-me
description: Generate readable HTML reports for research, codebase investigations, and agent session reviews.
compatibility: Requires the showme CLI on PATH.
---

# Show Me

## Research and investigations

1. Write `.showme/research.yaml` with `template: custom`, the investigation question as the `title`, and the direct answer as the `summary`. Include uncertainty that could change the answer.
2. Put the evidence in reading order. Use `article` for explanations, bullets for independent findings, `steps` for procedures, and `diagram` for dependencies or branching. Use `data` with `intent: lookup` for exact values, `compare` for categories and a shared numeric measure, or `trend` for ISO dates and a measure. Run `showme help data` for the expected fields. Use `null` for missing values and state the units and scope.
3. Give web sources a title and URL. Give code sources a title, repository-relative path, and optional line range and revision. Add a permalink URL when available. Put sources in the manifest’s `sources` map and cite their IDs with `sourceRefs` on the sections they support. Mark inferences and unresolved questions in the report.
4. Run `showme render .showme/research.yaml --open` (use `--no-open` headless). Return the one-sentence answer and the generated `index.html` path.

## Session reviews

1. Run real checks with the CLI so results carry exit codes and logs:
   `showme verify --cmd "<command>" --name "<label>" --out .showme/checks.json --append`
2. For a single comparison or view, run `showme diff`, `showme image`, `showme video`, `showme audio`, `showme tree`, or `showme worktrees`.
3. For a session review, write `report.yaml` using the canonical `session` template (`showme schema` or `showme help <section>` for fields):
   - Include `session` (`task`, `verdict`, `risks`, `gaps`).
   - Add `article` (`bullets`, `callouts`) for concise outcome/impact.
   - Add an `acceptance-criteria` item for each requirement. Link to a named check, diff hunk, report section, or original file that demonstrates it. Use `partial` or `gap` when coverage is incomplete.
   - Reference `.showme/checks.json` in `test-results` (`checksFile`) and use `metrics` with `better: lower|higher` when measured.
   - Add `image-compare` / `video-compare` / `audio-compare` for UI or runtime impact, following [references/evidence.md](references/evidence.md). If you read this skill from stdout, run `showme skill show references/evidence.md` for the guide.
   - Add `diagram-compare` or `diagram` (Mermaid `architecture`, `sequence`, `data-flow`, `state`) for structural, API, or flow changes.
   - Add `git-diff` with `annotations` explaining *why* key files changed.
4. Run `showme render report.yaml --open` (or `--no-open` headless). Return the generated `index.html` path and state any gaps. Use `showme view <index.html>` when the reviewer needs to open original files in their OS default app.
