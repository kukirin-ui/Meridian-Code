# Governor Heavy-Job Inventory

Audit date: 2026-12-20
Scope: Every heavy job across Meridian's six resource-intensive categories (model wake, Aurora, downloads, indexing, builds, upkeep) and whether it asks the single existing `Governor` (`hardware/memory-guard`, `meridian.hardware.memoryguard.Governor` / `com.meridian.core.mem.CoreGovernor`) via `ask` / `release`.

No second scheduler, lock manager, or idle rule was introduced. Every Core job acquires and releases through `CoreGovernor.acquire` / `CoreGovernor.release` (which call `Governor.ask` / `Governor.release` directly, releasing ungranted `QUEUED` leases immediately so nothing leaks in the queue). Because `hardware/memory-guard` depends on `core/work`, `core/work` reaches `CoreGovernor` through `WorkService.GATE` (model wake) and `WorkService.JOB_GATE` (heavy Termux, model-download, and search-index jobs), both wired in `front/core`'s `CoreApp.wire()`.

---

## Summary by Category

| Category | Heavy Jobs Found in Core | Asked Governor Before | Wired to Existing Governor Now |
|---|---|---|---|
| 1. Model wake | 4 entry points (`WorkService.wake`, `wakeWait`, `turbo`, `CorePorts.start`) | Yes (all via `WorkService.GATE`) | Yes (`Rank.MODEL`, unchanged) |
| 2. Aurora | 3 Core jobs (`AuralisService` mic/STT/wake, `AuralisVoice` Kokoro TTS, `AuralisModels.download`) | No (0 / 3) | Yes (3 / 3) |
| 3. Downloads | 6 Core download jobs (`AuralisModels.download`, `CorePorts.fetch`, `CorePorts.get`, `Update.download`, `TermuxInstall.go`, `MeridianSetup.tick/run`) + Termux `DOWNLOAD` scripts | No (0 / 6) | Yes (6 / 6 + Termux `DOWNLOAD` funnel) |
| 4. Indexing | 3 Core triggers (`CorePorts.reindex`, `CorePorts.searchFix`, `Refresh.run`) + Termux `INDEX` scripts | No (0 / 3) | Yes (3 / 3 + Termux `INDEX` funnel) |
| 5. Builds | 2 Core funnels (`WorkService.termux` / `termuxStream` with explicit `jobKind="build"`, `SelfTestRun.start/run`) | No (0 / 2) | Yes (2 / 2) |
| 6. Upkeep | 2 Core upkeep jobs (`Caretaker.run`, `Maintenance.repairOnce`) | No (0 / 2) | Yes (2 / 2) |

---

## Complete Heavy-Job Inventory

### 1. Model Wake (`Rank.MODEL`)

| Station | Class & Method | Asked Governor Before | Rank | Need | Pausable | Wiring & Release Path |
|---|---|---|---|---|---|---|
| `core/work` | `WorkService.wakeScript(port, eng)` (called by `wake`, `wakeWait`, `turbo`, and `CorePorts.start`) | **Yes** | `MODEL` | `ramMb = PortFit`, `bigCores = 0` | `CorePorts.sleepable(c, port)` (`Residency.idle > 0`) | Already wired via `WorkService.GATE` in `CoreApp.wire()` -> `CoreGovernor.ask` / `release`. Released by `CorePorts.stop`, `CorePorts.stopIfIdle`, and stale-`DOWN` cleanup in `WakeGate.admit`. Paused leases stop via `CoreGovernor.setPauseHandler` -> `CorePorts.stopIfIdle` -> `engine/stop-port`. |
| `core/work` | `CorePorts.start(c, port)` | **Yes** | `MODEL` | (via `WorkService.wake`) | (via `WorkService.wake`) | Dispatches `WorkService` `kind="wake"`, which goes through `WorkService.wakeScript` -> `WorkService.GATE`. |
| `core/work` | `CorePorts.searchFix(c, "start-embedding")` | **Yes** | `MODEL` | (via `CorePorts.start`) | (via `CorePorts.start`) | Delegates directly to `CorePorts.start(c, ep)` -> `WorkService.GATE`. |

---

### 2. Aurora (`Rank.AURORA` / `Rank.DOWNLOAD`)

