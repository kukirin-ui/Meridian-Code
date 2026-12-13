#!/usr/bin/env bash
# Build the Android Common Kernel's GKI configuration (Image and modules) on a GitHub ubuntu runner, with clang and lld.
# Writes $OUT/results.json and the end of the build log.
set -u
OUT="${OUT:-out}"; BRANCH="${BRANCH:-android16-6.12}"; mkdir -p "$OUT"; H="$(cd "$(dirname "$0")" && pwd)"; R() { python3 "$H/result.py" "$@"; }
case "$BRANCH" in android[0-9]*-[0-9]*.[0-9]*|android-mainline) ;; *) R run.kbuild "Full kernel build (make Image + modules)" BLOCKED NONE "Not a common kernel branch: $BRANCH"; exit 0;; esac
sudo apt-get update -qq >/dev/null && sudo apt-get install -y -qq clang lld llvm bc bison flex libssl-dev libelf-dev cpio >"$OUT/apt.log" 2>&1
if ! git clone -q --depth 1 -b "$BRANCH" https://github.com/aosp-mirror/kernel_common.git ack >"$OUT/clone.log" 2>&1; then R run.kbuild "Full kernel build (make Image + modules)" BLOCKED NONE "The common kernel ($BRANCH) could not be fetched." "$OUT/clone.log"; exit 0; fi
C=$(git -C ack rev-parse HEAD); T0=$(date +%s)
make -C ack ARCH=arm64 LLVM=1 gki_defconfig >"$OUT/build.log" 2>&1
if make -C ack ARCH=arm64 LLVM=1 -j"$(nproc)" Image modules >>"$OUT/build.log" 2>&1; then
  S=$(( $(date +%s) - T0 )); M=$(find ack -name '*.ko' | wc -l); ls -l ack/arch/arm64/boot/Image >>"$OUT/build.log"
  R run.kbuild "Full kernel build (make Image + modules)" PASS HOST "$BRANCH @ ${C:0:12}: Image and $M modules built in ${S} s (clang $(clang --version | head -n1 | grep -o '[0-9]*\.[0-9]*\.[0-9]*' | head -n1))." "$OUT/build.log"
else
  grep -nE 'error:|Error [0-9]' "$OUT/build.log" | head -n 40 >"$OUT/errors.txt"
  R run.kbuild "Full kernel build (make Image + modules)" FAIL HOST "$BRANCH @ ${C:0:12}: the build stopped; the first errors are in the log." "$OUT/errors.txt"
fi
tail -n 200 "$OUT/build.log" >"$OUT/build-tail.log"; rm -f "$OUT/build.log"; exit 0
