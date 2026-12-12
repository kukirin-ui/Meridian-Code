#!/data/data/com.termux/files/usr/bin/sh
# engine/stop-port: stops what runs on one port, and nothing else. Usage: sh stop.sh <port> | all
# The old Chat's killPort and start-port's own stop step: every llama-server whose command line has "--port PORT " is
# asked to end (TERM), waited for up to 10 s, then ended (KILL). Another port's server is never touched.
#   STOPPED <port> (0: something ran there and is gone)   NONE <port> (0: nothing ran there)   BADPORT (2)
#   all: every llama-server on the phone (a llama-bench run measures the phone alone): STOPPED all, NONE all
P="$1"
if [ "$P" = all ]; then
  OLD=$(pgrep -x 'llama-server|litert-server'); [ -n "$OLD" ] || { echo "NONE all"; exit 0; }
  for p in $OLD; do kill "$p" 2>/dev/null; done
  for p in $OLD; do i=0; while kill -0 "$p" 2>/dev/null && [ $i -lt 20 ]; do sleep 0.5; i=$((i+1)); done; kill -9 "$p" 2>/dev/null; done
  echo "STOPPED all"; exit 0
fi
case "$P" in ''|*[!0-9]*) echo "BADPORT"; exit 2;; esac
[ "$P" -gt 1024 ] && [ "$P" -lt 65536 ] || { echo "BADPORT"; exit 2; }
OLD=""; for p in $(pgrep -x 'llama-server|litert-server'); do tr "\0" " " < /proc/$p/cmdline 2>/dev/null | grep -q -- "--port $P " && OLD="$OLD $p"; done
[ -n "$OLD" ] || { echo "NONE $P"; exit 0; }
for p in $OLD; do kill "$p" 2>/dev/null; done
for p in $OLD; do i=0; while kill -0 "$p" 2>/dev/null && [ $i -lt 20 ]; do sleep 0.5; i=$((i+1)); done; kill -9 "$p" 2>/dev/null; done
rm -f "${MERIDIAN_PORTS:-$HOME/.meridian/ports}/$P/up" 2>/dev/null
echo "STOPPED $P"
