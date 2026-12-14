#!/bin/sh
# Meridian Core, unsigned. The one app build is tools/build/build-app.sh; this is its name for Core.
#   sh tools/build/build-core.sh [out-dir]
set -e
exec sh "$(dirname "$0")/build-app.sh" core ${1:+"$1"}
