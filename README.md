<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/pixel-eye-dark.png">
    <img alt="Show Me" src="assets/pixel-eye-light.png" width="260">
  </picture>
  <p>
    <a href="https://go.dev/"><img alt="Built with Go" src="https://img.shields.io/badge/Go-00ADD8?logo=go&amp;logoColor=white"></a>
    <a href="https://github.com/Flanor-Studio/show-me/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/Flanor-Studio/show-me?logo=github"></a>
    <a href="https://github.com/Flanor-Studio/show-me/actions/workflows/ci.yml"><img alt="CI build status" src="https://github.com/Flanor-Studio/show-me/actions/workflows/ci.yml/badge.svg"></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
    <a href="#install"><img alt="OpenCode skill available" src="https://img.shields.io/badge/OpenCode-skill-000000?logo=opencode&amp;labelColor=000000&amp;logoColor=white"></a>
    <a href="#install"><img alt="Claude skill available" src="https://img.shields.io/badge/Claude-skill-D97757?logo=claude&amp;labelColor=9B482E&amp;logoColor=white"></a>
    <a href="#install"><img alt="Codex skill available" src="assets/codex-skill.svg"></a>
  </p>
</div>

Show Me turns agent work into offline HTML reports for reviewing screenshots, file diffs, and research findings.

![Show Me demo showing screenshot comparisons, a research report, and file diffs](assets/demo.gif)

## Install

Linux, macOS, or Git Bash

```sh
curl -fsSL https://raw.githubusercontent.com/Flanor-Studio/show-me/main/install.sh | sh
```

Windows PowerShell

```powershell
irm https://raw.githubusercontent.com/Flanor-Studio/show-me/main/install.ps1 | iex
```

Ask your agent to “use the show-me skill to review this session.” Run `showme browse` to reopen saved reports or `showme update` to upgrade.

[Changelog](CHANGELOG.md) · [MIT License](LICENSE)
