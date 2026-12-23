#!/data/data/com.termux/files/usr/bin/bash
# Stops only the llama-server process whose command line names the embedding port.
set -u
PORTS="$HOME/.meridian/search-ports"
[ -f "$PORTS" ] || { echo "ERROR search ports are not installed (Meridian setup writes them)"; exit 2; }
. "$PORTS"
case "$EP" in ''|*[!0-9]*) echo "ERROR embedding port is not set"; exit 2;; esac
PORT=$EP
found=0
for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?llama-server( |$)' 2>/dev/null || true); do
  cmd="$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null || true)"
  if printf '%s\n' "$cmd" | grep -Eq "(^|[[:space:]])(--port[= ]+)${PORT}([[:space:]]|$)"; then
    kill -TERM "$p" 2>/dev/null && found=1
  fi
done
if [ "$found" = 1 ]; then echo "STOPPING port=$PORT"; else echo "NOT_RUNNING port=$PORT"; fi
