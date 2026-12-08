#!/bin/sh
# Records the old self-check's answers: golden/run.sh <clean-meridian> <JSON-java checkout>
set -e
OLD=$1; ORGJSON=$2; HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d)
M=$OLD/apps/core/android/core/src/main/java/com/meridian/core/mind
python3 "$HERE/make_old.py" "$OLD" "$T/OldMaint.java"
javac -nowarn -encoding UTF-8 -d "$T/c" $(find "$ORGJSON/src/main/java/org/json" -name '*.java') "$M/MaintRules.java" "$M/Recovery.java" "$M/Roster.java" "$T/OldMaint.java" "$HERE/Golden.java"
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -cp "$T/c" com.meridian.core.mind.Golden > "$T/out.json"
gzip -9n < "$T/out.json" > "$HERE/../src/test/resources/golden-health.json.gz"
rm -rf "$T"; echo "golden-health.json.gz written"
