#!/usr/bin/env bash
# Runs every step of .github/workflows/ci.yml, with the same commands, so a
# push that would fail CI fails here first. The pre-push hook in .githooks/
# calls it. Change both files together.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n== %s\n' "$*"; "$@"; }

step pnpm install --frozen-lockfile
step pnpm typecheck
step pnpm test
step pnpm build
(cd apps/desktop/src-tauri && step cargo check --locked)

printf '\nAll CI steps passed.\n'
