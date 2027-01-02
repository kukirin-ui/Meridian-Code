#!/bin/sh
# The five Meridian apps built on this phone, in Termux only (the kit: sh tools/build/phone-kit.sh, once).
#   sh tools/build/phone-build.sh [OUT]       all five (core, chat, gaming, parallel, nullcloud), unsigned, in OUT (~/mapk)
#                                             and GleGoo, the sixth, which release-all.sh installs here and does not publish yet
#   sh tools/build/phone-build.sh core [OUT]  Core only (also: sh tools/build/phone-build-core.sh [OUT])
#   sh tools/build/phone-build.sh app APP [OUT]  that one app, for the repair loop (tools/repair/loop.py)
# Termux's clang, cargo, d8, aapt2 and aidl build everything; android.jar is the kit's. The Translator's engine
# (libmeridian_lang.so, Mozilla's Bergamot) is the long part: it is built once for its pinned commit and kept in
# ~/.cache/meridian/lang-termux-<commit>/, then reused. Every native library in every APK is checked before the end:
# 16 KB pages and only Android's own libraries as needs (tools/build/so_check.py).
# Does not install packages, delete old APKs, bump versions, commit, push, sign or publish.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
fail() { echo "ERROR: $*" >&2; exit 1; }

MODE=all
OUT=${1:-$HOME/mapk}
case "${1:-}" in
  core) MODE=core; OUT=${2:-$HOME/mapk} ;;
  all)  MODE=all;  OUT=${2:-$HOME/mapk} ;;
  app)  MODE=${2:?which app}; OUT=${3:-$HOME/mapk}; [ -f "$ROOT/front/$MODE/conf/version.properties" ] || fail "Meridian has no app called $MODE." ;;
esac

[ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ] || fail "Run this command in Termux."
KIT="$HOME/meridian-kit"
[ -s "$KIT/env.sh" ] || fail "The build kit is not installed: sh tools/build/phone-kit.sh"
. "$KIT/env.sh"
[ "${MERIDIAN_TOOLCHAIN:-}" = termux ] || fail "$KIT/env.sh is from the old Debian kit: run sh tools/build/phone-kit.sh again."
[ -s "$ANDROID_JAR" ] || fail "android.jar is missing: run sh tools/build/phone-kit.sh again."
for tool in java javac python3 cmake ninja make clang clang++ llvm-strip patchelf cargo git unzip sha256sum "$D8" "$AAPT2" "$AIDL"; do
  command -v "$tool" >/dev/null 2>&1 || fail "Missing build tool: $tool (run sh tools/build/phone-kit.sh again)."
done
export MERIDIAN_TOOLCHAIN ANDROID_JAR D8 AAPT2 AIDL

. "$ROOT/tools/build/cores.sh"; on_fast_cores
# the Translator's engine: once per pinned commit, then reused
LANG_COMMIT=$(sed -n 's/^COMMIT=//p' "$ROOT/lang/translate/src/android/cpp/build.sh")
LANG_CACHE="$HOME/.cache/meridian/lang-termux-$(printf '%s' "$LANG_COMMIT" | cut -c1-12)"
if [ "$MODE" != all ] && [ "$MODE" != core ]; then LANG_CACHE=""; fi   # only Core carries the Translator
if [ -n "$LANG_CACHE" ] && [ ! -s "$LANG_CACHE/libmeridian_lang.so" ]; then
  echo "========== BUILD the Translator's engine (once; this is the long part) =========="
  sh "$ROOT/lang/translate/src/android/cpp/build.sh" "$LANG_CACHE" android || fail "The Translator's engine did not build (the lines above say where)."
fi
[ -z "$LANG_CACHE" ] || python3 "$ROOT/tools/build/so_check.py" "$LANG_CACHE/libmeridian_lang.so" || fail "The Translator's engine breaks Android's rules; delete $LANG_CACHE and build again."
[ -z "$LANG_CACHE" ] || export MERIDIAN_LANG_PREBUILT="$LANG_CACHE/libmeridian_lang.so"

echo "=== KIT ==="
echo "android.jar: $ANDROID_JAR"
echo "clang: $(clang --version | head -n 1)"
echo "Translator: ${MERIDIAN_LANG_PREBUILT:-not in this app}"
echo "Mode: $MODE"

if [ "$MODE" = all ]; then APPS="core chat gaming parallel nullcloud glegoo"; else APPS="$MODE"; fi
cd "$ROOT"
mkdir -p "$OUT"
OUT=$(CDPATH= cd -- "$OUT" && pwd)

# the battery's temperature before each app, for the owner's eyes only: nothing waits for it (no Termux:API, no line)
warm() {
  command -v termux-battery-status >/dev/null 2>&1 || return 0
  T=$(timeout 8 termux-battery-status 2>/dev/null | sed -n 's/.*"temperature": *\([0-9.]*\).*/\1/p') || return 0
  [ -z "$T" ] || echo "Battery: $T °C"
}

for app in $APPS; do
  echo
  echo "========== BUILD $app =========="
  warm; T0=$(date +%s)
  sh tools/build/build-app.sh "$app" "$OUT" || fail "$app did not build. Existing kit and earlier APKs were not removed."
  echo "$app: $(( $(date +%s) - T0 )) s"
done

echo
echo "========== VERIFY APKs =========="
: > "$OUT/SHA256SUMS.txt"
for app in $APPS; do
  version=$(sed -n 's/^versionName=//p' "$ROOT/front/$app/conf/version.properties")
  apk="$OUT/meridian-$app-$version-unsigned.apk"
  [ -s "$apk" ] || fail "Missing APK: $apk"
  unzip -t "$apk" >/dev/null || fail "$apk is not a whole zip."
  if [ "$app" = core ]; then
    for lib in libmeridian_lang.so libmeridian_spake2.so libmeridian_jni.so libmeridian_wire.so libmeridian_scan.so libmeridian_edit.so libmeridian_search.so libc++_shared.so; do
      unzip -Z1 "$apk" | grep -qx "lib/arm64-v8a/$lib" || fail "Core's APK does not contain $lib"
    done
  fi
  python3 tools/build/so_check.py --apk "$apk" || fail "$apk carries a library Android would refuse."
  sha256sum "$apk" >> "$OUT/SHA256SUMS.txt"
  ls -lh "$apk"
done

echo
cat "$OUT/SHA256SUMS.txt"
# which commit the APKs in this folder were built from; release-all.sh checks it before it signs them. A build of Core
# alone leaves the other four as they were, so it removes the record instead.
if [ "$MODE" = all ] && [ -z "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ]; then
  git -C "$ROOT" rev-parse HEAD > "$OUT/SOURCE_COMMIT"
elif [ "$MODE" = all ]; then
  { printf 'uncommitted changes: '; git -C "$ROOT" status --porcelain 2>/dev/null | head -n 8 | tr '\n' ' '; echo; } > "$OUT/SOURCE_COMMIT"
  echo "NOTE these APKs cannot be released: $(cat "$OUT/SOURCE_COMMIT")"
else
  rm -f "$OUT/SOURCE_COMMIT"
fi
echo "BUILD SUCCESS: $MODE"
echo "$CORES_WORD"
echo "Output: $OUT"
