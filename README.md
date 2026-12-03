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

## Installation

The installers download the latest stable release and verify the archive's SHA-256 checksum. Standalone binaries are available for Linux, macOS, and Windows on x64 and ARM64. Set `SHOWME_VERSION` to a release tag, such as `v0.4.0`, to install a specific version.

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

### Agent skills

Install the bundled skill for your agent. This example uses Codex.

```sh
showme skill install codex
```

Supported agents are `claude`, `codex`, `opencode`, `cursor`, `gemini`, and `copilot`. Add `--project` to install in the current project, or use `showme install-skill --dir <path>` for a custom location.

Rerun the installer to update the CLI and refresh existing user-level Show Me skills in the supported agents' default directories. To refresh a project or custom install, rerun the skill command you used to install it.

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
- Reports render Mermaid offline. Use **Fit width** for wide diagrams, adjust the zoom, or switch to fullscreen. Collapse **Contents** or **Report details** independently to make more room.
- Output goes to `.showme/reports/` and updates `.showme/index.html`.

## Sponsor

If this saves you review time, you can sponsor development on [GitHub Sponsors](https://github.com/sponsors/Fl4nor).

[MIT License](LICENSE)
