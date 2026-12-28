#!/data/data/com.termux/files/usr/bin/bash
# Meridian: start search by meaning and wait until it really answers. Core runs this text itself (Health › Repair and
# keepSearch), Chat (Tweaks › Search model) and Setup run the same file, so there is one way to start it.
# Two servers. The embedding model is a port like every other: its settings are its preset (~/.meridian/ports/EP/preset.env)
# and engine/start-port's start.sh starts it, holds it and says why it did not. The search index (vector-search-server.py) is
# started here. The ports are arguments, or EP and SP set by the Java that starts this. Android 12+ can stop Termux's child
# processes (the "phantom process" limit and its CPU check); a server that disappears with nothing in its log is said (KILLED).
# Lines for Core: "STEP text", "WAIT seconds", then "READY ..." (exit 0) or "FAILED reason" / "KILLED reason" (exit 1).
# ~/.meridian/search.conf (Chat › Tweaks › Search model), KEY=value lines read with sed, never run: off=1 stops both servers
# and answers "OFF" (exit 0); threads, cores, ctx, batch, ubatch and ngl are the owner's settings for the model: they move into
# the port's preset, where every start of the port reads them, and leave this file.
set -u
M="$HOME/.meridian"; BIN="$M/bin"; L="$M/logs"; mkdir -p "$L"
if [ $# -ge 2 ]; then EP=$1; SP=$2; fi
: "${EP:?embedding port}"; : "${SP:?search port}"
export EP SP
STABLE=${MERIDIAN_SEARCH_STABLE:-3}
E="${MERIDIAN_ENGINE:-$M/engine}"; PD="${MERIDIAN_PORTS:-$M/ports}/$EP"; PRE="$PD/preset.env"
LOG="$PD/server.log"; SLOG="$L/vector-search-server.log"
fail() { echo "FAILED $*"; exit 1; }
health() { curl -fsS -m 3 "http://127.0.0.1:$1/health" >/dev/null 2>&1; }
embeds() { curl -fsS -m 30 -H 'Content-Type: application/json' -d '{"input":"meridian"}' "http://127.0.0.1:$EP/v1/embeddings" 2>/dev/null | grep -q '"embedding"'; }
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
  sh "$E/stop-port/script/stop.sh" "$EP" >/dev/null 2>&1
  pkill -f "vector-search-server.py --port $SP" 2>/dev/null
  echo "OFF search by meaning is turned off by you (Chat › Tweaks › Search model)"; exit 0
fi

echo "STEP 1/4 checking what search needs"
# One port, one private executable. No Termux PATH fallback and no implicit build substitution.
[ -x "$PD/bin/llama-server" ] || fail "Search by meaning cannot start: the model server for port $EP is not built yet. Setup builds it."
[ -f "$E/start-port/script/start.sh" ] && [ -f "$E/port-preset/script/set.sh" ] || fail "search is not installed (Meridian setup puts it there)"
[ -f "$BIN/vector-search-server.py" ] || fail "search is not installed (Meridian setup puts it there)"
REPO="$(cat "$M/embedding-repo-path" 2>/dev/null || echo "$M/repo")"; export MERIDIAN_REPO="$REPO"
# the port's preset; the values below are the shipped ones (ports/8084/conf/preset.env), for a phone set up before presets
[ -f "$PRE" ] || printf "ROLE='embedding'\nPORT='%s'\nBUILD='cpu'\nMODEL='%s'\nCTX='2048'\nTHREADS='2'\nCORES='0-5'\nNGL='0'\nARGS='-np 1 -b 2048 -ub 2048'\nWAIT='120'\nLORA=''\nSPEC=''\n" "$EP" "$HOME/models/Qwen3-Embedding-0.6B-Q8_0.gguf" > "$PRE"
pv() { sed -n "s/^$1='\([^']*\)'.*/\1/p" "$PRE" | head -n 1; }
pset() { [ "$(pv "$1")" = "$2" ] || sh "$E/port-preset/script/set.sh" "$PRE" "$1" "$2" >/dev/null || echo "OK $1 stays as it was: $2 cannot be used"; }
# one flag of ARGS with its value: replaced where it stands, else added
arg() { local a=" $(pv ARGS) "; case "$a" in *" $1 "*) a=$(printf '%s' "$a" | sed "s/ $1 [^ ]* / $1 $2 /");; *) a="$a$1 $2 ";; esac; a=${a# }; pset ARGS "${a% }"; }
WAS=$(cat "$PRE")
num() { case "$2" in ''|*[!0-9]*) ;; *) pset "$1" "$2";; esac; }
if grep -qE '^(threads|cores|ctx|batch|ubatch|ngl)=' "$CONF" 2>/dev/null; then
  num THREADS "$(cv threads)"; num CTX "$(cv ctx)"; num NGL "$(cv ngl)"; c=$(cv cores); case "$c" in ''|*[!0-9,-]*) ;; *) pset CORES "$c";; esac
  for x in "batch -b" "ubatch -ub"; do v=$(cv "${x% *}"); case "$v" in ''|*[!0-9]*) ;; *) arg "${x#* }" "$v";; esac; done
  echo "off=0" > "$CONF"
