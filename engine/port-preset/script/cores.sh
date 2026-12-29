#!/data/data/com.termux/files/usr/bin/sh
# engine/port-preset: measures on this phone how many cores a large mixture of experts answers fastest with, and keeps the answer in
# ~/.meridian/ports/PORT/cores ("5-9 5 MODELFILE"). start.sh uses it for that model as long as the preset has the shipped 6-9 and 4;
# cores the owner set himself always win.
#   cores.sh PORT           measures: the fast cores alone, with one more, with three more; each twice, in turn, so that heat meets all alike
#   cores.sh PORT --forget  the shipped cores again
# Lines: TRY <cores> <tokens a second> | OK <cores> <threads> <tokens a second> | WARN <why> | FORGOTTEN
# S26, 29 December: 6-9 with threads that wander 12.0 tokens a second, 6-9 each on its own core 14.3, 5-9 15.3, 3-9 16.1, all ten 13.8.
set -u
PORT=${1:-}; case "$PORT" in ''|*[!0-9]*) echo "WARN no port"; exit 2;; esac
D="$HOME/.meridian/ports/$PORT"; P="$D/preset.env"; B="$D/bin/llama-server"; E="${MERIDIAN_ENGINE:-$HOME/.meridian/engine}"; S=; T=$(mktemp -d) || exit 1
[ "${2:-}" = --forget ] && { rm -rf "$D/cores" "$T"; echo FORGOTTEN; exit 0; }
trap '[ -z "$S" ] || kill -9 "$S" 2>/dev/null; rm -rf "$T"' EXIT; trap 'exit 1' INT TERM HUP
get() { sed -n "s/^$1='\([^']*\)'.*$/\1/p" "$P" 2>/dev/null | head -n 1; }
MODEL=$(get MODEL); [ -f "$MODEL" ] || { echo "WARN the model of $PORT is not on the phone"; exit 1; }
grep -qaF GGML_EXPERT_CACHE_CORES "$B" 2>/dev/null || { echo "WARN the engine of $PORT does not share its work out by cores: update it in Setup"; exit 1; }
export LD_LIBRARY_PATH="$D/lib:$D/bin:${LD_LIBRARY_PATH:-}"
# every core, the fastest first, and how many belong to the fast kinds (all but the slowest kind)
RANK=$(for c in "${MERIDIAN_SYS:-/sys}"/devices/system/cpu/cpu[0-9]*; do v=$(cat "$c/cpu_capacity" 2>/dev/null); f=$(cat "$c/cpufreq/cpuinfo_max_freq" 2>/dev/null); echo "${v:-0} ${f:-0} ${c##*cpu}"; done | sort -k1,1nr -k2,2nr -k3,3nr)
ALL=$(printf '%s\n' "$RANK" | wc -l | tr -d ' '); FAST=$(printf '%s\n' "$RANK" | awk '{ v[NR] = $1 + $2 / 1e9 } END { for (i = 1; i <= NR; i++) n += v[i] > v[NR]; print n ? n : NR }')
[ "$FAST" -lt "$ALL" ] || { echo "WARN all cores of this phone are alike: there is nothing to choose"; exit 1; }
first() { printf '%s\n' "$RANK" | head -n "$1" | awk '{ print $3 }'; }
rest() { printf '%s\n' "$RANK" | tail -n +"$(($1 + 1))" | awk '{ o = o (o == "" ? "" : ",") $3 } END { print o }'; }
span() { first "$1" | sort -n | awk '{ if (NR > 1 && $1 == e + 1) e = $1; else { if (NR > 1) o = o (b == e ? b : b "-" e) ","; b = e = $1 } } END { print o (b == e ? b : b "-" e) }'; }
sh "$E/stop-port/script/stop.sh" "$PORT" >/dev/null 2>&1; sleep 1
Q=$((20000 + $$ % 9000))
one() { # N cores: adds its tokens and seconds to the file
  W=$(first "$1" | tr '\n' ',' | sed 's/,$//'); R=$(rest "$1"); Q=$((Q + 1))
  X=$(awk '/^MemTotal/ { t = $2 / 1024 } /^MemAvailable/ { f = $2 / 1024 } END { c = f - 1700; if (c > t * 0.45) c = t * 0.45; print int(c) }' /proc/meminfo)
  [ "$X" -ge 1000 ] || { echo "WARN only $((X + 1700)) MB of memory free: close some apps and measure again"; exit 1; }
  GGML_CORES="$W" GGML_EXPERT_CACHE_CORES="${R:-$W}" taskset -c "$W" "$B" -m "$MODEL" --host 127.0.0.1 --port $Q -c 2048 -np 1 -t "$1" -ngl 0 --cache-ram 0 --expert-cache "$X" > "$T/log" 2>&1 & S=$!
  i=0; until curl -s -m 2 "http://127.0.0.1:$Q/health" 2>/dev/null | grep -q '"ok"'; do
    kill -0 "$S" 2>/dev/null || { S=; echo "WARN the engine ended: $(tail -n 1 "$T/log" | cut -c1-160)"; exit 1; }
    [ $((i = i + 1)) -le 180 ] || { echo "WARN the engine was not ready after 3 minutes"; exit 1; }; sleep 1; done
  # the first text fills the memory with the experts used most and is not counted
  for q in "Write about the sea in winter." "Write a long story about a fox who learns to read." "Explain how a refrigerator works, step by step."; do
    G=$(curl -s -m 60 "http://127.0.0.1:$Q/completion" -d "{\"prompt\":\"$q\",\"temperature\":0,\"n_predict\":${MERIDIAN_CORES_WORDS:-96},\"cache_prompt\":false}")
    printf '%s' "$G" | grep -oE '"predicted_(n|ms)": *[0-9.]+' | sed 's/.*: *//' | tr '\n' ' ' > "$T/a"
    case "$q" in *sea*) ;; *) awk -v n="$1" 'NF >= 2 { print n, $1, $2 }' "$T/a" >> "$T/all";; esac
  done
  kill "$S" 2>/dev/null; wait "$S" 2>/dev/null; S=; sleep 1; }
A=$FAST; C=$((FAST + 1)); F=$((FAST + 3)); [ "$F" -le "$ALL" ] || F=$ALL; [ "$F" -gt "$C" ] || F=
: > "$T/all"
for n in $A $C $F $F $C $A; do one "$n"; echo "TRY $(span "$n") $(awk -v n="$n" '$1 == n { t += $2; m += $3 } END { printf "%.1f", m ? t * 1000 / m : 0 }' "$T/all")"; done
# more cores only when they are worth it: 3 % faster than fewer
BEST=$(for n in $A $C $F; do awk -v n="$n" '$1 == n { t += $2; m += $3 } END { if (m) print n, t * 1000 / m }' "$T/all"; done | awk 'NR == 1 || $2 > b * 1.03 { n = $1; b = $2 } END { if (n) printf "%d %.1f", n, b }')
[ -n "$BEST" ] || { echo "WARN nothing was measured"; exit 1; }
N=${BEST% *}; echo "$(span "$N") $N $(basename "$MODEL")" > "$D/cores.new" && mv "$D/cores.new" "$D/cores" || { echo "WARN the result could not be kept"; exit 1; }
echo "OK $(span "$N") $N ${BEST#* }"
