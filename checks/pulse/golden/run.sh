#!/bin/sh
# Records the old Beat.java's answers: golden/run.sh <clean-meridian> <JSON-java checkout>
set -e
OLD=$1; ORGJSON=$2; HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d)
javac -nowarn -d "$T" $(find "$ORGJSON/src/main/java/org/json" -name '*.java') $(find "$HERE/stubs" -name '*.java') \
  "$OLD/apps/core/android/core/src/main/java/com/meridian/core/mind/Beat.java" "$HERE/Golden.java"
java -cp "$T" com.meridian.core.mind.Golden | gzip -9n > "$HERE/../src/test/resources/golden-pulse.json.gz"
rm -rf "$T"; echo "golden-pulse.json.gz written"
