#!/bin/sh
# Records the old start script's answers: golden/run.sh <clean-meridian>
set -e
HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp); mkdir -p "$HERE/../src/test/resources"
node "$HERE/golden.js" "$1" > "$T"
gzip -9n < "$T" > "$HERE/../src/test/resources/golden-starter.json.gz"; rm -f "$T"; echo "golden-starter.json.gz written"
