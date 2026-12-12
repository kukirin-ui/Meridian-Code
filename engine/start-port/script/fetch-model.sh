#!/data/data/com.termux/files/usr/bin/sh
# A pinned file: resumed if cut off, checked before it is used. Setup's downloads and Core's Boot button both run this.
# Usage: sh fetch-model.sh NAME URL SHA SIZE DEST
#   OK NAME (already here) | OK NAME
#   WARN NAME: download stopped (it continues where it stopped next time)
#   WARN NAME did not match its checksum, so it was not used
name=$1 url=$2 sha=$3 size=$4 dest=$5 part="$5.part"
[ -n "$name" ] && [ -n "$url" ] && [ -n "$sha" ] && [ -n "$size" ] && [ -n "$dest" ] || { echo "WARN missing arguments"; exit 1; }
mkdir -p "$(dirname "$dest")" || { echo "WARN $name: the folder could not be made"; exit 1; }
if [ -f "$dest" ] && [ "$(wc -c < "$dest" | tr -d ' ')" = "$size" ] && [ "$(sha256sum "$dest" | cut -c1-64)" = "$sha" ]; then echo "OK $name (already here)"; exit 0; fi
( while [ ! -f "$part.done" ]; do sleep 2; [ -f "$part" ] && echo "PROGRESS $(wc -c < "$part" | tr -d ' ') $size"; done ) & watch=$!
got=1; i=1; while [ "$i" -le 5 ]; do curl -fsSL --retry 3 -C - -o "$part" "$url" && { got=0; break; }; i=$((i + 1)); sleep 5; done
touch "$part.done"; wait "$watch" 2>/dev/null; rm -f "$part.done"
[ "$got" = 0 ] || { echo "WARN $name: download stopped (it continues where it stopped next time)"; exit 1; }
[ "$(wc -c < "$part" | tr -d ' ')" = "$size" ] && [ "$(sha256sum "$part" | cut -c1-64)" = "$sha" ] || { rm -f "$part"; echo "WARN $name did not match its checksum, so it was not used"; exit 1; }
mv "$part" "$dest" || { echo "WARN $name: the file could not be saved"; exit 1; }
echo "OK $name"
