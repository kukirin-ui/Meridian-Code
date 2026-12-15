#!/data/data/com.termux/files/usr/bin/sh
# engine/start-port: starts one port's private llama-server from that port's preset. Usage: sh start.sh <preset.env>
# Both source and package builds are installed at ~/.meridian/ports/PORT/bin/llama-server; source builds also carry
# their own shared libraries at ~/.meridian/ports/PORT/lib. The Termux PATH is never a runtime fallback.
# The preset is read, never run (sed, not "."), so a value cannot become a command.
# The last line says how it went (exit code). READY means the port does its job, not only that /health answers:
# a chat port answers /health; an embedding port returns a vector; a rerank port orders a test pair right.
#   READY <port> <n_ctx> (0)  UP <port> (0: this preset's model already answers there)
#   FAIL <port> (1: the server ended; the log's end comes first)   SLOW <port> (2: still loading after WAIT seconds)
#   MISSING <model> (3)   BADPRESET <key> (4)   BADFLAG <flag> (4: the build refused it; the preset is wrong, nothing is dropped)
#   NOBUILD <port> (5: the port's own build is not there; another port's or Termux's is never used instead)
#   BADMODEL <port> <why> (6: the server runs but cannot do the port's job, e.g. a reranker GGUF without its rank head; it is stopped)
#   ARCH_UNKNOWN <arch> (7: this port's build does not know the file's architecture; the old Chat's check, 3.0.33)
# BUILD='litert': the port runs a .litertlm model with LiteRT-LM (script/litert-server.py, through the port's own
# ~/.meridian/ports/PORT/bin/litert-server and its runtime in lib/python): NPU, GPU or CPU as ARGS --backends says
# (auto: the NPU when ~/.meridian/ports/PORT/dispatch holds a dispatch library, then GPU, then CPU); same lines, and
# BACKEND npu|gpu|cpu before READY is the backend that loaded the model.
# Before READY (chat): BACKEND gpu|cpu, MTP 0|1 (the file has an MTP head), LORA_IDS <the server's adapter list>, and
# LORA_ABSENT <file> for an adapter of LORA that is not on the phone (it is left out, the rest load).
P="$1"
# the preset is checked by its own station (engine/port-preset), installed next to this one
E="${MERIDIAN_ENGINE:-$HOME/.meridian/engine}"
R=$(sh "$E/port-preset/script/check.sh" "$P" 2>&1 | tail -n 1); case "$R" in OK*) ;; *) echo "${R:-BADPRESET check}"; exit 4;; esac
get() { sed -n "s/^$1='\([^']*\)'.*$/\1/p" "$P" | head -n 1; }
ROLE=$(get ROLE); PORT=$(get PORT); BUILD=$(get BUILD); MODEL=$(get MODEL); CTX=$(get CTX); THREADS=$(get THREADS); CORES=$(get CORES); NGL=$(get NGL); ARGS=$(get ARGS); WAIT=$(get WAIT); LORA=$(get LORA); SPEC=$(get SPEC)
D="${MERIDIAN_PORTS:-$HOME/.meridian/ports}/$PORT"; mkdir -p "$D"; L="$D/server.log"
[ -f "$MODEL" ] || { echo "MISSING $MODEL"; exit 3; }
BIN="$D/bin/llama-server"; [ "$BUILD" = litert ] && BIN="$D/bin/litert-server"
[ -x "$BIN" ] || { echo "NOBUILD $PORT"; exit 5; }
[ -f "$D/env" ] && . "$D/env"
# Source builds carry only their own shared libraries in ../lib. Package builds resolve Termux libraries normally.
if [ -d "$D/lib" ]; then
  export LD_LIBRARY_PATH="$D/lib:$D/bin:${LD_LIBRARY_PATH:-}"
fi
RF=""; MOE=""; LF=""; SF=""; MTPN=0; SPECT=""
if [ "$BUILD" = litert ]; then
  X=$(set -f; echo --model "$MODEL" --ctx "$CTX" --threads "$THREADS" --dispatch "$D/dispatch" --cache "$D/cache" $ARGS --host 127.0.0.1 --port "$PORT")
