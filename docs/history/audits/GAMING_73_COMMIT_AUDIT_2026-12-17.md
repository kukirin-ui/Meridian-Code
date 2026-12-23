# Meridian Gaming — 73-commit audit and end-to-end repair

Date: 2026-12-17
Repository: kukirin-ui/Meridian-Code
Development branch: gaming/end-to-end-audit-20261217
Final PR branch: gaming/final-audit-20261217
Target: integration-audited

## Live repository baseline

| Ref | Live value | Meaning |
|---|---|---|
| integration-audited | 66ac768ab8024aad01d2b05e484aeba6bb6a9c4b | Exact base used to create this work branch |
| agent-06/gaming-final-audit-20261216 | 34e66e36431a0e230d7abc8d4c758b5dc705e14 | Historical 73-commit source tip |
| source vs current integration | 73 ahead / 658 behind | Divergent history; not safe for wholesale merge |
| source merge base | cf51012b6fe0bca68bc224672b914ab0590a47c9 | Common ancestor |
| PR #84 | open, unmerged; head a57d1e8208a0dd8e9a40b751fe9798dd0bb15fee; base 90469269afff25350f7e727b75be104585f48a4f | Stale base, 22 commits, 6 changed files |
| PR #84 reviews/comments | 0 reviews / 0 review comments | No review feedback recorded |
| PR #84 checks | 0 check runs; commit status pending | No passing CI evidence |

The source branch cumulative net diff against the current integration contains nine paths:
- front/gaming/FRONTEND_AUDIT.md
- front/gaming/src/android/java/com/meridian/shell/GamingPhone.java
- front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java
- front/gaming/src/android/java/meridian/front/gaming/GamingShell.java
- front/gaming/test/bridgelifecycletest.js
- front/gaming/test/corefirsttest.js
- front/gaming/test/profileplantest.js
- front/gaming/web/gaming-helper.js
- front/gaming/web/index.html

PR #84 changes these six paths:
- front/gaming/GAMING_FINAL_INTEGRATION.md
- front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java
- front/gaming/test/corefirsttest.js
- front/gaming/test/profileplantest.js
- front/gaming/web/gaming-helper.js
- front/gaming/web/index.html

The PR #84 branch was not merged. Its five overlapping source files (ProfileWatchService, corefirsttest, profileplantest, gaming-helper, index.html) had blob hashes identical to the old PR #84 base on current integration. That made a file-level port safe without copying the stale branch history. GamingPhone and GamingShell were deliberately not overwritten: current integration already contains newer bridge worker/lifecycle behavior; GamingShell is byte-identical to the source branch while GamingPhone differs and the current version retains later cancellation/worker cleanup.

## 73-commit disposition ledger

All 73 commits were individually enumerated from the live compare range, with their SHA, subject and changed paths. Intermediate revisions are not merged as history: where later commits replace an earlier implementation, the final behavior is carried forward and the intermediate commit is marked superseded/ported through the final snapshot.

