#!/bin/sh
# Builds libmeridian_spake2.so, the pairing library (BoringSSL SPAKE2, the same one adbd uses).
#   sh tools/build/build-spake2.sh <out-dir>
# The BoringSSL archive is the pin in tools/build/natives.json. The .so is not committed.
# Needs cmake and ninja, and the NDK in ANDROID_NDK (Core's workflow installs them) or, on the phone,
# MERIDIAN_TOOLCHAIN=termux: Termux's clang with tools/build/termux-android.cmake (tools/build/phone-kit.sh).
set -e
OUT=${1:?out dir}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
TERMUX=no; [ "${MERIDIAN_TOOLCHAIN:-}" = termux ] && TERMUX=yes
[ "$TERMUX" = yes ] || : "${ANDROID_NDK:?set ANDROID_NDK to the Android NDK, or MERIDIAN_TOOLCHAIN=termux on the phone}"
command -v cmake >/dev/null || { echo "cmake is not installed" >&2; exit 1; }
command -v ninja >/dev/null || { echo "ninja is not installed" >&2; exit 1; }

mkdir -p "$OUT"
PRE=$OUT/boringssl
rm -rf "$PRE"
python3 - "$ROOT/tools/build/natives.json" "$PRE" << 'PY'
import hashlib, json, os, shutil, sys, urllib.request, zipfile
pin = json.load(open(sys.argv[1]))
spec = pin["spake2"]
maven = pin["maven"][spec["maven"]]
digest, url = maven["sha256"], maven["url"]
cache = os.environ.get("MERIDIAN_CACHE", os.path.join(os.path.expanduser("~"), ".cache", "meridian"))
dest = os.path.join(cache, "dl", digest)
def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()
if not (os.path.isfile(dest) and sha(dest) == digest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + ".part"
    urllib.request.urlretrieve(url, tmp)
    got = sha(tmp)
    if got != digest:
        os.remove(tmp)
        sys.exit("sha256 mismatch for %s\n  pinned %s\n  got    %s" % (spec["maven"], digest, got))
    os.replace(tmp, dest)
pre = sys.argv[2]
os.makedirs(pre, exist_ok=True)
with zipfile.ZipFile(dest) as z:
    inc = "prefab/modules/crypto_static/include/"
    lib = "prefab/modules/crypto_static/libs/android.arm64-v8a/libcrypto_static.a"
    if lib not in z.namelist():
        sys.exit("boringssl archive has no " + lib)
    os.makedirs(os.path.join(pre, "include"), exist_ok=True)
    for name in z.namelist():
        if not name.startswith(inc) or name.endswith("/"): continue
        rel = name[len(inc):]
        target = os.path.join(pre, "include", rel)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with z.open(name) as src, open(target, "wb") as dst: shutil.copyfileobj(src, dst)
    with z.open(lib) as src, open(os.path.join(pre, "libcrypto_static.a"), "wb") as dst:
        shutil.copyfileobj(src, dst)
print("boringssl %s" % digest[:12])
PY

BUILD=$OUT/build
if [ "$TERMUX" = yes ]; then
  set -- -DCMAKE_TOOLCHAIN_FILE="$ROOT/tools/build/termux-android.cmake" -DANDROID_PLATFORM=26
  BIN=$(dirname "$(command -v llvm-strip)")
else
  set -- -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=26 -DANDROID_STL=c++_static
  BIN="$ANDROID_NDK"/toolchains/llvm/prebuilt/linux-x86_64/bin
fi
cmake -S "$ROOT/phone/elevation/src/android/cpp" -B "$BUILD" -G Ninja -DCMAKE_BUILD_TYPE=Release "$@" -DBORINGSSL_ROOT="$PRE"
cmake --build "$BUILD" --target meridian_spake2 -j "$(nproc 2>/dev/null || echo 4)"

LIB=$BUILD/libmeridian_spake2.so
"$BIN/llvm-strip" --strip-unneeded "$LIB"
[ "$TERMUX" = no ] || patchelf --remove-rpath "$LIB"
"$BIN/llvm-nm" -D "$LIB" | grep -q "Java_com_meridian_core_elevation_crypto_Spake2Context_nativeNew"
python3 "$ROOT/tools/build/so_check.py" "$LIB"
cp "$LIB" "$OUT/libmeridian_spake2.so"
ls -l "$OUT/libmeridian_spake2.so"
