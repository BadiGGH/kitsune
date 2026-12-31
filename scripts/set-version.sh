#!/usr/bin/env bash
# Set the Kitsune version everywhere it is stored in source.
# Usage: ./scripts/set-version.sh 1.0.0
set -euo pipefail
cd "$(dirname "$0")/.."

new_version="${1:-}"
if [[ ! "$new_version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo "Usage: $0 <major.minor.patch>   (for example: $0 1.0.0)" >&2
  exit 1
fi

printf '%s\n' "$new_version" > VERSION

python3 - "$new_version" <<'PY'
import json
import sys

version = sys.argv[1]
for path in ("browser/manifest.chrome.json", "browser/manifest.firefox.json"):
    with open(path, encoding="utf-8") as fh:
        manifest = json.load(fh)
    manifest["version"] = version
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")
PY

echo "Version set to ${new_version}"
echo "Tag it for a release: git tag v${new_version} && git push origin v${new_version}"
