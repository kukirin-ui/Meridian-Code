#!/bin/sh
# Termux: signs Meridian Chat from the GitHub Actions "meridian-chat" artifact with the family key and puts it in Download.
#   sh tools/sign-chat.sh              downloads the newest build's artifact with the GitHub CLI
#   sh tools/sign-chat.sh RUN          that build's artifact
#   sh tools/sign-chat.sh FILE.apk     an unsigned APK already on the phone
# Key: ~/meridian-keys/meridian-family.p12, or MF_KEY=…  Password: asked, or MF_KEY_PASS=…  (stays on the phone)
# Once: pkg install gh python python-cryptography, gh auth login, python3 tools/new-family-key.py (creates the key)
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
KEY="${MF_KEY:-$HOME/meridian-keys/meridian-family.p12}"
VCODE=$(sed -n 's/^versionCode=//p' "$ROOT/front/chat/conf/version.properties")
VNAME=$(sed -n 's/^versionName=//p' "$ROOT/front/chat/conf/version.properties")
DEST="${MF_DEST:-$HOME/storage/downloads}"
[ -f "$KEY" ] || { echo "Key not found: $KEY" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
case "${1:-}" in
  *.apk) IN="$1" ;;
  *) (cd "$ROOT" && gh run download ${1:+"$1"} --name meridian-chat --dir "$TMP") || { echo "gh could not download meridian-chat (is the build finished?)" >&2; exit 1; }
     IN=$(find "$TMP" -name "*-unsigned.apk" | head -n 1) ;;
esac
[ -f "$IN" ] || { echo "No unsigned Chat APK found" >&2; exit 1; }
if [ -z "${MF_KEY_PASS:-}" ]; then printf "Key password: "; stty -echo 2>/dev/null || true; read -r MF_KEY_PASS; stty echo 2>/dev/null || true; echo; fi
mkdir -p "$DEST"
KS_PASS="$MF_KEY_PASS" python3 "$ROOT/tools/apksign.py" "$IN" - "$TMP/meridian-chat-$VNAME.apk" "$VCODE" "$VNAME" "$KEY"
mv "$TMP/meridian-chat-$VNAME.apk" "$DEST/meridian-chat-$VNAME.apk"
echo "Signed: $DEST/meridian-chat-$VNAME.apk (versionCode $VCODE). Install it over the old Chat."
