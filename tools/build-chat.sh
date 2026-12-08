#!/bin/sh
# Builds Meridian Chat (unsigned) from Meridian-Code: the page (tools/assemble_chat.py), the Java of front/chat and every
# station it needs (tools/chat_sources.py), the manifest and resources in front/chat/src/android.
#   sh tools/build-chat.sh [out-dir]
# Needs java/javac 17+, zip, and ANDROID_JAR (platforms/android-35/android.jar), D8 and AAPT2 (build-tools).
# Signing is separate: with the family key on the owner's phone, or a throwaway key in CI for testing.
set -e
cd "$(dirname "$0")/.."
OUT="${1:-out}"
: "${ANDROID_JAR:?set ANDROID_JAR}"; : "${D8:?set D8}"; : "${AAPT2:?set AAPT2}"
VCODE=$(sed -n 's/^versionCode=//p' front/chat/conf/version.properties); VNAME=$(sed -n 's/^versionName=//p' front/chat/conf/version.properties)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
mkdir -p "$OUT" "$W/apk/assets" "$W/cls" "$W/dex"
python3 tools/assemble_chat.py "$W/apk/assets/www"
python3 tools/chat_sources.py > "$W/sources.txt"
javac -encoding UTF-8 --release 11 -nowarn -Xlint:-options -cp "$ANDROID_JAR" -d "$W/cls" @"$W/sources.txt"
"$D8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$W/dex" $(find "$W/cls" -name '*.class')
"$AAPT2" compile --dir front/chat/src/android/res -o "$W/res.zip"
"$AAPT2" link -I "$ANDROID_JAR" --manifest front/chat/src/android/AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 35 \
  --version-code "$VCODE" --version-name "$VNAME" -o "$W/base.apk" "$W/res.zip"
(cd "$W/apk" && zip -q -r "$W/base.apk" assets)
(cd "$W/dex" && zip -q "$W/base.apk" classes*.dex)
cp "$W/base.apk" "$OUT/meridian-chat-$VNAME-unsigned.apk"
echo "built $OUT/meridian-chat-$VNAME-unsigned.apk ($(wc -l < "$W/sources.txt") Java files, versionCode $VCODE)"
