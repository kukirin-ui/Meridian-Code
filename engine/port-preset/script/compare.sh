#!/data/data/com.termux/files/usr/bin/sh
# engine/port-preset: lets every large chat model on the phone answer the same on one port, started exactly as Meridian starts it
# (start-port reads the port's own preset, only the model is another one), and keeps the numbers in ~/.meridian/ports/PORT/compared.
# Core › Models shows them beside each model, so the choice of the port's model rests on this phone's own numbers.
#   compare.sh PORT      every mixture of experts (or, with fewer than two of them, every .gguf) of 2 GB or more in ~/models (no adapter, embedding, reranker or picture part), twice, there and
#                        back again (A B C C B A), so that heat meets all alike; the port itself answers nobody meanwhile
# Lines: MODEL <n> <of> <file> | TRY <file> <tokens a second> | FAILED <file> <why> | OK <file> <tokens a second> | WARN <why>
# The file "compared", one line each, the fastest first:
#   <file> <writes, tokens a second> <reads, tokens a second> <MB read from storage per token> <MB of own memory> <right|wrong|ended>
# ended: the engine did not live to its last answer (memory). right: it finished a sentence whose end is known, after a text long enough to be worked out in parts.
set -u
PORT=${1:-}; case "$PORT" in ''|*[!0-9]*) echo "WARN no port"; exit 2;; esac
D="$HOME/.meridian/ports/$PORT"; P="$D/preset.env"; E="${MERIDIAN_ENGINE:-$HOME/.meridian/engine}"; M="${MERIDIAN_MODELS:-$HOME/models}"
[ -f "$P" ] || { echo "WARN port $PORT has no preset"; exit 1; }
T=$(mktemp -d) || exit 1; Q=$((20000 + $$ % 9000)); O="$T/$Q"; mkdir -p "$O"
off() { MERIDIAN_PORTS="$T" sh "$E/stop-port/script/stop.sh" "$Q" >/dev/null 2>&1; }
trap 'off; rm -rf "$T"' EXIT; trap 'exit 1' INT TERM HUP
for x in bin lib env dispatch; do [ -e "$D/$x" ] && ln -s "$D/$x" "$O/$x"; done
: > "$T/list"
for f in "$M"/*.gguf; do
  [ -f "$f" ] || continue; b=$(basename "$f")
  case "$b" in *[!A-Za-z0-9._-]*|*.lora.gguf|*mmproj*|*[Ee]mbed*|*[Rr]erank*) continue;; esac
  [ "$(stat -L -c %s "$f" 2>/dev/null || echo 0)" -ge "${MERIDIAN_COMPARE_MIN:-2000000000}" ] && echo "$b" >> "$T/list"
done
# the engine for large mixtures is asked about those: with small ones beside them it took over a quarter of an hour
while read -r b; do head -c 64000000 "$M/$b" 2>/dev/null | grep -a -q -E "ffn_(gate|up)_exps" && echo "$b"; done < "$T/list" > "$T/mix"
[ "$(wc -l < "$T/mix")" -ge 2 ] && mv "$T/mix" "$T/list"
N=$(wc -l < "$T/list" | tr -d ' '); [ "$N" -ge 1 ] || { echo "WARN no model of 2 GB or more in ~/models"; exit 1; }
sh "$E/stop-port/script/stop.sh" "$PORT" >/dev/null 2>&1; sleep 1
ask() { curl -s -m "${3:-120}" "http://127.0.0.1:$Q/completion" -H "Content-Type: application/json" -d "{\"prompt\":\"$1\",\"temperature\":0,\"n_predict\":$2,\"cache_prompt\":false}"; }
num() { grep -oE "\"$1\": *[0-9.]+" | head -n 1 | sed 's/.*: *//'; }
page() { sleep 1.2; curl -s -m 3 "http://127.0.0.1:$Q/numbers.json"; }   # its holder writes them once a second
KNOWN="Rome is the capital of Italy. Madrid is the capital of Spain. Vienna is the capital of Austria. Berlin is the capital of Germany. Lisbon is the capital of Portugal. Athens is the capital of Greece. Warsaw is the capital of Poland. Dublin is the capital of Ireland. Oslo is the capital of Norway. Zagreb is the capital of Croatia. The capital of France is"
free() { awk '/^MemAvailable/ { print int($2 / 1024) }' "${MERIDIAN_MEMINFO:-/proc/meminfo}"; }
warm() { command -v termux-battery-status >/dev/null 2>&1 && timeout 6 termux-battery-status 2>/dev/null | sed -n 's/.*"temperature": *\([0-9]*\).*/\1/p' | head -n 1; }
one() { # FILE
  grep -qxF "$1" "$T/bad" 2>/dev/null && return
  # the phone comes first: no start into a full memory (the model before may still be giving its own back), none into the heat
  w=0; while [ "$(free)" -lt "${MERIDIAN_COMPARE_FREE:-3200}" ]; do [ $((w = w + 1)) -le 20 ] || { echo "WARN only $(free) MB of memory free: close some apps and compare again"; exit 1; }; sleep 1; done
  h=$(warm); [ "${h:-0}" -lt 54 ] || { echo "WARN the battery is at $h degrees: compare again when it has cooled"; exit 1; }
  sed "s|^PORT=.*|PORT='$Q'|; s|^MODEL=.*|MODEL='$M/$1'|; s|^LORA=.*|LORA=''|; s|^SPEC=.*|SPEC='auto'|" "$P" > "$O/preset.env"
  # a mixture does not guess ahead: a guess that is wrong reads experts for nothing
  head -c 64000000 "$M/$1" 2>/dev/null | grep -a -q -E "ffn_(gate|up)_exps" && { sed -i "s|^SPEC=.*|SPEC=''|" "$O/preset.env"; [ -s "$D/cores" ] && cp "$D/cores" "$O/cores"; }
  S=$(MERIDIAN_PORTS="$T" sh "$E/start-port/script/start.sh" "$O/preset.env" 2>&1 | tail -n 1)
  case "$S" in READY*|UP*) ;; *) echo "$1" >> "$T/bad"; echo "FAILED $1 $S"; off; return;; esac
  A=$(ask "$KNOWN" 8 240); C=wrong; printf '%s' "$A" | grep -oE '"content": *"[^"]*"' | grep -q Paris && C=right
  RD=$(printf '%s' "$A" | num prompt_per_second)
  a0=$(page | num read)
  for q in "Write a long story about a fox who learns to read." "Explain how a refrigerator works, step by step."; do
    ask "$q" "${MERIDIAN_COMPARE_WORDS:-64}" > "$T/a"; echo "$1 $(num predicted_n < "$T/a") $(num predicted_ms < "$T/a")" >> "$T/all"; done
  page > "$T/n"; [ -s "$T/a" ] && [ -s "$T/n" ] || C=ended
  echo "$1 ${RD:-0} ${a0:-0} $(num read < "$T/n") $(num own < "$T/n") $C" >> "$T/more"
  off; sleep 1
  echo "TRY $1 $(tail -n 2 "$T/all" | awk '{ t += $2; m += $3 } END { printf "%.1f", m ? t * 1000 / m : 0 }')"; }
