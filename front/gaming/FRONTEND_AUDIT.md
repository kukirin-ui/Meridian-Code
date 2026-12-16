# Meridian Gaming — Frontend Coverage & Data Provenance Audit

**Owner:** Agent 06 — Gaming Frontend & Game Experience Engineer  
**Repository:** `kukirin-ui/Meridian-Code`  
**Reviewed ref:** `agent-06/gaming-frontend-execution`  
**Scope:** Gaming-owned web UI, helper, routes, interactions, data provenance, refresh lifecycle and frontend tests.  
**Status:** Source audit and focused fixes complete; runtime test execution remains blocked by the unavailable local checkout/runtime.

## 1. Route and panel inventory

The Gaming page is `front/gaming/web/index.html`; its application shell is supplied by `front/shell`. The top-level route map in `render()` contains:

| Route | Main content / panels | Primary data or interaction path |
|---|---|---|
| Dashboard (`home`) | CPU/GPU/memory/storage/network gauges, health state, sparkline | `phone()`, `live()`, Core-first readings; periodic dashboard refresh |
| Hardware | SoC/CPU, core clocks, GPU renderer/clock/load, thermal row, share report | Core profile + fresh Core telemetry; `paintHardware()` |
| System | Device identity, Android/API, One UI, ABI, patch, build, kernel | Phone status + device probe |
| Battery | Charge, battery percentage, temperature, voltage/current/capacity, thermal status | Phone status / Core telemetry |
| Security | Transport, interface, link rates, DNS, addresses, listeners | `MeridianPhone.networkPosture()` and `netView()` |
| Tools | Tuning, task killer, Smart Gaming, profiles, benchmark, links, Parallel, About, docs, privacy, language | Shared capability APIs and Gaming-owned UI handlers |
| Support / Settings | Shared support and preferences surfaces | Existing shell and preferences contracts |

Gaming-specific subviews include:

- **Tuning:** scan, live control values, apply/reset/reset-all, Isolate and operation status.
- **Task killer:** installed-app list, exclusions and user-selected app actions.
- **Smart Gaming:** home, per-game profile, Silicon Fingerprint and task lists.
- **Profiles:** profile list/editor, auto-add and watcher state.
- **Benchmark:** CPU single/multi, GPU, RAM and combined runs, history and verification.

Navigation is client-side through `goNav()`, `restoreNav()`, `navBack()` and `render()`. The existing top-level and nested navigation are preserved.

## 2. Data provenance

Values must be interpreted according to their source and freshness; a displayed value is not automatically a live hardware measurement.

| UI data | Source | Provenance / freshness |
|---|---|---|
| SoC, GPU identity, device capability profile | `MeridianPlatform.caps()` via `coreLive()` / `coreFacts()` | Core-owned profile; identity/capability data, not a live performance measurement |
| Memory, swap, GPU clock and other published phone readings | `MeridianTelemetry.fresh()` | Core reading only while fresh (the shared API defines a 10-second freshness window) |
| CPU load and network rates | `MeridianTelemetry` rate calculation when published | Derived from consecutive Core readings; not a direct instantaneous sensor value |
| Unpublished phone facts / standalone fallback | `MeridianPhone.probe()` and `MeridianPhone.status()` | Gaming fallback only when the corresponding Core reading is unavailable; source is marked by the page's `from` field |
| Temperature row on Hardware | `MeridianTelemetry.fresh()` | Core-only display; waiting state when no fresh reading exists |
| Battery facts | `phone()` / Core status and telemetry | Current status snapshot; unavailable fields are omitted or shown as unavailable |
| Smart Gaming CPU/GPU/battery/thermal sampler | Gaming's `G4.tele`, using Core operation `tune.tele`; local `localRead()` fallback only without Core | On-demand 2-second sampler; distinct from the shared `tlm.phone` API and therefore an integration boundary (see §6) |
| Game session FPS, 1% low, jank, energy/frame and throttle point | Core Flight Recorder session data, parsed by Gaming helper | Measured session evidence; the helper's source comment identifies SurfaceFlinger frame times and Core-recorded system/game signals. These are historical session measurements, not estimated live FPS |
| Silicon Fingerprint | Explicit user-triggered benchmark operations | Measured when the user taps Measure; watts are deliberately unavailable while charging |
| Benchmark results | Existing benchmark service and saved result/history | Results are benchmark outputs, not continuous live telemetry |
| Profile settings | Shared `hardware/profiles` `ProfilePlan`; Android API in standalone Gaming / Core helper when connected | Applied profile state; not a telemetry source |

No new FPS, frame-time, temperature or performance-score estimator was introduced.

## 3. Interaction and safety coverage

- **Tuning operations:** the page sends typed operation names and arguments through `gameOp()`; it does not construct shell scripts. The existing `tuneopstest.js` checks operation names against Core's operation catalog, verifies refusal/non-zero-exit handling, and checks that a refused first step prevents the next operation.
- **Reset paths:** Apply, Reset and Reset all use the same refusal/error handling. The page does not claim a reset succeeded when Core refuses it.
- **Isolate / app actions:** the existing Smart Gaming and task-killer flows use the shared operation/helper paths. Gaming does not implement a second device-action service.
- **Profiles:** `ProfilePlan` is the shared source of limits and settings; the existing `profileplantest.js` checks standalone and connected use of the same plan and one watcher.
- **Smart Gaming:** Play is an explicit user action; the configured app-exclusion lists are retained and session results are read from Core. The helper does not silently apply a tuning plan merely because a profile screen was opened.
- **Failure presentation:** Core absence, stale readings, unavailable phone fields and refused operations have explicit waiting/unavailable/error states in the existing UI.