else
# the build must know the file's architecture (general.architecture in its header): one that does not ends at once with
# "unknown model architecture" (the old Chat's check, 3.0.33: the name is looked for in the binary and its libllama)
ARCH=$(head -c 1048576 "$MODEL" 2>/dev/null | tr -c "a-z0-9_." "\n" | awk 'f&&NF{print;exit} $0=="general.architecture"{f=1}')
if [ -n "$ARCH" ]; then AK=0; for f in "$BIN" "$(dirname "$BIN")/libllama.so" "$(dirname "$BIN")/../lib/libllama.so"; do [ -f "$f" ] && grep -qaF "$ARCH" "$f" && AK=1; done; [ "$AK" = 1 ] || { echo "ARCH_UNKNOWN $ARCH"; exit 7; }; fi
# the adapters: each one on the phone is loaded unapplied (every request names its own); one that is not there is said
LF=""; if [ -n "$LORA" ]; then LL=""; for A in $(echo "$LORA" | tr ',' ' '); do [ -f "$A" ] && LL="${LL:+$LL,}$A" || echo "LORA_ABSENT $A"; done; [ -n "$LL" ] && LF="--lora-init-without-apply --lora $LL"; fi
MTPN=0; head -c 64000000 "$MODEL" 2>/dev/null | grep -a -q -F "nextn.eh_proj" && MTPN=1
# speculative decoding (the old Chat's specOpts, without the draft model): the file's MTP head and/or n-gram
SPECT=""; case "$SPEC" in auto) [ "$MTPN" = 1 ] && SPECT=draft-mtp; SPECT="${SPECT:+$SPECT,}ngram-simple";; mtp) [ "$MTPN" = 1 ] && SPECT=draft-mtp || echo "NOTE this model file has no MTP head; speculative decoding is off for it";; ngram) SPECT=ngram-simple;; esac
SF=""; [ -n "$SPECT" ] && SF="--spec-type $SPECT"; case "$SPECT" in *draft-*) SF="$SF --spec-draft-n-max 3";; esac
# what runs on this port now: exactly this preset answering is UP; anything else on the port (another model, or this one
# with other settings) is stopped first, so a changed preset always takes effect
# what the role needs, for whatever model the owner picked: the role's own flag, and a MoE (seen in the file itself, its
# *_exps tensors) on the GPU is mapped with its experts on the CPU, unless the owner's ARGS already places it
RF=""; [ "$ROLE" = embedding ] && RF="--embedding"; [ "$ROLE" = rerank ] && RF="--reranking"
MOE=""; if [ "$ROLE" = chat ] && [ "$NGL" != 0 ] && head -c 64000000 "$MODEL" 2>/dev/null | grep -a -q -E "ffn_(gate|up)_exps"; then
  case " $ARGS " in *" -lm "*|*" --load-mode "*|*" --cpu-moe "*|*" --n-cpu-moe "*|*" -cmoe "*|*" -ncmoe "*|*" --no-mmap "*|*" --mlock "*) ;; *) MOE="-lm mmap --cpu-moe"; echo "NOTE a MoE: mapped from its file, experts on the CPU (-lm mmap --cpu-moe)";; esac
fi
X=$(set -f; echo -m "$MODEL" -c "$CTX" -t "$THREADS" -ngl "$NGL" $RF $MOE $LF $SF $ARGS --host 127.0.0.1 --port "$PORT")
fi
# a model server is a process named llama-server or litert-server (litert-server.py names itself).
# kill -0 is not used on the old pid. It only says some process holds that number (kill(2), signal 0).
# The cmdline check below does not close the race. same() reads the line, returns, and only then
# does env kill run. A pid recycled in that gap still receives TERM. killtest.js "gap" shows that.
# pidfd_send_signal(2) (man-pages 6.20, 2026-02-08) can use a fd from open("/proc/PID"), from
# pidfd_open(2), or from clone(CLONE_PIDFD). open("/proc/PID") is an ordinary open and is not the
# blocked call. Sending the signal still needs pidfd_send_signal. Termux's killall does not call
# that syscall on Android (psmisc patch: !defined __ANDROID__, 2023-01-05). pidfd_open is blocked
# by the app seccomp filter (termux/termux-packages#31800, 2026-09-21; golang drops pidfd on
# Android after SIGSYS, termux#21265). A shell cannot make that syscall. An NDK helper would be a
# second stop path, and where the syscall is blocked it dies with SIGSYS and the stop does not
# happen. That helper is not added.
PROC="${MERIDIAN_PROC:-/proc}"
same() {
  p=$1
  case "$p" in ''|*[!0-9]*) return 1;; esac
  [ -r "$PROC/$p/cmdline" ] || return 1
  cmd=$(tr "\0" " " < "$PROC/$p/cmdline" 2>/dev/null) || return 1
  case "$cmd" in *llama-server*|*litert-server*) ;; *) return 1;; esac
  echo "$cmd" | grep -q -- "--port $PORT " || return 1
}
OLD=""
for p in $(pgrep -x 'llama-server|litert-server'); do
  [ -r "$PROC/$p/cmdline" ] || continue
  C=$(tr "\0" " " < "$PROC/$p/cmdline" 2>/dev/null) || continue
  case "$C" in *"--port $PORT "*) OLD="$OLD $p"; case "$C" in *" $X ") curl -s -m 2 "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok"' && { echo "UP $PORT"; exit 0; };; esac;; esac
