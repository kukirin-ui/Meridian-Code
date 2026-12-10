#!/data/data/com.termux/files/usr/bin/sh
# engine/port-preset: checks one port's preset. Usage: sh check.sh <preset.env>
# Reads it, never runs it. Last line: OK <port> <role> (exit 0) or BADPRESET <key> (exit 4).
P="$1"
[ -f "$P" ] || { echo "BADPRESET file"; exit 4; }
get() { sed -n "s/^$1='\([^']*\)'.*$/\1/p" "$P" | head -n 1; }
ROLE=$(get ROLE); PORT=$(get PORT); BUILD=$(get BUILD); MODEL=$(get MODEL); CORES=$(get CORES); ARGS=$(get ARGS); LORA=$(get LORA); SPEC=$(get SPEC)
for k in PORT CTX THREADS NGL WAIT; do v=$(get $k); case "$v" in ''|*[!0-9]*) echo "BADPRESET $k"; exit 4;; esac; done
[ ${#PORT} -le 5 ] && [ "$PORT" -gt 1024 ] && [ "$PORT" -lt 65536 ] || { echo "BADPRESET PORT"; exit 4; }
case "$ROLE" in chat|embedding|rerank) ;; *) echo "BADPRESET ROLE"; exit 4;; esac
case "$BUILD" in gpu|cpu|package) ;; *) echo "BADPRESET BUILD"; exit 4;; esac
case "$MODEL" in /*) ;; *) echo "BADPRESET MODEL"; exit 4;; esac
case "$CORES" in *[!0-9,-]*) echo "BADPRESET CORES"; exit 4;; esac
# ARGS: flags and values, also regex patterns (-ot) and JSON (--chat-template-kwargs); never a quote, $, `, ;, &, |, <, >, \
case "$ARGS" in *[!A-Za-z0-9_.,:=+/\ \(\)\[\]\*\?\^\{\}\"-]*) echo "BADPRESET ARGS"; exit 4;; esac
# LORA: the adapters to load with a chat model, absolute paths, comma separated (empty: none)
case "$LORA" in '') ;; *[!A-Za-z0-9_.,/+-]*|*,,*|,*|*,) echo "BADPRESET LORA"; exit 4;; *) [ "$ROLE" = chat ] || { echo "BADPRESET LORA"; exit 4; }; for a in $(echo "$LORA" | tr ',' ' '); do case "$a" in /*.gguf) ;; *) echo "BADPRESET LORA"; exit 4;; esac; done;; esac
# SPEC: speculative decoding for a chat port: off, auto (the file's MTP head when it has one, and n-gram), mtp, ngram
case "$SPEC" in ''|off) ;; auto|mtp|ngram) [ "$ROLE" = chat ] || { echo "BADPRESET SPEC"; exit 4; };; *) echo "BADPRESET SPEC"; exit 4;; esac
# the role's own flag (--embedding, --reranking) is added by the start from ROLE, for whatever model the owner picks;
# ARGS holds only the owner's tuning, so it may not set or contradict the role
case " $ARGS " in *" --embedding "*|*" --embeddings "*|*" --reranking "*|*" --rerank "*) echo "BADPRESET ARGS"; exit 4;; esac
echo "OK $PORT $ROLE"
