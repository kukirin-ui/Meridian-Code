#!/bin/sh
# Inside proot-distro's Debian (tools/build/phone-kit.sh starts it): installs and checks the build tools, writes $KIT/env.sh.
#   KIT=... TERMUX_PREFIX=... sh tools/build/phone-kit-guest.sh <repo>
set -eu
ROOT=${1:?repo}
: "${KIT:?KIT}" "${TERMUX_PREFIX:?TERMUX_PREFIX}"
fail() { echo "ERROR: $*" >&2; exit 1; }
# The parent asks, then starts this with MF_SDK_LICENCE=accepted. fail() is already defined: a missing word stops here, before apt and before any Google URL.
[ "${MF_SDK_LICENCE:-}" = accepted ] || fail "Google's SDK licence was not accepted: start this with tools/build/phone-kit.sh, which asks."
ok() { echo "  ok  $*"; }
# a download whose size is not known ahead of time: print the bytes on disk every few seconds, never a made-up percent
fetch() {
  label=$1 dest=$2 url=$3
  curl -fsSL -o "$dest" "$url" &
  p=$!
  while kill -0 "$p" 2>/dev/null; do
    if [ -f "$dest" ]; then echo "$label: $(wc -c < "$dest" | tr -d ' ') bytes"; fi
    sleep 2
  done
  wait "$p" || fail "Could not download $label."
}
export DEBIAN_FRONTEND=noninteractive

apt-get update -qq || fail "apt-get update failed (network?)."
apt-get install -y -qq --no-install-recommends openjdk-21-jdk-headless python3 cmake ninja-build make git unzip curl \
  ca-certificates xz-utils bzip2 aidl >/dev/null || fail "apt-get could not install the build packages."
java -version 2>&1 | head -n 1 | sed 's/^/  ok  /'
ok "$(python3 --version) · $(cmake --version | head -n 1) · ninja $(ninja --version) · aidl"

# aapt2: Termux's build (current Android), run from here; Debian's own aapt2 is old and is not used
AAPT2="$TERMUX_PREFIX/bin/aapt2"
"$AAPT2" version >/dev/null 2>&1 || fail "Termux's aapt2 does not run inside Debian ($AAPT2)."
ok "aapt2 ($("$AAPT2" version 2>&1 | head -n 1))"

# Google's sdkmanager, from Google, checked against the SHA-1 Google's own package list gives
export ANDROID_HOME="$KIT/android-sdk"
SDKM="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$SDKM" ]; then
  T=$(mktemp -d)
  fetch "Google's package list" "$T/repo.xml" https://dl.google.com/android/repository/repository2-3.xml
  set -- $(python3 - "$T/repo.xml" <<'PY'
import re, sys
s = open(sys.argv[1], encoding="utf-8").read()
b = re.search(r'<remotePackage path="cmdline-tools;latest">(.*?)</remotePackage>', s, re.S).group(1)
for a in re.finditer(r"<archive>(.*?)</archive>", b, re.S):
    x = a.group(1)
    if "<host-os>linux</host-os>" in x:
        print(re.search(r"<url>([^<]+)</url>", x).group(1), re.search(r'<checksum type="sha1">(\w+)', x).group(1)); break
PY
)
  [ -n "${1:-}" ] && [ -n "${2:-}" ] || fail "Google's package list has no command-line tools for Linux."
  fetch "command-line tools" "$T/clt.zip" "https://dl.google.com/android/repository/$1"
  echo "$2  $T/clt.zip" | sha1sum -c --quiet - || fail "$1 does not match the SHA-1 in Google's package list."
  mkdir -p "$ANDROID_HOME/cmdline-tools" && rm -rf "$ANDROID_HOME/cmdline-tools/latest" "$T/x"
  unzip -q "$T/clt.zip" -d "$T/x" && mv "$T/x/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf "$T"
