#!/bin/sh
# Records the old Residency's answers: golden/run.sh <clean-meridian> <JSON-java checkout>
set -e
OLD=$1; ORGJSON=$2; HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d); C=$OLD/apps/core/android/core/src/main/java/com/meridian/core
javac -nowarn -encoding UTF-8 -d "$T" $(find "$ORGJSON/src/main/java/org/json" -name '*.java') "$C/work/Residency.java" "$C/work/ModelGate.java" "$C/work/ModelRoles.java" "$C/work/WorkUrls.java" "$C/data/PortRules.java" "$C/data/Ports.java" "$HERE/Golden.java"
mkdir -p "$HERE/../src/test/resources"
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -cp "$T" com.meridian.core.work.Golden > "$T/out.json"
gzip -9n < "$T/out.json" > "$HERE/../src/test/resources/golden-residency.json.gz"
rm -rf "$T"; echo "golden-residency.json.gz written"
