# Core

Meridian Core: the family's IDE page, the manifest, and the stations the manifest names.

- Kind: app · state: built · after: core/work, phone/net-switch, care/maintenance, library/mirror, library/refresh, lang/translate, voice/aurora, phone/elevation, bus/ports, core/settings, core/google, front/theme, front/shell, core/secrets, core/ledger, care/survival, core/constitution, core/reasoner, library/episodes, library/fixes, library/learned, library/mind, library/pack, engine/router, library/learn-gate, engine/speed-predictor, engine/fit, care/pulse, peer/mesh, peer/online, hardware/memory-guard, hardware/battery, library/learn-export, update/setup, fixer/checks, care/supervisor, core/fixer, engine/proven-settings · web after: care/eye, steps, kernel/clock, kernel/page, third/themes, voice/speak
- Package `com.meridian.core`, minSdk 30 (Android 11), targetSdk 35. versionCode is in conf/version.properties and must stay above 163.
- Build: `sh tools/build/build-core.sh` (that is `tools/build/build-app.sh core`). CI: `.github/workflows/core.yml`.

## Legacy components and compatibility

- `app.meridian.core.OpenPairing` — a manifest activity-alias targeting `CoreActivity`; family apps continue to open Core through `CoreLink.open`. It is not a Java activity class.
- `app.meridian.core.install.InstallStatusReceiver` — not declared in the manifest; `update/setup` registers its install-status receiver for each install session.
- `app.meridian.core.MainActivity` — the historical Compose activity; the current launcher activity is `com.meridian.core.CoreActivity`.
- `com.meridian.hub.LearnDaily` — historical daily-learning component; `library/learn-export` owns the current export flow. It is not a component of this manifest.

## Composition root and the page's methods

`com.meridian.core.CoreApp` (the Application) joins Core's parts in attachBaseContext, before any provider exists: the ledger,
survival's write gate, constitution, settings, reasoner, episodes, the library (lib.*), learned cards, peer (peer.*), the
translator (lang.*), Auralis (auralis.*) and the Mind (mind.*) on FamilyDataProvider; the nine mirror sections with the old
budgets; the provider's events (refresh and search at start, wake-on-send, the roster after a check-in); and after each
refresh the roster and the automatic repairs. onCreate starts the memory governor and the Caretaker's schedule.

`com.meridian.core.CoreActivity` answers the page's methods, each one line into the part that owns it: health.state,
health.repair, health.leave, health.mode, roster, setup.state, setup.check, termux.connect, setup.run, diagnostics.run, care.last, care.run, learn.state, learn.run,
survival, net.probe, net.hard.state/enable/disable, core.info, knowledge.state, knowledge.pack, playbooks.state, playbooks.check, aurora.state, and the typed elevation, platform, telemetry and model-port routes. `diagnostics.run` runs the bundled Termux collector and writes a bounded, filtered report to Downloads when Termux shared-storage access exists, otherwise to `~/.meridian/diagnostics`.

The long/aggregating operations are only reachable through `MeridianCore.start`; synchronous `call()` rejects them. They include health/elevation state, health repair, Caretaker and learning runs, setup checks/removal/run, Termux connection and diagnostics, network probes, model-port state/deep/fetch/stop/model/change/undo/shipped/get/files/Fit operations, platform profile builds, Mind Knowledge statistics, Mind playbook reads, Aurora local voice/model state, and the family Apps roster. Dedicated executors isolate health, elevation, setup, port, Knowledge/playbook, Aurora and roster reads; remaining long work uses Core's worker pool. All Activity-owned executors shut down in `onDestroy()`. Every bridge lane uses a bounded single-thread queue (16 pending jobs) with explicit rejection: saturation returns a retryable `Core is busy` result rather than allowing unbounded memory growth or running long work on the WebView caller thread. Duplicate lifecycle maintenance submissions are skipped safely when its lane is full. WebView teardown first invalidates the Activity reference, stops loading, detaches the view from its parent and then calls `destroy()`. Quick preference/provider snapshots and user actions that only enqueue work remain synchronous. The Network panel invokes `net.probe` through start because the shared probe may block; `CoreActivity.isLong()` also classifies it as long-running, so synchronous `call()` rejects it. `termux.connect` uses MeridianSetup.connectionCheck: a bounded `echo MERIDIAN_OK` job through the existing Core WorkService/RUN_COMMAND path; installed status alone never counts as a successful connection. `?mock=1` still runs the page without Java.

`phone/elevation`'s `libmeridian_spake2` is built by `tools/build/build-spake2.sh` from the BoringSSL pin in `tools/build/natives.json` and packed into Core's APK. `Spake2Context` loads it. Pairing does not keep a second copy of the exchange.

## Page

`web/assets.json` points at front/theme (including the shared Tweaks scheme, meridian-tw.css and meridian-tw.js), front/shell's watch and core/secrets. It does not copy those files. The page is one screen per section: Health, Apps, Setup, Upkeep, System. Core's WebView uses the shared LinkGuard for navigation and the shared Crash renderer-recovery circuit breaker; content:// access is disabled. Secrets are loaded before the watch. `core.info` includes the memory line and the battery temperature in tenths of a degree (`BatteryTemp.read`, −1000 when unknown).

