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
  "for f in tools/check/run-and-publish-report.sh tools/check/test-run-and-publish-report.sh tools/check/run-audit-suite.sh tools/check/run-audit-master.sh tools/check/test_stations.js; do bash -n \"\$f\" || exit; done" \
  "rustc --version && cargo --version && cargo ndk --version" \
  "node --check tools/check/test_stations.js && node --check front/gaming/web/gaming-helper.js && find front/gaming/test core/work/test -type f -name '*.js' -print0 | xargs -0 -n1 node --check" \
  "node -e 'const g=require(\"./tools/check/jsgraph.js\").graph(\"gaming\").gaming; const bad=g.scripts.filter(s=>s.error); if(bad.length){for(const x of bad) console.error(x.file+\": \"+x.error); process.exit(1)} console.log(g.scripts.length+\" Gaming script units parsed; 0 syntax errors\")'" \
  "bash tools/check/test-run-and-publish-report.sh" \
  "git diff --check" \
  "gradle --no-daemon :hardware:profiles:test :core:work:test --rerun-tasks" \
  "node tools/check/test_stations.js front/gaming" \
  "node tools/check/test_stations.js core/work" \
  "node tools/check/pageload.js gaming --check"
