#!/bin/sh
# Build one port's ready-made llama-server for Android arm64.
# Usage: tools/build/engine/build-engine.sh <port> <out-dir>
# The port's flags live only in ports/<port>/conf/engine.env. The repository and the commit are read from
# Inventory.java (LLAMA_REPO, LLAMA_REF); they are not copied into this script.
# Two ports with the same flags are the same package:
#   meridian-engine-<gpu|cpu>-<first 12 chars of LLAMA_REF>-android-arm64.tar.gz
# The archive holds bin/llama-server, lib/*.so, LICENSE-llama.cpp and engine.json.
# Nothing here is uploaded.
set -eu
PORT=${1:?port}
OUT=${2:?out-dir}
ROOT=$(CDPATH= cd "$(dirname "$0")/../../.." && pwd)
INV="$ROOT/update/setup/src/main/java/meridian/update/setup/Inventory.java"
ENVF="$ROOT/ports/$PORT/conf/engine.env"
[ -f "$INV" ] || { echo "FAILED Inventory.java is not beside this script"; exit 1; }
[ -f "$ENVF" ] || { echo "FAILED $PORT has no engine.env"; exit 1; }
LLAMA_REPO=$(sed -n 's/.*String LLAMA_REPO = "\([^"]*\)".*/\1/p' "$INV" | head -n 1)
LLAMA_REF=$(sed -n 's/.*String LLAMA_REF = "\([^"]*\)".*/\1/p' "$INV" | head -n 1)
[ -n "$LLAMA_REPO" ] && [ -n "$LLAMA_REF" ] || { echo "FAILED could not read LLAMA_REPO and LLAMA_REF"; exit 1; }
case "$LLAMA_REF" in *[!0-9a-f]*|'' ) echo "FAILED LLAMA_REF is not a commit"; exit 1 ;; esac
FLAGS=$(grep -v '^[[:space:]]*#' "$ENVF" | tr '\n' ' ' | sed 's/  */ /g; s/^ //; s/ $//')
[ -n "$FLAGS" ] || { echo "FAILED $ENVF has no flags"; exit 1; }
# gpu when this port's flags ask for Vulkan; otherwise the CPU package. OpenCL is built only when the flags ask.
KIND=cpu
case " $FLAGS " in *" -DGGML_VULKAN=ON "*|*" -DGGML_VULKAN=ON") KIND=gpu ;; esac
case " $FLAGS " in *" -DGGML_VULKAN=OFF "*) KIND=cpu ;; esac
# android-28, not 24: the NDK's libvulkan.so stub is in the API 28 sysroot, and every armv8.6-a phone
# (the only phones that can run this package) is Android 10 or newer. c++_static so the package needs no
# libc++_shared.so from outside. Shared libraries because each port keeps its own lib/*.so; the owner's
# measured build was static, and that is a phone-side choice this package format does not use.
API=28
NDK=${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}
if [ -z "$NDK" ]; then
  for d in "$HOME"/Android/Sdk/ndk/* /opt/android-ndk* /opt/android-sdk/ndk/*; do
    [ -d "$d" ] && NDK=$d
  done
fi
[ -n "$NDK" ] && [ -f "$NDK/build/cmake/android.toolchain.cmake" ] || { echo "FAILED set ANDROID_NDK_HOME to the Android NDK"; exit 1; }
HOST=$(uname -s | tr 'A-Z' 'a-z')-$(uname -m)
case "$HOST" in linux-x86_64|linux-aarch64|darwin-arm64|darwin-x86_64) ;; *) HOST=linux-x86_64 ;; esac
TOOL="$NDK/toolchains/llvm/prebuilt/$HOST"
[ -d "$TOOL" ] || { echo "FAILED the NDK has no prebuilt toolchain at $TOOL"; exit 1; }
VULKAN=""
for c in "$TOOL/sysroot/usr/lib/aarch64-linux-android/$API/libvulkan.so" "$TOOL/sysroot/usr/lib/aarch64-linux-android/libvulkan.so"; do
  [ -f "$c" ] && VULKAN=$c && break
done
NDK_REV=$(sed -n 's/^Pkg.Revision *= *//p' "$NDK/source.properties" 2>/dev/null | head -n 1 || true)
SHORT=$(printf '%s' "$LLAMA_REF" | cut -c1-12)
mkdir -p "$OUT"
STAGE="$OUT/stage-$KIND"
BUILD="$OUT/build-$KIND"
SRC="$OUT/src/llama.cpp"
rm -rf "$STAGE"
mkdir -p "$STAGE/bin" "$STAGE/lib" "$OUT/src"
if [ ! -d "$SRC/.git" ]; then
  rm -rf "$SRC"
  git init "$SRC" >/dev/null
  git -C "$SRC" remote add origin "$LLAMA_REPO"
fi
git -C "$SRC" fetch --depth 1 origin "$LLAMA_REF"
git -C "$SRC" checkout --detach FETCH_HEAD
HAVE=$(git -C "$SRC" rev-parse HEAD)
[ "$HAVE" = "$LLAMA_REF" ] || { echo "FAILED llama.cpp is $HAVE, not $LLAMA_REF"; exit 1; }
cp -f "$SRC/LICENSE" "$STAGE/LICENSE-llama.cpp"
EXTRA=""
case " $FLAGS " in
  *" -DGGML_VULKAN=ON "*)
    [ -n "$VULKAN" ] || { echo "FAILED the NDK has no libvulkan.so to link"; exit 1; }
    command -v glslc >/dev/null 2>&1 || { echo "FAILED glslc is required so Vulkan shaders are compiled on this machine"; exit 1; }
    EXTRA="-DGGML_VULKAN=ON -DVulkan_LIBRARY=$VULKAN -DVulkan_GLSLC_EXECUTABLE=$(command -v glslc)"
    ;;
