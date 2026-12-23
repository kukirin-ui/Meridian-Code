#!/bin/sh
# Termux: download the five unsigned 4.0.2 APKs and sign them with the family key.
#   sh tools/sign-five.sh
# Asks for the key password once, after the zip is unpacked. Does not publish and does not touch the website.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
HOME_DIR=${HOME:-/data/data/com.termux/files/home}
ZIP="$HOME_DIR/meridian-apks-4.0.2_v2.zip"
OUT="$HOME_DIR/mapk"
URL="https://github.com/kukirin-ui/Meridian-Code/releases/download/five-189/meridian-apks-4.0.2_v2.zip"
KEY=${MF_KEY:-$HOME_DIR/meridian-keys/meridian-family.p12}

cd "$ROOT"
code=$(sed -n 's/^versionCode=//p' front/core/conf/version.properties)
[ "$code" = 189 ] || { echo "This checkout is not the 4.0.2 build (core versionCode is ${code:-missing}, need 189). From the repo: git pull --ff-only" >&2; exit 1; }
[ -f "$KEY" ] || { echo "Family key is not at $KEY" >&2; exit 1; }

echo "Downloading the five apps"
curl -fL --retry 3 -o "$ZIP.part" "$URL"
mv "$ZIP.part" "$ZIP"
bytes=$(wc -c < "$ZIP")
[ "$bytes" -gt 100000000 ] || { echo "Download is only $bytes bytes. It is not the zip." >&2; exit 1; }

rm -rf "$OUT"
mkdir -p "$OUT"
python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$ZIP" "$OUT"
for app in core chat gaming parallel nullcloud; do
  [ -s "$OUT/meridian-$app-4.0.2-unsigned.apk" ] || { echo "Missing $app in the zip" >&2; exit 1; }
done
echo "Unpacked five apps."

if [ -z "${MF_KEY_PASS:-}" ]; then
  printf 'Key password: '
  stty -echo 2>/dev/null || true
  IFS= read -r MF_KEY_PASS
  stty echo 2>/dev/null || true
  echo
fi
export MF_KEY_PASS
export MF_DEST="$HOME_DIR"

for app in core chat gaming parallel nullcloud; do
  sh "$ROOT/tools/sign-app.sh" "$app" "$OUT/meridian-$app-4.0.2-unsigned.apk"
done
echo "Signed five apps are in $HOME_DIR"
