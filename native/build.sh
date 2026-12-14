#!/bin/sh
# Builds libmeridian_jni.so (the Rust core) for the APK: sh native/build.sh <outdir> [abi ...]
# Needs rustup targets (aarch64-linux-android, armv7-linux-androideabi, x86_64-linux-android), cargo-ndk and ANDROID_NDK.
# The apps ship arm64-v8a (tools/build/android_deps.py lib/arm64-v8a), so that is the default ABI.
set -e
[ -n "$1" ] || { echo "usage: sh native/build.sh <outdir> [abi ...]" >&2; exit 2; }
out=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); shift
[ -n "$ANDROID_NDK" ] || { echo "set ANDROID_NDK to the NDK" >&2; exit 2; }
[ $# -gt 0 ] || set -- arm64-v8a
here=$(cd "$(dirname "$0")" && pwd)
targets=""; for abi in "$@"; do targets="$targets -t $abi"; done
cd "$here"
# shellcheck disable=SC2086
ANDROID_NDK_HOME="$ANDROID_NDK" cargo ndk $targets -P 24 -o "$out" build --release --locked -p meridian_jni