| # | Commit | Subject | Path | Current integration status / disposition | Evidence and action |
|---:|---|---|---|---|---|
| 1 | fcc3cccd | native benchmark cancellation lifecycle-safe | GamingPhone.java | Already integrated; preserve current implementation | Current bridge has benchmark abort/cancellation and newer tracked worker cleanup. Do not copy stale source snapshot. |
| 2 | 83d5dbca | stop device workloads when Activity pauses | GamingShell.java | Already integrated | Source and current GamingShell blob are identical; keep current pause/resume/destroy hooks. |
| 3 | 291dc6f9 | preserve unavailable telemetry and label benchmark units | index.html | Ported to audit branch | PR #84 page snapshot ported; further malformed/missing sensor handling added. |
| 4 | 75ebb57d | avoid stale or zero hardware readings in live panels | index.html | Ported to audit branch | PR #84 page snapshot ported; live placeholders retained. |
| 5 | 57d7954e | retain profile restoration until Android access returns | ProfileWatchService.java | Ported and hardened | PR #84 preflight/restore code ported; snapshot remains pending until restore completes. |
| 6 | 7271f4db | distinguish thermal status from measured throttling | gaming-helper.js | Ported and hardened | Helper terminology ported; Hardware/thermal UI now names Android status severity. |
| 7 | c24b457a | keep missing frame and thermal analytics explicitly unknown | gaming-helper.js | Ported | Missing FPS, 1% low, jank, and thermal samples remain unavailable. |
| 8 | d77a7d32 | ignore telemetry replies after WebView backgrounds | index.html | Ported | Page lifecycle changes ported; inline scripts parse. |
| 9 | f772ddc5 | benchmark units and honest analytics tests | corefirsttest.js | Ported | Updated regression file includes telemetry provenance assertions. |
| 10 | ae654883 | release Smart Gaming telemetry on backgrounding | gaming-helper.js | Ported | Subscription lifecycle change retained. |
| 11 | 1af4f651 | profile restore and permission failure tests | profileplantest.js | Ported | Profile test file ported and extended for Core pending restore. |
| 12 | eb6ae6da | Android bridge lifecycle regression coverage | bridgelifecycletest.js | Ported | Test file is present and extended with launch-result assertions. |
| 13 | a3b37ab1 | clear stale benchmark results before each run | GamingPhone.java | Already integrated | Current bridge publishes a fresh starting state and clears prior result; keep newer bridge. |
| 14 | ba0b75f1 | prevent stale benchmark status crossing runs | bridgelifecycletest.js | Ported | Lifecycle test retained. |
| 15 | 540c588f | game profile persistence and Core sync observable | index.html | Ported | Core profile sync and save-result checks retained. |
| 16 | d200d2f7 | report failed profile saves and watcher transitions | index.html | Ported | Save and watcher failures are surfaced to the caller. |
| 17 | 3e75968f | do not launch after profile sync or watcher failure | gaming-helper.js | Ported | Play path now stops before launch if persistence or watcher startup fails. |
| 18 | b53ddfb4 | migrate legacy profiles into Core shared port once | index.html | Ported | Legacy profile migration retained. |
| 19 | d6d8c3cd | Core profile migration and truthful launch feedback tests | corefirsttest.js | Ported | Regression assertions ported. |
| 20 | 55c894ab | assert single Core-owned profile watcher | profileplantest.js | Ported | Watcher ownership tests retained. |
| 21 | 2e9cd985 | record final post-integration audit and shared debt | FRONTEND_AUDIT.md | Superseded | Replaced by this current-base audit report; old document's base/status are stale. |
| 22 | d8cc4d80 | match recorder thermal-status record format | corefirsttest.js | Ported | Recorder TS parsing tests retained. |
| 23 | f1e203b2 | align audit terminology with WebView frame throughput | FRONTEND_AUDIT.md | Superseded | Terminology carried into current audit and helper copy. |
| 24 | 5e0a80f0 | reject failed native and interrupted WebGL runs | index.html | Ported | Benchmark validity checks retained. |
| 25 | 5769f0c7 | signal WebView to abort on Activity pause | GamingPhone.java | Already integrated | Current bridge forwards pause and cancels native workloads. |
| 26 | 88aae3b8 | abort active benchmark on Android Activity pause | index.html | Ported | WebView Run All cancellation path retained. |
| 27 | 123d7698 | Activity pause aborts Run All test | bridgelifecycletest.js | Ported | Lifecycle test retained. |
| 28 | 8f0ddce3 | invalid WebGL runs and native error polling tests | corefirsttest.js | Ported | Regression tests retained. |
| 29 | e6c50e88 | isolate benchmark results and metadata between runs | index.html | Ported | Run-specific result/metadata isolation retained. |
| 30 | 646e2307 | prevent stale benchmark cards and cross-run metadata | corefirsttest.js | Ported | Stale-result assertions retained. |
| 31 | 1eb58af1 | wait for standalone profile restore before Core watch | index.html | Ported | Handoff is gated on restoration state. |
| 32 | b84380da | report standalone restore pending after Stop | index.html | Ported | Pending restore is surfaced rather than reported as stopped. |
| 33 | a963a9a6 | clarify pending profile restoration feedback | index.html | Ported | UI feedback retained. |
| 34 | 3bb1dac6 | watcher handoff waits for profile restore test | profileplantest.js | Ported | Handoff test retained. |
| 35 | 181612cc | expose pending profile restore state to bridge | ProfileWatchService.java | Ported | Bridge state ported from the final integration snapshot. |
| 36 | 33c314e4 | expose pending profile restore status to UI | GamingPhone.java | Already integrated | Current profilesStatus exposes pendingRestore and owner-specific Usage Access. |
| 37 | 9b3b1718 | gate handoff on persisted owner restore completion | index.html | Ported | UI waits for the durable restore gate. |
| 38 | e532a7f9 | durable restore gate test | profileplantest.js | Ported | Regression test retained. |
| 39 | 0ebe4316 | preserve missing sensor gaps in benchmark charts | index.html | Ported and hardened | Unknown thermal/CPU/GPU sensor values now remain null, not zero. |
| 40 | 464fa849 | keep hardware and battery placeholders live | index.html | Ported | Live placeholders retained. |
| 41 | 430e9d56 | refresh live hardware and memory fields honestly | index.html | Ported | Refresh/placeholder changes retained. |
| 42 | d58cbb60 | live hardware placeholders and sensor gaps tests | corefirsttest.js | Ported | Regression assertions retained. |
| 43 | 483084f8 | Home gauges live across unavailable telemetry | index.html | Ported | Late-arriving data path retained. |
| 44 | be50510c | late-arriving Home telemetry tests | corefirsttest.js | Ported | Regression assertions retained. |
| 45 | 45db4e2c | stop speed tests when Home is left/backgrounded | index.html | Ported | Speed-test lifecycle path retained. |
| 46 | 85d5701d | speed-test lifecycle and start feedback tests | corefirsttest.js | Ported | Regression assertions retained. |
| 47 | 6d74c4a4 | release/reacquire telemetry across Activity lifecycle | index.html | Ported | Activity lifecycle telemetry ownership retained. |
| 48 | 92415c0c | refresh Gaming readers when Activity resumes | GamingShell.java | Already integrated | Current GamingShell blob matches source; keep resume hook. |
| 49 | e250685e | complete Activity telemetry release/resume test | corefirsttest.js | Ported | Regression assertions retained. |
| 50 | d0283b65 | Android Activity resume hook test | bridgelifecycletest.js | Ported | Lifecycle test retained. |
| 51 | 47afa6eb | disclose Smart Gaming frame-rate source | gaming-helper.js | Ported | Recorded SurfaceFlinger frame intervals are identified as the source, not an in-game counter. |
| 52 | f9a60e59 | refresh Battery voltage/current/charge live | index.html | Ported | Battery live fields retained. |
| 53 | 42e8dcfc | all live Battery values test | corefirsttest.js | Ported | Regression assertions retained. |
| 54 | be135f2b | verify UI bridge exports and Core operation catalog | bridgelifecycletest.js | Ported | Bridge/export and operation catalog audit test retained. |
| 55 | 1b2ada22 | explicit tuning confirmation test | bridgelifecycletest.js | Ported | Confirmation-sheet regression test retained. |
| 56 | 1de08562 | lifecycle/profile handoff/bridge feedback audit | FRONTEND_AUDIT.md | Superseded | Replaced by current-base audit report and updated debt status. |
| 57 | 28bf011a | correct Smart Gaming explanatory copy syntax | gaming-helper.js | Ported | Helper source copied from the reconciled PR snapshot. |
| 58 | 76268365 | correct bridge audit regex syntax | bridgelifecycletest.js | Ported | Test source copied and extended. |
| 59 | 382b95c5 | expose Usage Access for Gaming and Core watchers | GamingPhone.java | Already integrated | Current bridge checks Usage Access for both owner packages. |
| 60 | 5e35b84a | require correct Usage Access before profile watch starts | index.html | Ported | Owner-specific permission gate retained. |
| 61 | c4db31c8 | arbitrate Core and standalone watchers safely | index.html | Ported | Single-owner handoff retained and strengthened. |
| 62 | dfc9a56e | show pending restore and watcher ownership truthfully | index.html | Ported | Pending/overlap state retained. |
| 63 | ed7e303f | owner-specific Usage Access tests | corefirsttest.js | Ported | Regression assertions retained. |
| 64 | 70c5e65e | owner-specific Usage Access permission-path tests | profileplantest.js | Ported | Regression assertions retained. |
| 65 | c73f7cac | distinguish active snapshot from pending restore | ProfileWatchService.java | Ported | Active owner and pending restore remain distinct. |
| 66 | a15f01ff | expose overlapping watcher state | index.html | Ported | Overlap state retained. |
| 67 | 79a82d2b | active snapshot vs restore pending test | profileplantest.js | Ported | Regression assertion retained. |
| 68 | e1c577f5 | document Usage Access and owner arbitration | FRONTEND_AUDIT.md | Superseded | Current audit documents the live owner arbitration contract. |
| 69 | 4d43f9c2 | UsageStats permission tests for both watcher owners | profileplantest.js | Ported | Regression assertions retained. |
| 70 | 83f99bdb | fall back to Gaming watcher when Core lacks Usage Access | index.html | Ported | Standalone fallback retained. |
| 71 | b054f4a4 | allow retry after asynchronous restore completes | index.html | Ported | Retry path retained; Core now also retains its restore snapshot. |
| 72 | ec018fa5 | require shared data bus before selecting Core profiles | index.html | Repaired | PR #84 snapshot did not include this final requirement; gpCore now requires MeridianBus as well as MeridianWork/MeridianData. |
| 73 | 34e66e36 | expose Core permission and local watcher fallback | index.html | Ported | Core permission state and standalone fallback retained. |

