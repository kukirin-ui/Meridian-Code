#!/bin/sh
# Termux: signs one Meridian app from its GitHub Actions artifact with the family key and puts it in Download.
#   sh tools/sign-app.sh <app>           downloads the newest build's artifact with the GitHub CLI
#   sh tools/sign-app.sh <app> RUN       that build's artifact
#   sh tools/sign-app.sh <app> FILE.apk  an unsigned APK already on the phone
# <app> is the station id under front/ (chat, core, gaming, parallel, nullcloud).
# Key: ~/meridian-keys/meridian-family.p12, or MF_KEY=…  Password: asked, or MF_KEY_PASS=…  (stays on the phone)
# Once: pkg install gh python python-cryptography, gh auth login, python3 tools/new-family-key.py (creates the key)
set -eu
APP="${1:?app (chat, core, gaming, parallel, nullcloud)}"
shift
ROOT=$(cd "$(dirname "$0")/.." && pwd)
KEY="${MF_KEY:-$HOME/meridian-keys/meridian-family.p12}"
VFILE="$ROOT/front/$APP/conf/version.properties"
[ -f "$VFILE" ] || { echo "no $VFILE" >&2; exit 1; }
VCODE=$(sed -n 's/^versionCode=//p' "$VFILE")
VNAME=$(sed -n 's/^versionName=//p' "$VFILE")
DEST="${MF_DEST:-$HOME/storage/downloads}"
ART="meridian-$APP"
[ -f "$KEY" ] || { echo "Key not found: $KEY" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"; stty echo 2>/dev/null || true' EXIT; trap 'exit 130' INT TERM
case "${1:-}" in
  *.apk) IN="$1" ;;
  *) (cd "$ROOT" && gh run download ${1:+"$1"} --name "$ART" --dir "$TMP") || { echo "gh could not download $ART (is the build finished?)" >&2; exit 1; }
     IN=$(find "$TMP" -name "*-unsigned.apk" | head -n 1) ;;
esac
[ -f "$IN" ] || { echo "No unsigned $APP APK found" >&2; exit 1; }
if [ -z "${MF_KEY_PASS:-}" ]; then printf "Key password: "; stty -echo 2>/dev/null || true; IFS= read -r MF_KEY_PASS; stty echo 2>/dev/null || true; echo; fi
mkdir -p "$DEST"
KS_PASS="$MF_KEY_PASS" python3 "$ROOT/tools/apksign.py" "$IN" - "$TMP/$ART-$VNAME.apk" "$VCODE" "$VNAME" "$KEY"
mv "$TMP/$ART-$VNAME.apk" "$DEST/$ART-$VNAME.apk"
echo "Signed: $DEST/$ART-$VNAME.apk (versionCode $VCODE). Install it over the old ${APP}."
