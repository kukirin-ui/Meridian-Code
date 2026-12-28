#!/data/data/com.termux/files/usr/bin/sh
# engine/start-port: starts one port's private llama-server from that port's preset. Usage: sh start.sh <preset.env> [same]
# same: only asks whether exactly this preset runs now: UP <port>, or OTHER <port> (0: something else runs there, or nothing);
# nothing is stopped or started.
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
P="$1"; ASK="$2"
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
# The graphics driver compiles its programs once and keeps them on disk: without this it does so again at every start (S26, 28
# December: 4.3 of the 13 seconds of a 4B). The first name is our llama.cpp's (tools/build/engine/patches), the second is
# read by the open Mesa drivers.
VC="${MERIDIAN_VKCACHE:-$HOME/.meridian/cache/vulkan}"; mkdir -p "$VC" 2>/dev/null && export GGML_VK_PIPELINE_CACHE_DIR="$VC" MESA_SHADER_CACHE_DIR="$VC/mesa"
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
RF=""; [ "$ROLE" = embedding ] && RF="--embedding"; [ "$ROLE" = rerank ] && RF="--reranking --pooling rank"
MOEF=""; [ "$ROLE" = chat ] && head -c 64000000 "$MODEL" 2>/dev/null | grep -a -q -E "ffn_(gate|up)_exps" && MOEF=1
MOE=""; if [ -n "$MOEF" ] && [ "$NGL" != 0 ]; then
  case " $ARGS " in *" -lm "*|*" --load-mode "*|*" --cpu-moe "*|*" --n-cpu-moe "*|*" -cmoe "*|*" -ncmoe "*|*" --no-mmap "*|*" --mlock "*) ;; *) MOE="-lm mmap --cpu-moe"; echo "NOTE a MoE: mapped from its file, experts on the CPU (-lm mmap --cpu-moe)";; esac
fi
# the prompt cache in RAM: llama-server keeps up to 8192 MiB of old prompts when nobody says otherwise (tools/server/README.md
# --cache-ram, read 2026-12-22), more than a phone has beside the model, and the Fit cannot see it. A preset that names no
# size gets the size Chat's own presets carry (engine/port-preset preset-from-page.js): 2048, a MoE 256
CR=""; if [ "$ROLE" = chat ]; then case " $ARGS " in *" --cache-ram "*|*" -cram "*) ;; *) CR="--cache-ram 2048"; [ -n "$MOEF" ] && CR="--cache-ram 256";; esac; fi
# how much goes on the graphics chip stands in the preset, and Meridian's Fit has looked before: llama.cpp's own search for it
# (--fit, on by default) only makes the start a second longer (S26, 28 December)
FT=""; if [ "$ROLE" = chat ] && [ -n "$NGL" ]; then case " $ARGS " in *" -fit "*|*" --fit "*) ;; *) grep -qaF -- "--fit" "$BIN" 2>/dev/null && FT="-fit off";; esac; fi
# chats kept on disk (--slot-save-path in ARGS): llama-server refuses a folder that is not there, so it is made first; the
# oldest files go when together they pass the owner's size (MB in its file "cap", 2048 when it says nothing)
SP=$(printf '%s' " $ARGS " | sed -n 's/.* --slot-save-path \(\/[^ ]*\) .*/\1/p')
if [ -n "$SP" ] && [ "$ASK" != same ]; then
  mkdir -p "$SP" && chmod 700 "$SP"; CAP=$(cat "$SP/cap" 2>/dev/null); case "$CAP" in ''|*[!0-9]*) CAP=2048;; esac
  T=0; ls -1t "$SP" 2>/dev/null | grep '\.bin$' | while read -r F; do T=$((T + $(stat -c %s "$SP/$F" 2>/dev/null || echo 0) / 1024)); [ "$T" -gt $((CAP * 1024)) ] && rm -f "$SP/$F"; done
fi
X=$(set -f; echo -m "$MODEL" -c "$CTX" -t "$THREADS" -ngl "$NGL" $RF $MOE $LF $SF $CR $FT $ARGS --host 127.0.0.1 --port "$PORT")
fi

