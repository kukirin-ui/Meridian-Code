#!/data/data/com.termux/files/usr/bin/bash
# Starts only Meridian's local vector-search proxy on the search port.
# The Rust program when the phone has it, and the Python server when not.
set -u
PORTS="$HOME/.meridian/search-ports"
[ -f "$PORTS" ] || { echo "ERROR search ports are not installed (Meridian setup writes them)"; exit 2; }
. "$PORTS"
case "$SP" in ''|*[!0-9]*) echo "ERROR search port is not set"; exit 2;; esac
PORT=$SP
export EP SP RP
PY="$HOME/.meridian/bin/vector-search-server.py"
RUST=""
if [ -n "${MERIDIAN_SEARCH:-}" ] && [ -x "$MERIDIAN_SEARCH" ]; then RUST="$MERIDIAN_SEARCH"
elif [ -x "$HOME/.meridian/bin/meridian-search" ]; then RUST="$HOME/.meridian/bin/meridian-search"
elif [ -x "$HOME/.meridian/bin/libmeridian_search.so" ]; then RUST="$HOME/.meridian/bin/libmeridian_search.so"
fi
if [ -z "$RUST" ] && [ ! -f "$PY" ]; then echo "ERROR vector-search-server.py not installed; reinstall embedding tools"; exit 2; fi
PIDFILE="$HOME/.meridian/vector-search-server.pid"
ours() {
  case "$1" in
    *"vector-search-server.py"*|*"meridian-search"*|*"libmeridian_search.so"*) return 0 ;;
    *) return 1 ;;
  esac
}
if [ -f "$PIDFILE" ]; then
  old="$(cat "$PIDFILE" 2>/dev/null || true)"
  if [ -n "$old" ] && kill -0 "$old" 2>/dev/null; then
    cmd="$(tr '\0' ' ' < "/proc/$old/cmdline" 2>/dev/null || true)"
    if ours "$cmd"; then echo "RUNNING port=$PORT pid=$old"; exit 0; fi
  fi
fi
if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then echo "ERROR port=$PORT already occupied"; exit 8; fi
mkdir -p "$HOME/.meridian/logs"
if [ -n "$RUST" ]; then
  ENGINE=rust
  nohup "$RUST" --port "$PORT" > "$HOME/.meridian/logs/vector-search-server.log" 2>&1 < /dev/null &
else
  ENGINE=python
  nohup python3 "$PY" --port "$PORT" > "$HOME/.meridian/logs/vector-search-server.log" 2>&1 < /dev/null &
fi
PID=$!
echo "$PID" > "$PIDFILE"
for i in $(seq 1 10); do
  if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then echo "STARTED engine=$ENGINE port=$PORT pid=$PID"; exit 0; fi
  if ! kill -0 "$PID" 2>/dev/null; then echo "FAILED log=$HOME/.meridian/logs/vector-search-server.log"; tail -n 15 "$HOME/.meridian/logs/vector-search-server.log"; exit 3; fi
  sleep 1
done
echo "STARTING engine=$ENGINE port=$PORT pid=$PID; check status shortly"
