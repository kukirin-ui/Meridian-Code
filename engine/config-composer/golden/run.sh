#!/bin/sh
# Records the old settings composer's answers: golden/run.sh <clean-meridian>
set -e
HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp); mkdir -p "$HERE/../src/test/resources"
node "$HERE/golden.js" "$1" > "$T"
gzip -9n < "$T" > "$HERE/../src/test/resources/golden-composer.json.gz"; rm -f "$T"; echo "golden-composer.json.gz written"
