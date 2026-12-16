# Chat integration debt — Agent 04 handoff — 2026-12-16

This note is for Agent 11's shared integration pass. It records ownership boundaries and unresolved shared work; it does not claim that Agent 04 repaired shared services.

## 1. Primary model port still has a shared numeric owner

**Observed**
- `front/chat-kit/web/chat-kit.js` owns `MAIN_PORT = 8080`.
- The same shared file resolves helper and judge through `MeridianBus.models()` in `rolePort()`, but keeps numeric fallback values for helper (`8081`) and judge (`8082`).
- Chat's turn engine now calls `ROLES.helper.port` and `ROLES.judge.port` for classifier/formatter requests, and uses `MAIN_PORT` for the local model URL.
- Chat startup (`front/chat/web/chat-main.js`) also uses `MAIN_PORT`; duplicate runtime URL literals were removed from the Chat-owned turn and startup files.
- `engine/router` remains the runtime authority for the `chat` job route; Chat asks Core with `MeridianJobs.run("route", { job: "chat" })` and retries route discovery after a failed first-seat request.

**Required shared follow-up**
- Make the primary Chat seat port discoverable from the generated port topology/service contract, rather than a numeric literal in `front/chat-kit`.
- Decide whether helper/judge fallback values are permitted as a compatibility fallback or should also be removed after the topology contract is guaranteed.
- Keep the route decision in Core/engine; do not duplicate route selection in Chat.

**Owner to coordinate:** `front/chat-kit` + `bus/ports` + `engine/router`, under Agent 11 integration.

## 2. Existing ownership items relevant to the wider integration pass

These are already recorded in `docs/OWNERSHIP.md`; Agent 04 did not introduce or change them:

- `engine/router`'s `engine.*` dispatcher forwards `engine.learn`, `engine.pulse`, and `engine.pack`, although the ownership document notes those are library/care rules and says the dispatcher belongs in Core's composition.
- `front/chat/web/phone-page.js` and `front/chat/web/port-windows.js` remain Chat UI wrappers. The ownership document separately marks `tweaks-llama.js` and `tweaks-pro.js` as page code still living in `engine/build-manager`.
- Backend environment and GPU-driver actions remain in `engine/build-manager` / `engine/port-preset`; the ownership document records that there is not yet a device-layer driver station.

These are cross-project ownership decisions, not safe unilateral changes for Agent 04.

## 3. Agent 04 boundaries preserved

- No changes were made to `front/chat-kit`, `bus/ports`, `engine/router`, `phone/termux-jobs`, Core Java/Kotlin, or the shared shell.
- Core `MeridianJobs` remains the sole local model-job start/wait/cancel contract.
- Chat's `chat.load.json` order and `assets.json` entries were preserved.
- Agent 04 added regression guards for Chat's port-contract consumption and event-driven engine-state publication.
