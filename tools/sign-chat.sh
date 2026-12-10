#!/bin/sh
# Meridian Chat, signed on the phone. The one signer is tools/sign-app.sh; this is its name for Chat.
#   sh tools/sign-chat.sh              downloads the newest build's artifact with the GitHub CLI
#   sh tools/sign-chat.sh RUN          that build's artifact
#   sh tools/sign-chat.sh FILE.apk     an unsigned APK already on the phone
set -e
exec sh "$(dirname "$0")/sign-app.sh" chat ${1:+"$1"}
