#!/bin/sh
# Meridian Chat, unsigned. The one app build is tools/build/build-app.sh; this is its name for Chat.
#   sh tools/build/build-chat.sh [out-dir]
set -e
exec sh "$(dirname "$0")/build-app.sh" chat ${1:+"$1"}
