---
name: show-me
description: Create a local HTML review of software changes when the user asks to see what changed, requests a visual worktree or diff report, or wants before-and-after evidence for UI, game scenes, motion, SFX, or music.
---

# Show Me

Deliver a local HTML review that a reader can scan and a developer can verify. Use the [report builder](render-report.cjs) with the [example manifest](example/report.json) as a starting point. Run `node /path/to/show-me/packages/renderer/legacy/render-report.cjs /path/to/report.json /path/to/output/index.html`. The builder supplies the [default dark layout](report.html), navigation, media comparisons, and expandable diff tree with local CSS and fonts. It keeps the charcoal surfaces, fine grid, blue serif titles, and monospace details of the [Zed blog](https://zed.dev/blog).

Write to the requested location or a uniquely named output directory outside the reviewed worktree. Put patches and media beside `index.html` and refer to them with short relative paths such as `media/before.mp4`. The finished report opens from disk and works offline. Use `text`, `heading`, and `pair` blocks for ordinary sections. For a custom chart or diagram, supply only its HTML fragment as an `html` block, with the fragment path relative to the manifest. Author those fragments yourself and escape any values you place in them.

## Choose the comparison

- Honor the requested scope and baseline. For a current Git worktree, use `HEAD` as the reference for tracked changes and inspect the index, worktree, and untracked files separately. For a task-specific comparison, record the starting status and preserve any relevant dirty files and visual captures before editing when possible. For a branch or revision comparison, identify both endpoints and any merge base actually used. Name the comparison and state what it covers at the top.
- Read the changes before summarizing. For a worktree, start with `git status --short --untracked-files=all`, `git diff --cached --find-renames`, and `git diff --find-renames`. Use `git diff --stat HEAD` for net tracked totals when `HEAD` exists. An unborn branch has no committed baseline. Use the staged and unstaged views against the available index and label them.
- Keep unrelated work out of a task-scoped comparison. If a dirty starting version is unavailable, show the actual comparison you can prove and mark uncertain attribution. Use existing captures or reproduce the real baseline in an isolated checkout when feasible. Keep the user's current files and index intact.

## Explain the change

- Start with the outcome in plain language. Use a short heading and one or two sentences per change. Put visual evidence near the top for visual work.
- Pick diagrams and charts based on the change and the evidence. A sequence can show event order, a state diagram can explain transitions, and a dependency map can show changed boundaries. Use real module, event, or state names and add a short text equivalent. Use a timeline for cue or phase timing, a trend line for measurements sampled over time, and bars for comparisons using the same unit. Show values, units, and the source. Use a table for exact lookups and omit a visual when it adds no information.
- List each repository change in `changes.files` with its path, status, and reason. Attach the actual Git patches and label their comparison, including staged or unstaged as applicable. The builder opens folders by default and reveals line-numbered Diff2Html hunks when a reader clicks a file. Unified is the default. Set `layout` to `split` when aligned old and new code benefits the reader. The output includes patch downloads and works without client-side JavaScript.
- Label additions, deletions, renames, mode changes, and binary changes as applicable. For in-scope untracked text, generate a patch against an empty file. For binary assets, show available metadata or media instead of text hunks. Link the full in-scope patches if the inline view is excerpted.
- Escape filenames, source, and command output before inserting them as HTML text. Use fixed safe filenames for local artifacts and keep credentials, private data, and unrelated files out of the report. Indicate when an excerpt or patch has redactions.

## Show before and after

- Cover each changed page or scene with a labeled pair from the real baseline and candidate. Match viewport, device or runtime settings, input or route, state, and timing. State the locator or trigger and what to look at. For a new or removed scene, a missing capture, or a comparison you cannot reproduce, show the available side and label the gap.
- Use screenshots for static changes and playable clips for transitions or interactions. For game motion, animation, and VFX, use video with synchronized in-game audio on each available side. Capture the same trigger and enough lead-in and tail to review timing. Label genuinely silent behavior, missing capture audio, or unverified sync. Use the project's production capture tools and a browser-playable format.
- For SFX and music, embed labeled before/after audio players. Match the event or musical passage and use the same mix and playback settings so intentional level changes remain audible. Identify the cue, trigger, or track and cover the relevant attack, tail, crossfade, or loop seam when it changed. Provide the in-game clip when the mix or timing matters.
- Use the builder's `pair` block with `kind` set to `image`, `video`, or `audio`. Describe both sides so readers know what to look or listen for. A side with a description and no `src` is an explicit gap. The builder supplies native controls and downloads.

## Verify the handoff

Open the local HTML in a browser. Check the contents links, readable diff and diagrams, wide and narrow layouts, image loads, and video/audio playback when included. Distinguish what you inspected visually, heard, checked mechanically, or could not verify. A stream probe confirms track presence. Audible content and sync require listening. Link the finished HTML in the reply and identify missing evidence that affects the comparison.
