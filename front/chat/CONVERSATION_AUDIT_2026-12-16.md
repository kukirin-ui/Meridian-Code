# Chat frontend conversation audit — 2026-12-16

## Scope and source identity

- Repository: `kukirin-ui/Meridian-Code`.
- Audited source branch: `integration-audited`.
- Audited source commit: `feb7bea2533b650aee93b47cc39ed1eddb88c257`.
- Working branch: `engineering/chat-frontend-2026-12-16`.
- Agent 04 owns the Chat conversation frontend and its turn orchestration. Shared `front/chat-kit`, `bus/ports`, `engine/router`, `phone/*`, Core Java/Kotlin, and shell services were inspected as contracts, not changed.
- Hosted CI was not used, in accordance with the project instruction.

## Frontend load graph

The page entry point is `front/chat/web/index.html`; assets are declared by `front/chat/web/assets.json` and script order is declared by `front/chat/web/chat.load.json`.

- `chat.load.json`: 38 ordered script entries; `chat-main.js` is last.
- `assets.json`: 527 `www` entries, 15 inline `include` entries, and 2 lazy aliases.
- `front/chat/FRONTEND_LOAD_GRAPH_2026-12-16.md` records all 38 ordered scripts, station owners, literal page capabilities/events, station-level `after` / `web_after` dependencies, and include/lazy assets.
- The current Git tree contains all 38 load entries, all 527 `www` paths, all 15 `include` paths, and both lazy aliases/targets (matched by basename).
- The Chat load list and asset manifest were not changed by Agent 04.

Conversation ownership path:

1. `front/chat/web/chat-main.js` initializes Chat state, installs page-level events, receives Android share/attachment and agent events, and starts page services.
2. `front/chat/web/chat-front-chat.js` owns conversation presentation, composer wiring, message rendering, chat list/actions, export, drawers/starters, and frontend event handlers.
3. `agent/turn/web/chat-agent-turn.js` owns the Chat turn: input preparation, attachment/context handling, knowledge-first paths, model requests, fallback/retry, tool continuation, persistence, and completion.
4. `agent/actions/web/chat-agent-actions.js` owns action/command interpretation and guarded execution helpers consumed by the turn.
5. `agent/rescue/web/chat-agent-rescue.js` supplies rescue/teacher helpers consumed by the turn.
6. Shared contracts consumed rather than reimplemented: `MeridianJobs` / Core WorkService, `MeridianPage`, `MeridianBus`, Chat's shared port-window state, Mind/Knowledge, language translation, media, phone bridge, and shell/share services.

## End-to-end conversation flow

```text
Composer #send
  -> doSend()
     -> family command / NullCloud handoff, when matched
     -> sendMessage()
        -> lock composer (busy) before first async attachment read
        -> read pending and project files from Chat storage
        -> media path, if image/drawing request
        -> persist the user message
        -> content-block / Concierge knowledge / model-free response, when applicable
        -> choose active seat or local mesh
        -> optional helper start and Core Translator
        -> gatherContext() / Intelligence Router / knowledge cards / web context
        -> startTurn()
           -> local: Core route lookup + MeridianJobs.http / WorkService
           -> non-local: MeridianPhone.agentStart() bridge
        -> ask() + retry/fallback + web retry + formatting
        -> guarded tool continuation / Parallel build handoff, when applicable
        -> persist assistant answer and repaint
```

Details confirmed in source:

- `doSend()` handles family roster commands and NullCloud handoff before normal conversation turns.
- `sendMessage()` snapshots `pendingAtt`, reads each Chat file body with `fget`, adds project files, separates images from text, and builds `turnPayload`.
- Pre-model completion paths include blocked-content responses, `ChatMind.answerFromKnowledge()`, and model-free card responses.
- Local mesh selection can load a model and optional helper line. The Translator may prepare English input; `gatherContext()` calls the Intelligence Router and gathers cards/web context.
- `startTurn()` uses Core's `route` job and `MeridianJobs.http` for local work when available; the native bridge path uses `MeridianPhone.agentStart()`.
- `agentTurn()` validates/normalizes the result. The turn handles bounded retries, web retry, explicit formatting, and safe tool continuation.
- `agent/actions` owns guarded command/build helpers; `buildInbox()` receives Parallel progress/results over the existing bus.
- `saveChats()` persists the conversation. The turn wrapper also publishes the recent chat transcript through the existing `MeridianData` contract.
- Stop cancels a real live job through `MeridianWork.cancel()` or `MeridianPhone.agentCancel()`. If Stop is tapped before Core returns its job id, the Core `onStart` callback sees the pending stop and cancels as soon as the id is registered; preparation stages without a job id are stopped cooperatively at await boundaries.
- A further pass found that Stop during Core answer translation (`MeridianLang.forOwner`) could still append a stale translated answer. The post-translation boundary now checks `finishStoppedTurn()` before persisting the answer.

