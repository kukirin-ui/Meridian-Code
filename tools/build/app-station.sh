#!/bin/sh
# Shared lifecycle for the five app stations.
# run: build an unsigned APK using the one canonical build script.
# check ready: source closure + frontend assembly; alive: the expected APK exists.
set -eu
ACTION="${1:?start|ready|alive|run}"
APP="${2:?app id}"
OUT="${MERIDIAN_OUT:-out}"
ROOT="$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
case "$ACTION" in
  run)
    exec sh tools/build/build-app.sh "$APP" "$OUT"
    ;;
  start)
    command -v java >/dev/null 2>&1 || { echo "java is required" >&2; exit 3; }
    command -v javac >/dev/null 2>&1 || { echo "javac is required" >&2; exit 3; }
    command -v python3 >/dev/null 2>&1 || { echo "python3 is required" >&2; exit 3; }
    : "${ANDROID_JAR:?ANDROID_JAR must point to android.jar}"
    : "${D8:?D8 must point to D8}"
    : "${AAPT2:?AAPT2 must point to AAPT2}"
    [ -f "$ANDROID_JAR" ] || { echo "ANDROID_JAR does not exist: $ANDROID_JAR" >&2; exit 3; }
    [ -x "$D8" ] || { echo "D8 is not executable: $D8" >&2; exit 3; }
    [ -x "$AAPT2" ] || { echo "AAPT2 is not executable: $AAPT2" >&2; exit 3; }
    echo "$APP build toolchain ready"
    ;;
  ready)
    python3 tools/build/chat_sources.py "front/$APP" >/dev/null
    TMP="$(mktemp -d)"
    trap 'rm -rf "$TMP"' EXIT
    python3 tools/build/assemble_chat.py "$TMP/www" --app "$APP" >/dev/null
    [ -s "$TMP/www/index.html" ] || { echo "$APP frontend assembly missing index.html" >&2; exit 1; }
    echo "$APP source closure and frontend assembly ready"
    ;;
  alive)
    VERSION="$(sed -n 's/^versionName=//p' "front/$APP/conf/version.properties")"
    APK="$OUT/meridian-$APP-$VERSION-unsigned.apk"
    [ -s "$APK" ] || { echo "$APP APK not built: $APK" >&2; exit 3; }
    echo "$APP APK built: $APK"
    ;;
  *)
    echo "usage: $0 start|ready|alive|run <app>" >&2
    exit 2
    ;;
esac
