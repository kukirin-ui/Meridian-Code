# Gaming final integration audit — 2026-12-17

## Baseline and branch reconciliation

Repository: `kukirin-ui/Meridian-Code`  
Integration base: `integration-audited` at `90469269afff25350f7e727b75be104585f48a4f`  
Reviewed branch: `agent-06/gaming-final-audit-20261216`  
Branch comparison: 73 commits ahead, 632 behind; merge base `cf51012b6fe0bca68bc224672b914ab0590a47c9`.

The 73-commit branch is not safe to merge directly. It diverged from the integration tree and its Android bridge version is older than the already merged Gaming lifecycle work. In particular, its `GamingPhone` drops the tracked benchmark worker, explicit speed-test cancellation token, idempotent terminal shutdown, tracked save/download workers, output-stream close and active HTTP disconnect now present on `integration-audited`. Those older bridge changes were intentionally not copied.

The current integrated Gaming Android implementation remains the source of truth for bridge lifecycle and worker cancellation. PR #44 and PR #51 are already merged; PR #82 is also merged and shared hardware fixes have since closed several earlier debt items.

## Changes ported from the reviewed Gaming branch

- Smart Gaming session summaries now distinguish recorded SurfaceFlinger frame rate from in-game FPS, and distinguish Android thermal status from direct CPU/GPU throttling.
- Missing frame intervals, empty-session FPS, 1% low and jank remain unavailable (`null`) rather than being fabricated as zero FPS; session cards and comparisons omit invalid runs.
- Battery telemetry now records charging state explicitly; energy-per-frame and watt values are withheld when the power sample is not valid.
- Forecast copy is explicitly labelled as a thermal trend estimate based on observed battery temperature / Android thermal status, not a measured throttling threshold or guaranteed time-to-throttle.
- Home, Hardware and Battery keep telemetry placeholders mounted and preserve unknown CPU/GPU/memory/storage/battery values instead of adding false zero history points or leaving stale readings visible.
- Legacy local game profiles migrate into Core's authoritative `prm.games` store once, while retaining the local list if the first sync cannot complete.
- A profile start now preflights every requested display or Do Not Disturb permission before restoring or applying any profile, so an unavailable permission leaves the current active profile intact and is retried. This prevents a partially applied profile from being treated as successful.
- Regression checks cover the missing telemetry and all-or-nothing permission preflight behavior.

## Modern Android guidance checked

The Gaming app is a device companion, not the game process. It must not pretend it can inject ADPF or PerformanceHintManager controls into unrelated third-party games.

- Android Dynamic Performance Framework (ADPF) recommends adapting workload from thermal headroom and thermal status, using small reversible changes and testing sustained sessions across device tiers. Gaming can use available device telemetry to inform the owner and Core; it must not claim to control the target game's internal quality settings.  
  https://developer.android.com/games/optimize/adpf/best-practices-adpf
- Thermal headroom is a prediction, not a temperature. Android documents that it should not be polled more often than once every 10 seconds; `NaN` means unavailable. Any future Gaming integration must preserve unknown state and single-owner sampling.  
  https://developer.android.com/games/optimize/adpf/thermal
- Game Mode is game-specific. The target game must query and implement its own Game Mode behavior; Android/OEM interventions may apply independently. Gaming should only expose verified, supported owner actions and preserve the previous mode.  
  https://developer.android.com/games/optimize/adpf/gamemode/gamemode-api
- SurfaceFlinger timestats requires an explicit capture lifecycle (`-clear -enable`, then `-dump`, then `-disable`) and filtering by the exact target layer. Average FPS and frame interval histograms must not be confused with display refresh rate. Shared `hardware/game-bubble` now owns the capture/parser path; Gaming must not duplicate it.  
  https://developer.android.com/games/optimize/vitals/slow-session

## Ownership and non-goals

- Core remains the authority for shared telemetry, profiles and privileged operations.
- Gaming must not start a second watcher when Core owns the watch.
- Shared FPS capture, speed-test cancellation and thermal-limit policy stay in their shared owning stations.
- Do not silently force-stop apps, change game quality, or apply Game Mode without an explicit user-confirmed Core operation.
- Keep unknown sensor values unavailable; never render them as measured zero.
- Do not call WebView render-loop throughput native GPU performance or actual game FPS.

## Validation boundary

Source-level review and targeted regression checks are recorded in the PR. This environment does not provide a checked-out repository, Gradle, Android SDK, ADB or a connected device. Therefore the following remain unverified here and must not be represented as passing:

- `node tools/check/test_stations.js front/gaming`
- `node tools/check/pageload.js --check gaming`
- `gradle :front:gaming:test`
- `sh tools/build/build-app.sh gaming`
- Android permission, profile restore, SurfaceFlinger capture and long-session thermal behavior on supported phones.

Device validation must include: profile permission-denied and restore paths; Core/Gaming watcher handoff; speed-test cancellation during connect/download/upload; benchmark cancellation and export teardown; FPS capture for SurfaceView, Vulkan and UI-rendered games; and thermal behavior during a sustained 15+ minute session.

**Status: source integration completed with explicit device/Gradle blockers. No claim of full Android acceptance.**


## Termux test feedback — 2026-12-17

The first device-side station run exposed stale assertions in `corefirsttest.js`, not evidence that the underlying features were broken:
- Smart Gaming's actual visibility listener uses `document.addEventListener` and a multiline callback; the test was matching a one-line form.
- Benchmark telemetry ownership is implemented through a local `telemetry` reference; the test expected a direct `MeridianTelemetry.want` call.
- The malformed-sensor heat-guard case ran before setting the heat threshold, so the guard was correctly disabled. The test now enables the 45 °C threshold before exercising malformed sensor data.

These assertions have been corrected on this PR branch. The next Termux run must confirm the complete station suite and reveal whether the reported `SyntaxError: Unexpected end of input` remains. It has not been claimed as resolved without that run.
