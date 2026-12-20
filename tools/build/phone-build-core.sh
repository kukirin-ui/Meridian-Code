#!/bin/sh
# Core alone, built on this phone in Termux with the same kit (tools/build/phone-build.sh core).
#   sh tools/build/phone-build-core.sh [OUT]
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
OUT=${1:-$HOME/mapk}
exec sh "$HERE/phone-build.sh" core "$OUT"
