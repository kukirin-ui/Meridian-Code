#!/bin/sh
# Build one port's ready-made llama-server for Android arm64.
# Usage: tools/build/engine/build-engine.sh <port> <out-dir>
# The port's flags live only in ports/<port>/conf/engine.env. The repository and the commit are read from
# Inventory.java (LLAMA_REPO, LLAMA_REF); they are not copied into this script.
# Two ports with the same flags are the same package:
#   meridian-engine-<gpu|cpu|moe>-<first 12 chars of LLAMA_REF>-<first 6 of the patches' sha256>-android-arm64.tar.gz
# The archive holds bin/llama-server (one file, everything of ours linked in), an empty lib/, LICENSE-llama.cpp and engine.json.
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
# a port whose engine comes from another source names it in its engine.env (REPO=, REF=); patches/ is for llama.cpp, patches-moe/ for that one
OWNREPO=$(sed -n 's/^REPO=//p' "$ENVF" | head -n 1); OWNREF=$(sed -n 's/^REF=//p' "$ENVF" | head -n 1)
if [ -n "$OWNREPO" ]; then
  LLAMA_REPO=$OWNREPO; LLAMA_REF=$OWNREF
  case "$LLAMA_REPO" in https://github.com/*/*) ;; *) echo "FAILED REPO of $ENVF is not a GitHub address"; exit 1 ;; esac
  printf '%s' "$LLAMA_REF" | grep -qE '^[0-9a-f]{40}$' || { echo "FAILED REF of $ENVF is not a whole commit"; exit 1; }
