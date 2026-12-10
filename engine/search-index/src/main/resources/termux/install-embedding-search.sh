#!/data/data/com.termux/files/usr/bin/bash
# Install the local search tools. The ports come from the environment (EP, SP, RP), written by Core's setup.
set -eu
: "${EP:?embedding port}"
: "${SP:?search port}"
: "${RP:?reranker port}"
case "$EP" in ''|*[!0-9]*) echo "FAILED the embedding port is not a number"; exit 1;; esac
case "$SP" in ''|*[!0-9]*) echo "FAILED the search port is not a number"; exit 1;; esac
case "$RP" in ''|*[!0-9]*) echo "FAILED the reranker port is not a number"; exit 1;; esac
REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
BIN="$HOME/.meridian/bin"
mkdir -p "$BIN" "$HOME/.meridian"
umask 077
printf 'EP=%s\nSP=%s\nRP=%s\n' "$EP" "$SP" "$RP" > "$HOME/.meridian/search-ports"
cp "$REPO/knowledge/pack/scripts/embedding-server.sh" "$BIN/embedding-server.sh.new"
cp "$REPO/knowledge/pack/scripts/stop-embedding-server.sh" "$BIN/stop-embedding-server.sh.new"
cp "$REPO/knowledge/pack/scripts/start-vector-search-server.sh" "$BIN/start-vector-search-server.sh.new"
cp "$REPO/knowledge/pack/scripts/stop-vector-search-server.sh" "$BIN/stop-vector-search-server.sh.new"
cp "$REPO/knowledge/pack/vector-search-server.py" "$BIN/vector-search-server.py.new"
cp "$REPO/knowledge/pack/build_vectors.py" "$BIN/build_vectors.py.new"
cp "$REPO/knowledge/pack/scripts/search-up.sh" "$BIN/search-up.sh.new"
chmod 700 "$BIN/embedding-server.sh.new" "$BIN/stop-embedding-server.sh.new" "$BIN/start-vector-search-server.sh.new" "$BIN/stop-vector-search-server.sh.new" "$BIN/vector-search-server.py.new" "$BIN/build_vectors.py.new" "$BIN/search-up.sh.new"
for name in embedding-server.sh stop-embedding-server.sh start-vector-search-server.sh stop-vector-search-server.sh vector-search-server.py build_vectors.py search-up.sh; do
  if [ -e "$BIN/$name" ]; then
    if cmp -s "$BIN/$name" "$BIN/$name.new"; then rm -f "$BIN/$name.new"; continue; fi
    backup="$BIN/$name.backup.$(date +%Y%m%d-%H%M%S)"
    mv "$BIN/$name" "$backup"
    echo "BACKUP $backup"
  fi
  mv "$BIN/$name.new" "$BIN/$name"
done
cat > "$BIN/meridian-embedding" <<'MERIDIAN_CMD'
#!/data/data/com.termux/files/usr/bin/bash
set -eu
PORTS="$HOME/.meridian/search-ports"
[ -f "$PORTS" ] || { echo "ERROR search ports are not installed"; exit 2; }
. "$PORTS"
case "$EP" in ''|*[!0-9]*) echo "ERROR embedding port is not set"; exit 2;; esac
case "$SP" in ''|*[!0-9]*) echo "ERROR search port is not set"; exit 2;; esac
export EP SP RP
REPO="$(cat "$HOME/.meridian/embedding-repo-path")"
BIN="$HOME/.meridian/bin"
export MERIDIAN_REPO="$REPO"
PACK="$REPO/knowledge/pack/build_vectors.py"
case "${1:-status}" in
  start) exec bash "$BIN/search-up.sh" ;;
  stop) "$BIN/stop-vector-search-server.sh" || true; exec "$BIN/stop-embedding-server.sh" ;;
  build)
    if ! curl -fsS "http://127.0.0.1:$EP/health" >/dev/null 2>&1; then echo "ERROR embedding server is not healthy; run meridian-embedding start"; exit 2; fi
    if [ "$#" -gt 1 ]; then python3 "$PACK" --url "http://127.0.0.1:$EP" --resume "${@:2}"; else python3 "$PACK" --url "http://127.0.0.1:$EP" --resume; fi
    "$BIN/stop-vector-search-server.sh" >/dev/null 2>&1 || true
    exec "$BIN/start-vector-search-server.sh"
    ;;
  status)
    MODEL=$(sed -n "s/^MODEL='\\([^']*\\)'.*/\\1/p" "$HOME/.meridian/ports/$EP/preset.env" 2>/dev/null | head -n 1)
    # the model is the owner's choice (port $EP's preset); the pinned file is only the default when no preset names one
    [ -n "$MODEL" ] || MODEL="$HOME/models/Qwen3-Embedding-0.6B-Q8_0.gguf"
    if [ -f "$MODEL" ]; then echo "MODEL found $MODEL ($(wc -c < "$MODEL") bytes)"; else echo "MODEL missing $MODEL"; fi
    if curl -fsS "http://127.0.0.1:$EP/health" >/dev/null 2>&1; then echo "EMBED_SERVER healthy port=$EP"; else echo "EMBED_SERVER offline port=$EP"; fi
    if curl -fsS "http://127.0.0.1:$SP/health" >/dev/null 2>&1; then echo "SEARCH_PROXY reachable port=$SP"; else echo "SEARCH_PROXY offline port=$SP"; fi
    for f in "$HOME"/.meridian/cards-*.vec; do [ -f "$f" ] || continue; echo "INDEX $f $(wc -c < "$f") bytes"; done
    for f in "$HOME"/.meridian/cards-*.vec.progress.json; do [ -f "$f" ] || continue; echo "PROGRESS $(cat "$f")"; done
    ;;
  *) echo "Usage: meridian-embedding {start|stop|build|status}"; exit 64 ;;
esac
MERIDIAN_CMD
chmod 700 "$BIN/meridian-embedding"
echo "$REPO" > "$HOME/.meridian/embedding-repo-path"
echo "INSTALLED $BIN/meridian-embedding"
echo "Commands: meridian-embedding start | build | status | stop"
echo "Model expected at ~/models/Qwen3-Embedding-0.6B-Q8_0.gguf; index builder uses the embedding port in batches of 32."