# A server this script starts is the child of one meridian-hold for this port. The holder is the parent.
# It does not wait until it has signalled the child. wait(2) (man-pages 6.20, 2026-06-05): a terminated child
# stays a zombie, and the kernel keeps that pid, until the parent waits. kill from that parent cannot hit a
# recycled pid. Nothing can adopt a process it did not fork, so a server that is already running has no holder.
# For that server the command line is read and then env kill runs. A pid recycled in that gap is still signalled.
# kill -0 is not used on that pid. Signal 0 only asks whether some process holds the number (kill(2), same page).
# pidfd_send_signal(2) (man-pages 6.20, 2026-02-08) would close it. Sending still needs that syscall. Termux's
# killall does not call it on Android (psmisc: !defined __ANDROID__, 2023-01-05). pidfd_open is blocked by the
# app seccomp filter (termux/termux-packages#31800, 2026-09-21). An NDK helper is not added: where the syscall
# is blocked the helper dies with SIGSYS and the stop does not happen.
PROC="${MERIDIAN_PROC:-/proc}"
same() {
  p=$1
  case "$p" in ''|*[!0-9]*) return 1;; esac
  [ -r "$PROC/$p/cmdline" ] || return 1
  cmd=$({ tr "\0" " " < "$PROC/$p/cmdline"; } 2>/dev/null) || return 1
  case "$cmd" in *llama-server*|*litert-server*) ;; *) return 1;; esac
  echo "$cmd" | grep -q -- "--port $PORT " || return 1
}
port_busy() {
  for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do same "$p" && return 0; done
  return 1
}
holder_ok() {
  hp=$1; port=$2
  case "$hp" in ''|*[!0-9]*) return 1;; esac
  [ -r "$PROC/$hp/cmdline" ] || return 1
  cmd=$({ tr "\0" " " < "$PROC/$hp/cmdline"; } 2>/dev/null) || return 1
  case "$cmd" in *meridian-hold*) ;; *) return 1;; esac
  case " $cmd " in *" $port "*) return 0;; esac
  return 1
}
# 0: the holder was asked and this port's server is gone. 1: no living holder. 2: the server is still there.
ask_holder() {
  hp=$(cat "$D/hold.pid" 2>/dev/null) || return 1
  case "$hp" in ''|*[!0-9]*) return 1;; esac
  holder_ok "$hp" "$PORT" || return 1
  : > "$D/stop.req"
  i=0
  while [ "$i" -lt 50 ]; do
    busy=0; hold=0
    # the holder ends after its server (it waits for it), so read the holder first: a holder seen gone means the
    # server was already gone when port_busy looks. The other order can see the server, then a gone holder, and
    # report a server that has in fact stopped as still there.
    holder_ok "$hp" "$PORT" && hold=1
    port_busy && busy=1
    if [ "$busy" = 0 ] && [ "$hold" = 0 ]; then return 0; fi
    if [ "$busy" = 1 ] && [ "$hold" = 0 ]; then return 2; fi
    sleep 0.2
    i=$((i+1))
  done
  port_busy || return 0
  return 2
}
# No holder. same() returns, then env kill runs. The gap between those two is the residual window.
signal_old() {
  for p in "$@"; do same "$p" && env kill "$p" 2>/dev/null; done
  for p in "$@"; do
    i=0
    while same "$p" && [ "$i" -lt 20 ]; do sleep 0.5; i=$((i+1)); done
    same "$p" && env kill -9 "$p" 2>/dev/null
  done
}
OLD=""
for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do
  [ -r "$PROC/$p/cmdline" ] || continue
  C=$({ tr "\0" " " < "$PROC/$p/cmdline"; } 2>/dev/null) || continue
  case "$C" in *"--port $PORT "*) OLD="$OLD $p"; case "$C" in *" $X "*) curl -s -m 2 "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok"' && { echo "UP $PORT"; exit 0; };; esac;; esac