esac
case " $FLAGS " in
  *" -DGGML_OPENCL=ON "*)
    # Android's NDK has no OpenCL. The Khronos ICD loader is built into lib/ and, on Android, reads the
    # vendor list at /system/vendor/Khronos/OpenCL/vendors (one text file per driver, naming the vendor .so).
    # No engine.env asks for this today; the branch is here so a port that does ask gets that loader.
    ICD_REF=0681b9e7c4dca4ce378cf09dbf299de28ff545ac
    ICD="$OUT/src/OpenCL-ICD-Loader"
    if [ ! -d "$ICD/.git" ]; then git clone --depth 1 https://github.com/KhronosGroup/OpenCL-ICD-Loader "$ICD"; fi
    git -C "$ICD" fetch --depth 1 origin "$ICD_REF"
    git -C "$ICD" checkout --detach FETCH_HEAD
    cmake -S "$ICD" -B "$OUT/build-icd" -G Ninja \
      -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
      -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-$API -DANDROID_STL=c++_static \
      -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=ON \
      -DCMAKE_SHARED_LINKER_FLAGS="-Wl,-z,max-page-size=16384 -Wl,-z,common-page-size=16384" -DCMAKE_EXE_LINKER_FLAGS="-Wl,-z,max-page-size=16384 -Wl,-z,common-page-size=16384"
    cmake --build "$OUT/build-icd" --parallel "${MERIDIAN_BUILD_JOBS:-2}"
    found=$(find "$OUT/build-icd" -name 'libOpenCL.so' | head -n 1)
    [ -n "$found" ] || { echo "FAILED the OpenCL ICD loader did not build"; exit 1; }
    cp -f "$found" "$STAGE/lib/libOpenCL.so"
    EXTRA="$EXTRA -DGGML_OPENCL=ON -DOpenCL_LIBRARY=$STAGE/lib/libOpenCL.so"
    ;;
esac
cmake -S "$SRC" -B "$BUILD" -G Ninja \
  -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-$API -DANDROID_STL=c++_static \
  -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=ON \
  -DCMAKE_SHARED_LINKER_FLAGS="-Wl,-z,max-page-size=16384 -Wl,-z,common-page-size=16384" -DCMAKE_EXE_LINKER_FLAGS="-Wl,-z,max-page-size=16384 -Wl,-z,common-page-size=16384" \
  -DLLAMA_BUILD_SERVER=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
  $EXTRA $FLAGS
cmake --build "$BUILD" --target llama-server --parallel "${MERIDIAN_BUILD_JOBS:-2}"
if [ -f "$BUILD/bin/llama-server" ]; then cp -f "$BUILD/bin/llama-server" "$STAGE/bin/llama-server"
elif [ -f "$BUILD/llama-server" ]; then cp -f "$BUILD/llama-server" "$STAGE/bin/llama-server"
else echo "FAILED llama-server was not produced"; exit 1; fi
chmod 755 "$STAGE/bin/llama-server"
find "$BUILD" -type f \( -name '*.so' -o -name '*.so.*' \) | while IFS= read -r f; do
  cp -f "$f" "$STAGE/lib/$(basename "$f")"
done
# engine.json: the pin, the NDK, the flags, and each file's sha256. readelf NEEDED is recorded when readelf exists.
python3 - "$STAGE" "$LLAMA_REF" "$NDK_REV" "$API" "$FLAGS" <<'PY'
import hashlib, json, os, subprocess, sys
stage, ref, ndk, api, flags = sys.argv[1:]
files, needed = {}, {}
for dirpath, _, names in os.walk(stage):
    for n in sorted(names):
        if n == "engine.json":
            continue
        p = os.path.join(dirpath, n)
        rel = os.path.relpath(p, stage).replace(os.sep, "/")
        h = hashlib.sha256()
        with open(p, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        files[rel] = h.hexdigest()
        if rel.endswith(".json") or rel.startswith("LICENSE"):
            continue
        try:
            out = subprocess.check_output(["readelf", "-d", p], text=True, stderr=subprocess.DEVNULL)
        except (OSError, subprocess.CalledProcessError):
            continue
        need = []
        for line in out.splitlines():
            if "(NEEDED)" in line and "[" in line:
                need.append(line.split("[", 1)[1].split("]", 1)[0])
        if need:
            needed[rel] = need
            print(rel + ": " + " ".join(need))
json.dump({"llamaRef": ref, "ndk": ndk, "platform": "android-" + api, "stl": "c++_static",
           "flags": flags, "files": files, "needed": needed},
          open(os.path.join(stage, "engine.json"), "w"), indent=2, sort_keys=True)
PY
TAR="$OUT/meridian-engine-$KIND-$SHORT-android-arm64.tar.gz"
rm -f "$TAR"
tar -C "$STAGE" -czf "$TAR" bin lib LICENSE-llama.cpp engine.json
echo "OK $TAR"
