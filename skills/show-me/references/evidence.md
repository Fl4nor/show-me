# Evidence

- Name the baseline and scope. Use `showme verify --cmd "..."` for mechanical checks; never mark a check passed without running it.
- Capture real before/after images or clips with matching viewport, route, state, and timing. Supply a side note when a capture is unavailable.
- Include `diagram-compare` (Mermaid) for architecture refactors or changed data/sequence flows using real module and symbol names.
- Explain file intent via `git-diff.annotations` and list unverified areas under `session.gaps`.
