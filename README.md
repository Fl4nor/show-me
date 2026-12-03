# Show Me

Turn research, code changes, and verification results into readable HTML reports.

## Install

The released Go binary runs on its own.

Linux, macOS, or Git Bash

```sh
curl -fsSL https://raw.githubusercontent.com/Fl4nor/show-me/main/install.sh | sh
```

Windows PowerShell

```powershell
irm https://raw.githubusercontent.com/Fl4nor/show-me/main/install.ps1 | iex
```

Run `showme update` to upgrade. On Linux or macOS, add `~/.local/bin` to your PATH if your shell can’t find `showme`.

## Use

From the repo root, render an example and browse your reports.

```sh
showme render examples/session-review/report.yaml --open
showme browse
```

Reports are saved in `.showme/reports/`. Add `--portable` to generate a shareable HTML file. See [more examples](examples) or run `showme --help`.

Install the [agent skill](skills/show-me/SKILL.md) with `showme skill install codex`. Run `showme help skill` for other agents and project-local installs.

[MIT License](LICENSE) · [Changelog](CHANGELOG.md)
