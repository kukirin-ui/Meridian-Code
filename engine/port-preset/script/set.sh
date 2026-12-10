#!/data/data/com.termux/files/usr/bin/sh
# engine/port-preset: changes one key of a port's preset, the same way for every port. Usage: sh set.sh <preset.env> <KEY> <value>
# The change is checked on a copy first; a preset that would be wrong is left as it was.
# Last line: SET <KEY> (exit 0), BADKEY <KEY> (exit 4), or check.sh's BADPRESET <key> (exit 4).
P="$1"; K="$2"; V="$3"; H=$(dirname "$0")
case " ROLE PORT BUILD MODEL CTX THREADS CORES NGL ARGS WAIT LORA SPEC " in *" $K "*) ;; *) echo "BADKEY $K"; exit 4;; esac
case "$V" in *"'"*|*"
"*) echo "BADPRESET $K"; exit 4;; esac
[ -f "$P" ] || { echo "BADPRESET file"; exit 4; }
T="$P.new.$$"
if grep -q "^$K='" "$P"; then awk -v k="$K" -v v="$V" 'BEGIN { q = sprintf("%c", 39) } index($0, k "=" q) == 1 && !done { print k "=" q v q; done = 1; next } { print }' "$P" > "$T"
else { cat "$P"; printf "%s='%s'\n" "$K" "$V"; } > "$T"; fi
R=$(sh "$H/check.sh" "$T"); case "$R" in OK*) mv "$T" "$P"; echo "SET $K";; *) rm -f "$T"; echo "$R"; exit 4;; esac
