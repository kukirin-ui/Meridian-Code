# Gaming integration debt — refreshed 2026-12-17

This handoff is retained as historical evidence, with implementation status updated after shared-platform remediation. Source completion is not a substitute for supported-device validation.

## GD-01 — Shared live FPS parser and exact SurfaceFlinger layer

- **Owner:** `hardware/game-bubble`.
- **Source status:** RESOLVED. `FrameStatsParser` locates `FrameCompleted` by header name; fixtures cover legacy and FrameTimeline layouts. `SurfaceFlingerStatsParser` uses explicit `-clear -enable` / `-dump` capture lifecycle and selects an exact package layer. Ambiguous or missing layers remain unavailable.
- **Validation still needed:** Physical devices and render paths (SurfaceView, Vulkan, UI-rendered games).
- **Boundary:** Display refresh rate is not game FPS; configured profile caps are not measured FPS.

## GD-02 — Shared speed-test cancellation

- **Owner:** `hardware/net-speed`.
- **Source status:** RESOLVED. `SpeedTestCancellation` owns/disconnects the active connection, checks cancellation around phases and cleans up completed connections. `GamingSpeed.measure(token)` passes one cancellation owner through warmup, ping, download and upload.
- **Regression coverage:** `SpeedTestCancellationTest`.
- **Validation still needed:** Real network cancellation during connect/read/upload and elapsed-time behavior on device.

## GD-03 — FPS probe worker lifecycle and stale result suppression

- **Owner:** `hardware/game-bubble`.
- **Source status:** RESOLVED in PR #59 and follow-up. Probe is single-flight; hide/destroy/retarget invalidates the generation, cancels the local shell process and worker, and suppresses stale UI publication. `ShellRun` uses bounded process waits and a shared cancellation owner.
- **Validation still needed:** Device behavior, especially the synchronous Core elevation Binder transaction that cannot be forcibly terminated by the local process token.

## GD-04 — Core and standalone watcher ownership

- **Owner:** Core / Gaming integration.
- **Source status:** The connected-mode contract keeps Gaming's standalone watcher off when Core owns the shared watch. Preserve this separation; do not create a second watcher.
- **Validation still needed:** Profile restoration across Core/Gaming lifecycle transitions on device.

## G-INT-03 — Thermal guard must fail closed on unknown sensors

- **Owner:** `hardware/bench`.
- **Source status:** RESOLVED. `GamingBench.tooHot()` passes finite sensor readings to `ThermalLimit.reached()`; null, empty, all-invalid samples and invalid limits fail closed. CPU and RAM runs abort on unknown/hot state.
- **Regression coverage:** `ThermalLimitTest` covers null, empty, NaN/infinite, invalid limit, below/at/above threshold and valid negative temperatures.
- **Validation still needed:** Verify actual thermal-zone behavior and benchmark abort on supported phones.

## Remaining Gaming device checks

1. FPS accuracy across SurfaceView, Vulkan and UI-rendered games.
2. Hide/destroy/retarget while a probe is active, including late Core Binder response.
3. Thermal abort with real sensor readings and with sensors unavailable.
4. Speed-test cancellation during connect, download and upload.
5. Core/Gaming watcher handoff and profile restoration.

No shared-platform item above should be reimplemented inside the Gaming app.
