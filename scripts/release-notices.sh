#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

yaml=$(go list -m -f '{{.Dir}}' go.yaml.in/yaml/v3)
for path in LICENSE internal/quickjs/quickjs/LICENSE \
  node_modules/{beautiful-mermaid/LICENSE,elkjs/LICENSE.md,entities/LICENSE} \
  packages/renderer/vendor/*LICENSE* "$yaml/LICENSE" "$yaml/NOTICE"; do
  printf '\n---- %s ----\n\n' "${path//"$yaml"/go.yaml.in\/yaml\/v3}"
  cat "$path"
done
