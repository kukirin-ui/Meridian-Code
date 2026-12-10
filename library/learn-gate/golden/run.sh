#!/bin/sh
# Records the old CoreLearnGate's answers: golden/run.sh <clean-meridian> <JSON-java checkout>
set -e
OLD=$1; ORGJSON=$2; HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d)
javac -nowarn -encoding UTF-8 -d "$T" $(find "$ORGJSON/src/main/java/org/json" -name '*.java') $(find "$HERE/stubs" -name '*.java') \
  "$OLD/apps/core/android/core/src/main/java/com/meridian/core/mind/CoreLearnGate.java" "$HERE/Golden.java"
mkdir -p "$HERE/../src/test/resources"
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -cp "$T" com.meridian.core.mind.Golden > "$T/out.json"
gzip -9n < "$T/out.json" > "$HERE/../src/test/resources/golden-learn-gate.json.gz"
rm -rf "$T"; echo "golden-learn-gate.json.gz written"
