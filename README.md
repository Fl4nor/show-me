# Show Me

Show Me turns local files and Git evidence into interactive HTML reports for code reviews, design changes, and game development. Agents provide report content in YAML or JSON. The CLI collects evidence and renders it with built-in components.

## Install

Install [Bun 1.4 or later](https://bun.sh/docs/installation) and Git. From a clone of this repository:

```sh
bun install --frozen-lockfile
./showme --help

mkdir -p "$HOME/.local/bin" "$HOME/.agents/skills"
ln -s "$PWD/showme" "$HOME/.local/bin/showme"
cp -R skills/show-me "$HOME/.agents/skills/"
```

Put both Bun and `$HOME/.local/bin` on your `PATH`. For a project-only skill install, copy `skills/show-me` into the project's `.agents/skills/` directory. See the [Codex skills guide](https://developers.openai.com/codex/skills) and [OpenCode skill discovery](https://opencode.ai/docs/skills/). Use a single installed copy of the skill per agent to avoid collisions with earlier versions.

## Make a report

Run the CLI from the project you want to review:

```sh
showme image before.png after.png
showme video before.mp4 after.mp4
showme audio before.wav after.wav
showme diff --base HEAD
showme worktrees
showme tree --depth 3
showme render report.yaml --open
```

For a multipart report, start from the [game development example](examples/game-development/report.yaml). From this repository, run:

```sh
./showme render examples/game-development/report.yaml --open --portable
```

Use `showme help image-compare` for component-specific fields or `showme schema` for the JSON Schema. Add `--no-open` to a shortcut command on a headless machine.

- **Images** have side-by-side, swipe, overlay, and visual difference modes, plus zoom and fullscreen. Overlay comparisons work best with matching dimensions and framing.
- **Git diffs** have unified and split layouts, changed-file navigation, and patch downloads. The baseline defaults to `HEAD`. Unborn branches show staged and unstaged patches. Untracked paths are listed separately. Large patches are available as downloads.
- **Video and audio** use separate native players. Playable formats depend on the browser.
- **Searchable file trees, worktree status, articles, metrics, and test results** can be mixed into a single report. Test results and optional capture timestamps are supplied in the manifest.

## Report files

Reports open from disk with embedded styles, fonts, and JavaScript. The report folder under `.showme/reports/` contains `index.html`, the input manifest, provenance in `metadata.json`, and copied media and patches in `assets/`. The metadata records generation time, renderer version, Git context when available, and SHA-256 hashes over copied evidence.

Manifest paths resolve relative to the input file. Git collectors use the repository containing your working directory. Keep the report folder together to archive the rendered evidence. Re-running an input manifest collects fresh Git and filesystem data. For a single-file copy, `--portable` also produces `portable.html` for reports with up to 16 MiB of media and patches.

## Development

```sh
bun run check
bun test
```

The [skill](skills/show-me/SKILL.md) defines the workflow. The [schema](packages/schema/index.ts) declares the report format. The CLI connects the [collectors](packages/collectors/index.ts) to the offline [renderer](packages/renderer/index.ts) and its [components](packages/components/index.ts). The [original renderer](packages/renderer/legacy/README.md) supports trusted manifests from the previous skill.

The next phases cover synchronized media playback, diagrams and charts, baseline capture, and report history.

Show Me is available under the [MIT License](LICENSE). Bundled fonts and Diff2Html include their own notices in the [vendor directory](packages/renderer/legacy/vendor).
