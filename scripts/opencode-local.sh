#!/usr/bin/env bash
# Run OpenCode with this project's local session database.
# Sessions are stored in .opencode/opencode.db and ignored by git.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$ROOT/.opencode"
export OPENCODE_DB="$ROOT/.opencode/opencode.db"
cd "$ROOT"
exec opencode --standalone "$@"
