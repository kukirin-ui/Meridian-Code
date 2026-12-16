#!/bin/sh
# Termux: everything the five Meridian apps need to build on this phone, in one command, once.
#   sh tools/build/phone-kit.sh
# It installs, then checks each piece runs:
#   Termux    proot-distro (a Debian ARM64 userland, no root) and aapt2 (Android's resource compiler, built for Termux)
#   Debian    Java 21, Python 3, CMake, Ninja, make, aidl (Debian's packages, open source)
#   Google    platforms;android-35, build-tools;35.0.0 and NDK r31 (a beta, Linux ARM64).
#             These are the packages that need Google's licence. Termux and Debian are not those
#             packages and are installed first. The guest asks before the first Google URL.
#   Rust      the pinned toolchain (native/rust-toolchain.toml), the Android targets and cargo-ndk (tools/build/rust-toolchain.sh)
# Everything lives in ~/meridian-kit (about 4 GB); ~/meridian-kit/env.sh records the kit.
# A complete existing SDK/NDK is reused; on ARM64 the guest never runs Google's x86_64 sdkmanager.
# Builds: sh tools/build/phone-build-core.sh (Core only) or sh tools/build/phone-build.sh (all five).
# Release after all five APKs pass: sh tools/release-all.sh ~/mapk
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

echo "[3/3] Java and Python, then Google's SDK and NDK only after both licences, then Rust"
# proot-distro login does not keep the caller's environment. Pass the licence claim through.
# Unset stays unset. This script does not write an acceptance file and does not turn a missing
# answer into a yes. The guest asks after Debian's own packages and before any Google URL.
proot-distro login debian --shared-tmp --bind "$HOME:$HOME" --bind "$PREFIX:$PREFIX" -- \
  env KIT="$KIT" TERMUX_PREFIX="$PREFIX" MF_SDK_LICENCE="${MF_SDK_LICENCE-}" sh "$ROOT/tools/build/phone-kit-guest.sh" "$ROOT" \
  || fail "The setup inside Debian stopped; the line above says where. Run this again to continue."

echo
echo "Ready: the build kit is in $KIT. Build the five apps with: sh tools/build/phone-build.sh"
