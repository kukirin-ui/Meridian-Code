#!/bin/sh
# Records the old start-script settings code's answers: golden/run.sh <clean-meridian>
set -e
HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp); mkdir -p "$HERE/../src/test/resources"
node "$HERE/golden.js" "$1" > "$T"
gzip -9n < "$T" > "$HERE/../src/test/resources/golden-flags.json.gz"; rm -f "$T"; echo "golden-flags.json.gz written"
