# Show Me

Low-cognitive-load offline HTML review reports for AI agent sessions—verification proof, before/after media, Mermaid diagrams, and a changed-file tree.

![Show Me example report](examples/session-review/demo.gif)

Try the [session review example](examples/session-review/report.yaml):

```sh
showme render examples/session-review/report.yaml --open
```

## Setup

```sh
curl -fsSL https://raw.githubusercontent.com/Fl4nor/show-me/main/install.sh | sh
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

## Release

Push a version tag to build and publish Linux/macOS binaries and checksums via [GitHub Actions](.github/workflows/release.yml):

```sh
git tag v0.1.0
git push origin main --tags
```

## Sponsor

If this saves you review time, you can sponsor development on [GitHub Sponsors](https://github.com/sponsors/Fl4nor).

[MIT License](LICENSE)
