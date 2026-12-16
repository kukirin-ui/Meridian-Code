# Final Chat conversation audit — 2026-12-16

## Scope and source identity

- Repository: `kukirin-ui/Meridian-Code`.
- Current integration base used for this follow-up: `integration-audited` at `cf51012b6fe0bca68bc224672b914ab0590a47c9`.
- Agent 04's original work is already integrated by PR #41, merge commit `1d0f8b12150a9b347a70429a6265b82eb7be5228`.
- PR #41 changed 14 paths and was merged. The 61 commits after that merge contain Gaming and Parallel paths, with no Chat-owned paths changed in that interval.
- This follow-up changes only Chat-owned turn/frontend files and Chat tests. No changes to `front/chat-kit`, `bus/ports`, Core, `engine/router`, or Android/native services.

## End-to-end lifecycle reviewed

1. Composer Send enters `doSend()`; family commands and NullCloud handoffs are handled before a normal turn.
2. `sendMessage()` rejects duplicate sends and attachment-reader races, snapshots pending attachments, and sets `busy` before the first asynchronous file read.
3. Preparation reads attachment/project-file content, handles image/media work, and checks cooperative Stop after awaited preparation stages.
4. The user message is persisted only after preparation. Before that point, failure/Stop restores the draft and pending attachments; after that point, the transcript receives an explicit stopped or failed assistant result.
5. The turn chooses the active seat/local mesh, translates when needed, gathers Intelligence Router/Knowledge Tree/card/web context, and starts the selected execution path.
6. Generation uses Core/ModelGate for local model work or the native agent bridge for non-local seats. Core routing remains authoritative; Chat's bounded fallback/retry path remains in place.
7. Explicit formatting is optional and fail-open. The formatter output is accepted only when fenced and inline code blocks are preserved and tool/control tokens are absent.
8. The final answer is safety-filtered, normalized, persisted, rendered, and media is attached only to the assistant message belonging to the turn that created it.

## Lifecycle and failure findings

### Fixed in this follow-up

**1. Rejected Core HTTP waits could leave a turn pending forever**

- `coreAnswerOnce()` wrapped `MeridianJobs.http(...).then(...)` in a new Promise but had no rejection handler on the HTTP promise.
- If the HTTP wait rejected (including timeout/network rejection), the outer Promise was never settled. The turn's `ask()` could remain awaiting indefinitely, preventing retry and the normal recovery path.
- Added a rejection handler that cancels a registered Core job, settles once with a bounded user-safe failure result, and lets the existing retry/recovery flow continue.
- Added `front/chat/test/corehttptimeouttest.js` covering rejection after Core has supplied a job ID and rejection before a job ID exists.

**2. Native agent bridge waits had no frontend timeout**

- The native branch of `startTurn()` stored only a resolver in `pending[id]`; it relied solely on an `agent-done` event.
- If that completion event was lost, the turn could remain pending indefinitely.
- Added a 15-minute `NATIVE_AGENT_TIMEOUT_MS`; expiry removes the pending entry, cancels the native job, and resolves with a bounded timeout result.
- The `agent-done` event now clears the timer before resolving normally.
- Added `front/chat/test/nativeagenttimeouttest.js` covering timeout/cancel/cleanup and normal completion/timer cleanup.

### Existing behavior re-audited

- Stop before a live job ID is available is cooperative at preparation await boundaries.
- Stop after Core registers a job ID cancels that job; the pending-stop race is handled by the Core `onStart` callback.
- Stop during model generation, optional formatting, and answer translation is checked before a stale answer can be persisted.
- Attachment-read/send races do not send a partial turn. Pre-save Stop/failure restores original attachments before files added during preparation and preserves the draft.
- The finalizer does not stamp media from an unsent turn onto the previous assistant message.
- `recoverTurnFailure()` clears transient turn state, timers, live state, and the phone heat guard; it emits a bounded failure result when the user message was already saved.
- The model-free Concierge/card path is reachable when no model choice is selected. An explicit Local choice with no usable local model still prompts the user to add one.
- Mesh retry and connection recovery remain bounded; Stop and Heat Guard prevent additional retries. Core route discovery has its own bounded timeout and fail-open result.
- Rendering coverage checks Markdown retention, raw HTML escaping, message ordering, and Stop visibility while preparing.
- The Chat conversation UI's 30 emitted `data-*` control names all have matching event bindings; Send and Stop handlers are present.

