#!/bin/sh
# Inside proot-distro's Debian (tools/build/phone-kit.sh starts it). Installs the build tools and writes $KIT/env.sh.
# Debian's packages (Java, Python, CMake, Ninja, make, git, aidl) are not Google's SDK. They are installed first.
# The first Google download is the package list below. It does not start until both licences are accepted.
#
# The marker stores the licence id and the hash sdkmanager compares (SHA-1 of the licence value, not of the raw XML).
#   android-sdk-license 24333f8a63b6825ea9c5514f83c2829b004d1fee
#   android-sdk-preview-license 84831b9409646a918e30573bab4c9c91346d8abd
# NDK r31 beta uses the preview licence. Accepting only the SDK licence is not enough.
# repository2-3.xml on 2026-12-15: ndk;31.0.16996043, channel-1, uses-license android-sdk-preview-license,
# linux host-arch aarch64, android-ndk-r31-beta1-linux-arm64.zip. --channel=1 includes stable and beta.
# sdkmanager is deprecated in favour of "android sdk". This kit still vendors the command-line tools.
#   KIT=... TERMUX_PREFIX=... sh tools/build/phone-kit-guest.sh <repo>
set -eu
ROOT=${1:?repo}
: "${KIT:?KIT}" "${TERMUX_PREFIX:?TERMUX_PREFIX}"
fail() { echo "ERROR: $*" >&2; exit 1; }
ok() { echo "  ok  $*"; }

SDK_LICENCE_URL=https://dl.google.com/android/repository/repository2-3.xml
SDK_LIC_ID=android-sdk-license
SDK_LIC_HASH=24333f8a63b6825ea9c5514f83c2829b004d1fee
PRE_LIC_ID=android-sdk-preview-license
PRE_LIC_HASH=84831b9409646a918e30573bab4c9c91346d8abd
NDK_VERSION=31.0.16996043
MARKER="$KIT/.sdk-licence-accepted"

marker_ok() {
  [ -f "$MARKER" ] || return 1
  grep -qx "$SDK_LIC_ID $SDK_LIC_HASH" "$MARKER" && grep -qx "$PRE_LIC_ID $PRE_LIC_HASH" "$MARKER"
}
record_marker() {
  mkdir -p "$KIT"
  printf '%s\n%s\n' "$SDK_LIC_ID $SDK_LIC_HASH" "$PRE_LIC_ID $PRE_LIC_HASH" > "$MARKER"
}
# dash aborts the script if a failing exec of /dev/tty is not inside a conditional. A subshell open is the probe.
have_tty() { ( : <>/dev/tty ) 2>/dev/null; }

google_gate() {
  if marker_ok; then
    echo "SDK licence already recorded ($SDK_LIC_ID and $PRE_LIC_ID)."
    return 0
  fi
  # MF_SDK_LICENCE is a claim by the process that started this script. Labs sets it only after the checkbox.
  # It is not a signature. Any other value is a refusal and is not treated as "unset".
  case "${MF_SDK_LICENCE-}" in
    accepted)
      record_marker
      echo "SDK licence recorded from MF_SDK_LICENCE=accepted. That word is a claim by the process that started this script, not a signature."
      return 0
      ;;
    "")
      ;;
    *)
      fail "MF_SDK_LICENCE=${MF_SDK_LICENCE-} is not acceptance. The only accepted word is accepted. Nothing of Google's was fetched."
      ;;
  esac
  if have_tty || [ -t 0 ]; then
    echo
    echo "The next downloads are Google's: command-line tools, platforms;android-35, build-tools;35.0.0,"
    echo "and NDK r31 beta (ndk;$NDK_VERSION), which is not on the stable channel."
    echo "Two licence texts, both published at:"
    echo "  $SDK_LICENCE_URL"
    echo "  $SDK_LIC_ID — This is the Android Software Development Kit License Agreement"
    echo "  $PRE_LIC_ID — To get started with the Android SDK Preview, you must agree to the following terms and conditions."
    echo "Android Studio's terms page is a different document. Termux and Debian are already installed and are not these packages."
    echo "Nothing of Google's has been fetched yet."
    printf 'Accept both of those licences? (y/N) '
    ANS=""
    if have_tty; then read -r ANS < /dev/tty || true; else read -r ANS || true; fi
    ANS=$(printf '%s' "$ANS" | tr -d '\r')
    case "$ANS" in
      y|Y) record_marker; echo "Both licences recorded."; return 0 ;;
      *) fail "Not accepted. Nothing of Google's was fetched." ;;
    esac
  fi
  fail "Google's SDK licence has not been accepted, and there is no terminal to ask in. Tick the box in Labs, or run sh tools/build/phone-kit.sh in Termux. Nothing of Google's was fetched."
}

add_hash() {
  # $1 file  $2 hash. Same newline rule as tools/build/android-sdk.sh.
  f=$1 h=$2
  mkdir -p "$(dirname "$f")"
  grep -qx "$h" "$f" 2>/dev/null && return 0
  [ -s "$f" ] && [ -n "$(tail -c 1 "$f")" ] && printf '\n' >> "$f"
  printf '%s\n' "$h" >> "$f"
}
seed_accepted_licences() {
  add_hash "$ANDROID_HOME/licenses/$SDK_LIC_ID" "$SDK_LIC_HASH"
  add_hash "$ANDROID_HOME/licenses/$PRE_LIC_ID" "$PRE_LIC_HASH"
}

