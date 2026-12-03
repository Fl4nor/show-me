<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.svg" />
    <img src="assets/logo-dark.svg" alt="showme" width="260" />
  </picture>
</p>

<p align="center">Low-cognitive-load offline HTML review reports for AI agent sessions—verification proof, before/after media, Mermaid diagrams, and a changed-file tree.</p>

<p align="center">
  <a href="https://go.dev/"><img alt="Go" src="https://img.shields.io/badge/Go-007D9C?style=flat-square&logo=go&logoColor=white" /></a>
  <a href="https://github.com/Fl4nor/show-me/releases"><img alt="release" src="https://img.shields.io/github/v/release/Fl4nor/show-me?style=flat-square&label=release" /></a>
  <a href="https://github.com/Fl4nor/show-me/actions/workflows/ci.yml"><img alt="build" src="https://img.shields.io/github/actions/workflow/status/Fl4nor/show-me/ci.yml?branch=main&style=flat-square&label=build" /></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/Fl4nor/show-me?style=flat-square&label=license" /></a>
  <a href="https://github.com/sponsors/Fl4nor"><img alt="sponsor" src="https://img.shields.io/github/sponsors/Fl4nor?style=flat-square&label=sponsor" /></a>
</p>

![Show Me example report](examples/session-review/demo.gif)

Try the [session review example](examples/session-review/report.yaml):

```sh
showme render examples/session-review/report.yaml --open
```

## Setup

The installers download a standalone executable for your platform and verify its SHA-256 checksum. Set `SHOWME_VERSION=v0.3.0-rc.1` to install the Go preview. Leave `SHOWME_VERSION` unset to install the latest stable release.

macOS, Linux, and Windows (Git Bash):

```sh
curl -fsSL https://raw.githubusercontent.com/Fl4nor/show-me/main/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
showme skill install codex
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/Fl4nor/show-me/main/install.ps1 | iex
showme skill install codex
```

Installed copies require Git for Git commands and the system shell for `verify`. See the [build workflow](.github/workflows/build.yml) for source build steps.

Rerun the installer to update the CLI and any existing user-level Show Me skills in the supported agents' default directories. For a project skill, rerun `showme skill install <agent> --project` from the project directory.

## Usage

```sh
showme verify --cmd "go test ./..." --out .showme/checks.json --append
showme render report.yaml --open --portable
showme diff --base HEAD --untracked
showme image before.png after.png
showme video before.mp4 after.mp4
showme audio before.wav after.wav
showme tree --depth 3
showme worktrees
showme hub
```

- `showme render` uses the canonical `session` layout by default (`template: custom` keeps custom order).
- `showme help <section-type>` and `showme schema` print manifest fields.
- `showme version` or `showme --version` prints the installed version.
- `showme skill install claude` installs the bundled skill for Claude Code. Use `codex`, `opencode`, `cursor`, `gemini`, or `copilot` to target a different agent. Add `--project` to install in the current project. Use `showme install-skill --dir <path>` for a custom location.
- Output goes to `.showme/reports/` and updates `.showme/index.html`.

## Sponsor

If this saves you review time, you can sponsor development on [GitHub Sponsors](https://github.com/sponsors/Fl4nor).

[MIT License](LICENSE)