## UI control coverage

Source wiring was inspected in `front/chat/web/chat-front-chat.js` and `front/chat/web/chat-main.js`. This is a wiring map, not a claim that every control has a browser automation test.

| Control group | Source wiring | Coverage / notes |
|---|---|---|
| Composer | `#draft`, `#send`, `#stop`, voice input | Send and Stop both use the same turn state; Stop now works before a cancellable job id exists. |
| Chat history | `[data-open]`, `[data-xren]`, `[data-xexp]`, `[data-xdel]`, `#xundo` | Open, rename, export, delete, undo handlers present. Export behavior is covered by `exporttest.js`. |
| Message actions | `[data-xcopymsg]`, `[data-xdoctor]`, `[data-xrun]`, `[data-xurl]`, `[data-xroute]`, `[data-xorig]` | Copy, diagnose, proposal/run, URL/route/original-answer actions are wired. |
| Android share and attachments | `attach-picked`, `share-text`; `onPicked()` / `onShared()` | Text is staged, not auto-sent; file/image/zip handling is present. `sharetest.js` covers share/reader/limits. |
| Model seats | `[data-seat]`, `[data-stay]`, `[data-smode]`, `[data-sprov]`, `[data-smodel]`, `#seat-add` | Seat selection, stay, mode, provider, model and add controls are wired. |
| Navigation and drawers | `[data-xnav]`, `[data-xgo]`, `[data-xshelf]`, `[data-xfold]`, `[data-xnews]` | Main nav, app drawer, shelves, fold state and Morning Radar actions are wired; `shelvestest.js` covers drawers. |
| Model/phone tools | `[data-xmtune]`, `[data-xmload]`, `[data-xmbench]`, `[data-xmsweep]`, `[data-xmxfer]`, and related selectors | Model tuning, loading, benchmarking, cleanup and transfer controls are wired in the Chat UI. |
| Voice and agent stream | `meridianMesh.onSpeech`; `agent-status`, `agent-token`, `agent-done` | Draft updates from speech; live status/tokens/results flow through the page event handler. |
| Empty state and accessibility | capability-gated starters; shared button labels/touch areas | `starterstest.js` and `a11ytest.js` cover these selected behaviors. |

## Implemented repairs

### 1. Rejected async turn stages no longer strand Chat

Before the repair, `sendMessage()` had a media-stamping `finally` but no outer failure path. Rejected awaited stages could bypass normal completion and leave `busy`, live state, timer, or the phone heat guard active.

Implemented in `agent/turn/web/chat-agent-turn.js`:

- Added `recoverTurnFailure(error, room, attachments, userSaved)`.
- When the user message was already saved, the recovery path adds a bounded generic failure response, without exposing raw provider/bridge exception text. It avoids duplicating a final assistant answer, but does not mistake an intermediate `tool` message for a completed answer.
- When failure occurs before the user message is saved, the unsent draft stays in the composer and pending attachments are restored for retry; no misleading transcript turn is created.
- Recovery stops the phone heat guard, clears the timer and transient route/mesh/tool state, releases `busy`, clears live/web/payload state, and repaints.
- The existing media-stamping `finally` remains intact for a saved turn. If the turn stops/fails before its user message is saved, pending media is discarded instead of being stamped onto the previous assistant answer.
- Added `front/chat/test/turnfailuretest.js` with 12 assertions for catch wiring, cleanup, visible failure, duplicate protection, tool-output handling, and pre-send draft/attachment recovery.

### 2. Stop and duplicate-send behavior during preparation

Inspection found that `busy` was previously set only after attachment reads and media preparation. A second tap could start another `sendMessage()` while the first was awaiting `fget()`. The Stop button also did nothing when `live` was null or had no job id.

Implemented:

- `busy` is now set and the page repainted immediately after input validation and attachment snapshot, before the first asynchronous file read. This blocks duplicate sends while preparation is running.
- `sendMessage()` now refuses a send while `attBusy` is true. Before this guard, a quick Send tap during image/zip/text ingestion could send the message without the file that the UI was still reading. The draft stays intact and the user is told to retry after the reader finishes.
- Added `front/chat/test/attachmenttest.js` with 3 assertions for this race.
- The Stop handler always sets `userStop` while busy. It cancels a real job id when present; otherwise it tells the owner that stopping will happen after the current preparation step.
- Added `finishStoppedTurn()` to close a cooperative stop, restore attachments if the user message was not saved, or append `Stopped by you.` after the user message was saved.
- Preparation awaits check for Stop before advancing: attachment reads, media preparation, helper/model startup, Translator, context gathering, and optional formatting.
- Stop clears the same transient state and heat guard as the failure path. A preparation operation without an abort contract is allowed to settle; it is not falsely described as immediately cancelled.
- Added `front/chat/test/turnstoptest.js` with 11 assertions for early busy locking, Stop without a job id, cooperative stop, draft/attachment preservation and chronological retry order, saved-turn status, the Core job-id race, and Stop during answer translation.

### 3. Model-free first conversation was blocked by an obsolete guard

The send path originally returned to the Phone/model picker whenever `X.choice` was empty, making its later model-free Concierge/card branch unreachable. The old `pickSend` state and its auto-send-on-model-selection branch were consequently dead.

Implemented:
- Removed the early model-picker return so a user with no selected model can still send a message through the explicit model-free knowledge/card response.
- Removed the now-unused `pickSend` state and its UI branch.
- Added `front/chat/test/modelfreetest.js` with 5 assertions for first-chat creation, transcript roles, explicit model-free labeling, and composer cleanup. The test is committed but the full `K.app()` station test has not run in this environment.

### 4. Chat consumes the existing model-port contract

Implemented in Chat-owned files:

- `agent/turn/web/chat-agent-turn.js` now calls the classifier and formatter through `ROLES.helper.port` and `ROLES.judge.port`, rather than passing duplicate `8081` / `8082` literals.
- Local model URL fallbacks in the turn engine and `front/chat/web/chat-main.js` now use the shared `MAIN_PORT` constant.
- Added `front/chat/test/portcontracttest.js` with 7 assertions.
- The shared `MAIN_PORT = 8080` constant and helper/judge compatibility fallback values remain in `front/chat-kit/web/chat-kit.js`. This is recorded as shared integration debt for Agent 11; Agent 04 did not edit the shared kit or port registry.

### 5. Removed redundant recurring engine-state polling

`chat-main.js` previously woke every four seconds to call `brainSync()`, even though `brainSync()` publishes only when the snapshot changes and the engine already emits `chatFire("engine")` notifications. The recurring timer was removed; the one-time startup snapshot and `chatOn("engine", brainSync)` subscription remain.

- Added `front/chat/test/brainactivitytest.js` with 4 assertions for event-driven publication and absence of the recurring poll.

### 6. Chat conversation control wiring audit

- Extracted all `data-*` attributes emitted by `front/chat/web/chat-front-chat.js` and compared them with its event-binding selectors.
- All 30 emitted `data-*` control names have matching event bindings; no unmatched data control was found.
- Added `front/chat/test/controlwiringtest.js` with 4 assertions to guard this coverage, including explicit Send and Stop binding checks.

### 7. Message rendering and HTML safety

- Added `front/chat/test/renderingtest.js` with 4 `K.app("chat")` assertions for user-message escaping, assistant Markdown formatting with raw HTML escaped, transcript ordering, and Stop visibility before a live job ID exists.
- The full browser-like `K.app()` test has not run because the local station test workspace is unavailable.

## Regression tests

Existing Chat tests inspected:

- `front/chat/test/livetest.js` — live jobs, polling, model/port state.
- `front/chat/test/sharetest.js` — Android share and attachment contract.
- `front/chat/test/exporttest.js` — Markdown export.
- `front/chat/test/starterstest.js` — capability-gated starters.
- `front/chat/test/shelvestest.js` — drawers and Morning Radar.
- `front/chat/test/speedtest.js` — speed and online/offline labels.
- `front/chat/test/a11ytest.js` — touch targets and accessibility.

New Chat tests committed (52 assertions in total):

- `front/chat/test/turnfailuretest.js` — 14 assertions.
- `front/chat/test/turnstoptest.js` — 11 assertions.
- `front/chat/test/portcontracttest.js` — 7 assertions.
- `front/chat/test/brainactivitytest.js` — 4 assertions.
- `front/chat/test/controlwiringtest.js` — 4 assertions.
- `front/chat/test/modelfreetest.js` — 5 assertions.
- `front/chat/test/renderingtest.js` — 4 assertions.
- `front/chat/test/attachmenttest.js` — 3 assertions.

