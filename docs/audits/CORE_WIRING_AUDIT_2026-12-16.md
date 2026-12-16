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


## Confirmed responsiveness defect repaired: Setup inventory refresh

The Setup page's `Look again` action called `setup.check` through the synchronous bridge. `MeridianSetup.check()` calls `lookTermux()`, which runs a Termux inventory job with a 45-second bound. The fallback path in `drawSetup()` did the same synchronous call whenever the cached setup state was missing. Both paths could hold the page's JavaScript execution while Termux responded.

### Change

- Added `setup.check` to the long/asynchronous bridge routes.
- The Setup fallback now starts the inventory check through `MeridianCore.start` and renders a checking state until the callback returns.
- The manual `Look again` action uses the same asynchronous path, retains the returned inventory, and displays a useful error if Termux does not answer.
- The mock bridge and UEFI test cover the fallback, the manual refresh, and the long-route classification.

### Validation boundary

The exact new UEFI test was added to the branch but not run from a full current checkout. The pre-change TAR is stale and does not contain this version of the page/test. No Android compile or device test is claimed.


### Additional Setup action moved off the synchronous bridge: remove leftover

The Setup page's Remove button also called `setup.removeOld` synchronously. That route runs a Termux deletion job and then refreshes the inventory, each with a bounded wait. It now uses `start`, displays a removing state, and redraws with the result. The bridge classifies it as long-running, and the UEFI test covers the removal callback and refreshed list.


Setup inventory checks and leftover removal now use a dedicated single-thread executor, so a long Termux inventory/removal job also cannot occupy the ordinary Core page-work queue.
