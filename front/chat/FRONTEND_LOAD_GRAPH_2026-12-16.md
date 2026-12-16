# Chat frontend load graph — 2026-12-16

## Entry route and manifest

- Page entry: `front/chat/web/index.html`.
- The page's inline include loader consumes `front/chat/web/assets.json`; the ordered Chat station scripts are declared by `front/chat/web/chat.load.json`.
- `chat.load.json` has 38 ordered script entries and ends with `front/chat/web/chat-main.js`.
- `assets.json` declares 527 `www` resources, 15 inline `include` resources, and 2 lazy aliases. The `www` values and `include` values are repository paths; `lazy` keys/values are asset basenames resolved by the build pipeline, not repository paths.
- `front/chat/station.json` lists station dependencies in `after` (18 stations) and `web_after` (18 web stations). These are the station-level dependency routes; they are not an alternative to the explicit 38-script order.

## Ordered script graph

Owner is the station path prefix (the first two path components). Direct capability and event references below are extracted from literal `MeridianPage.provide`, `MeridianPage.need`, `chatOn`, and `chatFire` calls. An empty cell means no such literal declaration was found in that file; it does not mean the file has no ordinary JavaScript dependencies.

| # | Owner station | Script loaded | Provides | Needs / events |
|---:|---|---|---|---|
| 01 | `agent/actions` | `agent/actions/web/chat-agent-actions.js` | — | — |
| 02 | `agent/rescue` | `agent/rescue/web/chat-agent-rescue.js` | `rescue.teacherItems` | — |
| 03 | `agent/turn` | `agent/turn/web/chat-agent-turn.js` | — | `steps.sheet`, `shell.roster`, `chat.portwin`, `chat.phonepage` |
| 04 | `bus/link` | `bus/link/web/chat-bus-link.js` | — | event: `engine` |
| 05 | `cloud/platforms` | `cloud/platforms/web/chat-cloud-platforms.js` | — | event: `cfg` |
| 06 | `engine/adapter-manager` | `engine/adapter-manager/web/chat-engine-adapter-manager.js` | — | — |
| 07 | `engine/bench-runner` | `engine/bench-runner/web/chat-engine-bench-runner.js` | `bench.specVerdict` | `chat.live` |
| 08 | `engine/build-manager` | `engine/build-manager/web/chat-engine-build-manager.js` | — | — |
| 09 | `engine/fit` | `engine/fit/web/chat-engine-fit.js` | `fit.store` | `speed.predictor` |
| 10 | `engine/gguf-reader` | `engine/gguf-reader/web/chat-engine-gguf-reader.js` | — | — |
| 11 | `engine/model-catalog` | `engine/model-catalog/web/chat-engine-model-catalog.js` | — | `adapters`; event: `model-file` |
| 12 | `engine/model-store` | `engine/model-store/web/chat-engine-model-store.js` | `store.hfBody`, `store.wireHf` | `shell.links`, `bench.modellab`; event: `model-file` |
| 13 | `engine/port-preset` | `engine/port-preset/web/chat-engine-port-preset.js` | — | — |
| 14 | `engine/residency-manager` | `engine/residency-manager/web/chat-engine-residency-manager.js` | `residency.alone`, `residency.syncSoon` | `chat.portwin`; events: `engine`, `ports` |
| 15 | `engine/router` | `engine/router/web/chat-engine-router.js` | — | `catalog.moe`; events: `ports`, `engine` |
| 16 | `engine/start-port` | `engine/start-port/web/chat-engine-start-port.js` | — | `chat.portwin`, `chat.phonefocus`, `catalog.moe`; event: `engine` |
| 17 | `engine/stop-port` | `engine/stop-port/web/chat-engine-stop-port.js` | — | — |
| 18 | `fetch/fetch-page` | `fetch/fetch-page/web/chat-fetch-fetch-page.js` | — | — |
| 19 | `fixer/flow` | `fixer/flow/web/chat-fixer-flow.js` | — | `shell.roster` |
| 20 | `front/chat` | `front/chat/web/chat-front-chat.js` | `app.applyChrome` | `chat.portwin` |
| 21 | `front/shell` | `front/shell/web/chat-front-shell.js` | — | — |
| 22 | `hardware/cpu-clusters` | `hardware/cpu-clusters/web/chat-hardware-cpu-clusters.js` | — | — |
| 23 | `hardware/memory-guard` | `hardware/memory-guard/web/chat-hardware-memory-guard.js` | — | — |
| 24 | `hardware/system` | `hardware/system/web/chat-hardware-system.js` | — | — |
| 25 | `kernel/text` | `kernel/text/web/chat-kernel-text.js` | — | — |
| 26 | `lang/translate` | `lang/translate/web/chat-lang-translate.js` | — | — |
| 27 | `library/card` | `library/card/web/chat-library-card.js` | — | — |
| 28 | `library/learn-export` | `library/learn-export/web/chat-library-learn-export.js` | `learn.trainAll` | `adapters` |
| 29 | `library/learn-gate` | `library/learn-gate/web/chat-library-learn-gate.js` | — | — |
| 30 | `library/pack` | `library/pack/web/chat-library-pack.js` | — | — |
| 31 | `library/search` | `library/search/web/chat-library-search.js` | — | — |
| 32 | `phone/apps` | `phone/apps/web/chat-phone-apps.js` | — | — |
| 33 | `phone/files` | `phone/files/web/chat-phone-files.js` | — | — |
| 34 | `phone/net-switch` | `phone/net-switch/web/chat-phone-net-switch.js` | — | — |
| 35 | `phone/termux-jobs` | `phone/termux-jobs/web/chat-phone-termux-jobs.js` | — | `shell.familyui`, `chat.live`, `chat.portwin` |
| 36 | `voice/ears` | `voice/ears/web/chat-voice-ears.js` | — | — |
| 37 | `voice/speak` | `voice/speak/web/chat-voice-speak.js` | — | — |
| 38 | `front/chat` | `front/chat/web/chat-main.js` | `app.settings`, `chat.teacherItemSlots`, `chat.teacherReady` | — |

