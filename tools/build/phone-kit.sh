#!/bin/sh
# Termux: everything the five Meridian apps need to build on this phone, in one command, once.
#   sh tools/build/phone-kit.sh
# It installs, then checks each piece runs:
#   Termux    proot-distro (a Debian ARM64 userland, no root) and aapt2 (Android's resource compiler, built for Termux)
#   Debian    Java 21, Python 3, CMake, Ninja, make, aidl (Debian's packages, open source)
#   Google    platforms;android-35 (android.jar), build-tools;35.0.0 (d8) and NDK r31 for Linux ARM64, fetched by Google's
#             own sdkmanager straight from Google to this phone: asks you to accept Google's SDK licence, once, on this phone
#   Rust      the pinned toolchain (native/rust-toolchain.toml), the Android targets and cargo-ndk (tools/build/rust-toolchain.sh)
# Everything lives in ~/meridian-kit (about 4 GB); ~/meridian-kit/env.sh says where. Run it again to repair or update:
# what is already there is kept. Building: sh tools/build/phone-build.sh, or the whole release: sh tools/release-all.sh phone
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
fail() { echo "ERROR: $*" >&2; exit 1; }
[ "$(uname -m)" = aarch64 ] || fail "This kit is for ARM64 phones; this one is $(uname -m)."
[ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ] || fail "Run it in Termux."
KIT="$HOME/meridian-kit"
mkdir -p "$KIT"

echo "[1/3] Termux: proot-distro and aapt2"
pkg install -y proot-distro aapt2 >/dev/null || fail "pkg could not install proot-distro and aapt2 (try: termux-change-repo)."
"$PREFIX/bin/aapt2" version >/dev/null 2>&1 || fail "aapt2 does not run in Termux."

echo "[2/3] Debian (ARM64) for the build"
if [ ! -d "$PREFIX/var/lib/proot-distro/installed-rootfs/debian" ]; then
  proot-distro install debian || fail "proot-distro could not install Debian."
fi

# Google's Android SDK licence is accepted by the person who installs, once. It is not bundled with Meridian: the packages come
# from Google to this phone (the licence does not allow handing the SDK on inside an app). Nothing of Google's is downloaded before a yes.
# A yes is either typed here (when there is a terminal) or given by the Labs page, which shows the licence and starts this with
# MF_SDK_LICENCE=accepted after the person ticks the box. Without a terminal and without that, it stops. Termux's packages and
# the Debian rootfs above are not Google's SDK; the download is the next step, inside Debian.
# The file is the time of that yes. An empty file is not a yes. It is not the preview licence and it is not a hash of the text.
if [ ! -s "$KIT/.sdk-licence-accepted" ]; then
  if [ "${MF_SDK_LICENCE:-}" = accepted ]; then
    date -u +%FT%TZ > "$KIT/.sdk-licence-accepted"
  elif [ -t 0 ]; then
    echo
    echo "The Android SDK and build-tools are Google's, under the Android SDK Licence Agreement:"
    echo "  https://developer.android.com/studio/terms"
    echo "They are downloaded from Google to this phone. Read it, then answer."
    printf 'Do you accept the Android SDK Licence Agreement? (yes/no) '
    ANS=""; read -r ANS || true
    case "$ANS" in yes|YES|y|Y) date -u +%FT%TZ > "$KIT/.sdk-licence-accepted" ;; *) fail "Not accepted: nothing was downloaded. Run this again when you want to." ;; esac
  else
    fail "Google's SDK licence has not been accepted, and there is no terminal to ask in. Accept it in Parallel, Labs, Android, or run: sh tools/build/phone-kit.sh in Termux."
  fi
fi

echo "[3/3] Java, Python, the Android SDK and NDK, Rust (the first time this takes a while and downloads about 2 GB)"
# NDK r31 is a different agreement (android-sdk-preview-license). The marker above does not accept it.
# sdkmanager prints that text and skips the NDK until this question is answered. sdkmanager --licenses
# offers every unaccepted licence, so this question is only the preview one.
PREVIEW_NEW=0
if [ ! -s "$KIT/.sdk-preview-licence-accepted" ]; then
  if [ "${MF_SDK_PREVIEW:-}" = accepted ]; then
    date -u +%FT%TZ > "$KIT/.sdk-preview-licence-accepted"
    PREVIEW_NEW=1
  elif [ -t 0 ]; then
    echo
    echo "NDK r31 is a preview package under the Android SDK Preview License, not the agreement just accepted."
    echo "The text sdkmanager shows begins: To get started with the Android SDK Preview, you must agree to the following terms and conditions."
    echo "That text is the license element android-sdk-preview-license in https://dl.google.com/android/repository/repository2-3.xml"
    printf 'Do you accept the Android SDK Preview License? (yes/no) '
    ANS=""; read -r ANS || true
    case "$ANS" in yes|YES|y|Y) date -u +%FT%TZ > "$KIT/.sdk-preview-licence-accepted"; PREVIEW_NEW=1 ;; *) fail "Preview licence not accepted: the NDK was not downloaded." ;; esac
  else
    fail "The Android SDK Preview licence has not been accepted, and there is no terminal to ask in. Tick it in Labs, or run: sh tools/build/phone-kit.sh in Termux."
  fi
fi
# the repo, the kit and Termux's own programs are seen inside Debian at the same paths
# Both gates have recorded a yes. The guest refuses the SDK word before apt, and refuses the NDK without the preview word.
proot-distro login debian --shared-tmp --bind "$HOME:$HOME" --bind "$PREFIX:$PREFIX" -- \
  env KIT="$KIT" TERMUX_PREFIX="$PREFIX" MF_SDK_LICENCE=accepted MF_SDK_PREVIEW=accepted MF_SDK_PREVIEW_NEW="$PREVIEW_NEW" sh "$ROOT/tools/build/phone-kit-guest.sh" "$ROOT" \
  || fail "The setup inside Debian stopped; the line above says where. Run this again to continue."

echo
echo "Ready: the build kit is in $KIT. Build the five apps with: sh tools/build/phone-build.sh"
