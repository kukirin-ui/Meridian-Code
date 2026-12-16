# Gaming integration debt — Agent 05 handoff to Agent 11

This register contains issues found while auditing Gaming that belong to shared stations outside Agent 05's write ownership. No shared station listed below was modified.

## GD-01 — Correct and validate the shared live FPS probe

- **Owner:** `hardware/game-bubble` (Agent 11 to assign the station owner).
- **Evidence:** `GameBubbleService.frameStats()` reads `cols[12]` as the frame-completion timestamp. In the legacy `gfxinfo framestats` header, index 12 is `SwapBuffers` and index 13 is `FrameCompleted`. In newer FrameTimeline output, `FrameCompleted` is index 16. The fixed index therefore does not represent frame completion across supported formats.
- **Evidence:** `GameBubbleService.surfaceFlinger()` calls `dumpsys SurfaceFlinger --timestats` without starting/clearing capture or issuing the documented `-dump`; it searches for the package substring and takes the first nearby `Average FPS` rather than matching the exact layer record.
- **Impact:** The displayed numeric FPS can be absent, stale, or derived from the wrong timestamp/layer. The current value must not be treated as device-validated.
- **Requested work:** Parse the CSV by header name (with explicit legacy and FrameTimeline layouts), reject invalid frame rows, select the exact SurfaceFlinger `layerName` / `packageName`, implement the documented capture/dump lifecycle or use an already-running recorder's per-layer data, and add parser tests with captured fixtures.
- **Reference:** Android's game frame-rate guidance documents SurfaceFlinger per-layer average FPS and the `-clear -enable` / `-dump` sequence: https://developer.android.com/games/optimize/framerate. AOSP CTS verifies the gfxinfo CSV header and column order: https://android.googlesource.com/platform/cts/+/master/hostsidetests/dumpsys/src/android/dumpsys/cts/GfxInfoDumpsysTest.java.
- **Boundary:** `Display Hz` fallback is display refresh rate, not game FPS. Profile FPS caps are configuration, not measurement.

## GD-02 — Add a cancellable speed-test contract

- **Owner:** `hardware/net-speed` (Agent 11 to assign the station owner).
- **Evidence:** `GamingSpeed.measure()` performs blocking `HttpURLConnection` reads with long read timeouts and exposes no cancellation token or active-connection handle.
- **Gaming-side mitigation:** `SpeedRunGate` invalidates cancelled results and keeps the worker slot occupied until the blocking call returns, preventing stale publication and overlapping tests. Interrupt is best-effort only.
- **Requested work:** Add a cancellation-aware measure API that owns and disconnects each active connection, checks cancellation between download/upload phases, bounds total elapsed time, and has deterministic tests for cancellation during connect/read/upload.
- **Boundary:** Agent 05 did not modify the shared speed-test implementation.

## GD-03 — Validate frame sampling and device-specific telemetry

- **Owner:** Agent 11 / relevant hardware station owners.
- **Evidence:** `GamePosture.recorderScript()` samples the selected SurfaceFlinger layer through `--latency`; the Game Bubble service samples every four seconds through privileged shell commands.
- **Requested work:** Validate layer discovery and reported values on representative Android devices and render paths (SurfaceView, Vulkan and UI-rendered games). Keep measured, estimated, unavailable and display-refresh values distinct in the UI and telemetry schema.
- **Additional lifecycle evidence:** `GameBubbleService.tick` starts an untracked `fps-probe` thread every four seconds. `hideBubble()` removes the scheduled tick and views, but it does not cancel an in-flight probe; that probe can post a UI update after hide or service teardown. Track/cancel the probe worker and suppress stale UI publication as part of the shared overlay fix.
- **Boundary:** No physical device or ADB session was available during Agent 05's run.

## GD-04 — Keep Core and standalone watcher ownership separate

- **Owner:** Agent 11 integration review; Core implementation remains with the Core agent.
- **Evidence:** Core has its own `GameWatch` in `core/work`; Gaming's standalone `ProfileWatchService` is separate. Gaming's connected-mode test asserts that its own watcher is turned off when Core is present.
- **Requested work:** Preserve a single active watcher in connected mode and test profile restoration across Core/Gaming lifecycle transitions. Agent 05 did not modify Core.

## G-INT-03 — Treat unreadable thermal sensors as unknown, not 0 °C

- **Owner:** `hardware/bench` (shared hardware phase; Agent 11 to assign the station owner).
- **Evidence:** `GamingBench.tooHot(float heatC)` initializes `hottest = 0`, reads `thermalZones()`, and resets `hottest = 0` on an exception. `thermalZones()` also returns an empty array when `/sys/class/thermal` is missing/unreadable, and individual zones with missing or malformed temperature values are skipped or parsed as 0.
- **Impact:** A failed or unavailable temperature read is indistinguishable from a genuine 0 °C reading. Since the stop condition is `hottest >= heatC`, a benchmark can continue under a configured heat limit when the thermal state is actually unknown. This is fail-open thermal protection.
- **Requested work:** Model thermal state explicitly as known / unknown; do not convert an empty, failed, malformed, or unreadable sensor set to 0 °C. Define and test the policy for unknown temperature (recommended: refuse or abort a heat-limited benchmark unless a trustworthy temperature source is available). Add tests for empty zones, read exceptions, malformed values, and a valid temperature below/at/above the threshold.
- **Boundary:** Agent 05 only inspected and recorded this issue. No file under `hardware/bench` was changed in the Gaming audit.
