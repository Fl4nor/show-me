#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for path in LICENSE internal/quickjs/quickjs/LICENSE \
  node_modules/{beautiful-mermaid/LICENSE,elkjs/LICENSE.md,entities/LICENSE} \
  internal/web/vendor/*LICENSE* skills/show-me/references/reading/fonts/*LICENSE*; do
  printf '\n---- %s ----\n' "$path"
  cat "$path"
done

shopt -s nullglob
go list -deps -f '{{with .Module}}{{if not .Main}}{{.Path}} {{.Dir}}{{end}}{{end}}' . |
  sort -u | while read -r module directory; do
    [[ -n $directory ]] || continue
    for path in "$directory"/{LICENSE,NOTICE,COPYING}*; do
      printf '\n---- %s/%s ----\n' "$module" "${path##*/}"
      cat "$path"
    done
  done