done
[ "$ASK" = same ] && { echo "OTHER $PORT"; exit 0; }
ask_holder
rc=$?
if [ "$rc" -ne 0 ] && [ -n "$OLD" ]; then signal_old $OLD; fi
# The holder is written here, not installed as a second file. A holder already running has loaded its own copy.
cat > "$D/meridian-hold" << 'MERIDIAN_HOLD'
#!/bin/sh
# Parent of one port's server. Arguments: port dir log command...
# Stop by stop.req, by TERM to this process, or by the port's own idle minutes. All are delivered to the child this
# process forked.
# The child's pid cannot be reused until wait (wait(2)). kill is this shell's builtin, not a PATH kill:
# the pid is our unreaped child, and a negative pid is its process group (kill(2)).
PORT=$1; D=$2; L=$3; shift 3
case "$PORT" in ''|*[!0-9]*) exit 2;; esac
if [ -f "$D/stop.req" ]; then rm -f "$D/stop.req"; exit 0; fi
printf '%s\n' $$ > "$D/hold.pid"
trap '' HUP
req=0
trap 'req=1' TERM
setsid nohup "$@" > "$L" 2>&1 < /dev/null &
child=$!
case "$child" in ''|*[!0-9]*) rm -f "$D/hold.pid"; exit 1;; esac
printf '%s\n' "$child" > "$D/server.pid"
# The child's state letter in ST, read by the shell itself: this runs for as long as the server does, so it starts no process.
state() {
  # This child's proc entry, not MERIDIAN_PROC. The child is one this process forked.
  # A test that points MERIDIAN_PROC at a stand-in must not make the parent lose that child.
  ST=missing; line=""
  { read -r line < "/proc/$child/stat"; } 2>/dev/null || return
  line=${line##*) }; ST=${line%% *}
}
gone() { state; case "$ST" in Z|X|missing|"") return 0;; esac; return 1; }
# Idle minutes (engine/residency-manager): the port's file "idle" says after how many minutes without work this server stops
# (0 or no file: never; read every minute, so a change counts at once). Work is read from the server itself: /slots says
# whether a slot works now, and which task it did last (id_task, a new number for every request). llama-server no longer
# writes its requests to the log (tools/server/server-http.cpp, 2026: the request logger is switched off), so the log says
# nothing about use. A server whose /slots does not answer is never put to sleep: nobody can tell that it is idle.
looked=0; quiet=0; seen=""
idle() {
  looked=$((looked+1)); [ "$looked" -ge "${MERIDIAN_WATCH_S:-60}" ] || return 1
  looked=0; min=""; { read -r min < "$D/idle"; } 2>/dev/null
  case "$min" in ''|0|*[!0-9]*) quiet=0; seen=""; return 1;; esac
  now=$(curl -s -m 2 "http://127.0.0.1:$PORT/slots" 2>/dev/null | grep -oE '"(id_task|is_processing)": *[-a-z0-9]+' | tr -d '\n ')
  case "$now" in *'"is_processing":true'*|'') quiet=0; seen=""; return 1;; esac
  [ "$now" = "$seen" ] || { seen=$now; quiet=0; return 1; }
  quiet=$((quiet+1)); [ "$quiet" -ge "$min" ]
}
leave() {
  cur=$(cat "$D/hold.pid" 2>/dev/null || true)
  if [ "$cur" = "$$" ]; then rm -f "$D/hold.pid" "$D/server.pid"; fi
  rm -f "$D/stop.req"
}
end_child() {
  # Group first, so a launcher that backgrounded the real server (litert-server) is stopped with it.
  # Then the child itself. Both are safe: this process has not waited, so the pid is still its child.
  kill -TERM -"$child" 2>/dev/null
  kill -TERM "$child" 2>/dev/null
  i=0
  while [ "$i" -lt 50 ]; do
    gone && break
    sleep 0.2
    i=$((i+1))
  done
  gone || { kill -KILL -"$child" 2>/dev/null; kill -KILL "$child" 2>/dev/null; }
  wait "$child" 2>/dev/null
}
if [ -f "$D/stop.req" ] || [ "$req" = 1 ]; then end_child; leave; exit 0; fi
while :; do
  if [ "$req" = 1 ] || [ -f "$D/stop.req" ]; then end_child; leave; exit 0; fi
  gone && { wait "$child" 2>/dev/null; leave; exit 0; }
  idle && { echo "$(date "+%F %T") port $PORT slept after $min idle minutes" >> "$D/sleep.log"; end_child; leave; exit 0; }
  sleep 1