done
for p in $OLD; do same "$p" && env kill "$p" 2>/dev/null; done
for p in $OLD; do i=0; while same "$p" && [ $i -lt 20 ]; do sleep 0.5; i=$((i+1)); done; same "$p" && env kill -9 "$p" 2>/dev/null; done
TS=""; [ -n "$CORES" ] && command -v taskset >/dev/null 2>&1 && TS="taskset -c $CORES"
termux-wake-lock 2>/dev/null
set -f
setsid nohup $TS "$BIN" $X > "$L" 2>&1 < /dev/null &
S=$!
i=0
while [ $i -lt "$WAIT" ]; do
  if curl -s -m 2 "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok"'; then
    N=$(curl -s -m 3 "http://127.0.0.1:$PORT/props" 2>/dev/null | grep -o '"n_ctx":[0-9]*' | head -n 1 | grep -o '[0-9]*$')
    if [ "$ROLE" = embedding ]; then
      curl -s -m 30 -H "Content-Type: application/json" -d '{"input":"meridian"}' "http://127.0.0.1:$PORT/v1/embeddings" 2>/dev/null | grep -q '"embedding"' \
        || { kill "$S" 2>/dev/null; echo "BADMODEL $PORT no vector from /v1/embeddings"; exit 6; }
    elif [ "$ROLE" = rerank ]; then
      # the right document (index 1) must score above the wrong one and at least 0.5
      O=$(curl -s -m 30 -H "Content-Type: application/json" -d '{"query":"What is the capital of France?","documents":["Bananas are yellow.","Paris is the capital of France."]}' "http://127.0.0.1:$PORT/v1/rerank" 2>/dev/null \
        | tr '{' '\n' | awk '{ if (!match($0, /"index": *[0-9]+/)) next; i = substr($0, RSTART, RLENGTH); sub(/.*: */, "", i); if (!match($0, /"relevance_score": *[-0-9.eE+]+/)) next; v = substr($0, RSTART, RLENGTH); sub(/.*: */, "", v); s[i] = v + 0; n++ } END { if (n >= 2 && s[1] > s[0] && s[1] >= 0.5) print "ok"; else printf "scores %s %s\n", s[0], s[1] }')
      [ "$O" = ok ] || { kill "$S" 2>/dev/null; echo "BADMODEL $PORT the test pair was not ordered (${O:-no answer from /v1/rerank})"; exit 6; }
    fi
    if [ "$BUILD" = litert ]; then
      echo "BACKEND $(curl -s -m 3 "http://127.0.0.1:$PORT/props" 2>/dev/null | grep -o '"backend": *"[a-z]*"' | grep -o '[a-z]*"$' | tr -d '"')"
    elif [ "$ROLE" = chat ]; then
      # every adapter at scale 0 right after the start: some builds ignore --lora-init-without-apply (the old Chat's zl)
      if [ -n "$LF" ]; then n=$(echo "$LL" | tr ',' '\n' | grep -c .); J=""; k=0; while [ $k -lt $n ]; do J="${J:+$J,}{\"id\":$k,\"scale\":0}"; k=$((k+1)); done
        curl -s -m 3 -X POST -H "Content-Type: application/json" -d "[$J]" "http://127.0.0.1:$PORT/lora-adapters" >/dev/null 2>&1
        echo "LORA_IDS $(curl -s -m 3 "http://127.0.0.1:$PORT/lora-adapters" 2>/dev/null | tr -d '\n')"; fi
      [ "$NGL" = 0 ] && echo "BACKEND cpu" || echo "BACKEND gpu"; echo "MTP $MTPN"; echo "SPEC ${SPECT:-off}"
    fi
    echo "READY $PORT ${N:-?}"; exit 0
  fi
  same "$S" || break
  sleep 1; i=$((i+1))
done
same "$S" && { echo "SLOW $PORT"; exit 2; }
B=$(grep -m1 -oE "invalid argument: [^ ]+|handling argument .[^ ]+|unknown argument: [^ ]+" "$L" | grep -oE -- "-[-A-Za-z0-9]+" | tail -n 1)
tail -n 12 "$L"
[ -n "$B" ] && { echo "BADFLAG $B"; exit 4; }
echo "FAIL $PORT"; exit 1
