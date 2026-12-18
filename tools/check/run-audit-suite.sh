#!/usr/bin/env bash
# Canonical report-backed validation suite. Run via run-audit-master.sh from Termux.
set -uo pipefail
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || {
  echo "ERROR: run this command inside the Meridian-Code Git repository." >&2
  exit 64
}
cd "$ROOT" || exit 64
RUNNER="$ROOT/tools/check/run-and-publish-report.sh"
[[ -f "$RUNNER" ]] || { echo "ERROR: missing report runner: $RUNNER" >&2; exit 64; }
exec bash "$RUNNER" \
  "for f in tools/check/run-and-publish-report.sh tools/check/test-run-and-publish-report.sh tools/check/run-audit-suite.sh tools/check/run-audit-master.sh; do bash -n \"\$f\" || exit; done" \
  "rustc --version && cargo --version && cargo ndk --version" \
  "python3 tools/check/check.py --check" \
  "python3 tools/check/test_check.py" \
  "node tools/check/test_pages.js" \
  "node --check tools/check/test_stations.js && node --check front/core/web/core-page.js && node --check front/core/test/bridge-contract-test.js && node --check front/gaming/web/gaming-helper.js && find front/core/test front/gaming/test core/work/test -type f -name '*.js' -print0 | xargs -0 -n1 node --check" \
  "node -e 'const g=require(\"./tools/check/jsgraph.js\").graph(\"gaming\").gaming; const bad=g.scripts.filter(s=>s.error); if(bad.length){for(const x of bad) console.error(x.file+\": \"+x.error); process.exit(1)} console.log(g.scripts.length+\" Gaming script units parsed; 0 syntax errors\")'" \
  "bash tools/check/test-run-and-publish-report.sh" \
  "git diff --check" \
  "gradle --no-daemon test --rerun-tasks" \
  "node tools/check/test_stations.js engine/search-index" \
  "node tools/check/test_stations.js library/search" \
  "node tools/check/test_stations.js fixer/diag-tools" \
  "node tools/check/test_stations.js front/chat" \
  "node tools/check/test_stations.js front/nullcloud" \
  "node tools/check/test_stations.js engine/router" \
  "node tools/check/test_stations.js front/chat-kit" \
  "node tools/check/test_stations.js phone/termux-jobs" \
  "node tools/check/test_stations.js engine/stop-port" \
  "node tools/check/test_stations.js"