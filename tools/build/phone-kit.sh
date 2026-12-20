#!/bin/sh
# Termux: everything the five Meridian apps need to build and test on this phone, in one command, once. Termux only:
# no proot-distro, no Debian, no second Linux inside the phone (the owner, 2026-12-20).
#   sh tools/build/phone-kit.sh
# It installs, then checks each piece runs:
#   Termux    openjdk-21, gradle, aapt2, aidl, d8, apksigner, clang, lld, llvm, ndk-sysroot, cmake, ninja, make, rust,
#             python, python-cryptography, nodejs, git, gh, unzip, curl (Termux's own packages, open source)
#   Google    android.jar of platforms;android-35, the one file that needs Google's SDK licence. It is fetched only
#             after the licence is accepted, checked against the SHA-1 in Google's package list, and kept in the kit.
# No NDK: Termux's clang runs on Android and builds for Android itself, with the NDK's own headers (ndk-sysroot) and
# 16 KB pages (tools/build/termux-android.cmake). C++ libraries use libc++_shared.so, which Termux has from the NDK;
# the APK carries it (tools/build/android_deps.py). Rust is Termux's rust; it builds for this phone directly.
# Everything Meridian keeps lives in ~/meridian-kit; ~/meridian-kit/env.sh records the kit.
# Build: sh tools/build/phone-build.sh (all five) or sh tools/build/phone-build-core.sh (Core only).
# Test everything: sh tools/check/phone-test.sh. Release: sh tools/release-all.sh phone.
#
# The licence: the marker ~/meridian-kit/.sdk-licence-accepted holds the licence id and the hash sdkmanager compares
# (SHA-1 of the licence value): android-sdk-license 24333f8a63b6825ea9c5514f83c2829b004d1fee
# MF_SDK_LICENCE=accepted is a claim by the process that started this script (Labs sets it only after its checkbox);
# any other value is a refusal. Without either, the owner is asked in the terminal.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
fail() { echo "ERROR: $*" >&2; exit 1; }
ok() { echo "  ok  $*"; }
KIT=${KIT:-$HOME/meridian-kit}
SDK_LICENCE_URL=https://dl.google.com/android/repository/repository2-3.xml
SDK_LIC_ID=android-sdk-license
SDK_LIC_HASH=24333f8a63b6825ea9c5514f83c2829b004d1fee
MARKER="$KIT/.sdk-licence-accepted"
PACKAGES="openjdk-21 gradle aapt2 aidl d8 apksigner clang lld llvm ndk-sysroot patchelf cmake ninja make rust python python-cryptography python-pillow python-numpy nodejs git gh unzip curl"

marker_ok() { [ -f "$MARKER" ] && grep -qx "$SDK_LIC_ID $SDK_LIC_HASH" "$MARKER"; }
record_marker() { mkdir -p "$KIT"; printf '%s\n' "$SDK_LIC_ID $SDK_LIC_HASH" > "$MARKER"; }
# dash aborts the script if a failing exec of /dev/tty is not inside a conditional. A subshell open is the probe.
have_tty() { ( : <>/dev/tty ) 2>/dev/null; }

google_gate() {
  if marker_ok; then echo "SDK licence already recorded ($SDK_LIC_ID)."; return 0; fi
  case "${MF_SDK_LICENCE-}" in
    accepted)
      record_marker
      echo "SDK licence recorded from MF_SDK_LICENCE=accepted. That word is a claim by the process that started this script, not a signature."
      return 0 ;;
    "") ;;
    *) fail "MF_SDK_LICENCE=${MF_SDK_LICENCE-} is not acceptance. The only accepted word is accepted. Nothing of Google's was fetched." ;;
  esac
  if have_tty || [ -t 0 ]; then
    echo
    echo "The next download is Google's: android.jar of platforms;android-35 (the Android SDK Platform)."
    echo "Its licence text is published at:"
    echo "  $SDK_LICENCE_URL"
    echo "  $SDK_LIC_ID — This is the Android Software Development Kit License Agreement"
    echo "Termux's packages are already installed and are not Google's SDK. Nothing of Google's has been fetched yet."
    printf 'Accept that licence? (y/N) '
    ANS=""
    if have_tty; then read -r ANS < /dev/tty || true; else read -r ANS || true; fi
    ANS=$(printf '%s' "$ANS" | tr -d '\r')
    case "$ANS" in
      y|Y) record_marker; echo "Licence recorded."; return 0 ;;
      *) fail "Not accepted. Nothing of Google's was fetched." ;;
    esac
  fi
  fail "Google's SDK licence has not been accepted, and there is no terminal to ask in. Tick the box in Labs, or run sh tools/build/phone-kit.sh in Termux. Nothing of Google's was fetched."
}

# Test hook: the licence gate alone, before any package or download. The real install does not set MF_KIT_CHECK.
if [ "${MF_KIT_CHECK-}" = licence ]; then google_gate; echo licence-gate-ok; exit 0; fi

[ "$(uname -m)" = aarch64 ] || fail "This kit is for ARM64 phones; this one is $(uname -m)."
[ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ] || fail "Run it in Termux."
mkdir -p "$KIT"

