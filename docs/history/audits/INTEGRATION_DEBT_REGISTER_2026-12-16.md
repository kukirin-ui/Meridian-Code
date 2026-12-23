# Integration Debt Register — updated 2026-12-17

**Repository:** `kukirin-ui/Meridian-Code`  
**Default branch:** `integration-audited`  
**PR state at update:** 73 total, 71 merged, 2 closed without merge, 0 open.  
**Purpose:** Track cross-owner issues and distinguish source-level remediation from device/build verification. This register does not claim that source fixes prove runtime behavior.

## Priority 0 — safety, authority and data integrity

### ID-01 — Thermal guard: resolved in source; device validation pending

- **Owner:** `hardware/bench`.
- **Original defect:** Empty/unreadable thermal-zone lists could be interpreted as a safe 0 °C reading.
- **Current implementation:** `GamingBench.tooHot()` passes only finite parsed readings to `ThermalLimit.reached()`; null/empty/all-invalid samples and invalid limits fail closed. CPU and RAM runs abort on unknown/hot state.
- **Regression coverage:** `ThermalLimitTest` covers null, empty, NaN/infinite, invalid limit, below/at/above threshold and valid negative temperatures.
- **Status:** **SOURCE RESOLVED**. Representative device thermal sensor behavior and benchmark abort still require physical-device verification.

### ID-02 — Elevation pairing lifecycle and SPAKE2 cleanup: resolved in source

- **Owner:** `phone/elevation`.
- **Original defects:** Missing multicast-lock lifecycle; discovery/executor cleanup gaps; SPAKE2 native context could leak when PairingAuthCtx construction failed.
- **Current implementation:** `AdbMdns` acquires a non-reference-counted multicast lock around discovery and releases it on stop/start failure/discovery failure. `PairingSession` stops discovery in finally, shuts down its one-shot executor, and cancellation stops discovery, closes the active pairing path and invalidates the pairing epoch. `Elevation` stops the previous session before replacing it. `PairingAuthCtx.createAlice/createBob` destroy the native context unless ownership transfers successfully.
- **Status:** **SOURCE RESOLVED**. Android NSD/multicast, cancellation races and native cleanup still need device/native build verification.

### ID-03 — Core-authorized AVF grant/revoke: source hardened; device validation pending

- **Owner:** Core privilege/elevation and `lab/vm`.
- **Changes:** PR #66 adds fail-closed Binder package identity resolution (rejects zero, blank or multiple package names rather than trusting `packagesForUid()[0]`) and rollback if either AVF grant fails. PR #69 changes revoke to attempt both permissions and emit `NOW=revoked` only if both succeed; otherwise it emits `NOW=failed` and exits non-zero.
- **Regression coverage:** `CallerIdentityTest`, `OpsTest` grant/revoke contract assertions.
- **Validation performed:** Isolated caller-identity harness; shell syntax and simulated grant/revoke success/failure paths.
- **Status:** **SOURCE RESOLVED**. Actual permission grant, partial failure, revoke marker and AVF boot/start/stop remain **NOT PROBED** on the target device.

## Priority 1 — shared runtime lifecycle and telemetry correctness

### ID-04 — Game Bubble FPS parser and worker lifecycle: source resolved

- **Owner:** `hardware/game-bubble`.
- **Current implementation:** Header-name-based `FrameCompleted` parsing; fixture support for legacy and FrameTimeline layouts; exact SurfaceFlinger layer matching with explicit clear/enable/dump/disable lifecycle; single-flight probe generation and process cancellation on hide/destroy/retarget; stale publication suppressed.
- **Regression coverage:** `FrameStatsParserTest`, `SurfaceFlingerStatsParserTest`, `ShellProcessCancellationTest`.
- **Status:** **SOURCE RESOLVED**. FPS accuracy across SurfaceView/Vulkan/UI renderers and synchronous Core Binder cancellation still require device verification.

### ID-05 — Shared speed-test cancellation: source resolved

- **Owner:** `hardware/net-speed`.
- **Current implementation:** `SpeedTestCancellation` owns the active connection, disconnects it on cancellation, checks state around phases and cleans up completed connections. `GamingSpeed.measure(token)` passes one owner through warmup, ping, download and upload; compatibility overload remains.
- **Regression coverage:** `SpeedTestCancellationTest`.
- **Status:** **SOURCE RESOLVED**. Cancellation during real device/network connect/read/upload and total elapsed-time behavior remain to be verified on device.

### ID-06 — Chat model-role registry alignment: source resolved