fi
MODEL=$(pv MODEL)
# Qwen3-Embedding pools on the last token; said here too, for a file of it that does not name its pooling
case "$MODEL" in *Qwen3-Embedding*) case " $(pv ARGS) " in *" --pooling "*) ;; *) arg --pooling last;; esac;; esac
[ -f "$MODEL" ] || fail "embedding model missing: $MODEL"
echo "OK settings: $(pv THREADS) threads on cores $(pv CORES), context $(pv CTX), $(pv NGL) GPU layers"

echo "STEP 2/4 the embedding model on port $EP"
SAME=$(sh "$E/start-port/script/start.sh" "$PRE" same 2>/dev/null | tail -n 1)
now() { sh "$E/port-health/script/health.sh" "$EP" 2>/dev/null | grep "^PORT $EP " | sed -n "s/.* $1=\([^ ]*\).*/\1/p"; }
if [ "$(now pid)" = "-" ]; then ! health $EP || fail "port $EP is occupied by a program that is not Meridian's embedding server"
else   # one that is loading right now (Core and Chat may ask at the same moment) is waited for, not started again
  n=0; while [ "$(now h)" = 503 ] && [ $n -lt 120 ]; do [ $n != 0 ] || echo "OK already starting (pid $(now pid))"; sleep 1; n=$((n+1)); [ $((n % 10)) != 0 ] || echo "WAIT $n"; done
fi
# one that answers is left alone, also with other settings (it may carry the second try's below), unless they just changed
if [ "$WAS" = "$(cat "$PRE")" ] && health $EP && embeds; then echo "OK embedding already answers"
else
  case "$SAME" in UP*) ;; *)
    AVAIL_KB="$(awk '/^(MemAvailable|GpuFreePagePool|GPUReclaim):/ {n += $2} END {print n + 0}' /proc/meminfo 2>/dev/null)"; [ -n "$AVAIL_KB" ] || AVAIL_KB=0
    [ "$AVAIL_KB" -ge "${MERIDIAN_SEARCH_FREE_KB:-1048576}" ] || { echo "LOW_RAM available_kb=$AVAIL_KB required_kb=1048576"; fail "too little free memory"; };;
  esac
  t0=$(date +%s); OUT="$L/search-start.out"
  start() {   # start.sh runs beside, so the seconds are said while the model loads; its last line is the answer
    sh "$E/start-port/script/start.sh" "$1" > "$OUT" 2>&1 </dev/null & local p=$! n=0
    while kill -0 $p 2>/dev/null; do sleep 1; n=$((n+1)); [ $((n % 10)) = 0 ] && echo "WAIT $(( $(date +%s) - t0 ))"; done
    wait $p; R=$(tail -n 1 "$OUT")
  }
  start "$PRE"
  case "$R" in FAIL*|BADFLAG*)
    # some phone builds die in the embedding warmup or refuse -ub: once more without them, for this start only
    cp "$LOG" "$LOG.first" 2>/dev/null; echo "OK first try stopped; trying once more without -ub and warmup"
    P2="$PD/second-try.env"; cp "$PRE" "$P2"; a=$(printf '%s' " $(pv ARGS) " | sed 's/ -ub [^ ]* / /'); a=${a# }; a="${a% }"
    timeout 20 "$PD/bin/llama-server" --help 2>&1 | grep -Fq -- '--no-warmup' && a="$a --no-warmup"
    sh "$E/port-preset/script/set.sh" "$P2" ARGS "$a" >/dev/null && start "$P2";;
  esac
  case "$R" in
    READY*|UP*) echo "OK embedding answers";;
    SLOW*) echo "UNRESOLVED still loading after $(( $(date +%s) - t0 )) s; it may answer a little later"; exit 2;;
    BADMODEL*) fail "this model gives no vectors: $MODEL";;
    BADPRESET*|BADFLAG*) fail "the settings of port $EP are wrong: ${R#* }";;
    ARCH_UNKNOWN*) fail "the build of port $EP does not know this model (${R#* })";;
    FAIL*) gone "$LOG";;
    *) fail "the embedding model did not start: ${R:-no answer}";;
  esac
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
