#!/data/data/com.termux/files/usr/bin/sh
# engine/port-health: what each port is doing now, read from the port itself. Usage: sh health.sh <port> [port ...]
# One line per port; the judgement (UP, BUSY, LOADING, DOWN) is engine/router's Router.health, made in Java from these
# raw answers, so the rule exists once:
#   PORT <port> pid=<pid or -> h=<GET /health code> hb=<its body, 120 chars> s=<GET /slots code> sb=<busy: 1 or 0> ctx=<n_ctx> anon=<MB> file=<MB> model=<file name>
for P in "$@"; do
  case "$P" in ''|*[!0-9]*) continue;; esac
  PID="-"; M=""; for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do C=$(tr "\0" " " < /proc/$p/cmdline 2>/dev/null); case "$C" in *"--port $P "*) PID=$p; M=$(printf '%s' "$C" | sed -n 's/.*-m \([^ ]*\).*/\1/p');; esac; done
  U="http://127.0.0.1:$P"
  HB=$(curl -s -m 2 -w ' %{http_code}' "$U/health" 2>/dev/null); H=${HB##* }; HB=${HB% *}; [ -n "$H" ] && [ "$H" != 000 ] || { H=0; HB=""; }
  SB=$(curl -s -m 2 -w ' %{http_code}' "$U/slots" 2>/dev/null); S=${SB##* }; SB=${SB% *}; [ -n "$S" ] && [ "$S" != 000 ] || { S=0; SB=""; }
  BUSY=0; printf '%s' "$SB" | grep -q '"is_processing":\s*true' && BUSY=1
  CTX=0; [ "$H" = 200 ] && CTX=$(curl -s -m 2 "$U/props" 2>/dev/null | sed -n 's/.*"n_ctx":\([0-9]*\).*/\1/p'); CTX=${CTX:-0}
  A=0; F=0; [ "$PID" != "-" ] && { A=$(awk '/^RssAnon:/{print int($2/1024)}' /proc/$PID/status 2>/dev/null); F=$(awk '/^RssFile:/{print int($2/1024)}' /proc/$PID/status 2>/dev/null); }
  echo "PORT $P pid=$PID h=$H hb=$(printf '%s' "$HB" | tr -d '\n ' | cut -c1-120) s=$S sb=$BUSY ctx=$CTX anon=${A:-0} file=${F:-0} model=$(basename "${M:--}")"
done
