# Ownership — one owner per capability (MASTER.md, workstream B)

Each row names the station that decides, how others reach it, and where a copy must not exist. "Reach" is the public contract.
- **Java callers** go through the station's classes and its `"after"` (Gradle refuses an undeclared Java dependency).
- **Pages** go through Core's provider: `MeridianData.call("engine.…" | "fixer.…")`, `MeridianJobs`, and the family's `mind.*`, `lib.*`, `lang.*`, `auralis.*` and `peer.*` routes.
- **Page-to-page dependencies** are read from the pages themselves (`tools/check/jsgraph.js`, a scope analysis of each app's document) and declared in each station's `"web_after"` (the page graph; `"after"` stays the Java graph). `tools/check/check.py` fails on an undeclared, upward or looping one, on a stale `web_after`, on a name nothing defines and on a page whose start-up throws (`docs/JS_COUPLING.md`).

## Layers

From the bottom up. A station may depend on its own layer or a lower one (`tools/check/jsdeps.py` LAYER):

| layer | areas | holds |
|---|---|---|
| 0 | `kernel` | shared primitives: trust, proof, bandit, text, JSON, health state, database interface |
| 1 | `library`, `fixer`, `lang`, `bus` | knowledge, diagnosis, translation, the family's messaging and port registry |
| 2 | `engine`, `hardware`, `phone`, `ports`, `care`, `core`, `voice`, `fetch`, `cloud`, `peer`, `update`, `lab` | model runtime, device access, upkeep, Core's services |
| 3 | `agent` | the chat turn's orchestration |
| 4 | `front` | the apps' pages and Android shells |

Core (`front/core` `CoreApp`) is the one composition root: the only class that knows every Core part and joins them. No part calls across parts by itself (`docs/BASELINE.md`, `front/core/CONTEXT.md`).

## Capabilities

A page's lower part that needs a higher one (an engine page and Chat's port windows, the theme and an app's own screen) asks `kernel/page` (`MeridianPage.need(cap)`); the higher part hands it in (`MeridianPage.provide`). The table of names and owners is `kernel/page/web/meridian-page.js` CAPS, listed in `docs/JS_COUPLING.md`.

| capability | owner | reach (contract) | must not be copied in | side effects | tests |
|---|---|---|---|---|---|
| Port and model topology | `bus/ports` (`ports.json`) + `ports/<PORT>/conf/port.json` | generated `Ports`/`Table` (Java), `TOPOLOGY.models` in `meridian-bus.js` | any typed port number (`genports --check`) | none | `genports --check`, `PortRules`, `RegistryTest` |
| Which server answers a job; fallback along a chain | `engine/router` `Router` + `Breaker`, run by `core/work` `WorkService` | WorkService `http` with `job`; `route` (read-only: which port answers a job) | page code (C1 resolved: Chat asks `route` before each answer and again after a failed one) | network calls; a route record | `ResidencyTest`, `RouterTest` (incl. `aRouteAfterADeadSeat1IsSeat2`) |
| Memory and fit estimate | `engine/fit` `Memory`/`Fit` | `engine.memory`, `engine.fit` (Ask) | `moe.js` (resolved, C3) | none | `MemoryTest`, `FitTest`, `MoeFitContractTest` |
| Speed prediction | `engine/speed-predictor` `Speed` | `engine.speed` | — | none | speed tests |
| Starting and stopping a model server | `engine/start-port` script, woken by Core (`core/work` wake → `engine/residency-manager` `Wake`) | `MeridianEngine.start` → Core `wake` | page code (C6 resolved: without Core the page answers `NOCORE`, it starts nothing itself) | starts processes | `ResidencyTest`, `tools/check/test_pages.js` |
| Per-port presets | `engine/port-preset` `Preset` + `ports/<PORT>/conf/preset.env` | `MeridianPreset` (page), `Preset` (Java) | — | writes `~/.meridian/ports/<PORT>/preset.env` | port-preset tests |
| Starting points by SoC and by model | `hardware/cpu-clusters` (`conf/soc-presets.json`, generated `soc-presets.js`, `SocPresets`); `engine/proven-settings` (`conf/baselines.json`, `Tune`) | `SOC_PRESETS`, `SocPresets`, `Tune` | `tweaks-pro.js` BUILTIN names the S26 set by id (C4 resolved) | none | `SocPresetsTest`, `ProvenTest` |
| Measuring speed | `engine/bench-runner` (`Bench`, `bench.sh`, `autotune.js`, `model-lab.js`); the result is a `library/mind` `BuildCard` | `MeridianBenchCard.put` (page), `BuildCard` (Java) | C5 resolved: two methods kept, one result shape (`method`), Model Lab writes and reads Core's cards | runs llama-bench; writes build cards | `BuildCardTest`, `tools/check/test_pages.js` |
| Termux job execution | `phone/termux-jobs` (`MeridianJobs`, `termuxRun`, `jobStart`), executed by `core/work` `WorkService` | `MeridianJobs.run(kind, …)` | `phone/termux-jobs` now owns the port console shell protocol (`port-console.js`); `front/chat/web/port-windows.js` only supplies window state and renders parsed results | runs shell commands | termux-jobs tests |
| Is a command read-only | `fixer/checks` `ReadOnlyGuard` | Java; pages: `fixer.readonly` | `fixer/flow/web/meridian-diag.js` (resolved: it asks Core, 49 lines of its own guard deleted) | none | `ReadOnlyGuardTest`: 25 first-round refusals, 48 second-round adversarial cases, 31 reads that must stay allowed |
| Error fingerprint | `fixer/fingerprint` `Fingerprint` | Java | — | none | `FingerprintTest` |
| Profession and competency packages | `library/career` | `MeridianCareer.validate/exportPackage/publish/context` → existing `MeridianMind.put/query` | no second career database or retrieval engine | Mind skill records | Career Library tests |
| Knowledge cards, retrieval, ranking | `library/mind` (Mind), `library/search`, `library/pack`, `library/index` | `mind.*`, `lib.*`, `engine.pack` | old `knowledge-engine.js`/`meridian-knowledge.js` exist only in `found/` | Mind database | `SameAsOldEngineTest` (parity), search tests |
| Learned cards and the learning export | `library/learned`, `library/learn-export` | `LearnedApi`, `LearnExport` | — | Mind database, export files | learned and export tests |
| Trust and the Trust Ledger | `kernel/trust`, `core/ledger` | `MindApi.recorder()` | — | ledger table | trust, ledger tests |
| Secret shapes and masking | `core/secrets` (`conf/secret-rules.json`) | generated `SecretRules.java`, `MeridianSecrets` | any second pattern list (`gensecrets --check`) | none | `SecretScanTest` |
| RAM release and memory pressure | `hardware/memory-guard` (`MemRules`, `MemoryGovernor`, `meshFreeRam`, `releaseRam`) | `MemoryGovernor`, page functions | — | stops apps, releases RAM | memory-guard tests |
| Crash records | `care/health` `Crash`/`CrashFile` | `Crash.start` in each app | — | writes Download files | `CrashFileTest` |
| Health findings and repairs | `care/health` `SelfCheck`, `care/maintenance` `Maintenance` | `health.*` page methods | — | repairs through Setup/Caretaker | health tests |
| Setup in Termux | `update/setup` (`MeridianSetup`, `meridian-setup.sh`) | `setup.*` page methods | — | installs packages, builds, downloads | `InventoryTest` |
| The page look | `front/theme` (`meridian-tw.css`, `meridian-tw.js`) | `MeridianTW` | no page keeps its own copy (`duplicates.js`) | none | `InventoryTest` (Core page) |

## Corrections MASTER.md asked for, and where each stands

| item | status |
|---|---|
| Termux job execution out of Engine | **Done before this work:** `phone/termux-jobs` owns `termuxRun`, `jobReading`, `termuxFree`. **Done in draft PR #28:** shell script generation, live polling command construction and marker parsing moved to `phone/termux-jobs/web/port-console.js`; Chat supplies the port-window inputs and applies results to its UI. |
| RAM release and phone focus out of Engine | **Done before this work:** `hardware/memory-guard` owns `meshFreeRam` and `releaseRam`. **Done:** the Focus action is owned by built `hardware/task-killer/web/meridian-stop-apps.js`; `front/chat/web/phone-page.js` contains only the UI wrapper. The helper sends the validated `apps.stop` operation to Core, which executes the fixed script in `phone/elevation`. |
| Backend environment and GPU drivers | **Partly repaired in PR #80:** `envScript` now fails closed and environment UI checks Termux exit status; per-port RADV updates validate and atomically replace newer archives. **Still open:** a dedicated device-layer driver owner and physical Vulkan validation. |
| Adapter training outcomes | **Done before this work:** `library/learn-export` owns `trainAll` … `trainExport`. |
| Tweaks pages and windows in UI | **Partly:** `phone-page.js` and `port-windows.js` are in `front/chat`. **Apply-state repaired in PR #80:** both Build Manager and llama Tweaks retain dirty state on failed Termux applies. **Still open:** move the Tweaks pages out of `engine/build-manager` into the UI owner. |
| Engine's `engine.*` dispatcher | **Repaired in PR #80:** `CoreApp.wire` owns `FamilyDataProvider` registration; `EngineApi` is a provider-independent handler and warm-up entry point; `Ask.answer` forwards to owner implementations. Router no longer depends on `bus/ports`. |

## Hidden coupling found by this work

The first count (181 calls, 121 left) came from a regex over function calls. It missed shared state (`X`, `busy`, `cfg`), writes into another station's variables and local names, so it was both too low and wrong in places. `tools/check/jsgraph.js` replaces it: acorn parses every script an app loads, eslint-scope (ESLint's analyser) finds each script's free names, and each name is resolved against the scripts of the same document.

