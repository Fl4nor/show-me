#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

output=${1:-dist/showme}
version=${SHOWME_BUILD_VERSION:-0.3.0-rc.1}
flags=(-s -w "-X main.version=$version")
if [[ ${GOOS:-$(go env GOOS)} == linux ]]; then
  flags+=(-linkmode=external -extldflags=-static)
fi
CGO_ENABLED=1 go build -trimpath -tags netgo,osusergo -ldflags="${flags[*]}" -o "$output" .
