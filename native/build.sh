#!/bin/sh
# Builds libmeridian_jni.so (the Rust core), libmeridian_wire.so (the open line to Termux), libmeridian_scan.so (the reader of
# project folders), libmeridian_edit.so (the editor) and libmeridian_search.so (the search server); these are programs, not libraries (Android unpacks and lets run only what is called lib*.so).
# For the APK: sh native/build.sh <outdir> [abi ...]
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
  cargo build --release --locked -p meridian_jni -p wire -p scan -p edit -p search --target aarch64-linux-android
  mkdir -p "$out/arm64-v8a"
  cp target/aarch64-linux-android/release/libmeridian_jni.so "$out/arm64-v8a/"
  cp target/aarch64-linux-android/release/meridian-wire "$out/arm64-v8a/libmeridian_wire.so"
  cp target/aarch64-linux-android/release/meridian-scan "$out/arm64-v8a/libmeridian_scan.so"
  cp target/aarch64-linux-android/release/meridian-edit "$out/arm64-v8a/libmeridian_edit.so"
  cp target/aarch64-linux-android/release/meridian-search "$out/arm64-v8a/libmeridian_search.so"
  for lib in libmeridian_jni.so libmeridian_wire.so libmeridian_scan.so libmeridian_edit.so libmeridian_search.so; do
    llvm-strip --strip-unneeded "$out/arm64-v8a/$lib"
    patchelf --remove-rpath "$out/arm64-v8a/$lib"
    python3 "$here/../tools/build/so_check.py" "$out/arm64-v8a/$lib"
  done
  exit 0
fi
[ -n "$ANDROID_NDK" ] || { echo "set ANDROID_NDK to the NDK" >&2; exit 2; }
targets=""; for abi in "$@"; do targets="$targets -t $abi"; done
cd "$here"
# shellcheck disable=SC2086
ANDROID_NDK_HOME="$ANDROID_NDK" cargo ndk $targets -P 24 -o "$out" build --release --locked -p meridian_jni -p wire -p scan -p edit -p search
for abi in "$@"; do
  case "$abi" in arm64-v8a) t=aarch64-linux-android ;; armeabi-v7a) t=armv7-linux-androideabi ;; *) t=x86_64-linux-android ;; esac
  cp "target/$t/release/meridian-wire" "$out/$abi/libmeridian_wire.so"
  cp "target/$t/release/meridian-scan" "$out/$abi/libmeridian_scan.so"
  cp "target/$t/release/meridian-edit" "$out/$abi/libmeridian_edit.so"
  cp "target/$t/release/meridian-search" "$out/$abi/libmeridian_search.so"
done
