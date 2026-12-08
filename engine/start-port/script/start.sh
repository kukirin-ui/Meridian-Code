#!/data/data/com.termux/files/usr/bin/sh
# engine/start-port: starts one port's llama-server from that port's preset. Usage: sh start.sh <preset.env>
# The preset is read, never run (sed, not "."), so a value cannot become a command.
# The last line says how it went (exit code):
#   READY <port> <n_ctx> (0)  UP <port> (0: this preset's model already answers there)
#   FAIL <port> (1: the server ended; the log's end comes first)   SLOW <port> (2: still loading after WAIT seconds)
#   MISSING <model> (3)   BADPRESET <key> (4)   BADFLAG <flag> (4: the build refused it; the preset is wrong, nothing is dropped)
#   NOBUILD <port> (5: the port's own build is not there; another port's or Termux's is never used instead)
P="$1"
[ -f "$P" ] || { echo "BADPRESET file"; exit 4; }
get() { sed -n "s/^$1='\([^']*\)'.*$/\1/p" "$P" | head -n 1; }
PORT=$(get PORT); BUILD=$(get BUILD); MODEL=$(get MODEL); CTX=$(get CTX); THREADS=$(get THREADS); CORES=$(get CORES); NGL=$(get NGL); ARGS=$(get ARGS); WAIT=$(get WAIT)
for k in PORT CTX THREADS NGL WAIT; do eval "v=\$$k"; case "$v" in ''|*[!0-9]*) echo "BADPRESET $k"; exit 4;; esac; done
[ "$PORT" -gt 1024 ] && [ "$PORT" -lt 65536 ] || { echo "BADPRESET PORT"; exit 4; }
case "$BUILD" in gpu|cpu|package) ;; *) echo "BADPRESET BUILD"; exit 4;; esac
case "$MODEL" in /*) ;; *) echo "BADPRESET MODEL"; exit 4;; esac
case "$CORES" in *[!0-9,-]*) echo "BADPRESET CORES"; exit 4;; esac
case "$ARGS" in *[!A-Za-z0-9_.,:=+/\ -]*) echo "BADPRESET ARGS"; exit 4;; esac
D="${MERIDIAN_PORTS:-$HOME/.meridian/ports}/$PORT"; mkdir -p "$D"; L="$D/server.log"
[ -f "$MODEL" ] || { echo "MISSING $MODEL"; exit 3; }
if [ "$BUILD" = package ]; then BIN=$(command -v llama-server); else BIN="$D/bin/llama-server"; [ -x "$BIN" ] || BIN=""; unset LD_LIBRARY_PATH; fi
[ -n "$BIN" ] || { echo "NOBUILD $PORT"; exit 5; }
[ -f "$D/env" ] && . "$D/env"
# what runs on this port now: this preset's model answering is UP; anything else on the port is stopped first
OLD=""; for p in $(pgrep -x llama-server); do C=$(tr "\0" " " < /proc/$p/cmdline 2>/dev/null); case "$C" in *"--port $PORT "*) OLD="$OLD $p"; case "$C" in *" -m $MODEL "*) curl -s -m 2 "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok"' && { echo "UP $PORT"; exit 0; };; esac;; esac; done
for p in $OLD; do kill "$p" 2>/dev/null; done
for p in $OLD; do i=0; while kill -0 "$p" 2>/dev/null && [ $i -lt 20 ]; do sleep 0.5; i=$((i+1)); done; kill -9 "$p" 2>/dev/null; done
TS=""; [ -n "$CORES" ] && command -v taskset >/dev/null 2>&1 && TS="taskset -c $CORES"
termux-wake-lock 2>/dev/null
set -f
setsid nohup $TS "$BIN" -m "$MODEL" -c "$CTX" -t "$THREADS" -ngl "$NGL" $ARGS --host 127.0.0.1 --port "$PORT" > "$L" 2>&1 < /dev/null &
S=$!
i=0
while [ $i -lt "$WAIT" ]; do
  if curl -s -m 2 "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok"'; then
    N=$(curl -s -m 3 "http://127.0.0.1:$PORT/props" 2>/dev/null | grep -o '"n_ctx":[0-9]*' | head -n 1 | grep -o '[0-9]*$')
    echo "READY $PORT ${N:-?}"; exit 0
  fi
  kill -0 "$S" 2>/dev/null || break
  sleep 1; i=$((i+1))
done
kill -0 "$S" 2>/dev/null && { echo "SLOW $PORT"; exit 2; }
B=$(grep -m1 -oE "invalid argument: [^ ]+|handling argument .[^ ]+|unknown argument: [^ ]+" "$L" | grep -oE -- "-[-A-Za-z0-9]+" | tail -n 1)
tail -n 12 "$L"
[ -n "$B" ] && { echo "BADFLAG $B"; exit 4; }
echo "FAIL $PORT"; exit 1
