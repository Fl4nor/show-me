---
name: show-me
description: Generate a standardized offline HTML review report of an agent session with real verification checks, metrics, before/after media, Mermaid diagrams, and a changed-file tree.
compatibility: Requires the showme CLI on PATH.
---

# Show Me

1. Run real checks with the CLI so results carry exit codes and logs:
   `showme verify --cmd "<command>" --name "<label>" --out .showme/checks.json --append`
2. For a single comparison or view, run `showme diff`, `showme image`, `showme video`, `showme audio`, `showme tree`, or `showme worktrees`.
3. For a session review, write `report.yaml` using the canonical `session` template (`showme schema` or `showme help <section>` for fields):
   - Include `session` (`task`, `verdict`, `risks`, `gaps`).
   - Add `article` (`bullets`, `callouts`) for concise outcome/impact.
   - Reference `.showme/checks.json` in `test-results` (`checksFile`) and use `metrics` with `better: lower|higher` when measured.
   - Add `image-compare` / `video-compare` / `audio-compare` for UI or runtime impact, following [references/evidence.md](references/evidence.md).
   - Add `diagram-compare` or `diagram` (Mermaid `architecture`, `sequence`, `data-flow`, `state`) for structural, API, or flow changes.
   - Add `git-diff` with `annotations` explaining *why* key files changed.
4. Run `showme render report.yaml --open` (or `--no-open` headless). Return the generated `index.html` path and state any gaps.
