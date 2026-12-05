<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img alt="Show Me" src="assets/logo-light.svg" width="260">
  </picture>
  <p>Review what changed and read what your agent found in offline HTML reports.</p>
  <p>
    <a href="https://go.dev/"><img alt="Built with Go" src="https://img.shields.io/badge/Go-00ADD8?logo=go&amp;logoColor=white"></a>
    <a href="https://github.com/Flanor-Studio/show-me/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/Flanor-Studio/show-me?logo=github"></a>
    <a href="https://github.com/Flanor-Studio/show-me/actions/workflows/ci.yml"><img alt="CI build status" src="https://github.com/Flanor-Studio/show-me/actions/workflows/ci.yml/badge.svg"></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
    <a href="#agent-skill"><img alt="OpenCode skill available" src="https://img.shields.io/badge/OpenCode-skill-000000?logo=opencode&amp;labelColor=000000&amp;logoColor=white"></a>
    <a href="#agent-skill"><img alt="Claude skill available" src="https://img.shields.io/badge/Claude-skill-D97757?logo=claude&amp;labelColor=9B482E&amp;logoColor=white"></a>
    <a href="#agent-skill"><img alt="Codex skill available" src="assets/codex-skill.svg"></a>
  </p>
</div>

![Show Me demo. Drag a divider across the before and after screenshots, read a research article with sources and a chart, then expand a changed file and switch its diff from split to unified.](assets/demo.gif)

- **Before and after.** Compare screenshots side by side, swipe across the same area, or use Visual difference to spot changed pixels.
- **Research articles.** Read findings alongside citations, charts, and tables in a report with a contents rail.
- **File diffs.** Browse changed files and switch between split and unified patches. Combine diffs, screenshots, and verification results in a session review.

## Install

The standalone Go binary is available for Linux, macOS, and Windows.

**Linux, macOS, or Git Bash**

```sh
curl -fsSL https://raw.githubusercontent.com/Flanor-Studio/show-me/main/install.sh | sh
```

**Windows PowerShell**

```powershell
irm https://raw.githubusercontent.com/Flanor-Studio/show-me/main/install.ps1 | iex
```

Run `showme update` to upgrade. On Linux or macOS, add `~/.local/bin` to your PATH if your shell can’t find `showme`.

### Agent skill

Give your agent the repository link and ask it to install Show Me and its skill:

```text
Install Show Me and its skill for this agent from https://github.com/Flanor-Studio/show-me
```

You can also install the bundled skill yourself after installing the binary. The skill generates session reviews and research reports with the included HTML reading theme. [Read the skill](skills/show-me/SKILL.md).

```sh
showme skill install opencode
# For Claude
showme skill install claude
# For Codex
showme skill install codex
```

Run `showme help skill` for other supported agents and project-local installs.


## Try it

Ask your agent to use the installed skill:

```text
Use the show-me skill to review this session.
```

The agent generates an HTML report of the session. Reports are saved in `.showme/reports/`; run `showme browse` to reopen them.

[Changelog](CHANGELOG.md) · [MIT License](LICENSE)