fi
NDK_VERSION="31.0.16996043"   # r31 beta 1: package id ndk;31.0.16996043 (no -beta1), channel-1. Linux aarch64 zip is in repository2-3.xml only. sdkmanager 19.0 does not list it on channel 0.
# Platforms and build-tools use android-sdk-license, which android-sdk.sh already records. The NDK is not in that call:
# on channel 0 it is missing, and on channel 1 sdkmanager prints android-sdk-preview-license and skips the package
# unless that one prompt is answered. A missing preview yes stops here, before any NDK install.
sh "$ROOT/tools/build/android-sdk.sh" "platforms;android-35" "build-tools;35.0.0" || fail "sdkmanager could not install the SDK packages."
[ "${MF_SDK_PREVIEW:-}" = accepted ] || fail "NDK r31 is under the Android SDK Preview licence, which is not the Android SDK licence already accepted. Nothing of the NDK was downloaded."
CLANG_BIN="$ANDROID_HOME/ndk/$NDK_VERSION/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
if [ ! -x "$CLANG_BIN" ]; then
  # Stable once. Default channel is 0. A missing package returns immediately. This call has no stdin, so a prompt cannot be accepted.
  sh "$ROOT/tools/build/android-sdk.sh" "ndk;$NDK_VERSION" || true
fi
if [ ! -x "$CLANG_BIN" ]; then
  # --channel=1 includes stable and beta. preview-accept.py answers y only for android-sdk-preview-license, and only
  # because the person already accepted that agreement. sdkmanager writes the hash. Any other licence id is refused.
  python3 "$ROOT/tools/build/preview-accept.py" "$SDKM" --install "ndk;$NDK_VERSION" --channel=1 \
    || fail "sdkmanager could not install NDK $NDK_VERSION."
fi
ANDROID_JAR="$ANDROID_HOME/platforms/android-35/android.jar"
D8="$ANDROID_HOME/build-tools/35.0.0/d8"
ANDROID_NDK="$ANDROID_HOME/ndk/$NDK_VERSION"
[ -s "$ANDROID_JAR" ] || fail "android.jar is missing."
"$D8" --version >/dev/null 2>&1 || fail "d8 does not run."
# tools that still look only for the x86_64 host folder (cargo-ndk among them) find the ARM64 one under that name too
P="$ANDROID_NDK/toolchains/llvm/prebuilt"
[ -d "$P/linux-arm64" ] || fail "This NDK has no Linux ARM64 host tools ($P)."
[ -e "$P/linux-x86_64" ] || ln -s linux-arm64 "$P/linux-x86_64"
CLANG="$P/linux-arm64/bin/clang"
"$CLANG" --version >/dev/null 2>&1 || fail "The NDK's clang does not run on this phone ($CLANG)."
printf 'int main(void){return 0;}\n' > /tmp/kit-probe.c && "$CLANG" --target=aarch64-linux-android26 -o /tmp/kit-probe /tmp/kit-probe.c \
  || fail "The NDK cannot build for Android here."
ok "android.jar 35 · d8 $("$D8" --version 2>&1 | head -n 1 | awk '{print $NF}') · NDK $NDK_VERSION"

# Rust: the pinned toolchain, the Android targets and cargo-ndk, kept in the kit
export CARGO_HOME="$KIT/cargo" RUSTUP_HOME="$KIT/rustup"
sh "$ROOT/tools/build/rust-toolchain.sh" >/dev/null || fail "The Rust toolchain could not be installed."
ok "$("$CARGO_HOME/bin/rustc" --version 2>/dev/null || true) · cargo-ndk"

cat > "$KIT/env.sh" <<EOF
# written by tools/build/phone-kit.sh; read by tools/build/phone-build.sh inside Debian
export ANDROID_HOME="$ANDROID_HOME"
export ANDROID_JAR="$ANDROID_JAR"
export D8="$D8"
export AAPT2="$AAPT2"
export AIDL=/usr/bin/aidl
export ANDROID_NDK="$ANDROID_NDK"
export CARGO_HOME="$CARGO_HOME"
export RUSTUP_HOME="$RUSTUP_HOME"
export PATH="$CARGO_HOME/bin:\$PATH"
EOF
ok "$KIT/env.sh"
