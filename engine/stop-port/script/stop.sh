#!/data/data/com.termux/files/usr/bin/sh
# engine/stop-port: stops what runs on one port, and nothing else. Usage: sh stop.sh <port> | all
# The old Chat's killPort and start-port's own stop step: every llama-server whose command line has "--port PORT " is
# asked to end (TERM), waited for up to 10 s, then ended (KILL). Another port's server is never touched.
#   STOPPED <port> (0: that server is no longer at the pid we matched)
#   NONE <port>    (0: nothing ran there)
#   STILL <port>   (1: the same server is still at that pid after KILL)
#   BADPORT        (2)
# kill -0 is not used. It only says some process currently holds the number, not that it is the server we found.
# Before each signal, and before STOPPED or STILL, /proc/<pid>/cmdline must still be llama-server or litert-server
# and, for one port, must still contain "--port PORT ". A reused pid fails that check and is not signalled.
# pidfd_open / pidfd_send_signal (Linux 5.3+) are not used. The kernel on a current phone may have them, but
# this repo has no NDK wrapper, Termux's kill does not take a pidfd, and Chat cannot open a pidfd for a process
# that belongs to Termux: that signal already runs inside Termux, as a shell script. A helper binary only to
# close the gap between the cmdline read and the signal is not worth a second stop path. That gap remains.
PROC="${MERIDIAN_PROC:-/proc}"
ours() {
  p=$1; want=$2
  case "$p" in ''|*[!0-9]*) return 1;; esac
  [ -r "$PROC/$p/cmdline" ] || return 1
  cmd=$(tr "\0" " " < "$PROC/$p/cmdline" 2>/dev/null) || return 1
  case "$cmd" in
    *llama-server*|*litert-server*) ;;
    *) return 1;;
  esac
  if [ "$want" != all ]; then
    echo "$cmd" | grep -q -- "--port $want " || return 1
  fi
  return 0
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
P="$1"
if [ "$P" = all ]; then
  OLD=$(pgrep -x 'llama-server|litert-server')
  set --
  for p in $OLD; do case "$p" in ''|*[!0-9]*) ;; *) set -- "$@" "$p";; esac; done
  [ $# -gt 0 ] || { echo "NONE all"; exit 0; }
  stop_these all "$@"
fi
case "$P" in ''|*[!0-9]*) echo "BADPORT"; exit 2;; esac
[ "$P" -gt 1024 ] && [ "$P" -lt 65536 ] || { echo "BADPORT"; exit 2; }
set --
for p in $(pgrep -x 'llama-server|litert-server'); do
  case "$p" in ''|*[!0-9]*) continue;; esac
  ours "$p" "$P" && set -- "$@" "$p"
done
[ $# -gt 0 ] || { echo "NONE $P"; exit 0; }
stop_these "$P" "$@"
