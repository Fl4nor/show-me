# Show Me

Turn AI agent work into a single, scannable offline HTML review report with verification proof, before/after media, Mermaid diagrams, and a changed-file tree.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/Fl4nor/show-me/main/install.sh | sh
```

Install the agent skill:

```sh
mkdir -p "$HOME/.agents/skills"
cp -R skills/show-me "$HOME/.agents/skills/"
```

From source (requires [Bun](https://bun.sh) 1.4+):

```sh
bun install --frozen-lockfile
bun run build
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

- `showme render` defaults to the canonical `session` layout (verdict strip, checks, metrics, media, diagrams, changed-file tree). Set `template: custom` to keep custom section order.
- Use `showme help <section-type>` or `showme schema` for manifest fields.
- Reports write to `.showme/reports/` and update `.showme/index.html`.

## Development

```sh
bun run check
bun test
bun run build
```

[MIT License](LICENSE)