## Audit branch delta

The final audit branch is based directly on integration-audited at 66ac768ab8024aad01d2b05e484aeba6bb6a9c4b; its merge base is the same SHA and it is 0 commits behind. The final compare contains 18 changed files. The extra changes beyond the nine-path historical Gaming diff are the Core GameWatch/WorkService/Termux recovery repair, the shared GamePosture durable Termux restore contract and test, the AppsBridge launch-result callback, and the reusable test-report tooling. The live PR carries the authoritative ahead count and final head SHA.

## End-to-end findings and repairs

### Gaming-owned path

- Profile permission preflight now occurs before the standalone watcher mutates display/DND settings or claims the profile is active.
- Smart Gaming refuses to launch after profile persistence/synchronization or watcher-start failure.
- The Core profile owner is selected only when MeridianWork, MeridianData and MeridianBus are all available; otherwise Gaming uses the supported standalone owner path.
- Gaming surfaces Core's pending restore state and refuses to start an overlapping watcher.
- The app launch path now returns whether Android accepted a launch request and sends an asynchronous callback with the actual startActivity success/failure. Gaming displays a failure instead of treating a swallowed Activity exception as a successful launch.
- Missing/malformed battery, CPU, GPU and skin thermal readings remain unavailable. A missing Android thermal status no longer becomes status 0 / Normal.
- Android PowerManager thermal states are named by their actual severity; they are not labelled as measured CPU/GPU throttling.
- Smart Gaming leaves FPS, 1% low, jank, power and thermal metrics unavailable when no trustworthy samples exist.

