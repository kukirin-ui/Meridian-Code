#!/data/data/com.termux/files/usr/bin/sh
# engine/port-preset: checks one port's preset. Usage: sh check.sh <preset.env>
# Reads it, never runs it. Last line: OK <port> <role> (exit 0) or BADPRESET <key> (exit 4).
P="$1"
[ -f "$P" ] || { echo "BADPRESET file"; exit 4; }
get() { sed -n "s/^$1='\([^']*\)'.*$/\1/p" "$P" | head -n 1; }
ROLE=$(get ROLE); PORT=$(get PORT); BUILD=$(get BUILD); MODEL=$(get MODEL); CORES=$(get CORES); ARGS=$(get ARGS)
for k in PORT CTX THREADS NGL WAIT; do v=$(get $k); case "$v" in ''|*[!0-9]*) echo "BADPRESET $k"; exit 4;; esac; done
[ ${#PORT} -le 5 ] && [ "$PORT" -gt 1024 ] && [ "$PORT" -lt 65536 ] || { echo "BADPRESET PORT"; exit 4; }
case "$ROLE" in chat|embedding|rerank) ;; *) echo "BADPRESET ROLE"; exit 4;; esac
case "$BUILD" in gpu|cpu|package) ;; *) echo "BADPRESET BUILD"; exit 4;; esac
case "$MODEL" in /*) ;; *) echo "BADPRESET MODEL"; exit 4;; esac
case "$CORES" in *[!0-9,-]*) echo "BADPRESET CORES"; exit 4;; esac
case "$ARGS" in *[!A-Za-z0-9_.,:=+/\ -]*) echo "BADPRESET ARGS"; exit 4;; esac
# what each role cannot run without (llama.cpp: --embedding for vectors; --reranking with --pooling rank for a reranker)
A=" $ARGS "
case "$ROLE" in
  embedding) case "$A" in *" --embedding "*) ;; *) echo "BADPRESET ARGS"; exit 4;; esac; case "$A" in *" --pooling "*) ;; *) echo "BADPRESET ARGS"; exit 4;; esac;;
  rerank) case "$A" in *" --reranking "*) ;; *) echo "BADPRESET ARGS"; exit 4;; esac; case "$A" in *" --pooling rank "*) ;; *) echo "BADPRESET ARGS"; exit 4;; esac;;
  chat) case "$A" in *" --embedding "*|*" --reranking "*) echo "BADPRESET ARGS"; exit 4;; esac;;
esac
echo "OK $PORT $ROLE"