The page is drawn as a UEFI setup screen (`web/core-page.js`, styles in `web/core-uefi.css`): EZ Mode and eight Advanced Mode categories: Main (Overview, Everything), Device (Platform, Monitor, Governor), Models, Health (Health, Self-Test, Eye), Knowledge, Assistants (Aurora, Claude, Online access, What it did, Found), Look (Suite theme, This screen) and Setup (Setup, Termux, Security). A page marked deep in `TABS` (About, Network, Upkeep, Board, Survival, Learning) stands only in Everything. Under the header, in both modes, stand the other apps (`web/core-apps.js`): not a category, with what Core's roster knows of each. `web/core-health.js` is the Health page, `web/core-fold.js` the one drawer every list uses. Network probes run asynchronously and expose a retry. The Network panel also exposes explicit hard-offline enable/disable: Android VPN consent is requested on first enable, the service is foreground-notified, and the displayed active state is read from the established TUN descriptor rather than the stored setting. Save & Exit is a footer action, not a category. F7 toggles EZ/Advanced and F10 opens Save & Exit from either mode. The Setup › Termux panel exposes Connect/Reconnect, a real RUN_COMMAND handshake status, and the last check time; ADB wireless debugging remains separate under Security. Save & Exit keeps failed Health-mode or theme publications pending for retry while independently saving successful look changes; Discard drops staged changes.

### Theme tab: Theme Studio

`web/core-theme-studio.js` (`CoreThemeStudio`) carries the old Core's Theme Studio (Clean-Meridian `apps/core/web/hub-theme.js`) into the frame. Tabs: Looks (Meridian's own, its scenes, the credited open-project palettes from third/themes), Colours (nine colours, or a palette from one colour through `MeridianTheme.fromSeed`), Effects, Shape, Type, Icons (the packs in front/theme's `meridian-icons.js`), Background (with a live preview through `MeridianTheme.preview`), Per app (`draft.apps[app]`), Credits, Share (the theme as text, cleaned by `MeridianTheme.clean` when pasted). The contrast line uses `MeridianTheme.readable`; each failure has a Fix button. The draft is `pend.theme` in core-page.js and is published on Save & Exit (`MeridianTheme.publish` → `data.pub` → `prm.theme`). Changing the Meridian default part by part starts from Meridian's own colours (the scene's accents on black). Core's own screen is never themed by it; only the preview card and canvas are.

## Aurora, Voice studio, tile and shortcut

Core's page loads Aurora (`voice/aurora/web/meridian-{room,door,aurora}.js`), Voice & Voice studio
(`voice/speak/web/meridian-{voice,voice-studio}.js`), and the shared Command Deck (`front/shell/web/meridian-deck.js`)
by pointer in `web/assets.json` — zero copies. Inside Core, `web/core-bridge.js` exposes a thin `MeridianData` adapter
backed directly by `window.MeridianCore` (preserving Core's narrow 4-bridge security boundary and `NativeConfirm.coreBridge`
without cross-app bus roundtrips), and `CoreActivity` grants `AUDIO_CAPTURE` only in `WebChromeClient.onPermissionRequest`.
Core › Assistants › Aurora keeps her settings plus an "Open Voice studio" button (`#vsopen`), while her conversational window
appears as in the other four apps. `core-page.js` provides `app.go` via `MeridianPage` against an explicit panel allowlist
for `cmd.core` `deck-go` navigation. The Aurora tile in Quick Settings (`AuroraTile`) and Core's "Aurora" icon shortcut
keep `AuroraOpen`'s host order (`Chat -> Parallel -> Gaming -> NullCloud -> Core`), and when Core opens via
`meridian://open/aurora` fallback it opens Aurora's conversational window inside Core. The "Health" shortcut opens Core's
Health page.


## Cross-call responsiveness

The Knowledge tab's Mind statistics, trust counts, upkeep look and fix-library summary, plus the EZ page's engineering playbooks, are database-backed reads. The page requests them through `MeridianCore.start`; `CoreActivity` runs both on its dedicated knowledge-state executor. Do not move these reads back into synchronous `MeridianCore.call` redraw paths. The UI shows a checking state while the result is being collected.

Aurora's state is also asynchronous: the local Rust learner may need to be opened when Aurora's service is not running. Core uses `aurora.state` on its own executor; page redraws must not call the state operation synchronously.

The Apps page reads the family roster asynchronously. Roster construction checks each family package, reads shared check-ins/crash records and may append ledger transitions; Core runs it on its dedicated roster-state executor. Do not call `roster` synchronously from a page redraw.

Aurora ear recovery is wired at both lifecycle points: `CoreApp.wire` registers `RefreshReceiver.onBoot((c, why) -> AuralisKeep.resume(c, false, why))` for `BOOT_COMPLETED` and `MY_PACKAGE_REPLACED` (background-safe, posting the quiet tap-to-resume notice rather than starting a microphone service from the background), and `CoreActivity.onResume` queues `Auralis.handle(getApplicationContext(), "resume", "{}", "core")` on its `auroraState` executor.

## Scoped Self-Test and Run with Aurora

- `CoreActivity`'s `selftest.start` route accepts an optional `scope` string validated by `NativeConfirm` (`core.selftest`) and `SelfTest.isValidScope`, forwarding to `SelfTestRun.start(this, size, scope)`.
- Core › Health › Self-Test (`core-page.js`) keeps `Run Quick` / `Run Full` and adds `Run with Aurora` (`data-selftest-aurora`) to launch Aurora's conversational self-test planner.
