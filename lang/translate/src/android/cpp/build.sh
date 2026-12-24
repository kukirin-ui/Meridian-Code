#!/bin/sh
# Builds libmeridian_lang.so, Core · Translator's engine (Mozilla's Bergamot, the one inside Firefox Translations).
#   sh lang/translate/src/android/cpp/build.sh <out-dir>            Android arm64-v8a, with the NDK in $ANDROID_NDK (CI does this), or
#                                                    on the phone with MERIDIAN_TOOLCHAIN=termux: Termux's clang and
#                                                    tools/build/termux-android.cmake (tools/build/phone-kit.sh)
#   sh lang/translate/src/android/cpp/build.sh <out-dir> host       this computer, to check the code compiles and links
# The engine source is mozilla/translations (inference/) at the commit below, fetched once into $TRANSLATOR_SRC.
# Change the commit only together with a check that the Croatian models in LangPack.java still load (models v1.0).
set -e
# cmake and ninja build the engine; make builds its PCRE2 (ssplit-cpp's ExternalProject runs CMake's default generator)
for t in cmake ninja make; do command -v "$t" >/dev/null || { echo "$t is not installed" >&2; exit 1; }; done
COMMIT=69c16b73f5e907466799d79e14b8df2241479c41
OUT=${1:?out dir}
MODE=${2:-android}
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${TRANSLATOR_SRC:-$HOME/.cache/meridian/mozilla-translations}

if [ ! -f "$SRC/inference/CMakeLists.txt" ] || [ "$(git -C "$SRC" rev-parse HEAD 2>/dev/null)" != "$COMMIT" ]; then
  rm -rf "$SRC"; mkdir -p "$SRC"
  git -C "$SRC" init -q
  git -C "$SRC" remote add origin https://github.com/mozilla/translations
  git -C "$SRC" fetch -q --depth 1 origin "$COMMIT"
  git -C "$SRC" sparse-checkout set inference
  git -C "$SRC" checkout -q FETCH_HEAD
  # only the libraries the engine needs on a CPU (no CUDA, FBGEMM, emsdk or the training tools)
  git -C "$SRC" submodule update --init --depth 1 \
    inference/3rd_party/ssplit-cpp \
    inference/marian-fork/src/3rd_party/sentencepiece \
    inference/marian-fork/src/3rd_party/intgemm \
    inference/marian-fork/src/3rd_party/ruy \
    inference/marian-fork/src/3rd_party/simd_utils
  # Marian's CMake runs "git submodule update --init --recursive" itself: the others stay out
  git -C "$SRC" config -f .gitmodules --get-regexp '\.path$' | while read -r key path; do
    name=${key#submodule.}; name=${name%.path}
    [ -n "$(ls -A "$SRC/$path" 2>/dev/null)" ] || git -C "$SRC" config "submodule.$name.update" none
  done
fi

# clang 20 and newer (Termux's is 21) refuse sentencepiece's "no script" marker, -1 cast to an enum whose values are 0 to
# 255; older clang only warned. 255 is outside the 137 scripts the enum names, so it marks "no script" the same way.
# Changed in the fetched copy only, and only once.
SP_TRAINER="$SRC/inference/marian-fork/src/3rd_party/sentencepiece/src/trainer_interface.cc"
if [ -f "$SP_TRAINER" ] && grep -q 'static_cast<unicode_script::ScriptType>(-1)' "$SP_TRAINER"; then
  sed -i 's/static_cast<unicode_script::ScriptType>(-1)/static_cast<unicode_script::ScriptType>(255)/' "$SP_TRAINER"
fi

BUILD=$OUT/build-$MODE
# CMake 4 refuses projects that ask for less than 3.5, and the engine's third-party parts (ruy's cpuinfo and its clog) still
# do: this lets them configure with today's CMake, Termux's included. The environment form reaches the sub-builds too
# (PCRE2's ExternalProject). https://cmake.org/cmake/help/latest/variable/CMAKE_POLICY_VERSION_MINIMUM.html
CMAKE_POLICY_VERSION_MINIMUM=3.5; export CMAKE_POLICY_VERSION_MINIMUM
mkdir -p "$BUILD"
ROOT=$(cd "$HERE/../../../../.." && pwd)
if [ "$MODE" = host ]; then
  set -- -DBUILD_ARCH=native
elif [ "${MERIDIAN_TOOLCHAIN:-}" = termux ]; then
  set -- -DCMAKE_TOOLCHAIN_FILE="$ROOT/tools/build/termux-android.cmake" -DANDROID_PLATFORM=30 -DBUILD_ARCH=armv8-a
else
  : "${ANDROID_NDK:?set ANDROID_NDK to the Android NDK}"
  set -- -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK/build/cmake/android.toolchain.cmake" -DANDROID_ABI=arm64-v8a \
         -DANDROID_PLATFORM=30 -DANDROID_STL=c++_static -DBUILD_ARCH=armv8-a
fi
cmake -S "$HERE" -B "$BUILD" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DINFERENCE_DIR="$SRC/inference" -DSSPLIT_USE_INTERNAL_PCRE2=ON "$@"
cmake --build "$BUILD" --target meridian_lang -j "$(nproc 2>/dev/null || echo 4)"

LIB=$BUILD/libmeridian_lang.so
if [ "$MODE" != host ] && [ "${MERIDIAN_TOOLCHAIN:-}" = termux ]; then
  llvm-strip --strip-unneeded "$LIB"
  patchelf --remove-rpath "$LIB"
  python3 "$ROOT/tools/build/so_check.py" "$LIB"
elif [ "$MODE" != host ]; then
  "$ANDROID_NDK"/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-strip --strip-unneeded "$LIB"
fi
cp "$LIB" "$OUT/libmeridian_lang.so"
ls -l "$OUT/libmeridian_lang.so"
