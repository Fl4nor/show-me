#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

os=$(go env GOOS)
bin=showme
if [[ $os == windows ]]; then bin+=.exe; fi
output=${1:-dist/$bin}
flags=(-s -w)
if [[ -n ${SHOWME_BUILD_VERSION:-} ]]; then
  flags+=("-X main.version=$SHOWME_BUILD_VERSION")
fi
if [[ $os == linux ]]; then
  flags+=(-linkmode=external -extldflags=-static)
fi
CGO_ENABLED=1 go build -trimpath -tags netgo,osusergo -ldflags="${flags[*]}" -o "$output" .
