#!/data/data/com.termux/files/usr/bin/bash
# found: clean-meridian@5cc46d7 knowledge/pack/scripts/search-up.sh, whole file (lines 1-120)
# Meridian 3.0.15: start search by meaning and wait until it really answers. Core runs this text itself (Health ›
# Repair and keepSearch), so it does not depend on the scripts an older setup installed.
#   8085  llama-server --embedding with Qwen3-Embedding-0.6B (ready = /v1/embeddings returns a vector, not only /health)
#   8086  Meridian's vector-search proxy (vector-search-server.py)
# Both start detached (setsid nohup, stdin from /dev/null): they do not belong to this job, so they keep running when it
# ends. Android 12+ can still stop Termux's child processes (the "phantom process" limit and its CPU check); when the
# server disappears with nothing in its log, this says so (KILLED) instead of guessing.
# Lines for Core: "STEP text", "WAIT seconds", then "READY ..." (exit 0) or "FAILED reason" / "KILLED reason" (exit 1).
# 3.0.32 the owner's settings for this model (Chat › Tweaks › Search model) are in ~/.meridian/search.conf, KEY=value lines
# read with sed (never run): off=1 stops both servers and answers "OFF" (exit 0); threads, cores (taskset list, default
# 0-5, the small cores, so a chat model keeps the big ones), ctx, batch, ubatch, ngl. Which llama.cpp: the port's build (below).
set -u
M="$HOME/.meridian"; BIN="$M/bin"; L="$M/logs"; mkdir -p "$L"
EP=8085; SP=8086
WAIT=${MERIDIAN_SEARCH_WAIT:-150}; STABLE=${MERIDIAN_SEARCH_STABLE:-3}
MODEL="$HOME/models/Qwen3-Embedding-0.6B-Q8_0.gguf"
LOG="$L/embedding-server.log"; SLOG="$L/vector-search-server.log"
fail() { echo "FAILED $*"; exit 1; }
health() { curl -fsS -m 3 "http://127.0.0.1:$1/health" >/dev/null 2>&1; }
embeds() { curl -fsS -m 30 -H 'Content-Type: application/json' -d '{"input":"meridian"}' "http://127.0.0.1:$EP/v1/embeddings" 2>/dev/null | grep -q '"embedding"'; }
# our embedding server: a llama-server whose command line names port 8085 (other llama-servers are never touched)
ours() {
  for p in $(pgrep -x llama-server 2>/dev/null; pgrep -f 'llama-server .*--port 8085' 2>/dev/null); do
    tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null | grep -Eq "(^|[[:space:]])--port[= ]+${EP}([[:space:]]|$)" && { echo "$p"; return 0; }
  done; return 1
}
detached() { if command -v setsid >/dev/null 2>&1; then setsid nohup "$@"; else nohup "$@"; fi; }
# why a server that was starting is gone: its own last error line, or nothing (then Android stopped it)
gone() {
  local e; e=$(grep -aiE 'error|failed|out of memory|cannot|abort|segmentation' "$1" 2>/dev/null | tail -n 1 | cut -c1-200)
  if [ -n "$e" ]; then echo "FAILED the server stopped while starting: $e"
  else echo "KILLED the server disappeared while starting and its log has no error: Android stopped it (child process restrictions or memory)"; fi
  exit 1
}

CONF="$M/search.conf"
cv() { sed -n "s/^$1=\([0-9a-z,-]*\)\$/\1/p" "$CONF" 2>/dev/null | head -n 1; }
if [ "$(cv off)" = 1 ]; then
  for p in $(ours); do kill "$p" 2>/dev/null; done
  pkill -f "vector-search-server.py --port $SP" 2>/dev/null
  echo "OFF search by meaning is turned off by you (Chat › Tweaks › Search model)"; exit 0
fi
num() { case "$1" in ''|*[!0-9]*) echo "$2";; *) echo "$1";; esac; }
ST=$(num "$(cv threads)" 2); SCTX=$(num "$(cv ctx)" 2048); SB=$(num "$(cv batch)" 2048); SUB=$(num "$(cv ubatch)" 2048); SNGL=$(num "$(cv ngl)" 0)
SCORES=$(cv cores); case "$SCORES" in ''|*[!0-9,-]*) SCORES="0-5";; esac
TS=(); command -v taskset >/dev/null 2>&1 && TS=(taskset -c "$SCORES")

echo "STEP 1/4 checking what search needs"
# 3.0.37 a closed port: 8085 runs only what its own build preset says (Chat › Tweaks › llama.cpp › 8085 › Build). Its ensure.sh
# brings the preset's build in (built once in the background when it is not there yet); until it is ready search waits
# (Chat and Core search by words meanwhile). Before Chat has set the port up (no ensure.sh yet) the Termux package runs it.
PD="$M/ports/$EP"; ENS=""; [ -f "$PD/ensure.sh" ] && ENS="$(sh "$PD/ensure.sh" 2>&1 | tail -n 1)"
if [ -z "$ENS" ]; then SERVER="$(command -v llama-server || true)"; echo "OK llama.cpp: the Termux package until Chat sets up port $EP's own build"
else case "$ENS" in
  *"Termux package"*) SERVER="$(command -v llama-server || true)"; echo "OK llama.cpp: the Termux package, port $EP's choice";;
  *) SERVER="$PD/bin/llama-server"; [ -x "$SERVER" ] || fail "NOBUILD port $EP runs only its own build and it is not ready yet (${ENS#* })"; echo "OK llama.cpp: port $EP's own build";;
