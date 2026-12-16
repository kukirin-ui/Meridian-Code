# Repository status

**Snapshot date:** 2026-12-17 (final shared-platform pass)  
**Repository:** `kukirin-ui/Meridian-Code`  
**Default branch:** `integration-audited`

This is a dated snapshot, not a live counter. The default branch is authoritative; there is no assumption that a branch named `main` exists.

## GitHub snapshot after shared-platform remediation

| Item | Observed |
|---|---:|
| Pull requests (all states) | 69 |
| Merged pull requests | 67 |
| Closed without merge | 2 |
| Open pull requests | 0 |

PRs #66–#73 were merged as ordinary merge commits:
- #66: fail-closed Binder caller identity and rollback on partial AVF grant.
- #67: immediate, race-safe NullCloud Studio connection cancellation.
- #68: bounded FilesBridge attachment reading, main-thread callbacks, teardown, and Chat lifecycle wiring.
- #69: accurate AVF permission revoke status with both permissions attempted.\n- #70: refreshed shared-platform debt and Gaming handoff documentation.\n- #71: shared Page callback suppression after WebView teardown.\n- #72: final shared-platform audit/status refresh.\n- #73: active FilesBridge provider-stream cancellation and sanitized errors.

The earlier ten-agent integration and Agent 11 documentation closeout are recorded in [the final integration audit](audits/AGENT_11_FINAL_INTEGRATION_AUDIT_2026-12-16.md). Shared-platform source status and remaining verification are recorded in [the updated Integration Debt Register](audits/INTEGRATION_DEBT_REGISTER_2026-12-16.md).

## Current evidence and limitations

- Source-level remediation is recorded separately from runtime/device verification.
- Thermal guard, Elevation pairing/SPAKE2 lifecycle, Game Bubble parser/worker lifecycle, speed-test cancellation, Chat role resolution, Parallel shared job ownership, Studio cancellation, FilesBridge bounds and Chat teardown have source implementations and focused regression coverage.
- Remaining shared work: legacy `fetch-page` cancellation contract and physical URI-grant/WebView renderer recreation validation.
- Full current-branch station tests, Gradle/JUnit tests, all five APK builds and supported-device tests remain unverified in this runtime. The mounted `Meridian-Code.tar` is older than the current Git branch; this environment does not provide the current checkout, Gradle/Android SDK/NDK/adb or a physical device.
- No hosted CI or GitHub Actions were used.

## Branch preservation

Do not delete remote branches merely because their PRs are merged or closed. Preserve unverified branches until unique content and provenance are compared against `integration-audited`. A divergent history alone is not proof of unique useful content.

## Safe cleanup principles

1. `integration-audited` is the default branch; do not assume a `main` branch exists.
2. Delete local branches separately from remote branches. Local cleanup must never silently delete GitHub branches.
3. Before deleting local branches, create a Git bundle backup of all refs.
4. Prefer deleting branches already merged into `integration-audited` with `git branch -d`.
5. Do not force-delete unmerged branches until their unique commits and file contents have been reviewed.
6. Keep the default branch protected by process: task branches, reviewed diffs, and one controlled integration path.

## Inventory distinction

The generated inventory counts stations/capabilities, not every repository file. A station count must not be presented as a total file count. To measure tracked files, use Git against the exact commit being audited:

```sh
git ls-tree -r --name-only integration-audited | wc -l
```

Always record the commit SHA alongside an inventory or audit result so later sessions can reproduce the same baseline.
