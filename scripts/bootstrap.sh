#!/usr/bin/env sh
# Linux/macOS bootstrap. Usage: ./scripts/bootstrap.sh
set -eu
cd "$(dirname "$0")/.."
command -v corepack >/dev/null 2>&1 && corepack enable || true
node scripts/bootstrap.mjs "$@"