| Station | Class & Method | Asked Governor Before | Rank | Need | Pausable | Wiring & Release Path |
|---|---|---|---|---|---|---|
| `voice/aurora` | `AuralisService.onStartCommand` (mic capture `AudioRecord`, `AuralisEars` Sherpa-ONNX STT, `AuralisWake` KWS, `RustCore.Learner`) | **No** | `AURORA` | `128 MB RAM`, `1 bigCore`, `mic()` | `false` | Wired directly to `CoreGovernor.acquire("aurora-mic", ...)` before starting capture. Stops cleanly if denied (never steals mic). Released in both `stopAll()` and `onDestroy()`. |
| `voice/aurora` | `AuralisVoice.load()` (Kokoro v1.0 fp32 `OfflineTts` ~325 MB model) | **No** | `AURORA` | `350 MB RAM`, `1 bigCore` | `true` | Wired directly to `CoreGovernor.acquire("aurora-voice", ...)` before instantiating `OfflineTts`. Released in `AuralisVoice.free()` (and on load failure). |
| `voice/aurora` | `AuralisModels.download(c, id)` (downloads `ears` 72 MB, `voice` 360 MB, `wake` 5 MB via `NcNet.downloadResumable`) | **No** | `DOWNLOAD` | `64 MB RAM`, `0 bigCores`, `net(true)` | `true` | Wired directly to `CoreGovernor.acquire("aurora-model:" + id, ...)` before starting the download thread. Released in the worker thread's `finally` block (and on thread start failure). |

*Note on `voice/ears`, `voice/speak`, `voice/wake`*: `AuralisWake` runs inside `AuralisService` (covered by the `aurora-mic` lease). `voice/ears` (`Ears.java`) and `voice/speak` (`meridian-voice.js`) are app-side WebView helpers in Chat that call Android speech APIs or bridge to Core's `Auralis` service.

---

### 3. Downloads (`Rank.DOWNLOAD`)

| Station | Class & Method | Asked Governor Before | Rank | Need | Pausable | Wiring & Release Path |
|---|---|---|---|---|---|---|
| `voice/aurora` | `AuralisModels.download(c, id)` | **No** | `DOWNLOAD` | `64 MB RAM`, `net(true)` | `true` | See Aurora section above. |
| `core/work` | `CorePorts.fetch(c, port)` (downloads pinned GGUF model to Termux `~/models`) | **No** | `DOWNLOAD` | `128 MB RAM`, `net(true)` | `true` | Wired via `WorkService.JOB_GATE` (`"model-fetch:" + port`) -> `CoreGovernor.acquire`. Released in `finally`. |
| `core/work` | `CorePorts.get(c, port, id, link)` (downloads catalog or Hugging Face GGUF model) | **No** | `DOWNLOAD` | `128 MB RAM`, `net(true)` | `true` | Wired via `WorkService.JOB_GATE` (`"model-get:" + port`) -> `CoreGovernor.acquire`. Released in `finally`. |
| `update/setup` | `Update.download(json)` (downloads Meridian APK releases from GitHub) | **No** | `DOWNLOAD` | `64 MB RAM`, `net(true)` | `true` | Wired directly to `CoreGovernor.acquire("apk-update", ...)` in the download thread. Emits `downloaded` error if held back; released in `finally`. |
| `update/setup` | `TermuxInstall.go(c)` (downloads Termux & Termux:API APKs from GitHub) | **No** | `DOWNLOAD` | `64 MB RAM`, `net(true)` | `true` | Wired directly to `CoreGovernor.acquire("termux-install", ...)`. Released in `finally`. |
| `update/setup` | `MeridianSetup.tick(c, mobile)` / `run(c)` (initial setup: Aurora models, Termux packages, engines) | **No** | `DOWNLOAD` | `64 MB RAM`, `net(mobileOk)` | `true` | Wired directly to `CoreGovernor.acquire("meridian-setup", ...)` respecting the `mobileOk` preference. Released in `finally`. |
| `core/work` | `WorkService.termux` / `termuxStream` (explicit caller `jobKind="download"`: `MeridianSetup` tools/bundle install, `chat-engine-model-store` HF download, `tweaks-pro` driver package install) | **No** | `DOWNLOAD` | `128 MB RAM`, `net(true)` | `true` | Caller passes `TermuxJobClass.EXTRA` (`"jobKind"`); script text is never guessed. Wired via `WorkService.JOB_GATE` -> `CoreGovernor.acquire`. Released in `streamJob` `finally`, `termuxEnded`, `cancel`, `onDestroy`, or start failure. |
| `care/health` | `Download.text(c, name, body)` | N/A (local file export) | — | — | — | Not a network or heavy download; writes a small diagnostic text report to Android's Downloads folder via MediaStore. |

