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

## Make a report

Start with the [session review](examples/session-review/report.yaml) or [research report](examples/research/report.yaml) example.

```sh
showme render examples/session-review/report.yaml --open
showme browse
```

Reports go to `.showme/reports/`. Use `showme hub` for the HTML index or `showme browse` to filter reports in the terminal. Add `--portable` to `render` for a shareable HTML file with embedded evidence.

```sh
showme diff --base HEAD --untracked
showme verify --cmd "go test ./..." --out .showme/checks.json --append
showme view .showme/index.html
```

Use `showme --help` to find commands, `showme help render` for flags, or `showme help data` for manifest fields.

## Use with an agent

```sh
showme skill install codex
showme skill show
showme browse --json
```

The installer also supports Claude, OpenCode, Cursor, Gemini, and Copilot. Add `--project` to install the skill in the current project. Use `showme schema` for the manifest JSON Schema and `showme skill show references/evidence.md` for the evidence guide.

[MIT License](LICENSE) · [Changelog](CHANGELOG.md) · [Sponsor](https://github.com/sponsors/Fl4nor)
