#!/data/data/com.termux/files/usr/bin/bash
# Stops only the PID recorded by the Meridian vector-search launcher after command verification.
set -u
PIDFILE="$HOME/.meridian/vector-search-server.pid"
if [ ! -f "$PIDFILE" ]; then echo "NOT_RUNNING vector search"; exit 0; fi
p="$(cat "$PIDFILE" 2>/dev/null || true)"
if [ -z "$p" ] || ! kill -0 "$p" 2>/dev/null; then echo "STALE_PIDFILE"; exit 0; fi
cmd="$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null || true)"
case "$cmd" in
  *"vector-search-server.py"*|*"meridian-search"*|*"libmeridian_search.so"*) kill -TERM "$p" && echo "STOPPING vector search pid=$p" ;;
  *) echo "REFUSED pid=$p is not Meridian vector-search-server"; exit 4 ;;
esac
