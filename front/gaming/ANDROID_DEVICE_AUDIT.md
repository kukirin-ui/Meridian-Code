# Agent 05 — Gaming Android & Device Integration Audit

- Repository: `kukirin-ui/Meridian-Code`
- Baseline: `integration-audited` at `feb7bea2533b650aee93b47cc39ed1eddb88c257`
- Work branch: `engineering/gaming-android-device-audit-20261216`
- Scope: Gaming-owned Android bridge, standalone profile watcher, game discovery, manifest/service integration, and the declared shared device/telemetry contracts.
- Ownership boundary: shared `hardware/*`, Core, phone, and shell modules were inspected but not modified.

## Exact files changed

- Android integration: `front/gaming/src/android/java/com/meridian/shell/GamingPhone.java`, `front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java`.
- New pure-Java state helpers: `front/gaming/src/main/java/com/meridian/shell/GameModeSnapshot.java`, `ProfileWatchState.java`, `SpeedRunGate.java`, `UsageForegroundState.java`.
- New JVM tests: `front/gaming/src/test/java/com/meridian/shell/GameModeSnapshotTest.java`, `ProfileWatchStateTest.java`, `SpeedRunGateTest.java`, `UsageForegroundStateTest.java`.
- Regression coverage: `front/gaming/test/profileplantest.js`.
- Documentation: `front/gaming/CONTEXT.md`, `front/gaming/RULES.md`, `front/gaming/ANDROID_DEVICE_AUDIT.md`, `front/gaming/INTEGRATION_DEBT.md`.

## Work completed

1. Reworked standalone foreground-game tracking. The previous implementation queried only the last 60 seconds of UsageEvents, so a game whose single RESUMED event aged out could be treated as no longer foreground. The watcher now reconstructs active activities from a three-day bootstrap history and then consumes incremental events, retaining a resumed activity until its pause/stop event. A null UsageStats result is treated as unknown, not as a reason to undo a profile. Polling and shell work now run on a dedicated HandlerThread rather than the main looper. Device-shutdown events clear reconstructed activity state, and the polling runnable no longer reschedules itself after the watch preference is disabled. A game is marked current only after its profile apply pass succeeds; transient failures are retried on the next poll.
2. Added restart reconciliation for saved game profiles. The watcher compares the persisted active package with the observed foreground package and the current profile. If a previous profile must be restored but Android access is unavailable, the original owner-settings snapshot is retained and a different profile is not applied over it.
3. Added explicit `displaySet` and `dndSet` markers for new profile snapshots. Restoration checks required access and the result of Settings.System writes before deleting the snapshot. Legacy snapshots without markers retain conservative compatibility behavior.
4. Hardened the Gaming speed-test lifecycle. A cancelled run cannot publish a stale result, and a second run cannot overlap a worker whose blocking HTTP request has not returned. The worker is interrupted as a best effort, but the shared HTTP implementation still lacks a reliable disconnect/cancellation API.
5. Preserved the previous Android Game Mode. The watcher parses the current mode reported by `cmd game list-modes` before applying performance mode, then restores that mode instead of unconditionally forcing standard. Legacy snapshots without a saved mode retain the standard fallback.
6. Made watcher start/stop failures visible to the caller. If starting or stopping the service throws a runtime exception, the persisted `watch_on` preference is rolled back and the bridge returns `fail`.
7. Corrected Gaming's context and rules to match the current `station.json` dependency graph and the built station state. Removed the obsolete requirement to use hosted CI.

## Telemetry provenance

| Metric / capability | Source | Status | Limitations |
|---|---|---|---|
| CPU utilization and load | `hardware/system` `PhoneRead.probe()`; `/proc/stat` and `/proc/loadavg` | Measured counters / derived sample | Snapshot-based; availability and sampling behavior depend on Android/kernel access. Core's fresh `tlm.phone` is preferred when connected. |
| CPU clocks / live cores | `PhoneRead`; CPU sysfs scaling nodes | Measured when readable | Some devices hide nodes or expose incomplete per-core data. |
| GPU load / clock | `PhoneRead`; GPU sysfs paths | Measured when readable | Paths are vendor/kernel-specific; missing values mean unavailable, not zero performance. |
| RAM, swap, cache, zram, storage | `PhoneRead`; `/proc/meminfo`, sysfs and filesystem stats | Measured snapshots | RAM Plus/zram fields depend on device-specific nodes. |
| Battery level, temperature, voltage, current, charge | Android `BatteryManager`, `BATTERY_CHANGED`, shared `BatteryTemp` | Android-reported measurements | Current/charge fields may be unsupported; temperature has an explicit known/unknown indication. |
| Display refresh rate | Android `Display.getRefreshRate()` / `Display.Mode` | Reported display mode | It is display Hz, not game FPS. |
| Network transport / name / signal | `hardware/network` `NetRead`; ConnectivityManager, Wi-Fi and telephony APIs | Android-reported state; signal bars are derived | Permissions, carrier APIs and device policy can make signal strength unavailable. |
| Network link bandwidth | `NetworkCapabilities.getLinkDownstreamBandwidthKbps()` / upstream | Estimated capability value | Not measured current throughput. |
| Network RX/TX rate | `PhoneRead` traffic counters and deltas | Measured/derived throughput sample | Depends on counter availability and sample interval; not the same as the link-bandwidth estimate. |
| Internet speed test | `hardware/net-speed` `GamingSpeed`; Cloudflare download/upload endpoints | Timed external transfer measurement | Requires internet access and depends on server/network conditions; not offline telemetry. |
| CPU/RAM benchmark | `hardware/bench` `GamingBench` synthetic loops and memory copies | Measured synthetic workload score | Not game performance and not FPS; thermal checks can abort a run. |
| Thermal zones | `GamingBench.thermalZones()`; `/sys/class/thermal` | Sensor readings when exposed | Only visible zones are returned; missing zones are not evidence of cool hardware. |
| Game discovery | `GameScan`; launcher query plus Android game category/flag | Metadata classification | Launcher-visible apps only; not a complete installed-package inventory or running-game detector. |
| Foreground game | `ProfileWatchService`; UsageStatsManager activity events | OS lifecycle events, reconstructed state | Requires Usage Access; bootstrap is bounded by Android's retained event history; multi-window foreground is approximated by the most recently resumed activity. |
| Live bubble FPS | Shared `hardware/game-bubble` `GameBubbleService`; `dumpsys gfxinfo framestats`, `gfxinfo`, SurfaceFlinger | Intended measured frame-rate path, currently unverified | Requires privileged shell access. The framestats parser uses a fixed incorrect timestamp column; the SurfaceFlinger timestats call does not perform the documented enable/dump sequence or robustly select a layer. Do not treat the current numeric output as device-validated FPS. |
| Flight-recorder frame times | Shared `hardware/profiles` `GamePosture.recorderScript()`; per-layer `SurfaceFlinger --latency` timestamps | Frame timestamps when the target layer is found | Requires privileged shell access and correct layer discovery; no physical-device validation was possible in this run. |
| FPS cap | Shared `GamePosture` / Android Game Mode intervention | Configuration request | A cap is not a measured FPS value. |

