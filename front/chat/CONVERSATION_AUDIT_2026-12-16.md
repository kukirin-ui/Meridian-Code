# Chat frontend conversation audit — 2026-12-16

## Scope and source identity

- Repository: `kukirin-ui/Meridian-Code`
- Audited source branch: `integration-audited`
- Audited source commit: `feb7bea2533b650aee93b47cc39ed1eddb88c257`
- Working branch created for this agent: `engineering/chat-frontend-2026-12-16`
- Ownership: `front/chat` and Chat-owned frontend files only. Shared `agent/*`, `engine/*`, `phone/*`, `front/shell`, `library/*` implementations were inspected as contracts, not modified.
- Hosted CI was not used, in accordance with the project instruction.

## Frontend load graph

The page entry point is `front/chat/web/index.html`; its scripts are assembled from `front/chat/web/assets.json` and ordered by `front/chat/web/chat.load.json`. The current load list has 38 entries and ends with `front/chat/web/chat-main.js`.

The conversation-related ownership path is:

1. `front/chat/web/chat-main.js` — initializes persisted Chat state, installs page-level events, receives Android share/attachment and agent events, and starts page services.
2. `front/chat/web/chat-front-chat.js` — owns conversation presentation, composer wiring, message rendering, chat list/actions, export, drawers/starters, and frontend event handlers.
3. `agent/turn/web/chat-agent-turn.js` — supplies the turn implementation loaded into Chat: attachment/context preparation, knowledge-first path, model request, response/fallback handling, tool continuation, persistence, and completion.
4. `agent/actions/web/chat-agent-actions.js` — supplies action/command interpretation and guarded execution helpers consumed by the turn.
5. `agent/rescue/web/chat-agent-rescue.js` — supplies online-seat rescue/teacher helpers consumed by the turn.
6. Shared contracts consumed rather than reimplemented: `MeridianJobs` / Core WorkService for local model jobs, `MeridianPage` capabilities, Chat's port-window contract, Mind/Knowledge, language translation, media, phone bridge, and shared shell/share services.

## End-to-end conversation path

- Send control: `#send` invokes `doSend()`; `doSend()` handles family commands and NullCloud handoff before delegating ordinary messages to `sendMessage()`.
- Input and attachments: `sendMessage()` snapshots pending attachments, reads Chat-owned stored bodies, adds project files, separates images from text, and builds `turnPayload`.
- Pre-model paths: content-block response, Concierge/Knowledge answer, and model-free card answer can finish without a model request.
- Model path: the selected/mesh seat is resolved, optional helper role is started, translation/context gathering is attempted, and the turn uses the existing agent/Core job interface.
- Completion: response is normalized, optional web retry/formatting/tool continuation is handled, metadata is attached, the assistant message is persisted, and the page is repainted.
- Local job ownership: Core's `MeridianJobs.http` starts/waits for the local model job; Chat tracks pending IDs so a result can be recovered after the page is closed. Chat does not own a parallel model router or memory database.

## Control and behavior coverage

| Surface | Current implementation / evidence | Audit result |
|---|---|---|
| Composer / Send | `#draft`, `#send`, `doSend()`, `sendMessage()` | Wired |
| Stop | `#stop` sets `userStop` and calls `cancelTurn(live.id)`; Core jobs cancel through Work, native agent jobs through the phone bridge | Wired; stop during phases without a live job ID is cooperative, not immediate |
| Attachments | `attach-picked`, Chat file storage, image/text split, project-file inclusion | Wired in source; Android share test covers reader and limits |
| Android Share / Ask Aurora | `share-text` handler and `ChatShare.java`; text is staged in composer, not auto-sent | Covered by `front/chat/test/sharetest.js` |
| Message rendering / persistence | Chat renderer and `saveChats()`; Core pending-result recovery | Present; full renderer/browser integration not executed in this environment |
| Export | `chatMarkdown()`, `exportChat()`, Android ShareOut | Covered by `front/chat/test/exporttest.js` |
| Model selection | Provider/model controls and local mesh selection; port selection via existing page/service contracts | Wired; no new port constants added |
| Retry / fallback | Mesh model escalation, Core route retry, online rescue | Present in turn implementation |
| Tool/action execution | Guarded Me-mode command path, proposal/run path, bounded command rounds | Present; Chat consumes shared guard/action contracts |
| Error states | Model failures become fallback/card responses; several optional paths are fail-open | Gap identified below: thrown async errors can bypass cleanup |
| Empty-state starters | Capability-gated starters; no automatic send | Covered by `front/chat/test/starterstest.js` |
| Drawers / Morning Radar | Start, Status, This morning; one remembered drawer | Covered by `front/chat/test/shelvestest.js` |
| Accessibility | Touch target and labels checks | Covered by `front/chat/test/a11ytest.js` |
| Speed / online-offline label | Uses llama-server `timings.predicted_per_second`; online label only for online seat | Covered by `front/chat/test/speedtest.js` |