---

### 4. Indexing (`Rank.INDEX`)

| Station | Class & Method | Asked Governor Before | Rank | Need | Pausable | Wiring & Release Path |
|---|---|---|---|---|---|---|
| `core/work` | `CorePorts.reindex(c, port)` (spawns `build_vectors.py` in Termux when embedding model changes) | **No** | `INDEX` | `256 MB RAM`, `1 bigCore` | `true` | Wired via `WorkService.JOB_GATE` (`"search-reindex:" + port`, `maxMs = 300_000L` because `TermuxRunner.fire` is fire-and-forget; `Governor.expire` auto-releases). Defers rebuild if Governor holds back. |
| `core/work` | `CorePorts.searchFix(c, "resume" \| "fresh")` (`POST /rebuild` on Termux search server) | **No** | `INDEX` | `256 MB RAM`, `1 bigCore` | `true` | Wired via `WorkService.JOB_GATE` (`"search-fix:" + fix`, `maxMs = 300_000L`). Refuses rebuild with reason if Governor holds back. |
| `library/refresh` | `Refresh.run(c, why, force)` (re-indexes Meridian manual & release cards into `library/mind` SQLite/FTS) | **No** | `INDEX` | `64 MB RAM`, `1 bigCore` | `true` | Wired directly to `CoreGovernor.acquire("library-refresh", ...)`. Returns `{ok: false, deferred: true, why}` if held back; released in `finally`. |
| `core/work` | `WorkService.termux` / `termuxStream` (explicit caller `jobKind="index"`: `Maintenance.startSearch`) | **No** | `INDEX` | `256 MB RAM`, `1 bigCore` | `true` | Caller passes `TermuxJobClass.EXTRA` (`"jobKind"`); wired via `WorkService.JOB_GATE`. Released on completion/cancel/failure. |
| `library/index` | `Index.java` | N/A (pure helper) | — | — | — | Pure BM25/FTS helper library with no background job of its own; invoked inside `library/mind` queries and `Refresh.run`. |

---

### 5. Builds & Tests (`Rank.BUILD`)

| Station | Class & Method | Asked Governor Before | Rank | Need | Pausable | Wiring & Release Path |
|---|---|---|---|---|---|---|
| `core/work` | `WorkService.termux` / `termuxStream` (explicit caller `jobKind="build"`: `engine-bench.js`, `chat-engine-bench-runner.js`, `tweaks-pro.js` llama.cpp build, `meridian-android-lab.js` host runs) | **No** | `BUILD` | `512 MB RAM`, `2 bigCores` | `false` (never stopped half-way) | Caller passes `TermuxJobClass.EXTRA` (`"jobKind"` via `bus/link` `Work.start` or Core Intent); script text is never guessed. Wired via `WorkService.JOB_GATE` -> `CoreGovernor.acquire`. Control/stop/probe scripts omit `jobKind` or pass `"light"` so stopping a port is never blocked. |
| `update/setup` | `SelfTestRun.start(c, size)` / `run(c, size)` (full/quick whole-family self-test suite) | **No** | `BUILD` | `128 MB RAM`, `1 bigCore` | `false` | Wired directly to `CoreGovernor.acquire("selftest:" + size, ...)`. Released in worker thread `finally`. |

---

### 6. Upkeep (`Rank.UPKEEP`)

