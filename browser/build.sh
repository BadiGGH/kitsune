#!/usr/bin/env bash
# Package the browser extension for Chrome and Firefox.
# Version comes from the VERSION file at the repository root.
set -euo pipefail
cd "$(dirname "$0")"

ROOT="$(cd .. && pwd)"
DIST="$ROOT/dist"
BUILD="$PWD/build"

if [[ ! -f "$ROOT/VERSION" ]]; then
  echo "ERROR: missing $ROOT/VERSION" >&2
  exit 1
fi
VERSION="$(tr -d '[:space:]' < "$ROOT/VERSION")"
if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "ERROR: invalid version in VERSION: '$VERSION' (expected x.y.z)" >&2
  exit 1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD/chrome" "$BUILD/firefox" "$DIST"

stage() {
  local target="$1"
  local manifest="$2"
  local background="$3"

  cp "$manifest" "$target/manifest.json"
  python3 - "$target/manifest.json" "$VERSION" <<'PY'
import json
import sys

path, version = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8") as fh:
    data = json.load(fh)
data["version"] = version
with open(path, "w", encoding="utf-8") as fh:
    json.dump(data, fh, indent=2)
    fh.write("\n")
PY
  cp -r common popup icons "$target/"
  mkdir -p "$target/$background"
  cp "$background/background.js" "$target/$background/background.js"
}

stage "$BUILD/chrome" manifest.chrome.json chrome
stage "$BUILD/firefox" manifest.firefox.json firefox

# Chrome release zip contains a top-level folder so unzipping gives a folder
# ready to select with "Load unpacked".
CHROME_PACKAGE="kitsune-chrome-$VERSION"
rm -rf "$BUILD/$CHROME_PACKAGE"
cp -r "$BUILD/chrome" "$BUILD/$CHROME_PACKAGE"
( cd "$BUILD" && zip -qr "$DIST/kitsune-chrome-$VERSION.zip" "$CHROME_PACKAGE" )

# Firefox XPI keeps manifest.json at the archive root.
( cd "$BUILD/firefox" && zip -qr "$DIST/kitsune-firefox-$VERSION.xpi" . )

echo "Built:"
echo "  $DIST/kitsune-chrome-$VERSION.zip"
echo "  $DIST/kitsune-firefox-$VERSION.xpi"