## Validation actually performed

- Parsed the changed JavaScript source files and all eight new test files with an isolated V8 syntax check (11 files checked in the latest pass).
- Executed isolated state-transition harnesses against the actual `recoverTurnFailure()` and `finishStoppedTurn()` function bodies. The checks passed for busy/live/payload reset, timer cancellation, heat-guard stop, transient route/mesh reset, safe failure text, attachment restoration, draft preservation, and explicit stopped response.
- Executed the actual `stampMedia()` function with the finalizer guard: all 3 checks passed. An unsent turn's media is discarded without touching the previous answer, while a saved turn's media is still attached to its own assistant answer.
- Executed the actual `sendMessage()` early-busy-return path with an active turn's pending media: all 4 checks passed. A duplicate Send call leaves the active turn's media, `busy`, live job, and payload untouched.
- Evaluated the port-contract source checks: all 7 conditions passed, including no numeric port references in the Chat turn owner.
- Evaluated the event-driven activity checks: all 4 conditions passed.
- Evaluated the conversation-control wiring scan: 30 emitted `data-*` controls, zero missing event bindings; Send and Stop handlers are present.
- Executed the actual `sendMessage()` model-free branch in an isolated V8 harness: all 7 checks passed (chat creation, user/assistant transcript, model-free label, no model response claim, draft clear, `busy` release, and payload cleanup).
- Executed the actual `sendMessage()` attachment-read guard in an isolated V8 harness: all 5 checks passed (no partial chat created, draft preserved, `busy` unchanged, wait message shown, and reader state untouched). The committed `K.app()` regression test remains unexecuted because the local station test workspace is unavailable.
- Executed the actual `renderRoom()` and shared `md()` functions in an isolated V8 rendering harness with controlled page stubs: all 4 checks passed for user HTML escaping, assistant Markdown with raw HTML escaped, message order, and Stop visibility while busy with no live job ID. The committed full `K.app()` rendering test remains unexecuted.
- Queried the current Git tree: all 38 `chat.load.json` entries, 527 `www` paths, 15 `include` paths, and both lazy alias pairs exist.
- The full `node tools/check/test_stations.js front/chat` command has not been executed. The `Gazda/Meridian-Code.tar` Library item is visible, but `files.materialize` returned: `This Project file does not have an authorized raw-byte materialization path.` The Linux container also cannot resolve `github.com` (`git ls-remote` failed with `Could not resolve host: github.com`). Individual GitHub text files are available for inspection/commit, but the complete local test workspace cannot be assembled in this session.
- The working branch was synchronized with the latest `integration-audited` head via merge commit `641f4ed2159d127326be85739590be03bd65c94d`. The target had 18 changed paths since the original fork; none overlapped the 14 Agent 04 paths, and the feature branch is now 0 commits behind the target.
- No Gradle build was run and no hosted CI was triggered.

## Integration debt for Agent 11

See `front/chat/INTEGRATION_DEBT_2026-12-16.md` for the detailed handoff.

Key item: the shared `front/chat-kit/web/chat-kit.js` still owns the numeric `MAIN_PORT = 8080`. Its `rolePort("judge", 8082)` lookup does not match `ports/8082/conf/port.json`, which declares the server name `cpu`; therefore the judge lookup always uses its fallback. Helper lookup does match `ports/8081/conf/port.json` (`name: helper`). Agent 04 removed duplicate numeric references from Chat-owned turn callers and consumes `MAIN_PORT` / `ROLES.*.port`; Agent 11 should resolve the primary port and align the judge/server name in the shared contract. Exact details are in the integration-debt register.

Other already-recorded ownership items from `docs/OWNERSHIP.md` are listed in the handoff: the `engine.*` dispatcher forwards library/care routes, and the engine build-manager still contains some UI page code. Agent 04 did not modify those shared areas.

## Status

`IMPLEMENTED — LOCAL SUITE PENDING` — conversation flow audit, failure recovery, Stop handling (including answer translation), attachment-read/send race protection, media finalizer isolation, model-free first conversation, port-contract consumption, control-wiring audit, and redundant polling removal are committed. Isolated source checks passed. The full station suite and Android/Gradle build remain unverified until the repository can be mounted as a local working tree.