fi
FLAGS=$(grep -v '^[[:space:]]*#' "$ENVF" | grep -v '^RE[PF]O*=' | tr '\n' ' ' | sed 's/  */ /g; s/^ //; s/ $//')
[ -n "$FLAGS" ] || { echo "FAILED $ENVF has no flags"; exit 1; }
# gpu when this port's flags ask for Vulkan; otherwise the CPU package. OpenCL is built only when the flags ask.
KIND=cpu
case " $FLAGS " in *" -DGGML_VULKAN=ON "*|*" -DGGML_VULKAN=ON") KIND=gpu ;; esac
case " $FLAGS " in *" -DGGML_VULKAN=OFF "*) KIND=cpu ;; esac
[ -z "$OWNREPO" ] || KIND=moe
# android-28, not 24: the NDK's libvulkan.so stub is in the API 28 sysroot, and every armv8.6-a phone
# (the only phones that can run this package) is Android 10 or newer. One static program, as in the owner's measured build:
# c++_static is only right for one binary (NDK, C++ library support), and nothing has to be found on the phone. Without OpenMP:
# the NDK's libomp.so is not on a phone, and llama.cpp's own threads do the same work (docs/android.md builds it so too).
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
SHORT=$(printf '%s' "$LLAMA_REF" | cut -c1-12)-$(cat "$ROOT"/tools/build/engine/patches/*.patch | sha256sum | cut -c1-6)
[ -z "$OWNREPO" ] || SHORT=$(printf '%s' "$LLAMA_REF" | cut -c1-12)-$({ printf '%s' "$FLAGS"; cat "$ROOT"/tools/build/engine/patches-moe/*.patch; } | sha256sum | cut -c1-6)
mkdir -p "$OUT"
STAGE="$OUT/stage-$KIND"
BUILD="$OUT/build-$KIND"
SRC="$OUT/src/llama.cpp"; [ -z "$OWNREPO" ] || SRC="$OUT/src/$(basename "$LLAMA_REPO")"
rm -rf "$STAGE"
mkdir -p "$STAGE/bin" "$STAGE/lib" "$OUT/src"
if [ ! -d "$SRC/.git" ]; then
  rm -rf "$SRC"
  git init "$SRC" >/dev/null
  git -C "$SRC" remote add origin "$LLAMA_REPO"
fi
git -C "$SRC" fetch --depth 1 origin "$LLAMA_REF"
git -C "$SRC" rev-parse -q --verify HEAD >/dev/null && git -C "$SRC" reset -q --hard   # our patches from the last build would hold back another commit
git -C "$SRC" checkout -q --detach FETCH_HEAD
HAVE=$(git -C "$SRC" rev-parse HEAD)
[ "$HAVE" = "$LLAMA_REF" ] || { echo "FAILED llama.cpp is $HAVE, not $LLAMA_REF"; exit 1; }
# ours on top of the pinned commit (patches/*.patch): the source is set back first, so a patch is never applied twice
git -C "$SRC" reset -q --hard "$LLAMA_REF"
PATCHES="$ROOT/tools/build/engine/patches"; [ -z "$OWNREPO" ] || PATCHES="$PATCHES-moe"
git -C "$SRC" clean -fdq
for p in "$PATCHES"/*.patch; do
  [ -f "$p" ] || continue
  git -C "$SRC" apply "$p" || { echo "FAILED $(basename "$p") does not fit llama.cpp $LLAMA_REF"; exit 1; }
done
cp -f "$SRC/LICENSE" "$STAGE/LICENSE-llama.cpp"
EXTRA=""
# Android 15+ 16 KB pages: every .so and executable this script links (the OpenCL loader and llama-server)
PAGE16="-Wl,-z,max-page-size=16384 -Wl,-z,common-page-size=16384"
case " $FLAGS " in
  *" -DGGML_VULKAN=ON "*)
    [ -n "$VULKAN" ] || { echo "FAILED the NDK has no libvulkan.so to link"; exit 1; }
    command -v glslc >/dev/null 2>&1 || { echo "FAILED glslc is required so Vulkan shaders are compiled on this machine"; exit 1; }
    # the shaders a compiler cannot read are left out without an error, and the phone then runs slower ones for good
    for t in coopmat integer_dot bfloat16; do
      glslc -o /dev/null -fshader-stage=compute --target-env=vulkan1.3 "$SRC/ggml/src/ggml-vulkan/vulkan-shaders/feature-tests/$t.comp" >/dev/null 2>&1 \
        || { echo "FAILED this glslc is too old for $t (the NDK's own is from 2022): take a current shaderc"; exit 1; }
    done
    headers() { # NAME COMMIT: Khronos headers, pinned; the NDK has no vulkan.hpp and no SPIR-V headers
      [ -d "$OUT/src/$1/.git" ] || { git init "$OUT/src/$1" >/dev/null; git -C "$OUT/src/$1" remote add origin "https://github.com/KhronosGroup/$1"; }
      git -C "$OUT/src/$1" fetch -q --depth 1 origin "$2"; git -C "$OUT/src/$1" checkout -q --detach FETCH_HEAD
    }
    headers Vulkan-Headers b32b336a4e540ca06c830c48deee337b6f5bca20
    headers SPIRV-Headers ce4f29cd5a7b810166292fcf2bb0f7fb9918c60e
    cmake -S "$OUT/src/SPIRV-Headers" -B "$OUT/build-spirv" -DCMAKE_INSTALL_PREFIX="$OUT/spirv" >/dev/null
    cmake --install "$OUT/build-spirv" >/dev/null
    SPIRV=$(CDPATH= cd "$OUT/spirv" && find "$PWD" -name SPIRV-HeadersConfig.cmake -exec dirname {} \; | head -n 1)
    VKH=$(CDPATH= cd "$OUT/src/Vulkan-Headers/include" && pwd)
    EXTRA="-DGGML_VULKAN=ON -DVulkan_LIBRARY=$VULKAN -DVulkan_INCLUDE_DIR=$VKH -DSPIRV-Headers_DIR=$SPIRV -DVulkan_GLSLC_EXECUTABLE=$(command -v glslc)"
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
      -DCMAKE_SHARED_LINKER_FLAGS="$PAGE16" -DCMAKE_EXE_LINKER_FLAGS="$PAGE16"
    cmake --build "$OUT/build-icd" --parallel "${MERIDIAN_BUILD_JOBS:-2}"
    found=$(find "$OUT/build-icd" -name 'libOpenCL.so' | head -n 1)
    [ -n "$found" ] || { echo "FAILED the OpenCL ICD loader did not build"; exit 1; }
    cp -f "$found" "$STAGE/lib/libOpenCL.so"
    EXTRA="$EXTRA -DGGML_OPENCL=ON -DOpenCL_LIBRARY=$STAGE/lib/libOpenCL.so"
    ;;
esac
# threads: llama.cpp's own; ik_llama.cpp works with OpenMP, whose library is linked into the program (none is on a phone)
OMP="-DGGML_OPENMP=OFF"; EXAMPLES=OFF
if [ "$KIND" = moe ]; then
  EXAMPLES=ON   # its server is one of them
  A=$(find "$TOOL/lib" -path '*linux/aarch64/libomp.a' | head -n 1); [ -n "$A" ] || { echo "FAILED the NDK has no libomp.a"; exit 1; }
  OMP="-DGGML_OPENMP=ON -DOpenMP_C_FLAGS=-fopenmp -DOpenMP_CXX_FLAGS=-fopenmp -DOpenMP_C_LIB_NAMES=omp -DOpenMP_CXX_LIB_NAMES=omp -DOpenMP_omp_LIBRARY=$A"
fi
cmake -S "$SRC" -B "$BUILD" -G Ninja \
  -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-$API -DANDROID_STL=c++_static \
  -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DCMAKE_SHARED_LINKER_FLAGS="$PAGE16" -DCMAKE_EXE_LINKER_FLAGS="$PAGE16" \
  -DLLAMA_BUILD_SERVER=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=$EXAMPLES \
  $EXTRA $OMP $FLAGS
cmake --build "$BUILD" --target llama-server --parallel "${MERIDIAN_BUILD_JOBS:-2}"
if [ -f "$BUILD/bin/llama-server" ]; then cp -f "$BUILD/bin/llama-server" "$STAGE/bin/llama-server"
elif [ -f "$BUILD/llama-server" ]; then cp -f "$BUILD/llama-server" "$STAGE/bin/llama-server"
else echo "FAILED llama-server was not produced"; exit 1; fi
chmod 755 "$STAGE/bin/llama-server"
"$TOOL/bin/llvm-strip" --strip-all "$STAGE/bin/llama-server"
# only what every phone has: anything else would first be missed on the owner's phone
BAD=$("$TOOL/bin/llvm-readelf" -d "$STAGE/bin/llama-server" | sed -n 's/.*(NEEDED).*\[\(.*\)\].*/\1/p' | grep -vxE 'lib(c|m|dl|log|android|vulkan|OpenCL)\.so' || true)
[ -z "$BAD" ] || { echo "FAILED llama-server needs libraries that are not on a phone: $BAD"; exit 1; }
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
