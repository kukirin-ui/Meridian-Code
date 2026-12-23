#!/data/data/com.termux/files/usr/bin/sh
# engine/stop-port: stops what runs on one port, and nothing else. Usage: sh stop.sh <port> | all
# The old Chat's killPort and start-port's own stop step: every llama-server whose command line has "--port PORT " is
# asked to end (TERM), waited for up to 10 s, then ended (KILL). Another port's server is never touched.
#   STOPPED <port> (0: that server is no longer at the pid we matched)
#   NONE <port>    (0: nothing ran there)
#   STILL <port>   (1: the same server is still at that pid after KILL)
#   BADPORT        (2)
# A server start.sh started is the child of meridian-hold in that port's directory. This script does not signal
# that server's pid. It writes stop.req and waits. The parent signals the child, and it has not waited yet, so
# the kernel still holds the pid (wait(2), man-pages 6.20, 2026-06-05). The holder's pid is not signalled either:
# after start.sh exits, that pid is not this script's child.
# A server with no holder is stopped by its command line. kill -0 is not used. Signal 0 only says some process
# holds the number (kill(2), same page). ours() reads the line and returns, and only then does env kill run.
# A pid recycled in that gap is still signalled. That window stays for a server this tree did not start.
# pidfd_send_signal(2) (man-pages 6.20, 2026-02-08) is not used. Termux's killall does not call it on Android
# (psmisc: !defined __ANDROID__). pidfd_open is blocked for app processes (termux#31800, 2026-09-21). An NDK
# helper is not added: where the syscall is blocked it dies with SIGSYS and the stop does not happen.
PROC="${MERIDIAN_PROC:-/proc}"
ours() {
  p=$1; want=$2
  case "$p" in ''|*[!0-9]*) return 1;; esac
  [ -r "$PROC/$p/cmdline" ] || return 1
  # the process may end between the check and the read: the shell reports a failed < before 2> applies, so the group
  cmd=$({ tr "\0" " " < "$PROC/$p/cmdline"; } 2>/dev/null) || return 1
  case "$cmd" in
    *llama-server*|*litert-server*) ;;
    *) return 1;;
  esac
  if [ "$want" != all ]; then
    echo "$cmd" | grep -q -- "--port $want " || return 1
  fi
  return 0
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
port_busy() {
  want=$1
  for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do ours "$p" "$want" && return 0; done
  return 1
}
# 0: asked, and the server is gone. 1: no living holder. 2: the server is still there.
ask_holder() {
  port=$1
  D="${MERIDIAN_PORTS:-$HOME/.meridian/ports}/$port"
  hp=$(cat "$D/hold.pid" 2>/dev/null) || return 1
  case "$hp" in ''|*[!0-9]*) return 1;; esac
  holder_ok "$hp" "$port" || return 1
  : > "$D/stop.req"
  i=0
  while [ "$i" -lt 50 ]; do
    busy=0; hold=0
    # the holder ends after its server (it waits for it), so read the holder first: a holder seen gone means the
    # server was already gone when port_busy looks. The other order can see the server, then a gone holder, and
    # report a server that has in fact stopped as still there.
    holder_ok "$hp" "$port" && hold=1
    port_busy "$port" && busy=1
    if [ "$busy" = 0 ] && [ "$hold" = 0 ]; then return 0; fi
    if [ "$busy" = 1 ] && [ "$hold" = 0 ]; then return 2; fi
    sleep 0.2
    i=$((i+1))
  done
  port_busy "$port" || return 0
  return 2
}
stop_these() {
  want=$1; shift
  for p in "$@"; do ours "$p" "$want" && env kill "$p" 2>/dev/null; done
  for p in "$@"; do
    i=0
    while ours "$p" "$want" && [ "$i" -lt 20 ]; do sleep 0.5; i=$((i+1)); done
    ours "$p" "$want" && env kill -9 "$p" 2>/dev/null
  done
  left=""
  for p in "$@"; do ours "$p" "$want" && left="$left $p"; done
  if [ -n "$left" ]; then echo "STILL $want"; exit 1; fi
  if [ "$want" != all ]; then rm -f "${MERIDIAN_PORTS:-$HOME/.meridian/ports}/$want/up" 2>/dev/null; fi
  echo "STOPPED $want"
  exit 0
}
finish_clear() {
  want=$1; rc=$2
  if [ "$want" != all ]; then rm -f "${MERIDIAN_PORTS:-$HOME/.meridian/ports}/$want/up" 2>/dev/null; fi
  if [ "$rc" -eq 0 ]; then echo "STOPPED $want"; exit 0; fi
  echo "NONE $want"
  exit 0
}
P="$1"
if [ "$P" = all ]; then
  asked=0
  base="${MERIDIAN_PORTS:-$HOME/.meridian/ports}"
  if [ -d "$base" ]; then
    for d in "$base"/*; do
      [ -d "$d" ] || continue
      port=${d##*/}
      case "$port" in ''|*[!0-9]*) continue;; esac
      ask_holder "$port"
      rc=$?
      [ "$rc" -eq 0 ] && asked=1
    done
  fi
  set --
  for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do
    case "$p" in ''|*[!0-9]*) continue;; esac
    set -- "$@" "$p"
  done
  if [ $# -eq 0 ]; then
    if [ "$asked" -eq 1 ]; then finish_clear all 0; else finish_clear all 1; fi
  fi
  stop_these all "$@"
fi
case "$P" in ''|*[!0-9]*) echo "BADPORT"; exit 2;; esac
[ "$P" -gt 1024 ] && [ "$P" -lt 65536 ] || { echo "BADPORT"; exit 2; }
ask_holder "$P"
rc=$?
set --
for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do
  case "$p" in ''|*[!0-9]*) continue;; esac
  ours "$p" "$P" && set -- "$@" "$p"
done
if [ $# -eq 0 ]; then finish_clear "$P" "$rc"; fi
stop_these "$P" "$@"