What it found in Chat: 337 links between stations, 94 of them wrong (72 upward, 22 loops), and 3 names a page used that nothing defined. All are fixed:
- **Ownership moved, code unchanged.** 228 declarations moved to the station that uses them (`tools/jsmove.js`: statements moved byte for byte). Chat's state, its saving, the model list's views and the page tools went to the new `front/chat-kit` (layer 1). Constants and flags used by one part went into that part.
- **Handed in, not reached for.** The redraw (`paint`: the app fills it with `paintWith`), events (`chatFire`/`chatOn`: `cfg`, `engine`, `ports`, `model-file`) and slots (`chatSlot`/`chatCall`: `send`, `brief`, `rescue`) replace the calls that went up or round in a loop.
- **Moved to its owner.** `mclock.js` moved from `front/theme` to `hardware/system`, which reads the clocks. `phone/termux-jobs` sits on layer 1: it is the one way to run a command in Termux.
- **Proven the same.** `tools/check/pageload.js` loads each app's page before and after in a stand-in browser. Every global and its value after start-up is the same, except the functions changed on purpose.

Now: 0 wrong, 0 undeclared, 0 undefined names. The 142 optional hooks (a guarded `typeof X` or `window.X` use of a higher station) are listed in `docs/JS_COUPLING.md`; they degrade, never break. The host contract (`mfConfirm`, `MERIDIAN_APP` …, defined by every app's own `index.html`) is used like a browser built-in.