echo "[1/4] Termux's packages"
# shellcheck disable=SC2086 # the package names, split on purpose
pkg install -y $PACKAGES || fail "pkg could not install the build packages (try: termux-change-repo, then run this again)."
java -version 2>&1 | head -n 1 | sed 's/^/  ok  /'
ok "$(gradle --version 2>/dev/null | sed -n 's/^Gradle /gradle /p' | head -n 1)"
ok "$(python3 --version) · node $(node --version) · $(cmake --version | head -n 1) · ninja $(ninja --version)"
ok "$(rustc --version) · $(cargo --version)"
"$PREFIX/bin/aapt2" version >/dev/null 2>&1 || fail "aapt2 does not run."
command -v d8 >/dev/null 2>&1 || fail "d8 is not installed."
command -v aidl >/dev/null 2>&1 || fail "aidl is not installed."
[ -s "$PREFIX/lib/libc++_shared.so" ] || fail "libc++_shared.so is missing (pkg install libc++)."
[ -f "$PREFIX/include/jni.h" ] || fail "jni.h is missing (pkg install ndk-sysroot)."
ok "aapt2 · d8 · aidl · apksigner · libc++_shared.so · jni.h"

# the page checks' own tools (acorn, eslint-scope, globals), pinned by tools/package-lock.json, as the check workflow does
npm ci --prefix "$ROOT/tools" --no-audit --no-fund >/dev/null || fail "npm could not install the page checks' tools (tools/package-lock.json)."
ok "the page checks' tools (npm ci --prefix tools)"

echo "[2/4] Termux's clang builds for Android (16 KB pages)"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
printf '#include <jni.h>\n#include <string>\nextern "C" JNIEXPORT jint JNI_OnLoad(JavaVM*, void*) { std::string s("ok"); return s.size() ? JNI_VERSION_1_6 : 0; }\n' > "$T/probe.cpp"
clang++ -shared -fPIC -o "$T/libprobe.so" "$T/probe.cpp" -Wl,-z,max-page-size=16384 -Wl,-z,common-page-size=16384 \
  || fail "clang++ cannot build an Android library here."
# Termux's clang may write a run path into Termux (its own programs need one); an app's library must not carry it
patchelf --remove-rpath "$T/libprobe.so" || fail "patchelf could not remove the run path."
python3 "$ROOT/tools/build/so_check.py" "$T/libprobe.so" || fail "The probe library breaks Android's rules (the FAIL lines above say why)."
ok "clang $(clang --version | head -n 1 | sed 's/.*version \([0-9.]*\).*/\1/')"

echo "[3/4] android.jar (Google, after the licence)"
JAR_DIR="$KIT/android-35"
ANDROID_JAR="$JAR_DIR/android.jar"
if [ -s "$ANDROID_JAR" ]; then
  ok "android.jar is already here"
else
  google_gate
  curl -fsSL -o "$T/repo.xml" "$SDK_LICENCE_URL" || fail "Could not download Google's package list."
  set -- $(python3 - "$T/repo.xml" << 'PY'
import re, sys
s = open(sys.argv[1], encoding="utf-8").read()
m = re.search(r'<remotePackage path="platforms;android-35">(.*?)</remotePackage>', s, re.S)
if not m: sys.exit(0)
a = re.search(r"<archive>(.*?)</archive>", m.group(1), re.S).group(1)
print(re.search(r"<url>([^<]+)</url>", a).group(1), re.search(r'<checksum type="sha1">(\w+)', a).group(1))
PY
)
  [ -n "${1:-}" ] && [ -n "${2:-}" ] || fail "Google's package list has no platforms;android-35."
  echo "  downloading $1"
  curl -fsSL -o "$T/platform.zip" "https://dl.google.com/android/repository/$1" || fail "Could not download $1."
  echo "$2  $T/platform.zip" | sha1sum -c --quiet - || fail "$1 does not match the SHA-1 in Google's package list."
  mkdir -p "$JAR_DIR"
  python3 - "$T/platform.zip" "$ANDROID_JAR" << 'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    names = [n for n in z.namelist() if n.count("/") == 1 and n.endswith("/android.jar")]
    if not names: sys.exit("the platform archive has no android.jar")
    open(sys.argv[2], "wb").write(z.read(names[0]))
PY
  ok "android.jar ($(wc -c < "$ANDROID_JAR" | tr -d ' ') bytes)"
fi

echo "[4/4] $KIT/env.sh"
cat > "$KIT/env.sh" << EOF
# written by tools/build/phone-kit.sh; read by tools/build/phone-build.sh and tools/check/phone-test.sh, in Termux
export MERIDIAN_TOOLCHAIN=termux
export ANDROID_JAR="$ANDROID_JAR"
export D8="$PREFIX/bin/d8"
export AAPT2="$PREFIX/bin/aapt2"
export AIDL="$PREFIX/bin/aidl"
EOF
ok "$KIT/env.sh"
echo
echo "Ready. Build the five apps: sh tools/build/phone-build.sh   Test everything: sh tools/check/phone-test.sh"
