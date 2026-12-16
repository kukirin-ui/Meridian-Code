# Core wiring and runtime-path audit — 2026-12-16

## Scope

Core only: `front/core`, the Android bridge and Core-owned `core/work` routes used by the Boot tab. The default branch's existing feature work is treated as integrated. CI availability and old-branch reconciliation are explicitly out of scope for this audit.

## Bridge coverage

Compared every literal `call("…")` and `start("…")` method in `front/core/web/core-page.js` with the `case "…"` routes in `CoreActivity.answer()`.

- Page methods found: 37 unique method names.
- Missing Android routes: 0.
- Android routes not called directly by the page include app/provider functions such as care, learning, diagnostics, survival, model management, wallpaper colour, and related supporting operations; their presence is not by itself evidence of a missing UI connection.
- Long-running calls are routed through `MeridianCore.start`; the bridge rejects long methods sent through synchronous `call`.

This is a static name/route comparison, not proof that every operation succeeds on a real phone.

## Confirmed gap repaired: pinned model download progress

The Core Boot tab exposed a Download model action for pinned models, and `CoreActivity` already exposed `ports.progress`. The general model-selection path in `CorePorts.get()` populated the shared progress map and streamed progress from Termux. The simpler pinned-model path, `CorePorts.fetch()`, did not: it passed a null listener to `TermuxRunner.stream()`, so its progress map stayed empty and the Boot UI could only show a generic “downloading” note.

### Changes

1. `CorePorts.fetch()` now initializes the port's progress record and consumes the Termux stream's `PROGRESS` lines into the existing `PROGRESS` map. It removes the record on completion or stream failure.
2. `core-page.js` now reads `ports.progress` on Boot redraws, shows the file name and received/total size with a progress bar, disables duplicate download actions while a download is active, and polls while the Boot panel is visible.
3. If the owner leaves Boot and returns while the download is still running, the page resumes polling from the existing progress record.
4. `mock-core.js` and `uefitest.js` include a fixture and assertion for the progress display.

## Other reviewed paths

- Termux installation is intentionally asynchronous: `TermuxInstall.start()` starts its own worker, while `termux.install.state` exposes the current steps and result. It is not a missing synchronous bridge call.
- Core composition records wiring failures in `CoreApp.WIRE_ERRORS`; `core.info` returns them and the About view renders the returned object. This gives a diagnostic path for composition failures.
- Core's Boot page uses `ports.start` to submit a WorkService wake job, and polls the resulting job id. Stop, pinned fetch, model management, and Fit use their respective CorePorts routes.
- Wireless pairing is implemented through the Android notification RemoteInput flow, avoiding the Settings focus-loss issue; the activity page exposes pair, USB connect, and reconnect routes.

## Validation boundary

Source inspection confirms the method names and the progress data path. The new page test was added but could not be executed in this session. No Android compile, APK install, phone runtime test, or full station test run is claimed. The user will compile through Termux; the next device check should verify that the pinned model download advances visibly, completes with its checksum verification, and re-enables the button afterward.


## Confirmed responsiveness defect repaired: upkeep isolated from the page bridge

A review of `CoreActivity` and `Maintenance.keepSearch()` found that both startup and resume submitted upkeep to the same single-thread executor used by `MeridianCore.start()`. `keepSearch()` can wait up to `SEARCH_WAIT_MS = 240_000` while Termux starts the search services. During that wait, page operations queued behind it—including model-port actions and other long bridge requests—could remain pending for as long as four minutes. This was a real queue-coupling issue, not just a theoretical style concern.

### Change

- Added a dedicated single-thread `maintenance` executor for `Maintenance.keepSearch()` at both startup and resume.
- Kept the `work` executor exclusively for page bridge jobs, preserving their serial execution.
- Both executors are shut down in `onDestroy()`.

### Validation boundary

Static source review confirms both upkeep submissions use the maintenance executor and the bridge still uses the page-work executor. Android compilation and on-device concurrency timing remain unverified; the next Termux build/device check should open Core while search is down, trigger a long bridge action, and confirm the action starts without waiting for the search startup window.


## Confirmed lifecycle defect repaired: shared phone-reader idle callback

The shared `PhoneReader` can be started by Core's Wake path without an idle callback. If an app later acquired a phone-reading lease, the existing handler thread kept the callback captured by the first invocation (possibly `null`). When the final lease expired, the reader stopped without notifying WorkService that it could finish its foreground state. The callback was also captured before later lease renewals, so it could belong to an older service instance.

### Change

- Added a small pure-Java `IdleCallback` holder. A later non-null service callback replaces the earlier one; a null Wake callback cannot erase it; taking the callback consumes it exactly once.
- Every phone lease updates the shared callback when it has one.
- The reader now checks lease state and stops under the same class lock used by lease changes. This closes a race where a new lease could arrive between the idle check and stop, then be cleared by the old reader.
- The latest callback is invoked after the reader stops, outside the lock.

### Validation boundary

Added JVM tests for callback replacement, null non-erasure, and one-shot consumption. These tests are plain Java and can run without Android APIs. The Android HandlerThread lifecycle still requires device validation; no Android build/runtime test is claimed.
