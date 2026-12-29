#!/data/data/com.termux/files/usr/bin/sh
# engine/model-catalog: the model files on the phone (~/models), for Core › Models. Nothing here deletes at once: a
# removed file goes to ~/models/.trash and comes back with restore; only "empty" deletes, and Core asks before it.
#   models.sh list            FILE <name> <bytes> <ports using it, comma separated or ->
#                             PART <name> <bytes>   (a download that stopped; it resumes next time)
#                             TRASH <name> <bytes>
#                             PRESET <port> <model file> <ctx> <undo steps>   (the phone's own preset of each port)
#   models.sh trash NAME      TRASHED NAME | INUSE NAME <ports> | NOFILE NAME
#   models.sh restore NAME    RESTORED NAME | EXISTS NAME | NOFILE NAME
#   models.sh empty           EMPTIED <files>
#   models.sh cancel NAME     CANCELLED NAME (the stopped download NAME.part is removed)
# A model is a .gguf or .litertlm file; NAME is a plain file name (letters, digits, dot, dash, underscore).
set -u
M="${MERIDIAN_MODELS:-$HOME/models}"; T="$M/.trash"; P="$HOME/.meridian/ports"
act=${1:-list}; name=${2:-}
okname() { case "$1" in ''|.*|*/*|*[!A-Za-z0-9._-]*) return 1;; *.gguf|*.litertlm) return 0;; *) return 1;; esac; }
# "port file" for every model and adapter a preset names. The folder is compared by where it really is: ~/models is often a
# link (to ~/Meridian-Code/models), and by its other name MiniCPM on 8080 was "not used by a port", with Remove beside it
used() {
  R=$(readlink -f "$M" 2>/dev/null || echo "$M")
  for f in "$P"/*/preset.env; do
    [ -f "$f" ] || continue; p=$(basename "$(dirname "$f")"); last=""
    sed -n -e "s/^MODEL='\(.*\)'$/\1/p" -e "s/^LORA='\(.*\)'$/\1/p" "$f" | tr ',' '\n' | while IFS= read -r x; do
      x=${x%%:*}; [ -n "$x" ] || continue; d=${x%/*}
      [ "$d" = "$last" ] || { last=$d; case "$d" in "$M"|"$R"|"$HOME/models") in=1;; *) [ "$(readlink -f "$d" 2>/dev/null)" = "$R" ] && in=1 || in=0;; esac; }
      [ "$in" = 1 ] && echo "$p ${x##*/}"
    done
  done
}
USED=$(used)
users() {   # the ports whose preset names this file, as its model or as an adapter
  u=$(printf '%s\n' "$USED" | awk -v n="$1" '$2 == n && !s[$1]++ { printf "%s%s", c, $1; c = "," }'); echo "${u:--}"
}
size() { wc -c < "$1" | tr -d ' '; }
case "$act" in
  list)
    mkdir -p "$M"
    for f in "$M"/*.gguf "$M"/*.litertlm; do [ -f "$f" ] && echo "FILE $(basename "$f") $(size "$f") $(users "$(basename "$f")")"; done
    for f in "$M"/*.gguf.part "$M"/*.litertlm.part; do [ -f "$f" ] && echo "PART $(basename "$f" .part) $(size "$f")"; done
    for f in "$T"/*; do [ -f "$f" ] && echo "TRASH $(basename "$f") $(size "$f")"; done
    for f in "$P"/*/preset.env; do
      [ -f "$f" ] || continue; d=$(dirname "$f"); port=$(basename "$d")
      m=$(sed -n "s/^MODEL='\(.*\)'$/\1/p" "$f" | head -n 1); x=$(sed -n "s/^CTX='\(.*\)'$/\1/p" "$f" | head -n 1)
      n=$(ls "$d/history" 2>/dev/null | grep -c '^preset\.[0-9]*$')
      echo "PRESET $port $(basename "${m:--}") ${x:--} $n"
      # what port-preset/script/compare.sh measured with each model on this port
      [ -s "$d/compared" ] && awk -v p="$port" 'NF == 6 { print "COMPARED", p, $0 }' "$d/compared"
    done
    exit 0;;
  trash)
    okname "$name" && [ -f "$M/$name" ] || { echo "NOFILE $name"; exit 3; }
    u=$(users "$name"); [ "$u" = "-" ] || { echo "INUSE $name $u"; exit 4; }
    mkdir -p "$T" && mv "$M/$name" "$T/$name" && echo "TRASHED $name"; exit $?;;
  restore)
    okname "$name" && [ -f "$T/$name" ] || { echo "NOFILE $name"; exit 3; }
    [ -e "$M/$name" ] && { echo "EXISTS $name"; exit 4; }
    mv "$T/$name" "$M/$name" && echo "RESTORED $name"; exit $?;;
  empty)
    n=0; for f in "$T"/*; do [ -f "$f" ] && rm -f "$f" && n=$((n + 1)); done; echo "EMPTIED $n"; exit 0;;
  cancel)
    okname "$name" || { echo "NOFILE $name"; exit 3; }
    rm -f "$M/$name.part" "$M/$name.part.done"; echo "CANCELLED $name"; exit 0;;
  *) echo "usage: models.sh list | trash NAME | restore NAME | empty | cancel NAME"; exit 2;;
esac
