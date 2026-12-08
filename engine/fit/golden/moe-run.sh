#!/bin/sh
# Records the old MoE fit's answers: golden/moe-run.sh <clean-meridian>
set -e
HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp); mkdir -p "$HERE/../src/test/resources"
node "$HERE/moe-golden.js" "$1" > "$T"
gzip -9n < "$T" > "$HERE/../src/test/resources/golden-moe-fit.json.gz"; rm -f "$T"; echo "golden-moe-fit.json.gz written"
