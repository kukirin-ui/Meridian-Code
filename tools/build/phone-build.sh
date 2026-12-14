#!/bin/sh
# Termux: builds the five Meridian apps on this phone, unsigned, with the kit tools/build/phone-kit.sh installed.
#   sh tools/build/phone-build.sh [OUT]       OUT defaults to ~/mapk
# Writes OUT/meridian-<app>-<version>-unsigned.apk for core, chat, gaming, parallel, nullcloud and OUT/SHA256SUMS.txt.
# tools/release-all.sh OUT then signs, publishes and installs them (sh tools/release-all.sh phone does both).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
fail() { echo "ERROR: $*" >&2; exit 1; }
KIT="$HOME/meridian-kit"
[ -s "$KIT/env.sh" ] || fail "The build kit is not installed: sh tools/build/phone-kit.sh"
OUT=${1:-$HOME/mapk}
mkdir -p "$OUT"
OUT=$(CDPATH= cd -- "$OUT" && pwd)
proot-distro login debian --shared-tmp --bind "$HOME:$HOME" --bind "$PREFIX:$PREFIX" -- sh -c '
  set -eu
  . "$1/env.sh"; cd "$2"; out="$3"
  rm -f "$out"/meridian-*-unsigned.apk "$out/SHA256SUMS.txt"
  for app in core chat gaming parallel nullcloud; do
    echo "== $app"
    case $app in
      core) sh tools/build/build-core.sh "$out" ;;
      chat) sh tools/build/build-chat.sh "$out" ;;
      *) sh tools/build/build-app.sh "$app" "$out" ;;
    esac
  done
  cd "$out" && sha256sum meridian-*-unsigned.apk > SHA256SUMS.txt
' sh "$KIT" "$ROOT" "$OUT" || fail "The build stopped; the lines above say where."
echo
cat "$OUT/SHA256SUMS.txt"
echo "Built in $OUT. Sign, publish and install: sh tools/release-all.sh $OUT"