### Cross-module Core repair — G-INT-06

The source audit identified that Core's GameWatch advanced its in-memory package state even when Elev returned a non-zero shell exit code, and that leave cleared core/watch.prev even if the restore operation failed. It also relied on in-memory package state during a transition, so a process restart could leave a persisted owner snapshot unreconciled.

The audit branch now:
- checks both bridge transport success and shell exit code for snapshot reads, profile application, guard operations and restoration;
- prefixes multi-command shell transactions with set -e so an intermediate command failure is not hidden by a trailing true;
- verifies the original settings snapshot was persisted before applying the profile;
- retains the only owner snapshot until device settings and requested Termux model resume both succeed; the shared GamePosture Termux recovery file is also retained until every still-live model server has resumed and its saved affinity has been restored;
- records the model-posture intent in the durable snapshot and confirms Termux's resume script through TermuxRunner.stream;
- reconciles the durable snapshot after a Core watcher/process restart;
- retries a failed restore while the Core foreground service remains alive, and only lets WorkService finish after GameWatch reports restoration complete;
- does not enqueue a new asynchronous restore from WorkService.onDestroy and immediately tear down its owner.

The Gaming UI reads the Core pending-restore state and will not start a second watcher over it.

### Cross-module app launch repair — G-INT-08

AppsBridge previously swallowed getLaunchIntentForPackage/startActivity failures. It now has a callback overload that reports actual launch completion while retaining the old fire-and-forget signature for existing family callers. GamingPhone uses the callback and Gaming helper surfaces an asynchronous launch failure.