## 4. Defects fixed in this workstream

### A. Shared phone telemetry lease

The Hardware/Battery temperature view now requests `MeridianTelemetry` only while the WebView is visible and the active route is Hardware or Battery. Navigation, visibility changes and `pagehide` reconcile/release the page's request. The previous 2-second polling loop used only to detect navigation was removed.

### B. Smart Gaming sampler lifecycle

The helper previously retained its telemetry subscription while navigating to non-live helper subviews and relied on a five-second cleanup timer after subscribers disappeared. It now subscribes only when the Smart Gaming home panel is present, active and visible. Its own subview navigation reconciles the subscription; leaving the helper route calls `GHelper.unbind()` before the next page is rendered.

The last `G4.tele` subscriber now stops the sampler immediately. A hidden WebView stops the sampler timer; it resumes only when the WebView becomes visible and active subscribers remain. The five-second cleanup poll was removed.

### C. Route-scoped refresh timers

The former refresh loop woke multiple timers on every visible route, even when their painter immediately returned because its panel was inactive. Refresh ownership is now route-scoped:

- Dashboard: dashboard meters and graph.
- Hardware: hardware painter only.
- Battery: battery painter only.
- Other routes: no dashboard/hardware/battery refresh timers.

Every render reconciles the timers, and backgrounding clears them. Existing saver/live intervals are preserved for the active panel.

## 5. Mobile / WebView considerations

- The page already uses a viewport-fit mobile viewport, safe-area-aware shell sizing, minimum 44px controls and responsive CSS grids.
- Gaming-owned telemetry and refresh timers are now paused when the WebView is hidden and when their relevant panel is inactive.
- No new blur, animation loop, sensor subscription or continuous visual effect was added.
- The shared theme/shell, telemetry providers, hardware services and device-action implementations were not rewritten.

## 6. Integration Debt Register — Agent 11

### ID: GAMING-INT-001 — Gaming station status metadata disagreement

**Evidence:**
- `front/gaming/CONTEXT.md` declares `state: planned`.
- `front/gaming/station.json` declares `"state": "built"`.
- `docs/INVENTORY.md` also lists `front/gaming` as `app | built | page tests`.
- The source contains the Gaming page, helper, Android profile watcher, asset manifest and three Gaming test files.

**Request to Agent 11:** reconcile the stale Gaming context status with the station/inventory/source evidence. Agent 06 intentionally did not silently rewrite the cross-agent status record.

### ID: GAMING-INT-002 — Two Core-backed telemetry contracts overlap

**Evidence:**
- The shared phone telemetry contract is `MeridianTelemetry` over `tlm.phone` (`bus/ports/web/core-telemetry.js`).
- Gaming's advanced/Smart Gaming sampler is `G4.tele`, which calls Core's `tune.tele` operation and exposes per-core/session-oriented data; it also has a standalone `localRead()` fallback.
- Both expose overlapping device facts (CPU, GPU, battery and thermal readings), although their payloads and consumers differ.

**Request to Agent 11 / Core owner:** decide and document whether `tune.tele` remains a specialized operation for Gaming's per-core/foreground sampler or whether its overlapping fields should be consumed through the canonical `tlm.phone` contract. Do not remove the specialized path until the required fields and standalone behavior have an agreed replacement.

## 7. Tests and validation

### Executed in the available runtime

- JavaScript syntax compilation with the available V8 runtime: all **33 inline script blocks** in `front/gaming/web/index.html` passed.
- JavaScript syntax compilation: `gaming-helper.js`, `corefirsttest.js`, `profileplantest.js` and `tuneopstest.js` passed.
- Static regression assertions against the fetched branch contents: active-route telemetry scope, pagehide release, helper home-only subscription, immediate unsubscribe, background pause/resume, route-scoped refresh timers and removal of the five-second cleanup poll all matched.
- Updated `corefirsttest.js` with regression assertions for the telemetry lifecycle and route-scoped timers.

### Not executed

- `node tools/check/test_stations.js front/gaming`: not run because this execution environment has no local Git checkout or Node filesystem view of the repository. The supplied `Gazda` archive was not present in the mounted runtime; only the Agent 06 specification file was mounted.
- Android/Gradle build and device validation: not run; this workstream does not have a local Android checkout/device runtime.
- Hosted CI: intentionally not triggered, per the repository task specification (no CI minutes).

The V8 syntax and static checks above are not substitutes for the Node station test suite or Android/device validation.

## 8. Files changed

- `front/gaming/web/index.html` — shared telemetry lease, route-scoped refresh timers, helper-route release.
- `front/gaming/web/gaming-helper.js` — active-home-only telemetry subscription and explicit unbind lifecycle.
- `front/gaming/test/corefirsttest.js` — regression assertions for telemetry and refresh lifecycle.
- `front/gaming/FRONTEND_AUDIT.md` — this coverage, provenance and integration-debt report.

## 9. Remaining risks

- The exact behavior of Core operations and device-side WebView lifecycle still requires the repository's Node station tests and on-device validation.
- The overlapping `tlm.phone` / `tune.tele` contract should be reviewed by Agent 11/Core owner.
- The Gaming context metadata disagreement should be reconciled by Agent 11.
