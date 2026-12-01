#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../internal/quickjs"

temp=$(mktemp -d)
trap 'rm -r "$temp"' EXIT
read -r -a compiler <<< "${CC:-cc}"
"${compiler[@]}" -D_GNU_SOURCE -Iquickjs build/precompile.c \
  quickjs.c cutils.c dtoa.c libregexp.c libunicode.c -lm -o "$temp/precompile.exe"

for kind in mermaid diff; do
  bun build --target=browser --format=iife --minify "$kind.ts" --outfile "$temp/$kind.js"
  (cd "$temp" && ./precompile.exe "$kind.js" "$kind.qbc")
  mv "$temp/$kind.qbc" "$kind.qbc"
done
