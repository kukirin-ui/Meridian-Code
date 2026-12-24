#!/data/data/com.termux/files/usr/bin/sh
# engine/port-preset: change a port's preset on the phone by its port number, and take any change back. Core › Models
# runs this, so every change can be undone from the app. The key itself is changed by set.sh (one way for every port).
#   change.sh PORT KEY VALUE   KEY is MODEL, CTX, THREADS, CORES, NGL or ARGS (ROLE, PORT and BUILD are what the port is: fixed)
#   change.sh PORT --undo      the preset as it was before the last change (each change keeps the one before it)
#   change.sh PORT --shipped   back to the preset Meridian shipped (preset.shipped, written by setup); undoable too
#   change.sh PORT --history   the kept versions, newest first
# The new preset must pass check.sh, and a new MODEL must be a file on the phone; otherwise nothing changes.
# Lines: OK PORT KEY VALUE | UNDONE PORT | SHIPPED PORT | NOTHING PORT | BADPRESET <what> | MISSING <file> | NOPORT PORT
# History: ~/.meridian/ports/PORT/history/preset.<n> (n grows; the newest 20 are kept).
set -u
PORT=${1:-}; ACT=${2:-}
case "$PORT" in ''|*[!0-9]*) echo "NOPORT $PORT"; exit 2;; esac
D="$HOME/.meridian/ports/$PORT"; P="$D/preset.env"; H="$D/history"
E="${MERIDIAN_ENGINE:-$HOME/.meridian/engine}"; CHECK="$E/port-preset/script/check.sh"
[ -f "$P" ] || { echo "NOPORT $PORT"; exit 2; }
mkdir -p "$H" || exit 1

newest() { ls "$H" 2>/dev/null | sed -n 's/^preset\.\([0-9][0-9]*\)$/\1/p' | sort -n | tail -n 1; }
keep() {   # the current preset becomes the newest history entry; only the newest 20 stay
  n=$(newest); n=$(( ${n:-0} + 1 ))
  cp "$P" "$H/preset.$n" || exit 1
  ls "$H" | sed -n 's/^preset\.\([0-9][0-9]*\)$/\1/p' | sort -n | awk '{ a[NR] = $0 } END { for (i = 1; i <= NR - 20; i++) print a[i] }' | while read -r o; do rm -f "$H/preset.$o"; done
}
put() {   # a checked preset replaces the current one in one step
  r=$(sh "$CHECK" "$1" 2>&1 | tail -n 1)
  case "$r" in OK*) ;; *) rm -f "$1"; echo "${r:-BADPRESET}"; exit 4;; esac
  keep; mv "$1" "$P" || exit 1
}

case "$ACT" in
  --history)
    for n in $(ls "$H" 2>/dev/null | sed -n 's/^preset\.\([0-9][0-9]*\)$/\1/p' | sort -rn); do
      echo "VERSION $n $(sed -n "s/^MODEL='\(.*\)'$/\1/p" "$H/preset.$n" | head -n 1)"
    done; exit 0;;
  --undo)
    n=$(newest); [ -n "$n" ] || { echo "NOTHING $PORT"; exit 0; }
    cp "$H/preset.$n" "$P.new" || exit 1
    r=$(sh "$CHECK" "$P.new" 2>&1 | tail -n 1); case "$r" in OK*) ;; *) rm -f "$P.new"; echo "$r"; exit 4;; esac
    mv "$P.new" "$P" && rm -f "$H/preset.$n" && echo "UNDONE $PORT"; exit $?;;
  --shipped)
    [ -f "$D/preset.shipped" ] || { echo "NOTHING $PORT"; exit 0; }
    cmp -s "$D/preset.shipped" "$P" && { echo "SHIPPED $PORT"; exit 0; }
    cp "$D/preset.shipped" "$P.new" || exit 1
    put "$P.new"; echo "SHIPPED $PORT"; exit 0;;
esac

KEY=$ACT; VAL=${3-}
case "$KEY" in MODEL|CTX|THREADS|CORES|NGL|ARGS) ;; *) echo "BADPRESET $KEY"; exit 4;; esac
case "$VAL" in *"'"*|*"
"*) echo "BADPRESET $KEY"; exit 4;; esac
if [ "$KEY" = MODEL ]; then
  case "$VAL" in /*) ;; *) VAL="$HOME/models/$VAL";; esac
  [ -f "$VAL" ] || { echo "MISSING $VAL"; exit 3; }
fi
cp "$P" "$P.edit" || exit 1
r=$(sh "$E/port-preset/script/set.sh" "$P.edit" "$KEY" "$VAL" 2>&1 | tail -n 1)
case "$r" in SET*) ;; *) rm -f "$P.edit"; echo "${r:-BADPRESET $KEY}"; exit 4;; esac
cmp -s "$P.edit" "$P" && { rm -f "$P.edit"; echo "OK $PORT $KEY $VAL"; exit 0; }
put "$P.edit"
echo "OK $PORT $KEY $VAL"
