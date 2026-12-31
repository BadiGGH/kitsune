#!/usr/bin/env bash
# Build the Burp extension jar with the JDK only (no Gradle/Maven needed).
# Version comes from the VERSION file at the repository root.
set -euo pipefail
cd "$(dirname "$0")"

ROOT="$(cd .. && pwd)"
DIST="$ROOT/dist"
BUILD="$PWD/build"
API_VERSION="${MONTOYA_VERSION:-2025.12}"
API_SHA256="${MONTOYA_SHA256:-23aa3277fa262e166a2e9961e8f086f6e487de85d5ec755219deb8520853f0ed}"
API_JAR="${MONTOYA_JAR:-lib/montoya-api-${API_VERSION}.jar}"

if [[ ! -f "$ROOT/VERSION" ]]; then
  echo "ERROR: missing $ROOT/VERSION" >&2
  exit 1
fi
VERSION="$(tr -d '[:space:]' < "$ROOT/VERSION")"
if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "ERROR: invalid version in VERSION: '$VERSION' (expected x.y.z)" >&2
  exit 1
fi

if [[ ! -f "$API_JAR" ]]; then
  mkdir -p "$(dirname "$API_JAR")"
  echo "Downloading Montoya API ${API_VERSION}..."
  curl -fsSL -o "$API_JAR" \
    "https://repo1.maven.org/maven2/net/portswigger/burp/extensions/montoya-api/${API_VERSION}/montoya-api-${API_VERSION}.jar"
fi

# Verify the API jar before compiling against it (set MONTOYA_VERSION, MONTOYA_JAR
# and MONTOYA_SHA256 together when switching versions).
ACTUAL_SHA256="$(sha256sum "$API_JAR" | awk '{print $1}')"
if [[ "$ACTUAL_SHA256" != "$API_SHA256" ]]; then
  echo "ERROR: checksum mismatch for $API_JAR" >&2
  echo "  expected: $API_SHA256" >&2
  echo "  actual:   $ACTUAL_SHA256" >&2
  exit 1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD/classes" "$BUILD/test-classes" "$DIST"

JAR="$DIST/kitsune-burp-${VERSION}.jar"
EXTRA_MANIFEST="$BUILD/version.mf"
printf 'Implementation-Version: %s\n' "$VERSION" > "$EXTRA_MANIFEST"

# shellcheck disable=SC2046
javac --release 17 -Xlint:all -cp "$API_JAR" -d "$BUILD/classes" $(find src -name '*.java')
jar --create --file "$JAR" --main-class kitsune.KitsuneBurp --manifest "$EXTRA_MANIFEST" -C "$BUILD/classes" .

# shellcheck disable=SC2046
javac --release 17 -cp "$API_JAR:$BUILD/classes" -d "$BUILD/test-classes" $(find test -name '*.java')
java -cp "$API_JAR:$BUILD/classes:$BUILD/test-classes" kitsune.ColorMapperTest
java -cp "$API_JAR:$BUILD/classes:$BUILD/test-classes" kitsune.KitsuneBurpTest

echo "Built:"
echo "  $JAR"