## Shared port registry handoff — Agent 11

No shared port files were changed.

- `ports/8081/conf/port.json`: owner `chat`, name `helper`; this matches `rolePort("helper", ...)`.
- `ports/8082/conf/port.json`: owner `chat`, name `cpu`, while the shared Chat kit asks for `rolePort("judge", 8082)`. The exact-name lookup therefore misses and uses its numeric fallback.
- `front/chat-kit/web/chat-kit.js` still defines `MAIN_PORT = 8080`; Chat-owned callers consume that shared constant.
- Agent 11 / shared integration must align the declared judge/cpu role and resolve the primary port from generated topology. Do not mask this in Chat-local code.

### Additional shared-contract handoff

- `MeridianJobs.http()` is a shared Core job helper. Chat now handles its rejected Promise locally, but the shared contract should explicitly guarantee that every request settles on success, error, timeout, and cancellation. A helper that leaves its Promise pending can still strand any consuming app.
- `MeridianPhone.agentStart()/agentCancel()` and the `agent-done` event form the native bridge contract. Chat now has a bounded local wait if the terminal event is lost. Agent 09 / shared Android integration should verify that cancellation, bridge exceptions, process death, and timeout all produce a terminal event (or document that callers must apply their own timeout). No Android bridge implementation was changed here.
- These are recorded as shared-phase follow-ups, not Chat-local changes to the shared service implementations.

## Validation

### Executed in this session

- JavaScript parser checks passed for:
  - `agent/turn/web/chat-agent-turn.js`
  - `front/chat/web/chat-main.js`
  - `front/chat/test/corehttptimeouttest.js`
  - `front/chat/test/nativeagenttimeouttest.js`
- An isolated harness executed the actual `coreAnswerOnce()` source against rejected `MeridianJobs.http()` promises:
  - rejection after `onStart(jobId)`: resolved with the bounded failure, cancelled the job, and cleared `coreWaits` / `corePending`;
  - rejection before `onStart`: resolved with the bounded failure instead of hanging.
- Re-scanned `chat-front-chat.js`: 30 emitted data-control names, zero missing event bindings; Send and Stop handlers found.
- Re-read both shared port descriptors and confirmed the helper/judge name mismatch described above.
- Inspected the station runner: it discovers every `front/chat/test/*.js` test and runs each in a separate Node process.

### Not executed — environment limitation

The requested command `node tools/check/test_stations.js front/chat` was attempted, but this session has no local `Meridian-Code` checkout. Node exited immediately with:

```
Error: Cannot find module '/tools/check/test_stations.js'
```

The current repository files are available through the GitHub connector, but the complete source tree is not mounted into the local runtime. Therefore the full station suite, including the two new `K.app("chat")` regression tests, is committed but not claimed as passed. No Gradle/Android/device test was run and no hosted CI was triggered.

## Changed paths in this follow-up

- `agent/turn/web/chat-agent-turn.js`
- `front/chat/web/chat-main.js`
- `front/chat/test/corehttptimeouttest.js` (new)
- `front/chat/test/nativeagenttimeouttest.js` (new)
- `front/chat/FINAL_CONVERSATION_AUDIT_2026-12-16.md` (new)

## Status

`IMPLEMENTED — LOCAL STATION SUITE PENDING`.

The two confirmed indefinite-wait paths are repaired and regression tests are added. Shared helper/judge registry alignment is explicitly handed to Agent 11. The complete station command still needs to be run from a real local checkout before this can be marked fully validated.
