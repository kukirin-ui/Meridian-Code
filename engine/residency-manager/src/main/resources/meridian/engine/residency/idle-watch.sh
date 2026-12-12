#!/data/data/com.termux/files/usr/bin/sh
# written by Meridian (engine/residency-manager): stops the llama-server on port $1 after its idle minutes without a request
# (~/.meridian/ports/$1/idle, read every minute; 0 = never). $2 is its log: every request is a "POST /" line there.
P="$1"; L="$2"; D="$HOME/.meridian/ports/$P"; mkdir -p "$D"
O=$(cat "$D/watch.pid" 2>/dev/null); [ -n "$O" ] && [ "$O" != "$$" ] && kill -0 "$O" 2>/dev/null && exit 0
echo $$ > "$D/watch.pid"; last=-1; quiet=0
while sleep "${MERIDIAN_WATCH_S:-60}"; do
  S=""; for p in $(pgrep -x 'llama-server|litert-server'); do tr "\0" " " < /proc/$p/cmdline 2>/dev/null | grep -q -- "--port $P " && S=$p; done
  [ -z "$S" ] && break
  I=$(cat "$D/idle" 2>/dev/null); case "$I" in ""|*[!0-9]*) I=0;; esac
  n=$(grep -c "POST /" "$L" 2>/dev/null); [ -n "$n" ] || n=0
  if [ "$I" = 0 ] || [ "$n" != "$last" ]; then last=$n; quiet=0; continue; fi
  curl -s -m 2 "http://127.0.0.1:$P/slots" 2>/dev/null | grep -q '"is_processing":true' && { quiet=0; continue; }
  quiet=$((quiet + 1))
  [ "$quiet" -ge "$I" ] && { kill "$S"; echo "$(date "+%F %T") port $P slept after $I idle minutes" >> "$D/sleep.log"; break; }
done
rm -f "$D/watch.pid"
