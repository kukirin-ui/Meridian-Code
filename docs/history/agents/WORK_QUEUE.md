# Meridian engineering work queue

Updated: 2026-12-18
Repository: kukirin-ui/Meridian-Code
Canonical integration branch: integration-audited
Single active engineering branch: engineering/core-audit-completion

## Current source baseline

- Current integration HEAD before this follow-up: 968becf7f34a1c3cdc00754419e4eeab048380f9.
- PR #94 is merged at fd6f25dac9999395450510970a92abe5eab4b763.
- The previous engineering branch tip was 558d286645425a02cf22a92d8a95bd7ed9dbd2e6; it diverged from integration after PR #94 and was five commits ahead / one commit behind.
- This follow-up preserves those five commits as history while placing the resulting tree on the current integration baseline.

## Ported follow-up changes

1. `agent/turn/station.json`: declare the page's actual `phone/files` dependency; retain `rescue` in the same list.
2. `fetch/fetch-page/station.json`: remove redundant `phone/net-switch` from `web_after`; it is already declared in `after`.
3. `phone/termux-jobs/station.json`: remove stale `front/chat-kit` from `web_after`.
4. `agent/coder/test/codertest.js`: when `rustc` is absent, assert the actual no-semicolon edit result without assuming a trailing newline; preserve the no-invented-parser contract.
5. This queue records the current source identity and remaining verification; it is not a test-pass claim.

## Historical evidence — do not reuse as current

- The 27-error checker output and 10 station-test failures were recorded against old source SHA `4b4cece54cff506bea10996310cd85d5e2bf562a`, before PR #94 and the subsequent integration commits.
- PR #94 moved/fixed the station structure and audit documents, added the fetch/download and fetch/pdf station rules, updated Gaming rules, and made the art check compatible with CI's explicit Pillow/NumPy installation.
- The old report is useful for identifying regressions, but its counts are not results for the current integration HEAD.
- The old report's `reports/` files are report-only artifacts; they do not belong in the product branch.

## Required verification

Run against the exact new integration descendant:

1. `npm ci --prefix tools`.
2. `python3 -m pip install --user pillow numpy` where the environment permits it.
3. `python3 tools/check/check.py --check`.
4. `python3 tools/check/test_check.py`.
5. `node tools/check/test_pages.js`.
6. `node tools/check/test_stations.js`.
7. `gradle --no-daemon test`.
8. `python3 tools/integration_audit.py`.
9. Review `git diff --check` and the complete PR diff.

Record exact SHA, command, exit code and full output. Distinguish missing tools, runner startup failure, timeout and assertion failure. Do not mark an unrun check as PASS.

## Merge discipline

- Do not merge until the focused tests, repository checks and full diff review have passed.
- Do not weaken, skip or fake tests to obtain a green result.
- Do not commit `node_modules`, local caches, credentials, signing material or report output.
- Android device verification and APK builds remain separate evidence; no APK build is requested here.
