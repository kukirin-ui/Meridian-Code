#!/bin/sh
# One unsigned APK build for every Meridian app. Chat, Core, and the others call this; there is not a copy per app.
#   sh tools/build/build-app.sh <app> [out-dir]
# <app> is the station id under front/ (chat, core, ...). The page is front/<app>/web/assets.json, the Java is that
# station and everything it needs (tools/build/chat_sources.py), the manifest is front/<app>/src/android.
# Needs java/javac 17+, python3, and ANDROID_JAR (platforms/android-35/android.jar), D8 and AAPT2 (build-tools).
# Native libraries (sherpa-onnx, libmeridian_lang.so, libmeridian_spake2.so) and Maven jars are fetched and checked
# against tools/build/natives.json. Core needs cmake, ninja and make, and ANDROID_NDK (CI) or, on the phone,
# MERIDIAN_TOOLCHAIN=termux (Termux's clang and cargo, tools/build/phone-kit.sh). On the phone, phone-build.sh passes
# the Translator library it built once as MERIDIAN_LANG_PREBUILT, so Bergamot/PCRE2 is not rebuilt. CI or a clean build
# can compile it when no prebuilt is supplied. libmeridian_spake2.so is built here. Only Core carries libmeridian_lang.so:
# Core runs the Translator; the other apps compile lang/translate's Java and report "no Translator engine" if asked.
# Signing is separate: the family key on the owner's phone, or a throwaway key in CI.
set -e
cd "$(dirname "$0")/../.."
APP="${1:?app (chat, core, ...)}"
OUT="${2:-out}"
: "${ANDROID_JAR:?set ANDROID_JAR}"; : "${D8:?set D8}"; : "${AAPT2:?set AAPT2}"
ST="front/$APP"
VFILE="$ST/conf/version.properties"
[ -f "$VFILE" ] || { echo "no $VFILE" >&2; exit 1; }
VCODE=$(sed -n 's/^versionCode=//p' "$VFILE")
VNAME=$(sed -n 's/^versionName=//p' "$VFILE")
if [ "$APP" = "core" ]; then
  [ "$VCODE" -gt 163 ] || { echo "front/core versionCode must be above 163 (the installed family); it is $VCODE" >&2; exit 1; }
fi
W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT
mkdir -p "$OUT" "$W/apk/assets" "$W/cls" "$W/dex"
python3 tools/build/assemble_chat.py "$W/apk/assets/www" --app "$APP"
# M5 What's new: this version's highlights (docs/highlights/<versionName>.md, the release's own file) go with the page as
# whatsnew.json; a version without the file has none (front/shell/web/meridian-whatsnew.js)
python3 tools/build/whatsnew_card.py "$VNAME" > "$W/apk/assets/www/whatsnew.json"
if [ "$APP" = "core" ]; then
  python3 tools/build/termux_bundle.py "$W/apk/assets/termux"
  python3 tools/build/topology_assets.py "$W/apk/assets/topology"
fi
python3 tools/build/chat_sources.py "$ST" > "$W/sources.txt"
python3 tools/build/android_deps.py "$ST" "$W/deps" "$APP"
# every component the manifest names is a class in this source list
python3 - "$ST/src/android/AndroidManifest.xml" "$W/sources.txt" << 'PY'
import re, sys
text = open(sys.argv[1], encoding="utf-8").read()
sources = open(sys.argv[2], encoding="utf-8").read().splitlines()
bad = []
for m in re.finditer(r"<(activity-alias|activity|service|receiver|provider)\b([^>]*?)>", text, re.S):
    kind = m.group(1)
    if kind == "activity-alias":
        n = re.search(r'android:targetActivity="([^"]+)"', m.group(2))
        name = n.group(1) if n else ""
    else:
        n = re.search(r'android:name="([^"]+)"', m.group(2))
        name = n.group(1) if n else ""
    if not name: bad.append(kind + " without a class name"); continue
    if name.startswith("."): name = "com.meridian.core" + name
    suffix = name.replace(".", "/") + ".java"
    if not any(s.endswith(suffix) for s in sources):
        bad.append(name + " is in the manifest and not in the source list")
