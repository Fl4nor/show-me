<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.svg" />
    <img src="assets/logo-dark.svg" alt="Show Me" width="240" />
  </picture>
</p>

<p align="center">Turn research, code changes, and verification results into readable HTML reports.</p>

<p align="center">
  <a href="https://github.com/Fl4nor/show-me/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/Fl4nor/show-me?style=flat-square" /></a>
  <a href="https://github.com/Fl4nor/show-me/actions/workflows/ci.yml"><img alt="Build status" src="https://img.shields.io/github/actions/workflow/status/Fl4nor/show-me/ci.yml?branch=main&style=flat-square" /></a>
</p>

## Install

**Linux, macOS, or Git Bash**

```sh
curl -fsSL https://raw.githubusercontent.com/Fl4nor/show-me/main/install.sh | sh
```

**Windows PowerShell**

```powershell
irm https://raw.githubusercontent.com/Fl4nor/show-me/main/install.ps1 | iex
```

The installers verify the download and default to `~/.local/bin`. If your shell can’t find `showme`, add that directory to your PATH. Set `SHOWME_VERSION` to pin a release or `SHOWME_INSTALL_DIR` to choose a directory.

Run `showme update` to upgrade. If your copy predates that command, rerun the installer.

## Read research and articles

Open the [sample HTML report](skills/show-me/references/reading/sample.html) in a browser. The agent writes the report as HTML and uses the [reading stylesheet](skills/show-me/references/reading/theme.css) for the title, contents rail, and components inspired by [OpenCode](https://opencode.ai/). The sample includes a chart, table, callouts, and a timeline. Install the skill to give agents the sample, stylesheets, and local fonts.

To generate a report from a research manifest, run `showme render examples/research/report.yaml`. The example uses articles, data tables, and citations.

## Make an evidence report

Start with the [session review example](examples/session-review/report.yaml).

```sh
showme render examples/session-review/report.yaml --open
showme browse
```

Reports go to `.showme/reports/`. Use `showme hub` for the HTML index or `showme browse` to filter reports in the terminal. Add `--portable` to `render` for a shareable HTML file with embedded evidence.

The OpenCode palette and fonts also power dark mode in evidence reports and the report hub. Use the Theme control to switch between System, Light, and Dark.

```sh
showme diff --base HEAD --untracked
showme verify --cmd "go test ./..." --out .showme/checks.json --append
showme view .showme/index.html
```

Use `showme --help` to find commands or `showme help render` for flags.

## Use with an agent

```sh
showme skill install codex
showme skill show
showme browse --json
```

The installer also supports Claude, OpenCode, Cursor, Gemini, and Copilot. Add `--project` to install the skill in the current project. Use `showme schema` for the evidence manifest schema. Run `showme skill show references/evidence.md` for the evidence guide or `showme skill show references/reading/sample.html` to read the research example source.

## Develop

The repository root contains the Go CLI. Command dispatch starts in [main.go](main.go), report collection in [report.go](report.go), and HTML rendering in [render.go](render.go).

- [internal/manifest](internal/manifest) contains the embedded JSON Schema and section help.
- [internal/web](internal/web) contains report templates and browser assets. [internal/quickjs](internal/quickjs) runs the JavaScript diagram and diff renderers inside the Go binary.
- [skills/show-me](skills/show-me) contains the bundled agent skill and reading theme. [examples](examples) contains report manifests.
- [tests](tests) covers the CLI, installers, and generated reports. Its [Bun reference implementation](tests/reference) checks compatibility with the Go CLI.

Build with the Go version in `go.mod`, Bun, Git, and a C compiler. Run these commands from the repository root.

```sh
bun install --no-save
go generate ./...
go test ./...
scripts/build.sh
```

[MIT License](LICENSE) · [Changelog](CHANGELOG.md) · [Sponsor](https://github.com/sponsors/Fl4nor)
