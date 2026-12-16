#!/bin/sh
# Proven on-device build path for Meridian. Reuses the installed ARM64 kit and the verified Translator .so.
#   sh tools/build/phone-build-core.sh [OUT]  Core only
#   sh tools/build/phone-build.sh [OUT]       all five (core, chat, gaming, parallel, nullcloud)
#   sh tools/build/phone-build.sh core [OUT]  same as phone-build-core.sh
# Does not install packages, delete old APKs, bump versions, commit, push, sign, or publish.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
fail() { echo "ERROR: $*" >&2; exit 1; }

MODE=all
OUT=${1:-$HOME/mapk}
case "${1:-}" in
  core) MODE=core; OUT=${2:-$HOME/mapk} ;;
  all)  MODE=all;  OUT=${2:-$HOME/mapk} ;;
esac

[ -n "${PREFIX:-}" ] || fail "Run this command in Termux."
[ -s "$HOME/meridian-kit/env.sh" ] || fail "Existing build kit env is missing: $HOME/meridian-kit/env.sh"
KIT="$HOME/meridian-kit"
PREBUILT="$HOME/.cache/meridian/lang-debug/libmeridian_lang.so"
[ -s "$PREBUILT" ] || fail "The previously built Translator library is missing: $PREBUILT. Do not rebuild it blindly."

mkdir -p "$OUT"
OUT=$(CDPATH= cd -- "$OUT" && pwd)

proot-distro login debian --shared-tmp --bind "$HOME:$HOME" --bind "$PREFIX:$PREFIX" -- \
  env KIT="$KIT" ROOT="$ROOT" OUT="$OUT" PREBUILT="$PREBUILT" TERMUX_PREFIX="$PREFIX" MODE="$MODE" \
  /bin/bash -s <<'DEBIAN'
set -euo pipefail

# Load kit state, then explicitly set the exact paths proven by the successful Core build.
source "$KIT/env.sh"
export ANDROID_HOME="$KIT/android-sdk"
export ANDROID_JAR="$ANDROID_HOME/platforms/android-35/android.jar"
export D8="$ANDROID_HOME/build-tools/35.0.0/d8"
export AAPT2="$TERMUX_PREFIX/bin/aapt2"
export AIDL=/usr/bin/aidl
export ANDROID_NDK="$ANDROID_HOME/ndk/31.0.16996043"
export CARGO_HOME="$KIT/cargo"
export RUSTUP_HOME="$KIT/rustup"
export PATH="$CARGO_HOME/bin:$PATH"
export MERIDIAN_LANG_PREBUILT="$PREBUILT"

test -s "$ANDROID_JAR"
test -x "$D8"
test -x "$AAPT2"
test -x "$ANDROID_NDK/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
test -f "$ANDROID_NDK/build/cmake/android.toolchain.cmake"
test -s "$MERIDIAN_LANG_PREBUILT"
for tool in java javac python3 cmake ninja make cargo-ndk sha256sum unzip; do
  command -v "$tool" >/dev/null 2>&1 || { echo "Missing existing build tool: $tool" >&2; exit 1; }
done

echo "=== EXISTING KIT VERIFIED ==="
echo "SDK: $ANDROID_HOME"
echo "NDK: $ANDROID_NDK"
echo "Translator prebuilt: $MERIDIAN_LANG_PREBUILT"
echo "Mode: $MODE"

if [ "$MODE" = core ]; then
  APPS="core"
else
  APPS="core chat gaming parallel nullcloud"
fi

cd "$ROOT"
mkdir -p "$OUT"

for app in $APPS; do
  echo
  echo "========== BUILD $app =========="
  if [ "$app" = core ]; then
    sh tools/build/build-core.sh "$OUT"
  else
    sh tools/build/build-app.sh "$app" "$OUT"
  fi
done

echo
echo "========== VERIFY APKs =========="
: > "$OUT/SHA256SUMS.txt"
for app in $APPS; do
  version=$(sed -n 's/^versionName=//p' "$ROOT/front/$app/conf/version.properties")
  apk="$OUT/meridian-$app-$version-unsigned.apk"
  test -s "$apk" || { echo "Missing APK: $apk" >&2; exit 1; }
  unzip -t "$apk" >/dev/null
  if [ "$app" = core ]; then
    unzip -Z1 "$apk" | grep -qx 'lib/arm64-v8a/libmeridian_lang.so' || {
      echo "Core APK does not contain libmeridian_lang.so" >&2; exit 1;
    }
  fi
  sha256sum "$apk" >> "$OUT/SHA256SUMS.txt"
  ls -lh "$apk"
done

echo
cat "$OUT/SHA256SUMS.txt"
echo "BUILD SUCCESS: $MODE"
echo "Output: $OUT"
DEBIAN

rc=$?
[ "$rc" -eq 0 ] || fail "Build stopped. Existing kit and prior APKs were not removed."
