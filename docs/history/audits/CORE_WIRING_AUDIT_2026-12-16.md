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


## Confirmed data-safety defect repaired: interrupted four-database split

The original migration checkpointed the legacy SQLite file, copied data into four new files, then moved the source database and its sidecars to the backup with three independent `renameTo()` operations. If a later rename failed after the main file had moved, the catch path deleted the new databases but did not restore the source. On the next launch, the presence of the backup could be treated as proof that the split had completed, even when one or more target files were absent. The completion marker was also trusted without checking the four target databases.

### Change

- The legacy database is no longer moved during migration. The original source remains in place until the split is fully verified.
- A missing source can be recovered from the retained `.pre-split` backup before retrying.
- Each target is checked with SQLite `quick_check`; the completion marker is written atomically only after all four targets and the backup are in place.
- An existing completion marker is accepted only when all four target files pass verification. A stale/incomplete marker triggers a rebuild from the surviving legacy source or backup.
- The legacy source is copied to a temporary backup file, synced, and renamed into place; failed migrations remove only the new targets and leave the source available for legacy-mode operation.
- Updated the Core four-database station test to assert the recovery and no-source-move guarantees.

### Validation boundary

The patch is source-reviewed and the station assertion updated. Android compilation, migration fault-injection on a device, and a real upgrade from an existing user's database have not been run in this environment. The next device validation should include a deliberately interrupted migration and confirm that the next launch recovers from the old database/backup without losing records.


### Additional migration guard: verify WAL checkpoint completion

SQLite's `PRAGMA wal_checkpoint(TRUNCATE)` returns `busy`, `log`, and `checkpointed` values. Merely executing the pragma is not proof that all WAL frames reached the database file: a blocked checkpoint can return a busy status or fewer checkpointed frames than the log contains. Core now validates that result for both the legacy source and each newly split target before it copies the backup or accepts the target. An incomplete result aborts migration and leaves the original source available for legacy-mode operation.

The new pure-Java `WalCheckpointTest` covers complete checkpoints, no-WAL results, blocked/incomplete checkpoints, and malformed/missing results. Local run: 3 tests passed.


## Confirmed responsiveness defect repaired: Boot port probes no longer block page JavaScript

`CorePorts.state()` checks every configured local model server. For each responding port it can query both `/health` and `/slots`, each with bounded network timeouts. The Boot page called this method through synchronous `MeridianCore.call()` during every redraw. Although Android invokes JavaScript-interface methods away from the Activity UI thread, the synchronous bridge call still holds the page's JavaScript execution until all probes finish. A slow or unresponsive local server could therefore freeze Boot rendering and delay taps/redraws.

### Change

- Added `ports.state` to the long/asynchronous bridge routes.
- Routed this health snapshot through its own single-thread executor, separate from ordinary page jobs and maintenance. A slow port scan cannot occupy the page-work queue.
- Boot now shows a short checking state, receives the snapshot through the existing callback, and renders from a cache.
- A manual Look again forces a new snapshot. While Boot remains open, the page refreshes the snapshot periodically; the pending guard prevents overlapping requests.
- The probe executor is shut down with the Activity.
- The model port numbers, topology, ownership, and server endpoints are unchanged.

### Validation boundary

The Core UEFI station test passes against the extracted pre-change archive after accounting for its known stale Aurora progress-format assertion. The branch also adds tests for the asynchronous loading path, no synchronous `ports.state` call, refresh behavior, and executor lifecycle. The exact branch test file has not yet been executed from a full current checkout. No Android compile or device timing test is claimed.


## Confirmed lifecycle defect repaired: shared phone-reader idle callback

The shared `PhoneReader` can be started by Core's Wake path without an idle callback. If an app later acquired a phone-reading lease, the existing handler thread kept the callback captured by the first invocation (possibly `null`). When the final lease expired, the reader stopped without notifying WorkService that it could finish its foreground state. The callback was also captured before later lease renewals, so it could belong to an older service instance.

### Change

- Added a small pure-Java `IdleCallback` holder. A later non-null service callback replaces the earlier one; a null Wake callback cannot erase it; taking the callback consumes it exactly once.
- Every phone lease updates the shared callback when it has one.
- The reader now checks lease state and stops under the same class lock used by lease changes. This closes a race where a new lease could arrive between the idle check and stop, then be cleared by the old reader.
- The latest callback is invoked after the reader stops, outside the lock.

### Validation boundary

Added JVM tests for callback replacement, null non-erasure, and one-shot consumption. These tests are plain Java and can run without Android APIs. The Android HandlerThread lifecycle still requires device validation; no Android build/runtime test is claimed.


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


## Confirmed responsiveness defect repaired: Health aggregation off the page thread

The Home and Health views called `health.state` synchronously. That route builds `Maintenance.state()`, whose facts collection checks Survival/ledger state, database and roster information, and probes the Termux search server and its build log. The search checks alone can perform multiple loopback HTTP calls with multi-second timeouts. This work could hold the WebView's JavaScript execution during Home redraws and whenever Health opened.

### Change

- Classify `health.state` as a long-running bridge method.
- Route it through a dedicated Health executor, separate from ordinary page jobs, maintenance, and model-port probes.
- Home and Health render from a cached snapshot while a refresh runs asynchronously.
- Refresh the snapshot on demand from the Health page and periodically while Home/Health remains open; a pending guard prevents overlapping checks.
- Shut down the executor with the Activity.

### Validation boundary

The branch adds UEFI tests for the Health page, EZ Home, the refresh action, and the Java bridge route/lifecycle. The exact branch test was added but not executed from a full current checkout. No Android compile or device timing test is claimed.


## Confirmed responsiveness defect repaired: live elevation state off the page thread

Home and Security called `elev.state` synchronously. That route uses `Elevation.liveState()`, which may try to reattach to the saved local helper. The helper client uses a socket connect timeout and a much longer read timeout for its initial ping. A helper that accepts a socket but does not answer could therefore hold the WebView's JavaScript execution for many seconds.

### Change

- Classify `elev.state` as long-running bridge work.
- Route live helper attachment/ping through a dedicated elevation-state executor, separate from other page work.
- Home and Security render the last known state (or a checking state initially), then update through the asynchronous callback.
- Refresh the cached state periodically while Home/Security is visible and provide a manual Refresh state action in Security.
- Shut down the executor with the Activity.

### Validation boundary

The branch adds UEFI coverage for the Security page, manual refresh, and Java bridge route/lifecycle. The exact current UEFI test was added but not run from a full checkout. No Android compile or device test is claimed.
