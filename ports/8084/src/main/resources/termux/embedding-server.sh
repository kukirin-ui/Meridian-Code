#!/data/data/com.termux/files/usr/bin/bash
# Dedicated embedding server runner. Never touches Chat, NullCloud, or Model Lab servers.
set -u
PORTS="$HOME/.meridian/search-ports"
[ -f "$PORTS" ] || { echo "ERROR search ports are not installed (Meridian setup writes them)"; exit 2; }
. "$PORTS"
case "$EP" in ''|*[!0-9]*) echo "ERROR embedding port is not set"; exit 2;; esac
PORT=$EP
MODEL="$HOME/models/Qwen3-Embedding-0.6B-Q8_0.gguf"
# the llama-server Termux runs for Chat (on PATH) first: a stale copy in ~/.meridian/bin segfaulted in embedding mode
# on a Galaxy S26 while the PATH build ran the same model and flags fine
SERVER="$(command -v llama-server || true)"
[ -n "$SERVER" ] || SERVER="${HOME}/.meridian/bin/llama-server"
if [ -z "$SERVER" ] || [ ! -x "$SERVER" ]; then echo "ERROR llama-server not found"; exit 2; fi
if [ ! -f "$MODEL" ]; then echo "ERROR embedding model missing: $MODEL"; exit 3; fi
# Idempotent only for our exact port. Never stop or signal unrelated servers.
for p in $(pgrep -x llama-server 2>/dev/null || true); do
  cmd="$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null || true)"
  if printf '%s\n' "$cmd" | grep -Eq "(^|[[:space:]])(--port[= ]+)${PORT}([[:space:]]|$)"; then echo "RUNNING port=$PORT pid=$p"; exit 0; fi
done
# If anything already responds on the reserved port, refuse rather than take it over.
if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "ERROR port=$PORT is occupied by a service that is not our embedding server"; exit 8
fi
AVAIL_KB="$(awk '/MemAvailable:/ {print $2}' /proc/meminfo 2>/dev/null)"
[ -n "$AVAIL_KB" ] || AVAIL_KB=0
if [ "$AVAIL_KB" -lt 1048576 ]; then echo "LOW_RAM available_kb=$AVAIL_KB required_kb=1048576"; exit 4; fi
mkdir -p "$HOME/.meridian/logs"
LOG="$HOME/.meridian/logs/embedding-server.log"
HELP="$($SERVER --help 2>&1 || true)"
for f in --embedding --pooling; do
  if ! printf '%s' "$HELP" | grep -Fq -- "$f"; then echo "ERROR unsupported required flag: $f"; exit 5; fi
done
# CPU-only by design. Try the full requested batch flags, then remove -ub only if unsupported/refused.
BASE=(--embedding --pooling last -c 2048 -b 2048 -t 2 -ngl 0 --host 127.0.0.1 --port "$PORT")
if printf '%s' "$HELP" | grep -Fq -- '-ub'; then BASE+=( -ub 2048 ); fi
# one slot (search asks one query at a time); a build that dies on the first try gets a second one without -ub and
# without warmup (some phone builds crash in the embedding warmup)
BASE+=( -np 1 )
try_start() {
  nohup "$SERVER" -m "$MODEL" "$@" >"$LOG" 2>&1 < /dev/null &
  PID=$!
  for i in $(seq 1 60); do
    if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then echo "STARTED port=$PORT pid=$PID"; exit 0; fi
    if ! kill -0 "$PID" 2>/dev/null; then return 1; fi
    sleep 1
  done
  return 0
}
if ! try_start "${BASE[@]}"; then
  cp "$LOG" "$LOG.first"
  B2=(); skip=0; for x in "${BASE[@]}"; do if [ $skip = 1 ]; then skip=0; continue; fi; if [ "$x" = -ub ]; then skip=1; continue; fi; B2+=("$x"); done
  printf '%s' "$HELP" | grep -Fq -- '--no-warmup' && B2+=( --no-warmup )
  if ! try_start "${B2[@]}"; then echo "FAILED log=$LOG (first try: $LOG.first)"; tail -n 40 "$LOG"; exit 6; fi
fi
echo "STARTING port=$PORT pid=$PID log=$LOG"
exit 7
