# Meridian-Code branch recovery audit — 2026-12-17

## Baseline and method

- Repository: `kukirin-ui/Meridian-Code`
- Integration target: `integration-audited`
- Baseline SHA: `70bf1f34df88025d5eb4b948a808ea8f190f6a41` (after PR #76)
- Branch search returned 45 branches total: the integration branch plus 44 work branches.
- Open PR search returned 0 open PRs.
- Every work branch was compared against the exact baseline using Git commit ancestry and file-level compare results.
- No branch was deleted, force-pushed, or merged during this audit.

## Result

41 of 44 work branches are ancestors of the current integration head. Their commits are already in the integration history; re-merging them would be redundant and could reintroduce obsolete trees.

Three branches diverge from the baseline and required source-level inspection:

| Branch | Unique commits relative to integration | Disposition |
|---|---:|---|
| `agent-06/gaming-final-audit-20261216` | 73 | Selectively port missing lifecycle, cancellation, profile-owner, Usage Access and restore-retry behavior. Do not merge the old branch wholesale. |
| `core/agent-02-uefi-frontend` | 32 | Superseded. Its older UEFI page/test files differ from current integration; the newer `core/agent-02-uefi-current` work is already in integration. Current UEFI test file has 153 assertions versus 146 in the old branch. No old Core files are copied. |
| `fix/game-bubble-surfaceflinger-capture-20261216` | 4 | No additional source port required: the `Scripts.java` and `ScriptsTest.java` blobs for the newline-escape correction match the current integration source. Do not reapply. |

## Already integrated work branches (41)

- `agent08/parallel-final-workbench-audit-20261216`
- `agent08/parallel-fixer-undo-state`
- `agent-06/gaming-frontend-execution`
- `agent-07/parallel-android-workbench-audit-20261216`
- `agent-07/parallel-vm-contract-audit-20261216`
- `agent-09/nullcloud-android`
- `agent-10/nullcloud-frontend-research-studio-20261216`
- `core/agent-02-uefi-current`
- `docs/files-cancel-closeout-20261217`
- `docs/final-shared-closeout-20261217`
- `docs/shared-platform-closeout-20261217`
- `engineering/agent-11-final-counts-20261216`
- `engineering/agent-11-integration-closeout-20261216`
- `engineering/chat-android-share-audit-2026-12-16`
- `engineering/chat-frontend-2026-12-16`
- `engineering/core-android-bridge-hardening`
- `engineering/fetch-station-doc-alignment-20261216`
- `engineering/gaming-android-device-audit-20261216`
- `engineering/gaming-final-android-audit-20261216`
- `engineering/gaming-lifecycle-isolate-confirm-20261216`
- `engineering/repository-status-final-counts-20261216`
- `fix/chat-model-picker-contract-20261217`
- `fix/chat-role-port-registry-20261216`
- `fix/chat-share-ready-gate-2026-12-16`
- `fix/elevation-caller-identity-20261217`
- `fix/elevation-pairing-lifecycle-20261216`
- `fix/elevation-revoke-status-20261217`
- `fix/fetch-page-cancellation-20261217`
- `fix/files-active-stream-cancel-20261217`
- `fix/filesbridge-lifecycle-20261217`
- `fix/game-bubble-frame-stats-parser-20261216`
- `fix/game-bubble-probe-lifecycle-20261216`
- `fix/lab-kit-job-cancellation-20261216`
- `fix/media-model-job-cancel-20261216`
- `fix/media-picker-supported-formats-20261216`
- `fix/sf-timestats-capture-20261216`
- `fix/shared-speed-test-cancellation-20261216`
- `fix/shared-thermal-fail-closed-20261216`
- `fix/studio-cancel-race-20261217`
- `fix/webview-destroy-guard-20261217`
- `followup/chat-core-timeout-recovery-2026-12-16`

## Gaming changes selected for recovery

The older Gaming branch contains code not present in the integration baseline. The port is deliberately selective because current integration's Gaming bridge has newer worker/resource shutdown logic than the old branch.

- Add Android pause/resume forwarding in `GamingShell`; keep the current destroy cleanup.
- Cancel speed tests, native benchmarks and WebView-owned telemetry/helper subscriptions on pause; resume only the active view's readers.
- Protect native benchmark cancellation against the benchmark runner resetting its abort flag during startup.
- Expose pending profile restoration and Usage Access independently for Gaming and Core.
- Keep the standalone profile watcher alive and retry restoration until the owner's saved settings are successfully restored, including after sticky service restart.
- Prevent a second watcher from starting while a previous owner snapshot is still pending.
- Select Core as watcher only when Core itself has Usage Access; otherwise use Gaming as an explicit fallback when Gaming has Usage Access.
- Show overlap, pending restore, permission owner and retry state in Game Profiles.
- Add source-level lifecycle and profile-ownership regression tests.

## Validation limits at audit time

The supplied `Meridian-Code.tar` snapshot was extracted and the Gaming station test runner was attempted:

```sh
node tools/check/test_stations.js front/gaming
```

Result: 1 station test passed and 2 failed before assertions because `tools/node_modules/acorn` is absent. `profileplantest.js` passed. No dependency installation was attempted. Android/Gradle and physical-device tests were not run in this environment.

The integration PR must rerun the affected tests on its own head. A GitHub Actions run and its actual job results are the authoritative CI evidence; a missing dependency is not a pass.


## Follow-up dependency closure after the branch inventory

The branch inventory was followed by a Core-first call-graph audit. It found additional defects that were not visible from branch ancestry alone. They are isolated in follow-up PRs against the same audited base:

- PR #78: Core Knowledge/playbook/Aurora/family-roster aggregation moved off synchronous WebView redraws.
- PR #79: ADB pairing cancellation/success race repaired; the original 14-point lifecycle test is preserved and extended.
- PR #80: Termux environment apply status, RADV update lifecycle and Core-owned \`engine.*\` dispatcher registration repaired.

These are follow-up dependency-closure repairs, not additional missing branches. They remain open pending review and CI/device validation.