| Station | Class & Method | Asked Governor Before | Rank | Need | Pausable | Wiring & Release Path |
|---|---|---|---|---|---|---|
| `care/maintenance` | `Caretaker.run(c, rest, manual)` (`JobService`: DB `rollup`, `optimize`, `merge`, `retire`, `vacuum`, `episodes`, `purge`, `cache`, `sessions`, `learn`) | **No** | `UPKEEP` | `64 MB RAM`, `1 bigCore` | `true` | Wired directly to `CoreGovernor.acquire("caretaker:" + window, ...)`. Records clean deferral in `Beats` and returns `{ok: true, deferred: true, why}` if held back; released in `finally`. |
| `care/maintenance` | `Maintenance.repairOnce(c, id, by)` (reached by `Maintenance.auto` and owner repair taps) | **No** | `UPKEEP` | `64 MB RAM`, `0 bigCores` | `true` | Wired directly to `CoreGovernor.acquire("maint-repair:" + id, ...)` after `beat:`/`err:` delegation so nested repairs never double-acquire. Uses `0 bigCores` so a repair delegating to `searchFix` (`INDEX`) or `MeridianSetup` (`DOWNLOAD`) cannot self-starve. Released in `finally`. |
| `library/learn-export` | `LearnExport.merge(c)` (background training-row merge via `WorkService.termux` with explicit `jobKind="upkeep"`) | **No** | `UPKEEP` | `64 MB RAM`, `1 bigCore` | `true` | Passes `TermuxJobClass.EXTRA` = `"upkeep"` to `WorkService.termux` -> `WorkService.JOB_GATE`. |
| `care/supervisor` | `CoreSupervisor` | N/A (watchdog) | — | — | — | Lightweight OTP restart watchdog for Core's own services; not a heavy resource job. |

---

## Process & JVM Boundaries (Jobs Outside Core's JVM)

Meridian runs five separate Android APKs plus Termux child processes. `CoreGovernor` lives in Core's JVM (`com.meridian.core`). Jobs outside Core's process have explicit boundaries:

1. **Termux child processes** (`engine/build-manager` `cmake`/`ninja`, `engine/bench-runner` `llama-bench`, `engine/search-index` `build_vectors.py`, `engine/start-port` `fetch-model.sh`, `engine/model-store` `hf-dl`):
   - **Boundary**: Separate Linux processes inside Termux, outside Android's JVM.
   - **Gating**: Every Termux dispatch through Core (`WorkService.termux`, `WorkService.termuxStream`, `CorePorts.fetch`, `CorePorts.get`, `CorePorts.reindex`, `CorePorts.searchFix`) now asks `CoreGovernor` before launching the Termux process and holds the lease until completion (or `maxMs` for fire-and-forget index rebuilds).
   - **Direct app-to-Termux path**: `phone/termux-jobs` (`TermuxBridge.runNow`) is an app-local bridge used by non-Core apps when Core is absent; those apps do not share Core's JVM, so they fall back to Core's `WorkService` whenever Core is present.
2. **`fetch/download` (`NcNet` / `NcRangeDownload`)**:
   - **Boundary**: Pure low-level HTTP/Range transport library (`after: [phone/net-switch]`).
   - **Gating**: Inside Core, `AuralisModels.download` gates all calls to `NcNet.downloadResumable` through `CoreGovernor`. Inside `front/nullcloud` (separate APK process), NullCloud runs outside Core's JVM and uses `NcNet` for foreground user-initiated web/PDF fetches; it does not have direct in-process access to `CoreGovernor`.
3. **Other non-Core app WebViews** (`front/chat`, `front/parallel`, `front/gaming`, `library/heal`):
   - **Boundary**: Separate Android APK processes.
   - **Gating**: Heavy model wakes, Termux builds, benchmarks, and model downloads requested by these apps route over `FamilyDataProvider` / `WorkService` into Core, where `WorkService.GATE` and `WorkService.JOB_GATE` enforce `CoreGovernor`.

---

## Verification

- Pure-JVM Governor tests (`:hardware:memory-guard:test`, `GovernorTest`): verifies `tryAcquire` non-leaking behavior, single-holder `AURORA` mic, `DOWNLOAD` Wi-Fi/mobile-data and low-battery holdback, `INDEX` / `UPKEEP` low-memory and thermal holdback, and non-pausable `BUILD` protection under preemption.
- Pure-JVM Termux job kind tests (`:core:work:test`, `TermuxJobClassTest`): verifies explicit `TermuxJobClass.fromExtra` mapping (`BUILD`, `DOWNLOAD`, `INDEX`, `UPKEEP`, `LIGHT`), confirms arbitrary script text/comments/filenames never hijack classification, and checks each kind's Governor resource shares.
- Station dependency & integration checks: `python3 tools/integration_audit.py` and `python3 tools/check/check.py --check` (`stations ok`).
