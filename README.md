<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.svg" />
    <img src="assets/logo-dark.svg" alt="showme" width="260" />
  </picture>
</p>

<p align="center">Readable HTML reports for agent research and code reviews, with cited findings, charts, diagrams, and verification evidence.</p>

<p align="center">
  <a href="https://go.dev/"><img alt="Go" src="https://img.shields.io/badge/Go-007D9C?style=flat-square&logo=go&logoColor=white" /></a>
  <a href="https://github.com/Fl4nor/show-me/releases"><img alt="release" src="https://img.shields.io/github/v/release/Fl4nor/show-me?style=flat-square&label=release" /></a>
  <a href="https://github.com/Fl4nor/show-me/actions/workflows/ci.yml"><img alt="build" src="https://img.shields.io/github/actions/workflow/status/Fl4nor/show-me/ci.yml?branch=main&style=flat-square&label=build" /></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/Fl4nor/show-me?style=flat-square&label=license" /></a>
  <a href="https://github.com/sponsors/Fl4nor"><img alt="sponsor" src="https://img.shields.io/github/sponsors/Fl4nor?style=flat-square&label=sponsor" /></a>
</p>

Try the [session review example](examples/session-review/report.yaml).

```sh
showme render examples/session-review/report.yaml --open
```

## Installation

The installers download the latest stable release and verify the archive's SHA-256 checksum. Standalone binaries are available for Linux, macOS, and Windows on x64 and ARM64. Set `SHOWME_VERSION` to a release tag, such as `v0.5.0`, to install a specific version.

### macOS, Linux, and Windows (Git Bash)

```sh
curl -fsSL https://raw.githubusercontent.com/Fl4nor/show-me/main/install.sh | sh
```

For a fresh install, the default directory is `$HOME/.local/bin`. If it is missing from your PATH, run `export PATH="$HOME/.local/bin:$PATH"` and add it to your shell startup file. On upgrades, the shell installer can reuse a writable user-local install already on your PATH.

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Fl4nor/show-me/main/install.ps1 | iex
```

PowerShell installs to `%USERPROFILE%\.local\bin` by default and adds the install directory to your user and current session PATH. Both installers accept `SHOWME_INSTALL_DIR` to override the destination.

Run `showme --version` to confirm which version your shell uses. Git commands require Git, and `verify` uses the system shell. See the [build workflow](.github/workflows/build.yml) for source build steps.

### Updating

Run `showme update` to install the latest stable GitHub release for your platform. It verifies the archive's SHA-256 checksum and replaces the executable you ran in place. If your version predates the update command, rerun the installer above.

### Agent skills

Install the bundled skill for your agent. This example uses Codex.

```sh
showme skill install codex
```

Supported agents are `claude`, `codex`, `opencode`, `cursor`, `gemini`, and `copilot`. Add `--project` to install in the current project, or use `showme install-skill --dir <path>` for a custom location.

Rerun the installer to update the CLI and refresh existing user-level Show Me skills in the supported agents' default directories. To refresh a project or custom install, rerun the skill command you used to install it.

Run `showme skill show` to print the bundled Markdown to stdout without installing it. Use `showme skill show references/evidence.md` to read the evidence guide.

## Usage

```sh
showme verify --cmd "go test ./..." --out .showme/checks.json --append
showme render report.yaml --open --portable
showme view .showme/index.html
showme diff --base HEAD --untracked
showme image before.png after.png
showme video before.mp4 after.mp4
showme audio before.wav after.wav
showme tree --depth 3
showme worktrees
showme hub
showme browse
```

- `showme render` uses the canonical `session` layout by default (`template: custom` keeps custom order).
- `showme help <section-type>` and `showme schema` print manifest fields.
- Reports render Mermaid offline. Use **Fit width** for wide diagrams, adjust the zoom, or switch to fullscreen. Collapse **Contents** to make more room.
- Output goes to `.showme/reports/` and updates `.showme/index.html`. Each report directory includes its manifest and a `metadata.json` file with generation and Git details.
- Run `showme browse` in the project directory to browse reports in your terminal. Press `/` to filter by title, summary, branch, verdict, or date. Use `Page Up` and `Page Down` to scroll the preview and `Enter` to open the selected HTML report in your browser.
- Use `showme browse --json` for a newest-first array of report titles, summaries, dates, branches, verdicts, and absolute HTML paths.
- Use `showme view <index.html>` to open a report or the hub with native file opening. Keep the command running while reviewing. **Open original** uses your Windows, macOS, or Linux default app for the source file. Opening the HTML directly gives you browser-managed file links. Portable reports retain bundled previews and in-report evidence links.

### Research reports

Use `template: custom` for an investigation. Set `title` to the question and `summary` to the answer, then add findings in reading order. `article` supports paragraphs, bullets, and ordered `steps`. Attach web links and repository references from the manifest’s `sources` map with `sourceRefs` on articles, diagrams, and data sections.

`data` displays typed rows in a table by default. For a bar chart, set `intent: compare` and provide a text column followed by a numeric column, with 3 to 12 unique categories. For a trend chart, set `intent: trend` and provide an ISO date (`YYYY-MM-DD`) column followed by a numeric column, with unique dates and at least three measured values. Charts keep the full table under **Exact values**. Missing values appear as **Unavailable**.

Try the [research report example](examples/research/report.yaml).

```sh
showme render examples/research/report.yaml --open
showme help data
```

### Acceptance criteria

Add one `acceptance-criteria` item per requirement. Set the status to `met`, `partial`, or `gap`. A `path` points to a file relative to the manifest. A `section` names a report section by its title. Add `check` to select a named verification result, or `file` and an optional one-based `hunk` to select a Git diff. A `met` item becomes `partial` when some evidence is unavailable and `gap` when all evidence is missing.

```yaml
type: acceptance-criteria
items:
  - requirement: The delivery inspector shows retry state.
    status: met
    evidence:
      - { label: Screenshot, section: Delivery inspector UI }
      - { label: Original capture, path: after.png }
  - requirement: Retry latency stays below 50 ms in staging.
    status: gap
    note: Staging verification is pending.
```

## Sponsor

If this saves you review time, you can sponsor development on [GitHub Sponsors](https://github.com/sponsors/Fl4nor).

[MIT License](LICENSE)
