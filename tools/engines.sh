#!/bin/sh
# The ready-built model engines (llama-server) that Core's setup downloads: update/setup/conf/engines.json names each package with
# its address, checksum and size; tools/build/engine/build-engine.sh makes them.
#   sh tools/engines.sh check      each one is on GitHub, or lies in this phone's Download folder and is the right file
#   sh tools/engines.sh publish    uploads those that are not on GitHub yet (release "engines"), then reads each back
# tools/release-all.sh runs both. Up to 4.1.6 the packages were never uploaded, so no phone had an engine from setup.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CONF="$ROOT/update/setup/conf/engines.json"
MODE=${1:-check}
fail() { echo "ERROR: $*" >&2; exit 1; }
case "$MODE" in check|publish) ;; *) fail "check or publish" ;; esac
LIST=$(python3 - "$CONF" <<'PY'
import json, re, sys
seen = set()
for port, e in json.load(open(sys.argv[1])).items():
    if not isinstance(e, dict): continue
    if not re.fullmatch(r"[0-9a-f]{64}", e.get("sha256", "")) or not e.get("bytes"): sys.exit("port %s has no finished engine package in engines.json" % port)
    m = re.fullmatch(r"https://github\.com/([^/]+/[^/]+)/releases/download/([^/]+)/([^/]+)", e["url"])
    if not m: sys.exit("port %s: not a release address: %s" % (port, e["url"]))
    row = (m[1], m[2], m[3], e["sha256"], str(e["bytes"]))
    if row not in seen: seen.add(row); print(*row)
PY
) || fail "engines.json is not finished."
# the file on GitHub: "digest size", empty when it is not there
online() { gh api "repos/$1/releases/tags/$2" --jq ".assets[] | select(.name == \"$3\") | \"\(.digest // \"\") \(.size)\"" 2>/dev/null | head -n 1 || true; }
here() {
  for d in "${MF_ENGINES:-}" "$HOME/storage/downloads" "$HOME/storage/shared/Download" /sdcard/Download; do
    [ -n "$d" ] && [ -f "$d/$1" ] && [ "$(sha256sum "$d/$1" | cut -c1-64)" = "$2" ] && { echo "$d/$1"; return 0; }
  done
  return 1
}
echo "$LIST" | while read -r repo tag name sha bytes; do
  got=$(online "$repo" "$tag" "$name")
  if [ "$got" = "sha256:$sha $bytes" ]; then echo "$name: on GitHub"; continue; fi
  file=$(here "$name" "$sha") || fail "$name is not on GitHub, and the right file is not in Download. Download it from the chat first."
  if [ "$MODE" = check ]; then echo "$name: in Download, goes to GitHub with this release"; continue; fi
  gh release view "$tag" --repo "$repo" >/dev/null 2>&1 || gh release create "$tag" --repo "$repo" --latest=false --title "Model engines" \
    --notes "llama.cpp's server, built for Android arm64. Meridian Core's setup downloads these and checks each by its SHA-256." >/dev/null
  # Download can be written by other apps: a copy of our own is checked again, and that one goes up
  own=$(mktemp -d) && cp "$file" "$own/$name" && [ "$(sha256sum "$own/$name" | cut -c1-64)" = "$sha" ] || fail "$name changed in Download while it was read."
  file="$own/$name"; n=0
  until gh release upload "$tag" "$file" --repo "$repo" --clobber; do n=$((n+1)); [ "$n" -lt 4 ] || fail "$name could not be uploaded."; sleep 5; done
  [ "$(online "$repo" "$tag" "$name")" = "sha256:$sha $bytes" ] || fail "$name on GitHub is not the file that was built."
  rm -f "$file"; rmdir "$own"
  echo "$name: uploaded and checked"
done
