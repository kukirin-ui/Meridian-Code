# Ownership — one owner per capability (MASTER.md, workstream B)

Each row names the station that decides, how others reach it, and where a copy must not exist. "Reach" is the public contract.
- **Java callers** go through the station's classes and its `"after"` (Gradle refuses an undeclared Java dependency).
- **Pages** go through Core's provider: `MeridianData.call("engine.…" | "fixer.…")`, `MeridianJobs`, and the family's `mind.*`, `lib.*`, `lang.*`, `auralis.*` and `peer.*` routes.
- **Page-to-page calls** are checked by `tools/jsdeps.py`. A new undeclared one fails `tools/check.py`; the existing ones are listed in `docs/JS_COUPLING.md`, which may only shrink.

## Layers

From the bottom up. A station may depend on its own layer or a lower one (`tools/jsdeps.py` LAYER):

| layer | areas | holds |
|---|---|---|
| 0 | `kernel` | shared primitives: trust, proof, bandit, text, JSON, health state, database interface |
| 1 | `library`, `fixer`, `lang`, `bus` | knowledge, diagnosis, translation, the family's messaging and port registry |
| 2 | `engine`, `hardware`, `phone`, `ports`, `care`, `core`, `voice`, `fetch`, `cloud`, `peer`, `update`, `lab` | model runtime, device access, upkeep, Core's services |
| 3 | `agent` | the chat turn's orchestration |
| 4 | `front` | the apps' pages and Android shells |

Core (`front/core` `CoreApp`) is the one composition root: the only class that knows every Core part and joins them. No part calls across parts by itself (`docs/BASELINE.md`, `front/core/CONTEXT.md`).

## Capabilities

| capability | owner | reach (contract) | must not be copied in | side effects | tests |
|---|---|---|---|---|---|
| Port and model topology | `bus/ports` (`ports.json`) + `ports/<PORT>/conf/port.json` | generated `Ports`/`Table` (Java), `TOPOLOGY.models` in `meridian-bus.js` | any typed port number (`genports --check`) | none | `genports --check`, `PortRules`, `RegistryTest` |
| Which server answers a job; fallback along a chain | `engine/router` `Router` + `Breaker`, run by `core/work` `WorkService` | WorkService `http` with `job` | page code (C1 in `docs/DUPLICATES.md`: Chat's 8080→helper retry is still a second policy) | network to loopback | `ResidencyTest`, router tests |
| Memory and fit estimate | `engine/fit` `Memory`/`Fit` | `engine.memory`, `engine.fit` (Ask) | `moe.js` (resolved, C3) | none | `MemoryTest`, `FitTest`, `MoeFitContractTest` |
| Speed prediction | `engine/speed-predictor` `Speed` | `engine.speed` | — | none | speed tests |
| Starting and stopping a model server | `engine/start-port` script, woken by Core (`core/work` wake → `engine/residency-manager` `Wake`) | `MeridianEngine.start` → Core `wake` | page code (C6: one transport left without Core) | starts processes | `ResidencyTest` |
| Per-port presets | `engine/port-preset` `Preset` + `ports/<PORT>/conf/preset.env` | `MeridianPreset` (page), `Preset` (Java) | — | writes `~/.meridian/ports/<PORT>/preset.env` | port-preset tests |
| Starting points by SoC and by model | `engine/proven-settings` (`soc-presets.js`, `conf/baselines.json`) | `SOC_PRESETS`, `Tune` | `tweaks-pro.js` BUILTIN (C4, open) | none | `ProvenTest` |
| Measuring speed | `engine/bench-runner` (`Bench`, `bench.sh`, `autotune.js`, `model-lab.js`) | — | C5: two methods (llama-bench and server timings), one result schema still to come | runs llama-bench | bench tests |
| Termux job execution | `phone/termux-jobs` (`MeridianJobs`, `termuxRun`, `jobStart`), executed by `core/work` `WorkService` | `MeridianJobs.run(kind, …)` | `front/chat/web/port-windows.js` still builds its own shell scripts (`shellScript`, `pollScript`); runs them through termux-jobs | runs shell commands | termux-jobs tests |
| Is a command read-only | `fixer/checks` `ReadOnlyGuard` | Java; pages: `fixer.readonly` | `front/parallel/web/meridian-diag.js` (resolved: it asks Core, 49 lines of its own guard deleted) | none | `ReadOnlyGuardTest`: 25 first-round refusals, 48 second-round adversarial cases, 31 reads that must stay allowed |
| Error fingerprint | `fixer/fingerprint` `Fingerprint` | Java | — | none | `FingerprintTest` |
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
| Termux job execution out of Engine | **Done before this work:** `phone/termux-jobs` owns `termuxRun`, `jobReading`, `termuxFree`. **Open:** `front/chat/web/port-windows.js` builds the shell console's scripts itself (`shellScript`, `pollScript`, `take`). They run through termux-jobs, but the script builder is device-layer code in a page. |
| RAM release and phone focus out of Engine | **Done before this work:** `hardware/memory-guard` owns `meshFreeRam` and `releaseRam`. **Open:** the focus action is `focusRun` in `front/chat/web/phone-page.js`, a page; it belongs in `hardware/task-killer` (planned). |
| Backend environment and GPU drivers | **Open:** `envScript` is in `engine/build-manager/web/tweaks-pro.js`, and `useDriver` in `engine/port-preset/web/ports-page.js`. There is no device-layer driver station yet. |
| Adapter training outcomes | **Done before this work:** `library/learn-export` owns `trainAll` … `trainExport`. |
| Tweaks pages and windows in UI | **Partly:** `phone-page.js` and `port-windows.js` are in `front/chat`. **Open:** `tweaks-llama.js` and `tweaks-pro.js` are still page code inside `engine/build-manager`. |
| Engine's `engine.*` dispatcher | **Known:** `engine/router` `Ask` also forwards `engine.learn`, `engine.pulse` and `engine.pack`, which are library and care rules. It forwards only (each answer comes from its owner), but the dispatcher would belong in Core's composition. |

## Hidden coupling found by this work

`tools/jsdeps.py` found 181 calls from one station's page code to another's that were not declared in `"after"`.
- **Declared:** 60 that were safe to declare, in the right direction, without a loop and to a built station.
- **Left, and listed in `docs/JS_COUPLING.md`:** 121.
  - **73 upward:** mostly page modules calling Chat's own `paint`, `saveX` and `curChat`, or the shell's `toast` and `esc`, from below. Each needs an interface the page hands in, not a dependency.
  - **10 loops:** stations that call each other, e.g. `agent/actions` ↔ `agent/turn` ↔ `agent/rescue`. They need one owner.
  - **38 unbuilt:** calls into a station whose state is not built. Declaring these would mark the stations above them blocked in the registry.

`tools/check.py` fails on any new one and on a stale list, so the number can only go down.