: > "$T/all"; : > "$T/more"; i=0
for f in $(cat "$T/list") $(awk '{ a[NR] = $0 } END { for (i = NR; i; i--) print a[i] }' "$T/list"); do i=$((i + 1)); echo "MODEL $i $((N * 2)) $f"; one "$f"; done
awk 'FNR == NR { if (NF == 3) { t[$1] += $2; s[$1] += $3 } next }
  { if ($NF != "ended") { n[$1]++; r[$1] += $2 } else n[$1] += 0; if (NF == 6 && $NF != "ended") { b[$1] += $4 - $3; own[$1] = $5 }; if (ok[$1] == "" || ok[$1] == "right") ok[$1] = $NF }
  END { for (f in n) if (s[f] > 0) printf "%s %.1f %.1f %.0f %.0f %s\n", f, t[f] * 1000 / s[f], n[f] ? r[f] / n[f] : 0, b[f] / 1048576 / t[f], own[f] / 1024, ok[f] }' "$T/all" "$T/more" | sort -k2,2nr > "$T/out"
[ -s "$T/out" ] || { echo "WARN no model answered: $(tail -n 1 "$T/bad" 2>/dev/null)"; exit 1; }
cp "$T/out" "$D/compared.new" && mv "$D/compared.new" "$D/compared" || { echo "WARN the numbers could not be kept"; exit 1; }
B=$(awk '$6 == "right" { print; exit }' "$T/out"); [ -n "$B" ] || { echo "WARN no model finished the known sentence right"; exit 1; }
echo "OK ${B%% *} $(echo "$B" | cut -d' ' -f2)"