install_ndk() {
  # Stable channel first. --channel=1 only when sdkmanager says this exact package is missing.
  # A network error, a licence prompt, or any other failure does not fall through to beta.
  SDKM="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
  [ -x "$SDKM" ] || fail "no sdkmanager at $SDKM"
  seed_accepted_licences
  clang="$ANDROID_HOME/ndk/$NDK_VERSION/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
  log=$(mktemp)
  "$SDKM" --install "ndk;$NDK_VERSION" < /dev/null >"$log" 2>&1 || true
  cat "$log"
  if [ -x "$clang" ]; then
    rm -f "$log"
    echo "NDK $NDK_VERSION installed from the stable channel."
    return 0
  fi
  if ! grep -q "Failed to find package 'ndk;$NDK_VERSION'" "$log"; then
    rm -f "$log"
    fail "sdkmanager did not install NDK $NDK_VERSION from the stable channel, and it did not say the package was missing. The beta channel was not tried."
  fi
  : >"$log"
  "$SDKM" --install "ndk;$NDK_VERSION" --channel=1 < /dev/null >"$log" 2>&1 || true
  cat "$log"
  if [ -x "$clang" ]; then
    rm -f "$log"
    echo "NDK $NDK_VERSION installed from the beta channel (--channel=1)."
    return 0
  fi
  if grep -qiE 'not accepted|accept\? \(y/n\)' "$log"; then
    rm -f "$log"
    fail "NDK $NDK_VERSION was missing on the stable channel. The beta channel refused a licence. The licence text may have changed. Nothing was reported as installed."
  fi
  rm -f "$log"
  fail "sdkmanager could not install NDK $NDK_VERSION. The stable channel said the package was missing. The beta channel (--channel=1) did not install linux-arm64 clang either."
}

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

# Test hooks. They exit before apt and before any Google URL. The real install does not set MF_KIT_CHECK.
case "${MF_KIT_CHECK-}" in
  licence)
    google_gate
    echo licence-gate-ok
    exit 0
    ;;
  ndk)
    ANDROID_HOME="${ANDROID_HOME:-$KIT/android-sdk}"
    export ANDROID_HOME
    clang="$ANDROID_HOME/ndk/$NDK_VERSION/toolchains/llvm/prebuilt/linux-arm64/bin/clang"
    if [ -x "$clang" ]; then
      echo "ndk-already-installed: $ANDROID_HOME/ndk/$NDK_VERSION"
      exit 0
    fi
    [ "$(uname -m)" != aarch64 ] || fail "NDK is missing and Google's x86_64 sdkmanager cannot run on this ARM64 guest; refusing a destructive reinstall."
    google_gate
    install_ndk
    echo ndk-install-ok
    exit 0
    ;;
esac

export DEBIAN_FRONTEND=noninteractive

apt-get update -qq || fail "apt-get update failed (network?)."
apt-get install -y -qq --no-install-recommends openjdk-21-jdk-headless python3 cmake ninja-build make build-essential git unzip curl \
  ca-certificates xz-utils bzip2 aidl >/dev/null || fail "apt-get could not install the build packages."
java -version 2>&1 | head -n 1 | sed 's/^/  ok  /'
ok "$(python3 --version) · $(cmake --version | head -n 1) · ninja $(ninja --version) · aidl"

# aapt2: Termux's build (current Android), run from here; Debian's own aapt2 is old and is not used
AAPT2="$TERMUX_PREFIX/bin/aapt2"
"$AAPT2" version >/dev/null 2>&1 || fail "Termux's aapt2 does not run inside Debian ($AAPT2)."
ok "aapt2 ($("$AAPT2" version 2>&1 | head -n 1))"

export ANDROID_HOME="$KIT/android-sdk"
ANDROID_JAR="$ANDROID_HOME/platforms/android-35/android.jar"
D8="$ANDROID_HOME/build-tools/35.0.0/d8"
ANDROID_NDK="$ANDROID_HOME/ndk/$NDK_VERSION"
SDKM="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
CLANG="$ANDROID_NDK/toolchains/llvm/prebuilt/linux-arm64/bin/clang"

# The phone's successful build already has these packages. Reuse them; never invoke Google's
# x86_64 command-line-tools binary from this ARM64 Debian guest.
if [ -s "$ANDROID_JAR" ] && [ -x "$D8" ] &&
   [ -f "$ANDROID_NDK/build/cmake/android.toolchain.cmake" ] && [ -x "$CLANG" ]; then
  ok "existing Android 35, Build Tools 35.0.0 and NDK $NDK_VERSION reused; sdkmanager skipped"
else
  [ "$(uname -m)" != aarch64 ] || fail "Android SDK/NDK is incomplete. The installed Google command-line tools are x86_64 and cannot run in this ARM64 guest; refusing to reinstall or replace the working kit."
  google_gate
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
  sh "$ROOT/tools/build/android-sdk.sh" "platforms;android-35" "build-tools;35.0.0" \
    || fail "sdkmanager could not install platforms or build-tools."
  install_ndk
fi

[ -s "$ANDROID_JAR" ] || fail "android.jar is missing."
"$D8" --version >/dev/null 2>&1 || fail "d8 does not run."
P="$ANDROID_NDK/toolchains/llvm/prebuilt"
[ -d "$P/linux-arm64" ] || fail "This NDK has no Linux ARM64 host tools ($P)."
[ -e "$P/linux-x86_64" ] || ln -s linux-arm64 "$P/linux-x86_64"
CLANG="$P/linux-arm64/bin/clang"
"$CLANG" --version >/dev/null 2>&1 || fail "The NDK's clang does not run on this phone ($CLANG)."
printf 'int main(void){return 0;}\n' > /tmp/kit-probe.c && "$CLANG" --target=aarch64-linux-android26 -o /tmp/kit-probe /tmp/kit-probe.c \
  || fail "The NDK cannot build for Android here."

# Rust: the pinned toolchain, the Android targets and cargo-ndk, kept in the kit. Not Google's SDK.
# It runs only after the Google packages, because env.sh below describes a finished kit.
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
