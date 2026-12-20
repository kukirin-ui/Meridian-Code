#!/bin/sh
# Builds libmeridian_jni.so (the Rust core) for the APK: sh native/build.sh <outdir> [abi ...]
# Needs rustup targets (aarch64-linux-android, armv7-linux-androideabi, x86_64-linux-android), cargo-ndk and ANDROID_NDK;
# on the phone (MERIDIAN_TOOLCHAIN=termux, tools/build/phone-kit.sh) Termux's own cargo, which builds for this phone:
# arm64-v8a only, with native/.cargo/config.toml's 16 KB link flags, checked by tools/build/so_check.py.
# The apps ship arm64-v8a (tools/build/android_deps.py lib/arm64-v8a), so that is the default ABI.
set -e
[ -n "$1" ] || { echo "usage: sh native/build.sh <outdir> [abi ...]" >&2; exit 2; }
out=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); shift
[ $# -gt 0 ] || set -- arm64-v8a
here=$(cd "$(dirname "$0")" && pwd)
if [ "${MERIDIAN_TOOLCHAIN:-}" = termux ]; then
  for abi in "$@"; do [ "$abi" = arm64-v8a ] || { echo "on the phone native/build.sh builds arm64-v8a only, not $abi" >&2; exit 2; }; done
  cd "$here"
  cargo build --release --locked -p meridian_jni --target aarch64-linux-android
  mkdir -p "$out/arm64-v8a"
  cp target/aarch64-linux-android/release/libmeridian_jni.so "$out/arm64-v8a/"
  llvm-strip --strip-unneeded "$out/arm64-v8a/libmeridian_jni.so"
  patchelf --remove-rpath "$out/arm64-v8a/libmeridian_jni.so"
  python3 "$here/../tools/build/so_check.py" "$out/arm64-v8a/libmeridian_jni.so"
  exit 0
fi
[ -n "$ANDROID_NDK" ] || { echo "set ANDROID_NDK to the NDK" >&2; exit 2; }
targets=""; for abi in "$@"; do targets="$targets -t $abi"; done
cd "$here"
# shellcheck disable=SC2086
ANDROID_NDK_HOME="$ANDROID_NDK" cargo ndk $targets -P 24 -o "$out" build --release --locked -p meridian_jni