if bad:
    sys.exit("manifest:\n  " + "\n  ".join(bad))
print("manifest: %d components, each one a class in the source list" % len(re.findall(r"<(activity-alias|activity|service|receiver|provider)\b", text)))
PY
# AIDL (phone/elevation's binder). The generated Java is not committed; aidl from the build-tools writes it.
AIDL="${AIDL:-$(dirname "$AAPT2")/aidl}"
mkdir -p "$W/aidl"
python3 tools/build/chat_sources.py --stations "$ST" | while IFS= read -r s; do
  D="$s/src/android/aidl"
  [ -d "$D" ] || continue
  find "$D" -name '*.aidl' -print | while IFS= read -r f; do
    grep -q '^interface ' "$f" || continue
    "$AIDL" --lang=java -I "$D" -o "$W/aidl" "$f"
  done
done
find "$W/aidl" -name '*.java' >> "$W/sources.txt"
CP="$ANDROID_JAR"
for j in "$W/deps/javac"/*.jar; do
  [ -f "$j" ] && CP="$CP:$j"
done
javac -encoding UTF-8 --release 11 -nowarn -Xlint:-options -cp "$CP" -d "$W/cls" @"$W/sources.txt"
jar cf "$W/classes.jar" -C "$W/cls" .
set -- "$D8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$W/dex" "$W/classes.jar"
for j in "$W/deps/dex"/*.jar; do [ -f "$j" ] && set -- "$@" "$j"; done
"$@"
"$AAPT2" compile --dir "$ST/src/android/res" -o "$W/res.zip"
"$AAPT2" link -I "$ANDROID_JAR" --manifest "$ST/src/android/AndroidManifest.xml" \
  --min-sdk-version 26 --target-sdk-version 35 \
  --version-code "$VCODE" --version-name "$VNAME" -o "$W/base.apk" "$W/res.zip"
if [ -d "$W/deps/lib/arm64-v8a" ]; then
  mkdir -p "$W/apk/lib/arm64-v8a"
  cp "$W/deps/lib/arm64-v8a/"*.so "$W/apk/lib/arm64-v8a/" 2>/dev/null || true
fi
# every station's Java resources (src/main/resources) at the APK's root, where getResourceAsStream finds them on the
# phone: Aurora's manual, the release history, the knowledge pack, the fault model, the glossary. Without them these
# parts ran on the phone with nothing to read.
python3 tools/build/chat_sources.py --resources "$ST" > "$W/resources.txt"
python3 - "$W/base.apk" "$W/apk" "$W/dex" "$W/resources.txt" << 'PY'
import os, sys, zipfile
apk, tree, dex, res = sys.argv[1:]
with zipfile.ZipFile(apk, "a") as z:
    names = set(z.namelist())
    for dirpath, _, files in os.walk(tree):
        for f in files:
            p = os.path.join(dirpath, f)
            z.write(p, os.path.relpath(p, tree))
    n = 0
    for line in open(res, encoding="utf-8").read().splitlines():
        rel, src = line.split("\t")
        if rel in names or rel.startswith(("assets/", "res/", "lib/", "META-INF/")) or rel in ("AndroidManifest.xml", "resources.arsc"):
            sys.exit("a station's resource would overwrite the APK's own " + rel + " (" + src + ")")
        z.write(src, rel); n += 1
    for f in sorted(os.listdir(dex)):
        if f.startswith("classes") and f.endswith(".dex"):
            z.write(os.path.join(dex, f), f)
print("resources: %d Java resource files packed" % n)
PY
if grep -q "^meridian-docs/manual.json	" "$W/resources.txt"; then
  unzip -l "$W/base.apk" | grep -q " meridian-docs/manual.json$" || { echo "the manual is not in the APK" >&2; exit 1; }
fi
cp "$W/base.apk" "$OUT/meridian-$APP-$VNAME-unsigned.apk"
echo "built $OUT/meridian-$APP-$VNAME-unsigned.apk ($(wc -l < "$W/sources.txt") Java files, versionCode $VCODE)"
