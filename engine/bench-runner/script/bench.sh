#!/data/data/com.termux/files/usr/bin/sh
# engine/bench-runner: measures one preset exactly as the port runs it. Usage: sh bench.sh <preset.env> [prompt lines]
# It starts the preset with engine/start-port (the same command line the port uses), sends one fixed prompt to a chat
# port and reads llama-server's own timings, reads the server's real RAM from /proc (RssAnon: what Android counts; RssFile:
# the model mapped from its file) and the hottest readable thermal zone, then stops the server it started. One at a time.
# The last line says how it went:
#   RESULT <port> pp=<t/s> tg=<t/s> anon=<MB> file=<MB> temp=<°C or -> pn=<prompt tokens read> peak=<MB> draft=<n> acc=<n>  (0)
# prompt lines: the prompt as that many lines of plain text (about 10 tokens each), to see whether a context really fits
# (the old Chat's fitTest); without it about 512 tokens. peak is the process's VmHWM; draft and acc the speculative tokens.
#   FAIL <start-port's last line>  (1)     NOREPLY <port> (2: it started but did not answer the prompt)
#   SKIP <port> <role> (3: only chat ports are measured so far)
P="$1"; E="${MERIDIAN_ENGINE:-$HOME/.meridian/engine}"
get() { sed -n "s/^$1='\([^']*\)'.*$/\1/p" "$P" | head -n 1; }
ROLE=$(get ROLE); PORT=$(get PORT)
[ "$ROLE" = chat ] || { echo "SKIP $PORT $ROLE"; exit 3; }
WAS=""; for p in $(pgrep -x llama-server); do tr "\0" " " < /proc/$p/cmdline 2>/dev/null | grep -q -- "--port $PORT " && WAS=$p; done
OUT=$(sh "$E/start-port/script/start.sh" "$P" 2>&1); LAST=$(printf '%s\n' "$OUT" | tail -n 1)
case "$LAST" in READY*|UP*) ;; *) echo "FAIL $LAST"; exit 1;; esac
printf '%s\n' "$OUT" | grep -E "^(NOTE|BACKEND|MTP|SPEC|LORA_ABSENT) "   # what the start said about how it runs
PID=""; for p in $(pgrep -x llama-server); do tr "\0" " " < /proc/$p/cmdline 2>/dev/null | grep -q -- "--port $PORT " && PID=$p; done
stop() { [ -n "$PID" ] && [ "$PID" != "$WAS" ] && case "$LAST" in READY*) kill "$PID" 2>/dev/null;; esac; }
# about 512 tokens of plain English, the same every time, and 128 written
T="The phone keeps every model on its own port, with its own build and its own settings, and measures each one alone."
N="${2:-24}"; case "$N" in ''|*[!0-9]*) N=24;; esac; [ "$N" -gt 4000 ] && N=4000
Q=""; i=0; while [ $i -lt "$N" ]; do Q="$Q $T"; i=$((i+1)); done
R=$(curl -s -m 600 -H 'Content-Type: application/json' -d "{\"prompt\":\"$Q\",\"n_predict\":128,\"temperature\":0,\"cache_prompt\":false}" "http://127.0.0.1:$PORT/completion" 2>/dev/null)
PP=$(printf '%s' "$R" | sed -n 's/.*"prompt_per_second":\([0-9.]*\).*/\1/p'); TG=$(printf '%s' "$R" | sed -n 's/.*"predicted_per_second":\([0-9.]*\).*/\1/p')
PN=$(printf '%s' "$R" | sed -n 's/.*"prompt_n":\([0-9]*\).*/\1/p'); DN=$(printf '%s' "$R" | sed -n 's/.*"draft_n":\([0-9]*\).*/\1/p'); DA=$(printf '%s' "$R" | sed -n 's/.*"draft_n_accepted":\([0-9]*\).*/\1/p')
ANON=""; FILE=""; HWM=""; [ -n "$PID" ] && { ANON=$(awk '/^RssAnon:/{print int($2/1024)}' /proc/$PID/status 2>/dev/null); FILE=$(awk '/^RssFile:/{print int($2/1024)}' /proc/$PID/status 2>/dev/null); HWM=$(awk '/^VmHWM:/{print int($2/1024)}' /proc/$PID/status 2>/dev/null); }
TEMP=$(for z in /sys/class/thermal/thermal_zone*/temp; do cat "$z" 2>/dev/null; done | awk 'BEGIN{m=-1} $1>m{m=$1} END{if (m>1000) printf "%.0f", m/1000; else if (m>0) print m; else print "-"}')
stop
[ -n "$PP" ] && [ -n "$TG" ] || { echo "NOREPLY $PORT"; exit 2; }
echo "RESULT $PORT pp=$PP tg=$TG anon=${ANON:-0} file=${FILE:-0} temp=${TEMP:--} pn=${PN:-0} peak=${HWM:-0} draft=${DN:-0} acc=${DA:-0}"