## Station-level dependency route

`front/chat/station.json` declares the following required station predecessors.

**`after`**: `agent/turn`, `bus/link`, `care/health`, `cloud/complete`, `cloud/platforms`, `core/secrets`, `engine/model-store`, `fetch/fetch-page`, `front/shell`, `front/theme`, `hardware/system`, `phone/apps`, `phone/device-actions`, `phone/files`, `phone/net-switch`, `phone/termux-jobs`, `update/setup`, `voice/ears`.

**`web_after`**: `agent/actions`, `agent/rescue`, `engine/adapter-manager`, `engine/build-manager`, `engine/model-catalog`, `engine/search-index`, `engine/stop-port`, `fixer/flow`, `chat-kit`, `workspace-selector`, `hardware/memory-guard`, `hardware/task-killer`, `kernel/page`, `library/card`, `library/learn-export`, `peer/mesh`, `phone/elevation`, `voice/speak`.

## Inline and lazy assets

Inline include files: `kernel/page/meridian-page.js`, `front/shell/meridian-open.js`, `front/shell/meridian-whatsnew.js`, `bus/ports/port.js`, `phone/net-switch/meridian-net.js`, `bus/ports/meridian-bus.js`, `front/shell/meridian-watch.js`, `phone/elevation/meridian-priv.js`, `front/shell/mshell.js`, `hardware/system/mclock.js`, `front/theme/motion.js`, `care/health/meridian-report.js`, `front/theme/meridian-fx.js`, `front/theme/mfx-design.js`, and `core/secrets/meridian-secrets.js`.

Lazy aliases: `kt-qa.js` resolves to the Chat library search bundle, and `meridian-origin-move.js` resolves to its shell HTML asset. The manifest maps names rather than full paths for these aliases.

## Validation

- All 38 `chat.load.json` paths exist in the branch tree.
- All 527 `www` resource paths exist in the branch tree.
- All 15 `include` resource paths exist in the branch tree.
- The two lazy aliases were checked by basename against the branch tree; both source and target assets are present.
- No changes were made to `chat.load.json`, `assets.json`, or `station.json` by Agent 04.

## Ownership boundary

Agent 04 changes only the Chat-owned turn and UI files plus Chat-owned tests and documentation. Shared `agent`, `engine`, `bus`, `phone`, `library`, `front/shell`, and `chat-kit` implementations remain owned by their stations. Any missing or inconsistent shared API belongs in `front/chat/INTEGRATION_DEBT_2026-12-16.md` for Agent 11.