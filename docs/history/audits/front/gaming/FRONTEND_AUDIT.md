# Gaming frontend audit

Date: 2026-12-16  
Owner: Agent 06 — Gaming Frontend & Game Experience Engineer  
Source of truth: live kukirin-ui/Meridian-Code, working branch agent-06/gaming-frontend-execution

## Scope and route inventory

Gaming has eight primary views: Home, Hardware, System, Battery, Security, Tools, Support and Settings. Tools contains twelve destinations: Advanced tuning, Isolate, Smart Gaming, Game profiles, Benchmark, Links, Parallel, About, Documentation, Privacy, Support and Language. Links also has nested GPU API folders.

The main page is front/gaming/web/index.html; the Smart Gaming helper is front/gaming/web/gaming-helper.js. Android-facing methods remain in GamingPhone; shared shell, device readers, profile watcher, benchmark engine, network readers, task killer and overlay stay in their declared owning stations.

## UI data provenance

| UI area / value | Authoritative source | Classification and fallback |
|---|---|---|
| SoC, GPU identity, device model | Core MeridianPlatform.caps() / prm.platform | Core profile when available; otherwise Gaming PhoneRead.status/probe. |
| CPU/GPU load, clocks, RAM, swap, ZRAM, storage | Fresh Core MeridianTelemetry.fresh() / tlm.phone | Live Core telemetry while fresh. Gaming PhoneRead.probe() is fallback only when Core has no fresh reading. |
| Battery level, state, voltage, current, charge and battery temperature | Core tlm.phone.status when fresh; otherwise PhoneRead.status() | Live/cached device status. Unknown fields render as unavailable, not measured zero. |
| Thermal zones shown on Hardware | Core tlm.phone | Live Core temperature sample; the page requests telemetry only while Hardware/Battery is active. |
| Network throughput on Home | Core telemetry RX/TX when published; otherwise PhoneRead counters; link counters separately labelled | Live rate derived from counter deltas. |
| Network posture on Security | Gaming bridge to shared hardware/network NetRead service | Device snapshot; not a packet capture and not a scan of other machines. |
| Game discovery | Android launcher/game metadata through GameScan | Live package inventory; profiles are persisted locally. |
| Game profiles and active profile | GamingPhone.profilesLoad/save, prm.games, Core tlm.watch; standalone watcher when Core is absent | Persisted user configuration plus live watcher status. |
| Tuning and Isolate actions | Core typed MeridianExec.op operations | Explicit operation/argument calls, existing confirmation and refusal handling; no page-generated shell scripts. |
| Smart Gaming sessions | Core recorder via rec.list, rec.size, rec.part; Core fingerprint and posture operations | Recorded frame times, clocks, load, temperatures and battery data are measured session samples. |
| Throttle Forecast | Smart Gaming analysis of prior recorded sessions | Derived forecast, not a live temperature or measured remaining-time guarantee. |
| CPU/RAM benchmark | Shared native hardware/bench engine via GamingPhone | On-device measured work result. A missing/aborted result is not a score. |
| GPU benchmark | WebGL shader/draw loop in Gaming WebView | Measured WebGL render FPS, not a native GPU compute score. |
| Benchmark temperature/clock trace | Core-first live() snapshot; PhoneRead fallback only if Core data is unavailable | Measured only when sensor samples exist; otherwise displayed as unavailable. |
| Benchmark verification | Per-install Android signing key via GamingPhone.benchSign/benchVerify | Confirms the install signature; not tamper-proof on a rooted device. |
| Sparkline history | In-memory samples collected while Home is visible | Derived recent history; not a persistent or predictive series. |
| Preferences, profile drafts and benchmark history | Local storage / Gaming SharedPreferences | Cached/persisted local state, not live device telemetry. |
| Links, About, Docs, Privacy and Support | Gaming-owned static content and allowlisted URLs | Static content; no demo telemetry identified. |

### Data honesty rules

- No estimated FPS, frame times, temperature samples or benchmark scores are presented as measured data.
- CPU load missing from the probe is rendered as unavailable (—), not 0%.
- Missing thermal/clock samples stay null and render as —; export charts omit missing temperature samples.
- The configured benchmark heat guard compares the hottest reported thermal zone (not a cross-zone average) and fails closed on missing, malformed, or throwing sensor reads.
- WebGL FPS is named explicitly and disclosed as WebView rendering throughput, not a native GPU compute score.
- Throttle Forecast is derived from recorded history and must remain identified as a forecast.

## Interaction and failure-state review

- Advanced tuning uses named Core operations, reads current values, confirms changes, and checks refusal/non-zero exit results before showing success.
- Isolate routes through the shared task-killer/Core operation and does not report a successful run after refusal.
- Game profile actions persist through the existing profile API and publish prm.games; Core watcher status is read from tlm.watch.
- Benchmark controls start one named test or the ordered Run All sequence; Abort cancels native work; export and signature verification are explicit actions.
- Hardware report, Markdown copy, speed test, profile permission requests and allowlisted link opening have explicit UI handlers.
- No new privileged operation, direct shell runner or duplicate device reader was introduced.

