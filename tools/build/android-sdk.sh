#!/bin/sh
# Installs Android SDK packages on a CI runner without answering any prompt: the licences are recorded first, the way
# the SDK records them after "sdkmanager --licenses" ($ANDROID_HOME/licenses/<licence id>, one SHA-1 of the licence
# text per line), and sdkmanager gets no input at all. A licence Google changed is never accepted silently: the step
# stops and says which hash to renew.
#   sh tools/build/android-sdk.sh "platforms;android-35" "build-tools;35.0.0" ["ndk;27.2.12479018"]
# Three tries, 30 s apart, for the network; a licence refusal is not retried.
set -u
: "${ANDROID_HOME:?set ANDROID_HOME}"
SDKM="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
[ -x "$SDKM" ] || { echo "no sdkmanager at $SDKM" >&2; exit 1; }

# android-sdk-license covers platforms and build-tools. NDK r31 is on the beta channel and uses
# android-sdk-preview-license, which is a different text. That hash is not written here: a prompt stops the step.
# Hashes already in the file (a runner image may carry newer ones) are kept; ours are added when missing.
LIC="$ANDROID_HOME/licenses/android-sdk-license"
mkdir -p "$ANDROID_HOME/licenses"
for h in 24333f8a63b6825ea9c5514f83c2829b004d1fee d56f5187479451eabf01fb78af6dfcb131a6481e; do
  grep -qx "$h" "$LIC" 2>/dev/null && continue
  # one hash a line; a file that does not end in a newline gets one first, a new file starts with the hash
  [ -s "$LIC" ] && [ -n "$(tail -c 1 "$LIC")" ] && printf '\n' >> "$LIC"
  printf '%s\n' "$h" >> "$LIC"
done

i=1
log=$(mktemp)
trap 'rm -f "$log"' EXIT
while :; do
  : >"$log"
  "$SDKM" --install "$@" < /dev/null >"$log" 2>&1 &
  pid=$!
  n=0
  while kill -0 "$pid" 2>/dev/null; do
    sleep 2
    c=$(wc -c < "$log" | tr -d ' ')
    if [ "$c" -gt "$n" ]; then tail -c +"$((n + 1))" "$log"; n=$c; fi
  done
  wait "$pid"
  CODE=$?
  c=$(wc -c < "$log" | tr -d ' ')
  if [ "$c" -gt "$n" ]; then tail -c +"$((n + 1))" "$log"; fi
  if grep -qiE 'not accepted|accept\? \(y/n\)' "$log"; then
    grep -iE 'licen[cs]e|accept' "$log" | tail -n 5
    echo "::error::An Android SDK licence is not accepted. Platforms and build-tools use android-sdk-license (recorded above). NDK r31 uses android-sdk-preview-license, which this script does not record. Accept it once (sdkmanager --licenses), copy the new hash from \$ANDROID_HOME/licenses/ into tools/build/android-sdk.sh, and run again."
    exit 1
  fi
  # a package that is not on this channel (NDK r31 is channel 1) is not a network fault: do not wait and retry it
  if grep -qiE 'Failed to find package|Unable to find package' "$log"; then exit "$CODE"; fi
  [ "$CODE" = 0 ] && exit 0
  if [ "$i" = 3 ]; then tail -n 20 "$log"; exit "$CODE"; fi
  i=$((i + 1)); sleep 30
done