## Confirmed Chat-owned defect — asynchronous turn exception cleanup

In `agent/turn/web/chat-agent-turn.js`, `sendMessage()` wraps the full turn in `try { ... } finally { stampMedia(...) }`. The normal completion path resets `busy`, `live`, `turnPayload`, the timer, and the phone guard. The `finally` block only stamps/persists media; it does not perform that cleanup and there is no outer `catch`.

Several awaited operations in the main turn path are not locally protected by a catch at the call site, including optional language translation and helper/model startup paths. If one rejects, the returned promise rejects to the event handler, the media-only `finally` runs, and the normal completion cleanup is skipped. The Chat UI can remain in its busy/live state and reject subsequent sends until the page is restarted.

Implemented in `agent/turn/web/chat-agent-turn.js`:
- Added `recoverTurnFailure(error, room)` as the single Chat-owned recovery path for rejected turn stages.
- The recovery path records a generic visible failure only when no assistant answer is already the last message; raw provider/bridge exception text is not exposed in the transcript.
- It stops the phone heat guard, clears the timer and transient turn state, releases `busy`, clears live/web state, and repaints.
- `sendMessage()` now catches rejected async stages and calls this recovery path; the existing media-stamping `finally` remains intact.
- Added `front/chat/test/turnfailuretest.js` with eight assertions covering catch wiring, busy/live/payload cleanup, timer and guard cleanup, safe user-visible error, repaint, and duplicate prevention.

The regression test has been added to the station's automatically discovered `front/chat/test/*.js` suite. The source and test files both passed JavaScript syntax parsing in an isolated V8 check. The recovery helper also passed an isolated state-transition harness covering busy/live/payload reset, timer cancellation, guard stop, visible error persistence, and repaint. The repository's full `node tools/check/test_stations.js front/chat` command has not yet been executed because the checkout and its Node test workspace are not mounted here.

## Existing tests identified

- `front/chat/test/livetest.js` — live jobs, polling, model/port state and related turn behavior.
- `front/chat/test/sharetest.js` — Android share and attachment contract.
- `front/chat/test/exporttest.js` — Markdown export.
- `front/chat/test/starterstest.js` — capability-gated starters.
- `front/chat/test/shelvestest.js` — empty-chat drawers and Morning Radar.
- `front/chat/test/speedtest.js` — truthful speed/network labels.
- `front/chat/test/a11ytest.js` — touch targets and accessibility checks.

## Validation actually performed

- Read current GitHub branch metadata and confirmed the audited commit SHA.
- Read Chat `CONTEXT.md`, `RULES.md`, `station.json`, `chat.load.json`, `assets.json`, ownership policy, branch policy, repository audit and status docs.
- Retrieved and inspected the Chat entrypoint, frontend conversation module, agent turn module, action/rescue modules, and all seven Chat-owned test files.
- Created the isolated task branch named above.
- No local source checkout, project archive bytes, Node dependency tree, or Linux test workspace is mounted in this execution environment. Therefore no local test command or source build was run. No hosted CI was triggered. The source change and regression test are committed, but their runtime result is unverified.

## Integration debt for Agent 11

- No shared implementation defect is asserted from this review. The exception-cleanup defect belongs to the Chat turn owner.
- Keep Core WorkService / MeridianJobs as the sole local-job lifecycle owner.
- Keep port discovery and model routing behind the existing Core/port contracts; do not introduce port literals in Chat.
- Preserve the current `chat.load.json` and `assets.json` ownership graph when repairing the turn path.

## Status

`IMPLEMENTED — VALIDATION PENDING` — audit completed; exception recovery is implemented and the regression test is committed. Isolated syntax and recovery-helper checks passed. The full station test command and source build remain pending because the repository is not available as a local working tree in this session.