### FPS decision

The codebase does contain an attempted measured FPS path in the shared Game Bubble service, so it would be inaccurate to say Gaming has no FPS measurement implementation at all. However, the current implementation is not reliable enough to certify as real FPS:

- Legacy `gfxinfo framestats` CSV places `SwapBuffers` at column 12 and `FrameCompleted` at column 13. Newer FrameTimeline output places `FrameCompleted` at column 16. The current parser always reads column 12.
- The current SurfaceFlinger path invokes `dumpsys SurfaceFlinger --timestats` without the documented capture lifecycle (`-clear -enable`, then `-dump`) and searches a short text slice instead of selecting the exact target layer record.
- When the privileged shell is unavailable, the bubble explicitly displays `Display Hz`, which must not be relabeled as FPS.
- The bubble polls every four seconds; it is a periodic sample, not a continuous frame-time trace.

Official Android guidance describes SurfaceFlinger per-layer `averageFPS` and the required enable/dump flow. AOSP's gfxinfo tests confirm the CSV column ordering. See the references in the PR description / review notes.

## Tests and checks

### Executed

- Compiled the four pure-Java state helpers with `javac --release 11 -Xlint:all -Werror`.
- Executed all 22 Gaming Java test methods represented by the four new test classes plus the existing `Utf8LimitedReaderTest` in a local JUnit-compatible harness: **43 assertions passed**. The four existing UTF-8 reader test cases also passed. This is not a substitute for the repository's actual Gradle/JUnit task.

### Not executed

- `gradle :front:gaming:test`: Gradle is not installed in the supplied execution environment; all five Gaming Java test classes were instead exercised through the local lightweight JUnit-compatible harness.
- `node tools/check/test_stations.js front/gaming` and `node tools/check/pageload.js --check gaming`: the repository checkout is not mounted in the execution environment, so repository-relative scripts could not be run.
- The project-referenced `Gazda` source archive was not present in this agent workspace (`/mnt/data` contained only the assigned Markdown prompt); no archive path could be inspected or compared.
- `sh tools/build/build-app.sh gaming`: no Android SDK, `ANDROID_JAR`, D8, or AAPT2 is available.
- Android device tests: no attached device or ADB session was available.
- Hosted CI / GitHub Actions: deliberately not run, per the no-CI-minutes constraint.

The isolated helper harness validates the new pure-Java state logic only. It does not substitute for the repository's Gradle/JUnit suite, Android compilation, or device testing.

## Remaining limitations

- The UsageEvents bootstrap is limited to the recent three-day event history. Device shutdown explicitly clears stale active-activity entries before post-reboot events are processed. If the watcher is started after a game has remained open longer than the retained history, Android does not provide a direct public foreground-package API through this implementation.
- In multi-window mode, the most recently resumed activity is an approximation of the foreground game.
- Legacy profile snapshots created before `displaySet` / `dndSet` were introduced cannot always prove whether DND was actually changed if the profile was subsequently deleted.
- A speed-test stop invalidates the result and blocks overlap, but cannot forcibly disconnect the shared HTTP request until the owning station adds cancellation.
- The live FPS parser defects belong to the shared `hardware/game-bubble` owner and are recorded for Agent 11; this agent did not modify that station.
- Physical device permission, lifecycle, FPS and thermal behavior remains unverified.
- The profile-apply retry path is covered by the station's source-level regression check; it still needs Android permission and service validation.

## Branch and review

- Branch: `engineering/gaming-android-device-audit-20261216`.
- Base: `integration-audited` at `feb7bea2533b650aee93b47cc39ed1eddb88c257`.
- PR: https://github.com/kukirin-ui/Meridian-Code/pull/40 (draft, open, mergeable).

## Final status

**PASS WITH LIMITATIONS** — Gaming-owned source changes and documentation are committed on the task branch. Full repository tests, APK build and device validation remain outstanding for the reasons above.
