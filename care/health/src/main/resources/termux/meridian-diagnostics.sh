#!/data/data/com.termux/files/usr/bin/bash
# Bounded, privacy-aware first-install diagnostics. No root, no repair, no network uploads.
set +e
umask 077
STAMP="$(date -u +%Y%m%dT%H%M%SZ 2>/dev/null || date +%s)"
BASE="$HOME/.meridian/diagnostics"
if [ -d "$HOME/storage/downloads" ] && [ -w "$HOME/storage/downloads" ]; then BASE="$HOME/storage/downloads"; fi
mkdir -p "$BASE" || exit 2
OUT="$BASE/meridian-diagnostics-$STAMP.txt"
exec > >(tee "$OUT") 2>&1
section() { printf '\n\n===== %s =====\n' "$1"; }
section 'Meridian diagnostic report'
echo "created_utc=$STAMP"
echo "termux_prefix=${PREFIX:-unknown}"
echo "home=$HOME"
echo "uid=$(id 2>/dev/null)"
echo "shell=${SHELL:-unknown}"
section 'Device and Android'
uname -a
for k in ro.product.manufacturer ro.product.model ro.build.version.release ro.build.version.sdk ro.build.version.security_patch ro.product.cpu.abi; do printf '%s=' "$k"; getprop "$k" 2>/dev/null; done
section 'Storage and memory'
df -h "$HOME" "$PREFIX" 2>&1
(command -v free >/dev/null 2>&1 && free -h) || cat /proc/meminfo 2>/dev/null | head -20
(command -v uptime >/dev/null 2>&1 && uptime) || true
section 'Termux packages and toolchain'
pkg list-installed 2>&1 | grep -Ei '^(ii|\+) (git|unzip|rsync|libpopt|openssl-tool|openssl|python|nodejs|npm|clang|cmake|ninja|termux-api|llama-cpp)' || true
for c in git unzip rsync openssl python3 node npm clang cmake ninja llama-server logcat; do printf '%-16s' "$c"; command -v "$c" 2>/dev/null || echo MISSING; done
section 'Meridian files and runtime'
for p in "$HOME/.meridian" "$HOME/.meridian/ports" "$HOME/models"; do if [ -e "$p" ]; then du -sh "$p" 2>&1; else echo "missing: $p"; fi; done
if [ -f "$HOME/.meridian/installed.json" ]; then cat "$HOME/.meridian/installed.json"; else echo 'installed.json: missing'; fi
section 'Processes'
ps -A 2>&1 | grep -Ei 'meridian|termux|llama|python|node' | head -160 || true
section 'Listening ports'
(command -v ss >/dev/null 2>&1 && ss -ltn 2>&1) || (command -v netstat >/dev/null 2>&1 && netstat -ltn 2>&1) || echo 'Neither ss nor netstat is available.'
section 'Local Meridian port probes'
for p in 8080 8081 8082 8083 8084 8085 8086 8089; do
  if command -v curl >/dev/null 2>&1 && curl -fsS --max-time 1 "http://127.0.0.1:$p/health" >/dev/null 2>&1; then echo "$p http-health=ok"
  elif command -v curl >/dev/null 2>&1 && curl -sS --max-time 1 "http://127.0.0.1:$p/" -o /dev/null 2>&1; then echo "$p tcp/http=reachable (health route unknown)"
  else echo "$p=not-responding-on-known-http-probes"; fi
done
section 'Network state'
(command -v ip >/dev/null 2>&1 && { ip addr 2>&1; ip route 2>&1; }) || true
section 'Android and Meridian logcat (filtered; last 3000 records)'
if command -v logcat >/dev/null 2>&1; then
  TMP="$BASE/.meridian-logcat-$STAMP.tmp"
  logcat -d -t 3000 -v threadtime 2>&1 | grep -Ei 'Meridian|com\.meridian|AndroidRuntime|FATAL EXCEPTION|ANR in|llama-server|Termux' > "$TMP"
  RC=${PIPESTATUS[0]}
  if [ -s "$TMP" ]; then cat "$TMP"; else echo 'No matching log records were visible.'; fi
  if [ "$RC" -ne 0 ]; then echo "logcat_status=restricted_or_failed exit=$RC"; fi
  rm -f "$TMP"
else echo 'logcat=missing'; fi
section 'Report end'
echo "REPORT_PATH=$OUT"
echo 'No data was uploaded. Review the report before sharing; it may contain device identifiers, paths and log messages.'
