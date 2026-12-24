#!/bin/sh
# tools/site-languages.sh VERSION: which lines of this version's What's new the website cannot show in its other languages yet.
# The site's translations are in its js/i18n.js and its own tools/i18n-check.py finds what is missing; here the page is made
# as the release will make it (docs/highlights/VERSION.md through tools/whatsnew.py) and given to that check.
# It only tells: nothing is written or sent, a line without a translation is shown in English, and it never stops a release.
# tools/release-all.sh runs it before its one question.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
VERSION=${1:?usage: sh tools/site-languages.sh VERSION}
SITE_REPO=${MF_SITE_REPO:-kukirin-ui/meridian-site}
SITE_BRANCH=${MF_SITE_BRANCH:-main}
NOTES="$ROOT/docs/highlights/$VERSION.md"
[ -s "$NOTES" ] || { echo "Website languages: not checked, docs/highlights/$VERSION.md is missing."; exit 0; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/js" "$TMP/tools"
for f in whatsnew.html js/i18n.js tools/i18n-check.py; do
  gh api -H "Accept: application/vnd.github.raw+json" "repos/$SITE_REPO/contents/$f?ref=$SITE_BRANCH" > "$TMP/$f" 2>/dev/null \
    || { echo "Website languages: not checked, $f could not be read from $SITE_REPO."; exit 0; }
done
python3 - "$NOTES" "$VERSION" "$TMP/rels.json" <<'PY'
import json, sys
notes, version, out = sys.argv[1:]
lines = [l[2:].strip() for l in open(notes, encoding="utf-8") if l.startswith("- ")]
json.dump([{"tag": "v" + version, "version": version, "date": "", "body": "", "highlights": lines}], open(out, "w", encoding="utf-8"))
PY
python3 "$ROOT/tools/whatsnew.py" "$TMP/whatsnew.html" "$TMP/rels.json" > /dev/null \
  || { echo "Website languages: not checked, the What's new page could not be made."; exit 0; }
n=0; OUT=$(python3 "$TMP/tools/i18n-check.py" "$TMP/whatsnew.html" 2>&1) || n=$?
case $n in
  0) echo "Website languages: $VERSION's What's new is translated." ;;
  1) printf '%s\n' "$OUT" | sed 's/^whatsnew\.html: /  /'
     echo "Website languages: the lines above will be shown in English. Add them to js/i18n.js in $SITE_REPO, before or after the release." ;;
  *) echo "Website languages: not checked, the site's i18n-check.py failed."; printf '%s\n' "$OUT" | tail -3 ;;
esac