- **Owner:** `bus/ports` / Chat role consumer.
- **Current implementation:** The generated `MeridianBus.models()` resolves main/helper by server name and judge/formatter by router `format` seat. The Fixer/Forge `judge` workflow remains distinct from the model-server helper seat. Numeric model-port assumptions are not to be reintroduced.
- **Source evidence:** `bus/ports/CONTEXT.md`.
- **Status:** **SOURCE RESOLVED**. Validate against generated topology after local assembly; do not change authoritative registry without a topology decision.

### ID-07 — Studio / fetch cancellation: partially resolved

- **Owner:** `fetch/studio`, `fetch/fetch-page`.
- **PR #67:** Native Studio Stop disconnects the active connection synchronously rather than queueing behind blocked fetch workers, closes the check/open/register race, and preserves cancellation state through response streaming. Regression source test added.
- **Remaining:** Legacy `PageReader.read` and `WebGet.get` are synchronous bounded readers without a caller-owned cancellation handle. They must be assessed at their call sites before introducing a shared cancellable API.
- **Mind paging:** Separate C7-compatible design decision. No Knowledge Tree/Mind limits, schemas or stores were changed.
- **Status:** **PARTIAL**. Studio physical cancellation source fix is merged; fetch-page cancellation and late-callback behavior still require a separately scoped shared change and device/integration tests.

### ID-08 — Parallel shared job cancellation: source resolved with explicit unsupported-format boundary

- **Owner:** `media/stage`, `lab/lab`, shared job lifecycle.
- **Current implementation:** Media solve/Ask use shared `MeridianJobs` callbacks and cancel only their returned job id. Lab install/build/backup use foreground Termux jobs with shared Core job ownership or the existing owner/generation fallback. No Parallel-local queue or PID registry was introduced.
- **Format boundary:** `.blend` is intentionally not advertised or read; supported formats are explicit in Media Stage CONTEXT. This is a documented unsupported format, not a picker/reader mismatch.
- **Status:** **SOURCE RESOLVED**. Runtime job cancellation, reconnect and fallback behavior still need local/device verification.

## Priority 2 — shared shell/files lifecycle and validation

### ID-09 — FilesBridge and WebView lifecycle: source implementation resolved; URI-grant device validation pending

- **Owner:** `phone/files` and `front/shell`.
- **PR #68:** FilesBridge uses a bounded attachment queue, enforces 10 MiB while streaming (at most one byte beyond the limit), posts events on the main thread and exposes idempotent close. ChatShell calls `files.close()` on destroy; ChatShare submits directly to the bounded queue.
- **PR #73:** Tracks and synchronously closes the active provider InputStream on teardown, closes the open/register race, and sanitizes provider exceptions before they reach the page.
- **PR #71:** Shared `Page.call` checks Activity/WebView liveness before queueing and again on the UI thread, closes at the start of MainActivity teardown, and guards late network/link/Back callbacks.
- **Regression coverage:** `phone/files/test/files-bridge-test.js`, extended `front/chat/test/sharetest.js`, and `front/shell/test/page-lifecycle-test.js`.
- **Remaining:** Verify provider URI grant lifetime across warm intents, Activity recreation and picker/share return paths on supported Android versions.
- **Status:** **SOURCE RESOLVED**. URI-grant and WebView renderer recreation behavior remain device-validation items.

### ID-10 — Full local validation and physical-device matrix: open

- **Owner:** Agent 11 coordinates; app/station owners execute their respective checks.
- **Environment boundary:** The available `Meridian-Code.tar` is older than the current Git branch. This runtime does not have the current Git checkout, Gradle wrapper/runtime, Android SDK/NDK, adb or physical device. Hosted CI/GitHub Actions are prohibited by project policy.
- **Required local validation:** On a fresh checkout of `integration-audited`, run repository checker, every station test, Gradle/JUnit tasks and all five app builds using the pinned local toolchain. Do not treat source-contract review or tests against the stale archive as current-branch PASS.
- **Required device matrix:** Share/URI grants, pairing/mDNS, Termux, PDF export, TTS, benchmark thermal abort, Isolate confirmation, AVF permission/start/revoke, Studio Stop/OFF, speed-test cancellation and WebView destruction.
- **Status:** **OPEN** — current-branch full tests, APK builds and physical-device checks are not yet evidenced.

## Rules

1. Shared owners implement shared contracts; app agents must not create local duplicates.
2. Update owning station CONTEXT/RULES/tests and ownership documentation together.
3. Run focused station tests first, then cross-app tests and relevant Gradle tests.
4. Record exact commands and observed output. Do not convert source inspection into a runtime PASS.
5. Keep Knowledge Tree, Mind, Cards, Library and Trust Ledger unchanged unless separately authorized.
6. Do not use hosted CI or GitHub Actions; the project has no CI minutes.