esac; fi
[ -f "$PD/env" ] && . "$PD/env"
[ -x "$SERVER" ] || fail "llama-server not found: its tools are not installed in Termux"
[ -f "$MODEL" ] || fail "embedding model missing: $MODEL"
[ -f "$BIN/vector-search-server.py" ] || fail "search is not installed (Meridian setup puts it there)"
REPO="$(cat "$M/embedding-repo-path" 2>/dev/null || echo "$M/repo")"; export MERIDIAN_REPO="$REPO"

echo "STEP 2/4 the embedding model on port $EP"
if health $EP && embeds; then echo "OK embedding already answers"
else
  PID=$(ours || true)
  if [ -z "$PID" ] && health $EP; then fail "port $EP is occupied by a program that is not Meridian's embedding server"; fi
  if [ -z "$PID" ]; then
    AVAIL_KB="$(awk '/MemAvailable:/ {print $2}' /proc/meminfo 2>/dev/null)"; [ -n "$AVAIL_KB" ] || AVAIL_KB=0
    [ "$AVAIL_KB" -ge 1048576 ] || { echo "LOW_RAM available_kb=$AVAIL_KB required_kb=1048576"; fail "too little free memory"; }
  fi
  HELP="$("$SERVER" --help 2>&1 || true)"
  for f in --embedding --pooling; do printf '%s' "$HELP" | grep -Fq -- "$f" || fail "this llama-server has no $f"; done
  A=(--embedding --pooling last -c "$SCTX" -b "$SB" -t "$ST" -ngl "$SNGL" --host 127.0.0.1 --port "$EP" -np 1)
  printf '%s' "$HELP" | grep -Fq -- '-ub' && A+=( -ub "$SUB" )
  B=(--embedding --pooling last -c "$SCTX" -b "$SB" -t "$ST" -ngl "$SNGL" --host 127.0.0.1 --port "$EP" -np 1)
  echo "OK settings: $ST threads on cores $SCORES, context $SCTX, batch $SB/$SUB, $SNGL GPU layers"
  printf '%s' "$HELP" | grep -Fq -- '--no-warmup' && B+=( --no-warmup )
  try=1; t0=$(date +%s)
  [ -n "$PID" ] && echo "OK already starting (pid $PID)"
  while :; do
    if [ -z "$PID" ]; then
      if [ $try = 1 ]; then detached "${TS[@]}" "$SERVER" -m "$MODEL" "${A[@]}" >"$LOG" 2>&1 </dev/null &
      else detached "${TS[@]}" "$SERVER" -m "$MODEL" "${B[@]}" >"$LOG" 2>&1 </dev/null & fi
      sleep 1; PID=$(ours || true)
      [ -n "$PID" ] || { [ $try = 1 ] && { cp "$LOG" "$LOG.first" 2>/dev/null; try=2; continue; }; gone "$LOG"; }
      echo "OK started (pid $PID, try $try)"
    fi
    for i in $(seq 1 "$WAIT"); do
      if health $EP && embeds; then break 2; fi
      if ! kill -0 "$PID" 2>/dev/null; then PID=""; break; fi
      [ $((i % 10)) = 0 ] && echo "WAIT $(( $(date +%s) - t0 ))"
      sleep 1
    done
    if [ -n "$PID" ]; then echo "UNRESOLVED still loading after $(( $(date +%s) - t0 )) s (pid $PID); it may answer a little later"; exit 2; fi
    [ $try = 1 ] && { cp "$LOG" "$LOG.first" 2>/dev/null; try=2; echo "OK first try stopped; trying once more without -ub and warmup"; continue; }
    gone "$LOG"
  done
  echo "OK embedding answers"
fi

echo "STEP 3/4 the search service on port $SP"
if ! health $SP; then
  PIDFILE="$M/vector-search-server.pid"
  detached python3 "$BIN/vector-search-server.py" --port "$SP" >"$SLOG" 2>&1 </dev/null &
  sleep 1
  SPID=$(pgrep -f "vector-search-server.py --port $SP" 2>/dev/null | head -n 1); [ -n "$SPID" ] && echo "$SPID" > "$PIDFILE"
  ok=0; for i in $(seq 1 20); do health $SP && { ok=1; break; }; sleep 1; done
  [ $ok = 1 ] || { [ -n "$SPID" ] && kill -0 "$SPID" 2>/dev/null && fail "the search service runs but does not answer: $(tail -n 1 "$SLOG" 2>/dev/null | cut -c1-200)"; gone "$SLOG"; }
fi
echo "OK search answers"

echo "STEP 4/4 still answering a moment later"
sleep "$STABLE"
health $EP && health $SP && embeds || { echo "KILLED it answered, then stopped within $STABLE s: Android stopped it (child process restrictions or memory)"; exit 1; }
echo "READY embed=$EP search=$SP"
exit 0