### Shared telemetry review

- G-INT-03 is already resolved in current integration: hardware/bench ThermalLimit.reached returns true for null, empty, all-invalid samples and invalid limits; GamingBench.tooHot passes the valid zone samples through that fail-closed policy. No duplicate fix was added.
- G-INT-05 was rechecked in current integration: FrameStatsParser selects FrameCompleted by its header and rejects too few/non-increasing timestamps; SurfaceFlingerStatsParser requires the exact package layer, positive totalFrames, a valid averageFPS and rejects ambiguous multi-layer matches. No reproducible parser defect was found in source inspection. Physical-device comparison remains required before presenting this as game FPS; the bubble is currently SurfaceFlinger/GfxInfo frame telemetry, not a game's own counter.
- Per-field source provenance remains coarse in the shared phone telemetry contract. Gaming does not create a duplicate reader; a future contract change should be owned by the shared telemetry station.
- Physical-device verification of SurfaceFlinger layer selection, thermal readings, permissions and restore paths remains outstanding.

## Validation matrix

| Check | Result | Evidence / limitation |
|---|---|---|
| Current integration/source refs and merge base | PASS | Live GitHub refs and compare API; exact SHAs above. |
| 73 commit inventory | PASS | 73 individual SHA/subject/path records in this ledger; cumulative diff is nine paths. |
| PR #84 state/files/commits/reviews/checks | PASS | Open/unmerged, 22 commits, 6 files, no reviews/comments, 0 check runs, status pending. |
| JS syntax: gaming-helper.js and five Gaming/Core test scripts | PASS | V8 parsing on the latest audit branch. |
| Gaming page inline scripts | PASS | 14/14 inline scripts parsed. |
| Focused source-contract checks | PASS | 15/15 targeted checks passed for watcher lifecycle, durable restore ownership, legacy Termux recovery, permission preflight, app launch result, telemetry unknown states and Core bus requirement. |
| node tools/check/test_stations.js front/gaming | BLOCKED | No mounted local Git checkout/filesystem test runner in this execution environment. |
| node tools/check/test_stations.js core/work | BLOCKED | Same environment limitation. |
| node tools/check/pageload.js | BLOCKED | Same environment limitation. |
| Gradle/JUnit and Android APK build | BLOCKED | No local Gradle/Android SDK/NDK in this execution environment. |
| Android 26–35 / emulator / physical device | NOT RUN | Requires local Termux toolchain and device. |
| Test-report self-test and a real GitHub report push | NOT RUN | Script and local-bare-remote self-test are added; no local Git checkout/remote-auth shell is available here to execute them. Run them in Termux. |

## Required local verification

Run from the audit branch in Termux:

    bash tools/check/test-run-and-publish-report.sh

    bash tools/check/run-and-publish-report.sh \
      "git diff --check" \
      "node tools/check/test_stations.js front/gaming" \
      "node tools/check/test_stations.js core/work" \
      "node tools/check/pageload.js"

Then configure the existing Android build kit and run the supported Core/Gaming build path. The report runner will publish all output automatically on a report-only branch, even when a test fails.

## Final status

The 73-commit history is reconciled at the file/behavior level; the stale branch is not merged. The valid frontend/profile changes are ported, current GamingPhone/GamingShell lifecycle improvements are preserved, and verified cross-module defects in Core's GameWatch and the Gaming app-launch result path are repaired on this branch.

**Source review: PASS WITH LIMITATIONS. Full station runtime, Gradle/APK, report self-test/push, and physical-device acceptance remain pending. Do not merge until the local report confirms the remaining tests.**


## Post-audit follow-up — PR #92

A second source-level pass over the Core watcher and Termux model lifecycle found additional gaps after the initial 73-commit reconciliation:

- `GameWatch` used `pendingRestore` and `resumeAfterRestore` without declaring them as fields, and did not publish the explicit `tlm.watch.pendingRestore` value.
- A Start request received while a prior restore was pending could be dropped, including the stop/start race when no owner snapshot existed.
- `GamePosture.termuxLeave()` contained double-escaped newline sequences; the generated command could contain literal backslash-n text instead of shell line breaks.
- `termuxEnter()` did not fail closed when it could not capture a restorable affinity mask, and did not propagate all affinity/STOP failures.
- `TermuxRunner.stream()` disabled the socket timeout before authenticating the loopback peer, while `TermuxStream.accept()` used unbounded `readLine()` on unauthenticated input.

These follow-up repairs and focused regressions are isolated in PR #92, based on PR #90's final-audit head. Merge order is **PR #90 first, then PR #92**. The Health/Mind/Pulse audit branch has no overlapping changed paths.

PR #92 adds:
- watcher state declaration/publication and restart-after-restore coverage;
- real-newline, affinity-preflight, failure-propagation and durable model-restore checks;
- bounded Termux authentication, socket handshake timeout, and oversized-token regression tests.
- Gaming now consumes Core's explicit `tlm.watch.pendingRestore` field, and a fallback request that stops an active Core watcher returns without starting the standalone watcher in the same request. The user can retry after Core's asynchronous owner restore settles; a regression assertion covers this handoff.
- `GamePosture.termuxLeave()` now treats malformed PID/port/affinity records, partial final lines, and unreadable live `/proc` entries as incomplete recovery. It retains `posture.prev` rather than silently deleting the only recovery data; corresponding `GamePostureTest` assertions cover each branch.
- Core's battery guard now ignores non-finite thresholds and readings (`NaN`/infinity) instead of applying a thermal cap from invalid telemetry; a Core Work regression assertion covers this guard.

Runtime validation remains pending. The test environment has not executed Gradle/JUnit or station tests, and GitHub Actions has returned `startup_failure` before jobs were created. Do not treat the follow-up as runtime-verified until the commands in PR #92 pass in the configured Gradle/JDK environment.

## Test-runner defects found and corrected — 2026-12-17

The two earlier aggregate failures and the later suite-script failure were traced to the validation harness, not to the Gaming station assertions:

1. **Report self-test:** the self-test initially exited non-zero because its failure trap interacted with command substitution. The test was revised to report assertion diagnostics and verify report artifacts directly. The 18:32 UTC run passed this self-test.
2. **Gradle/Rust host:** Gradle could not resolve Cargo from the inherited PATH even though the preflight could execute `cargo --version`. The build configuration now resolves the configured absolute Cargo path from the explicit environment/Cargo home. The 18:32 UTC run completed `:hardware:profiles:test` and `:core:work:test` successfully (74 tasks, BUILD SUCCESSFUL).
3. **Shell syntax list:** the suite passed `tools/check/test_stations.js` to `bash -n`, although it is JavaScript. Commit `1239cf8` removes that file from the Bash list; it remains checked by `node --check` in the following command.

On the 18:32 UTC report (tested SHA `3d24d771bb4bde3e35877e4a4597efae9839b217`), Gaming station tests passed (5/5), Core Work station tests passed (2/2), the Gaming dependency graph parsed 44 script units, and Gaming page-load passed. The aggregate was marked FAIL solely because of the Bash/JavaScript mismatch above. The fix in `1239cf8` is source-reviewed but still needs a fresh master-run report. ADB was unavailable in the report environment; no Android device acceptance was performed.

## Pull-request consolidation — 2026-12-17

- PR #90 merged into `integration-audited` (merge commit `2a07658edafd55bf1f93d91b8b7a333b5bed28f7`).
- PR #92 merged second into `integration-audited` (merge commit `8d16da9fe3f913c716eea9acb75d7cccb57bae4e`).
- Historical PR #84 was closed as superseded; its valid work and corrected Gaming assertions are represented by the consolidated PRs, and its stale branch must not be merged separately.
- The follow-up audit branch has no remaining file delta against `integration-audited`; it is behind only by the two merge commits and the subsequent test-runner/audit-document commits.
- Test-runner syntax correction: `tools/check/run-audit-suite.sh` now checks shell scripts with `bash -n` and JavaScript with `node --check`.
