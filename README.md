<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.svg" />
    <img src="assets/logo-dark.svg" alt="showme" width="260" />
  </picture>
</p>

<p align="center">Low-cognitive-load offline HTML review reports for AI agent sessions—verification proof, before/after media, Mermaid diagrams, and a changed-file tree.</p>

<p align="center">
  <a href="https://github.com/Fl4nor/show-me/releases"><img alt="release" src="https://img.shields.io/github/v/release/Fl4nor/show-me?style=flat-square&label=release" /></a>
  <a href="https://github.com/Fl4nor/show-me/actions/workflows/ci.yml"><img alt="build" src="https://img.shields.io/github/actions/workflow/status/Fl4nor/show-me/ci.yml?branch=main&style=flat-square&label=build" /></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/Fl4nor/show-me?style=flat-square&label=license" /></a>
  <a href="https://bun.sh"><img alt="bun" src="https://img.shields.io/badge/bun-1.4%2B-fbf0df?style=flat-square&logo=bun" /></a>
  <a href="https://github.com/sponsors/Fl4nor"><img alt="sponsor" src="https://img.shields.io/github/sponsors/Fl4nor?style=flat-square&label=sponsor" /></a>
</p>

![Show Me example report](examples/session-review/demo.gif)

Try the [session review example](examples/session-review/report.yaml):

```sh
showme render examples/session-review/report.yaml --open
```

## Setup

macOS, Linux, and Windows (Git Bash):

```sh
curl -fsSL https://raw.githubusercontent.com/Fl4nor/show-me/main/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
showme install-skill
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/Fl4nor/show-me/main/install.ps1 | iex
showme install-skill
```

From source ([Bun](https://bun.sh) 1.4+):

```sh
bun install --frozen-lockfile && bun run build
cp dist/showme "$HOME/.local/bin/showme"
```

## Usage

```sh
showme verify --cmd "bun test" --out .showme/checks.json --append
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
- Output goes to `.showme/reports/` and updates `.showme/index.html`.

## Sponsor

If this saves you review time, you can sponsor development on [GitHub Sponsors](https://github.com/sponsors/Fl4nor).

[MIT License](LICENSE)
