#!/data/data/com.termux/files/usr/bin/sh
# Termux/Core connection change: regenerate Aurora's manual and run the repository consistency checks.
# Run from any directory: sh tools/check/termux-connect.sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$ROOT"

need() {
  if ! grep -Fq "$2" "$1"; then
    echo "FAIL: expected '$2' in $1" >&2
    exit 1
  fi
}

echo "[1/4] Checking the Core page action and asynchronous route"
need front/core/web/core-page.js 'data-termux-connect="1"'
need front/core/web/core-page.js 'start("termux.connect"'
need front/core/src/android/java/com/meridian/core/CoreActivity.java 'case "termux.connect": return MeridianSetup.connectionCheck(c).toString();'
need front/core/src/android/java/com/meridian/core/CoreActivity.java '"termux.connect".equals(m)'

echo "[2/4] Checking the real Termux handshake"
need update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java 'echo MERIDIAN_OK'
need update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java 'if (!permitted(c))'
need update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java 'PageJob.refusalKind(heard)'

echo "[3/4] Checking user and engineering documentation"
need docs/manual/core.md 'Connect / Reconnect Termux'
need docs/manual/core.md 'CONNECTING'
need docs/manual/troubleshooting.md 'Termux is installed but Core cannot connect'
need front/core/CONTEXT.md 'termux.connect'
need front/core/CONTEXT.md 'MeridianSetup.connectionCheck'

echo "[4/4] Regenerating Aurora's manual and running repository checks"
python3 tools/gen/manual.py
python3 tools/check/check.py

echo "PASS: Termux connection code, docs and generated manual are in sync."