done
MERIDIAN_HOLD
# no CORES in the preset means every core: said out loud, because Core's own commands run on the saving ones (TermuxWire.SAVING)
[ -n "$CORES" ] || CORES="0-$(( $(ls -d /sys/devices/system/cpu/cpu[0-9]* 2>/dev/null | wc -l) - 1 ))"
case "$CORES" in 0--1|0-0) CORES="";; esac
TS=""; [ -n "$CORES" ] && command -v taskset >/dev/null 2>&1 && TS="taskset -c $CORES"
termux-wake-lock 2>/dev/null
set -f
rm -f "$D/stop.req"
nohup sh "$D/meridian-hold" "$PORT" "$D" "$L" $TS "$BIN" $X > "$D/hold.log" 2>&1 < /dev/null &
HP=$!
S=""
j=0
while [ "$j" -lt 50 ]; do
  if [ -f "$D/server.pid" ]; then
    S=$(cat "$D/server.pid" 2>/dev/null)
    case "$S" in ''|*[!0-9]*) S="";; *) break;; esac
  fi
  # HP is this shell's unreaped child. Signal 0 here cannot hit a recycled pid.
  kill -0 "$HP" 2>/dev/null || break
  sleep 0.1
  j=$((j+1))
done
stop_child() {
  : > "$D/stop.req"
  kill -TERM "$HP" 2>/dev/null
  wait "$HP" 2>/dev/null
}
i=0; q=0
while [ $i -lt "$WAIT" ]; do
  if curl -s -m 2 "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok"'; then
    N=$(curl -s -m 3 "http://127.0.0.1:$PORT/props" 2>/dev/null | grep -o '"n_ctx":[0-9]*' | head -n 1 | grep -o '[0-9]*$')
    if [ "$ROLE" = embedding ]; then
      curl -s -m 30 -H "Content-Type: application/json" -d '{"input":"meridian"}' "http://127.0.0.1:$PORT/v1/embeddings" 2>/dev/null | grep -q '"embedding"' \
        || { stop_child; echo "BADMODEL $PORT no vector from /v1/embeddings"; exit 6; }
    elif [ "$ROLE" = rerank ]; then
      # the right document (index 1) must score above the wrong one and at least 0.5
      O=$(curl -s -m 30 -H "Content-Type: application/json" -d '{"query":"What is the capital of France?","documents":["Bananas are yellow.","Paris is the capital of France."]}' "http://127.0.0.1:$PORT/v1/rerank" 2>/dev/null \
        | tr '{' '\n' | awk '{ if (!match($0, /"index": *[0-9]+/)) next; i = substr($0, RSTART, RLENGTH); sub(/.*: */, "", i); if (!match($0, /"relevance_score": *[-0-9.eE+]+/)) next; v = substr($0, RSTART, RLENGTH); sub(/.*: */, "", v); s[i] = v + 0; n++ } END { if (n >= 2 && s[1] > s[0] && s[1] >= 0.5) print "ok"; else printf "scores %s %s\n", s[0], s[1] }')
      [ "$O" = ok ] || { stop_child; echo "BADMODEL $PORT the test pair was not ordered (${O:-no answer from /v1/rerank})"; exit 6; }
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
  # a model that is up in two seconds is not found out after three: a quarter of a second at a time
  sleep 0.25; q=$((q+1)); [ "$q" -lt 4 ] || { q=0; i=$((i+1)); }
done
same "$S" && { echo "SLOW $PORT"; exit 2; }
B=$(grep -m1 -oE "invalid argument: [^ ]+|handling argument .[^ ]+|unknown argument: [^ ]+" "$L" | grep -oE -- "-[-A-Za-z0-9]+" | tail -n 1)
tail -n 12 "$L"
[ -n "$B" ] && { echo "BADFLAG $B"; exit 4; }
echo "FAIL $PORT"; exit 1
