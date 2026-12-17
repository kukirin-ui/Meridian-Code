#!/usr/bin/env bash
# Canonical report-backed validation suite. Every check is recorded and pushed
# by run-and-publish-report.sh, including checks that fail or are blocked.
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
  "rustc --version && cargo --version && cargo ndk --version" \\\n  "bash tools/check/test-run-and-publish-report.sh" \
  "git diff --check" \
  "if command -v cargo >/dev/null 2>&1; then gradle :hardware:profiles:test :core:work:test --rerun-tasks; else echo \"BLOCKED: cargo is not installed; Rust-dependent Gradle tests were not run.\"; exit 125; fi" \
  "node tools/check/test_stations.js front/gaming" \
  "node tools/check/test_stations.js core/work" \
  "node tools/check/pageload.js gaming --check"
