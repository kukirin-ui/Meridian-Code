#!/bin/sh
# Reproducible Core-only build using the same proven kit and prebuilt Translator library.
#   sh tools/build/phone-build-core.sh [OUT]
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
OUT=${1:-$HOME/mapk}
exec sh "$HERE/phone-build.sh" core "$OUT"