## Lifecycle and performance

- Home, Hardware and Battery own only their respective refresh timers. Tools, Security, System, Support and Settings do not keep the dashboard refresh loops alive.
- Core phone telemetry is requested only by active temperature views or while a benchmark is running. The benchmark releases its owner on completion, backgrounding and page exit.
- Smart Gaming's live subscription is tied to its visible helper panel; leaving the route releases it.
- Backgrounding pauses Gaming's live telemetry; a running benchmark is aborted rather than continuing to consume CPU in the background.
- Hold freezes both CPU and GPU sparkline histories.
- No new continuous animation, blur layer or sensor subscription was added.

## Focused changes in this workstream

- Core-first benchmark sampling through live(); no direct MeridianPhone.probe() call in the benchmark sampler.
- Benchmark telemetry ownership is explicit and bounded to the run lifecycle.
- Unknown CPU load and missing benchmark sensor samples are no longer fabricated as zero.
- Partial/aborted/empty benchmark runs are not saved as valid results.
- Configured heat guard aborts if its temperature reading cannot be verified.
- GPU benchmark UI now says WebGL FPS and discloses the measurement boundary.
- Hold freezes both graph histories.
- Gaming context metadata now agrees with the station registry (built and exact Java/web dependencies).

## Integration Debt Register — report to Agent 11

| ID | Finding | Owner / next action |
|---|---|---|
| G-INT-01 | front/gaming/CONTEXT.md previously said planned and listed dependencies that did not match front/gaming/station.json. Corrected in this branch. | Agent 06 — corrected. Agent 11 should include this in the integration snapshot. |
| G-INT-02 | hardware/bench, hardware/game-bubble, hardware/net-speed and hardware/network each have station.json state built, while their current CONTEXT.md still says planned. | Agent 11 to reconcile owner documentation; Agent 06 does not edit shared stations. |
| G-INT-03 | hardware/bench/src/android/.../GamingBench.java treats an unreadable thermal-zone scan as 0 °C in tooHot(), so its native guard can fail open. | Agent 05 / Agent 11: review and harden the shared benchmark service. Gaming UI now aborts when a configured heat guard cannot be verified, but native-service handling remains shared-layer debt. |
| G-INT-04 | Provenance is carried as coarse p.from / s.from metadata, not a per-field visible label. Some fields are Core profile values while other fields may be PhoneRead fallback values. | Agent 11 to decide whether the shared telemetry contract should expose per-field source metadata. No duplicate local provenance provider added. |

## Validation boundary

- JavaScript syntax compilation was performed against the fetched Gaming page's inline scripts and gaming-helper.js in the available runtime.
- The repository's Node station test runner, Gradle/JUnit, APK build, install and device-side telemetry/overlay checks were not run in this environment. No hosted CI is used for this workstream.
- The exact test additions are in front/gaming/test/corefirsttest.js; they require a full live repository checkout to execute with tools/check/testkit.js.
- Physical-device checks still required: Core fresh/stale transitions during benchmark, configured heat-stop behavior, app background/foreground, GPU WebGL benchmark validity, overlay lifecycle, and Android permission/confirmation flows.

Status: PASS WITH LIMITATIONS for source-level frontend changes; full repository and device validation remain outstanding.


## Integration review follow-up — 2026-12-16

The integration audit checked the actual thermal-zone payloads rather than relying only on the page's test fixtures. The Gaming benchmark's `live()` path reads the `probe` object published by Core's PhoneReader or the same PhoneRead fallback. That probe exposes thermal zones as `{name, c}`; the shared PhoneTlm representation also uses `{n, t, type}`. The first Agent 06 implementation read only `z.temp`, which discarded both existing payload forms and made a configured UI heat guard abort despite valid readings.

The sampler now accepts `temp`, `c`, or `t`, chooses the hottest valid positive sample, and still fails closed when no usable sample exists. Regression cases were added to `front/gaming/test/corefirsttest.js`.

Focused V8 harness results: PhoneRead `c` payload selected 76°C over 43°C; Core `t` payload selected 81°C over 43°C; page-local `temp` payload remained supported; missing thermal data returned null and activated a configured 75°C fail-closed guard. All four cases passed. All 14 inline page scripts, `gaming-helper.js`, and `corefirsttest.js` also passed syntax parsing.

This does not close the separate shared native benchmark issue in G-INT-03: `hardware/bench/GamingBench.tooHot()` still treats a failed thermal-zone read as 0°C. That remains with the shared hardware/bench owner / Agent 11 and is not changed by this Gaming-owned frontend patch.
