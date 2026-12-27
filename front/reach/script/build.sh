#!/bin/sh
# Debug APKs for Meridian Reach and fake-core. Linux, or Termux once the family kit is installed.
#   sh front/reach/script/build.sh [out-dir]
# Uses ANDROID_JAR, D8, AAPT2 and APKSIGNER when they are set. Otherwise the family kit, then ANDROID_HOME.
# The debug key is created in the output directory. It is not the family key and it is not committed.
set -eu
REACH=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
ROOT=$(CDPATH= cd -- "$REACH/../.." && pwd)
OUT=${1:-"$ROOT/out/reach"}
if [ -z "${ANDROID_JAR:-}" ] && [ -n "${PREFIX:-}" ] && [ -f "$HOME/meridian-kit/env.sh" ]; then
  # shellcheck disable=SC1091
  . "$HOME/meridian-kit/env.sh"
fi
if [ -z "${ANDROID_JAR:-}" ] && [ -n "${ANDROID_HOME:-}" ]; then
  ANDROID_JAR=$(ls -d "$ANDROID_HOME"/platforms/android-35/android.jar 2>/dev/null || true)
  BT=$(ls -d "$ANDROID_HOME"/build-tools/35* 2>/dev/null | tail -1 || true)
  D8=${D8:-$BT/d8}; AAPT2=${AAPT2:-$BT/aapt2}; APKSIGNER=${APKSIGNER:-$BT/apksigner}; ZIPALIGN=${ZIPALIGN:-$BT/zipalign}
fi
: "${ANDROID_JAR:?set ANDROID_JAR (platforms/android-35/android.jar)}"
: "${D8:?set D8}"; : "${AAPT2:?set AAPT2}"; : "${APKSIGNER:?set APKSIGNER}"
ZIPALIGN=${ZIPALIGN:-$(dirname "$AAPT2")/zipalign}
VCODE=$(sed -n 's/^versionCode=//p' "$REACH/conf/version.properties")
VNAME=$(sed -n 's/^versionName=//p' "$REACH/conf/version.properties")
mkdir -p "$OUT"
W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT
JSON="$ROOT/kernel/json/src/main/java/meridian/kernel/json/Json.java"
find "$REACH/src/main/java" "$REACH/src/android/java" -name '*.java' > "$W/reach.txt"
echo "$JSON" >> "$W/reach.txt"
javac -encoding UTF-8 --release 11 -nowarn -cp "$ANDROID_JAR" -d "$W/reach-cls" @"$W/reach.txt"
jar cf "$W/reach.jar" -C "$W/reach-cls" .
mkdir -p "$W/reach-dex" "$W/fake-dex"
"$D8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$W/reach-dex" "$W/reach.jar"
find "$REACH/src/fakecore/java" "$REACH/src/main/java/meridian/reach/PortGate.java" "$REACH/src/main/java/meridian/reach/Name.java" -name '*.java' > "$W/fake.txt"
echo "$JSON" >> "$W/fake.txt"
javac -encoding UTF-8 --release 11 -nowarn -cp "$ANDROID_JAR" -d "$W/fake-cls" @"$W/fake.txt"
jar cf "$W/fake.jar" -C "$W/fake-cls" .
"$D8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$W/fake-dex" "$W/fake.jar"
pack() {
  app=$1; manifest=$2; res=$3; dex=$4; assets=$5
  "$AAPT2" compile --dir "$res" -o "$W/$app-res.zip"
  "$AAPT2" link -I "$ANDROID_JAR" --manifest "$manifest" --min-sdk-version 26 --target-sdk-version 35 \
    --version-code "$VCODE" --version-name "$VNAME" -o "$W/$app-base.apk" "$W/$app-res.zip"
  python3 - "$W/$app-base.apk" "$dex" "$assets" << 'PY'
import os, sys, zipfile
apk, dex, assets = sys.argv[1:]
with zipfile.ZipFile(apk, "a") as z:
    for name in sorted(os.listdir(dex)):
        if name.startswith("classes") and name.endswith(".dex"):
            z.write(os.path.join(dex, name), name)
    if assets and os.path.isdir(assets):
        for dirpath, _, files in os.walk(assets):
            for f in files:
                p = os.path.join(dirpath, f)
                z.write(p, "assets/www/" + os.path.relpath(p, assets).replace(os.sep, "/"))
PY
}
pack reach "$REACH/src/android/AndroidManifest.xml" "$REACH/src/android/res" "$W/reach-dex" "$REACH/web"
pack fakecore "$REACH/src/fakecore/AndroidManifest.xml" "$REACH/src/fakecore/res" "$W/fake-dex" ""
KEY="$OUT/debug.keystore"
if [ ! -f "$KEY" ]; then
  keytool -genkeypair -keystore "$KEY" -storepass android -keypass android -alias reach -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Meridian Reach Debug,O=Meridian,C=HR" >/dev/null
fi
sign() {
  "$ZIPALIGN" -f 4 "$W/$1-base.apk" "$W/$1-aligned.apk"
  "$APKSIGNER" sign --ks "$KEY" --ks-pass pass:android --key-pass pass:android --ks-key-alias reach --out "$OUT/$2" "$W/$1-aligned.apk"
  "$APKSIGNER" verify "$OUT/$2"
}
sign reach "meridian-reach-$VNAME-debug.apk"
sign fakecore "meridian-fakecore-$VNAME-debug.apk"
echo "built $OUT/meridian-reach-$VNAME-debug.apk"
echo "built $OUT/meridian-fakecore-$VNAME-debug.apk"
echo "debug key (not the family key): $KEY"
