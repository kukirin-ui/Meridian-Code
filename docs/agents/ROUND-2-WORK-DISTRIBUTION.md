# Meridian Round 2 — function-owned audit and repair assignments

**Baseline:** `integration-audited` at `b91b4c38276a6b7c7db723a32b6333950bf9695d` (PRs #77, #79, #80, #81 and #82 merged).

**Purpose:** complete the end-to-end function/dependency audit across all five apps without repeating the disconnected-branch problem. Work is divided by canonical function ownership and application behavior, not arbitrary file counts.

## Mandatory reading

Every agent must read:
1. `docs/agents/00-COORDINATION-AND-BOUNDARIES.md`
2. Its existing work order in `docs/agents/01-AGENT-CORE.md` through `06-INTEGRATION-AGENT.md`
3. `agent/DEPENDENCY_CLOSURE.md`
4. `agent/PR_CONTRACT.md`
5. `agent/TEST_EVIDENCE.md`
6. The user's `MERIDIAN_END_TO_END_FUNCTION_TRACE.md` governing instructions.

**Knowledge Library exclusion:** do not inspect individual cards or exhaustively audit the Knowledge Tree internals. Trace every API boundary, caller, consumer, data contract, error and lifecycle edge. Mark the excluded internals OUT OF SCOPE, never audited.

## Work split

| Agent | Function-owned area | Main responsibility | Must not edit |
|---|---|---|---|
| A1 — Core owner | Core composition, CoreActivity bridge, Core providers, shared mirror/data contracts, elevation/permissions, canonical capability ownership | Establish authoritative owner map and trace Core capabilities in both directions across all five apps | Chat/Gaming/Parallel/NullCloud implementation except minimal contract fixes coordinated with that owner |
| A2 — Chat | Chat user flows, message/stream lifecycle, Android bridge, context assembly, model request/response path, history/session state | Trace every Chat entry to model/Core/shared owner and final rendered state | Shared Core, bus, telemetry, engine implementations |
| A3 — Gaming | HUD, Activity/WebView lifecycle, telemetry consumers, FPS/SurfaceFlinger path, profiles/watchers, benchmark start/cancel | Verify source-to-HUD/profile behavior, ownership handoffs and pause/resume/cancel correctness | Core telemetry owner, shared ports/bridge implementations |
| A4 — Parallel | Console, Termux/proot execution, process/job status, Fixer orchestration, diagnostics, Lab/Engineering Kernel | Trace commands to real process/native/filesystem effects and back; prove exit-status semantics and rollback | Shared Core hardware/permission/model-routing owners |
| A5 — NullCloud | Research Studio, NullShell/NullPhone, NcBridge, share intents, fetch/scrape/parse/store pipeline | Trace every frontend request and share intent through fetch result, errors, persistence and final UI | Shared Core/data/mirror owners |
| A6 — Integration | Cross-app graph, shared-contract reconciliation, branch/PR dependency and overlap audit, documentation consistency | Reconcile all five app matrices, identify conflicting assumptions and validate exact-SHA evidence; no independent feature implementation | Feature changes unless explicitly handed off by owner |

### Shared-function handoff rule

A2–A5 may trace a shared function fully, but must not create a second implementation or patch a shared owner opportunistically. They file a finding containing the full inbound/outbound trace and hand it to A1 (Core) or the owning shared station. A1 confirms the canonical owner and public contract. A6 checks that every consumer is represented and that the repair does not break other apps.

If a shared station is not Core-owned (for example a dedicated engine, hardware or language station), the integration agent assigns that exact station to one named owner before edits. No two agents edit the same shared owner concurrently.

## Required behavior trace

For every assigned user-visible/system behavior, record:
- entry point and initiating event;
- every direct and indirect caller, wrapper, provider, dispatcher and dynamic route;
- canonical implementation owner and public contract;
- recursive downstream dependencies and side effects (DB, files, shared memory, permissions, service, network, JNI/native, Rust/C/C++, ports/events);
- all final consumers and observable state;
- thread/executor, lock, resource and lifecycle owner;
- timeout, failure, cancellation, retry, duplicate request, pause/resume, destroy and process-restart behavior;
- exact evidence for every material edge.

Use the required matrix from `docs/agents/00-COORDINATION-AND-BOUNDARIES.md`. Each app agent must explicitly account for Core, Chat, Gaming, Parallel and NullCloud, including evidence-backed DOES NOT USE rows.

## Branch and PR protocol

1. All agents begin from the baseline SHA above. If the default branch has advanced before an agent starts, stop and obtain the new common SHA from the integration owner.
2. One branch per agent: `agent/round2-core`, `agent/round2-chat`, `agent/round2-gaming`, `agent/round2-parallel`, `agent/round2-nullcloud`, `agent/round2-integration`.
3. Never base one agent branch on another agent branch. No cherry-picking from another agent without the integration owner's approval and recorded dependency.
4. No PR until the complete assigned behavior slice, regression tests, docs and evidence are ready.
5. Every PR targets `integration-audited` and states exact base SHA, final head SHA, dependency PRs and shared-file overlaps.
6. No agent merges, deletes branches or force-pushes. Integration owner alone controls merge order.
7. Before a PR is accepted, compare its exact head with current integration, inspect every changed file, and rerun affected tests on that exact head.
8. If an agent discovers a defect outside its ownership, record a handoff; do not silently broaden the PR.

## Test and evidence requirements

For every command, record exact command, working directory, exact branch/SHA, exit code, passed/failed/skipped/not-run counts and first useful failure output. Separate static/source checks, Java/JVM tests, Gradle builds, Android builds, emulator tests and physical-device tests. Do not copy passes from the old TAR or another branch. Missing toolchain, SDK, dependencies, network or device means NOT RUN with a named blocker.

Every repair requires regression coverage at the owner and at affected consumer boundaries. For async/resource paths, include timeout, cancel-vs-success race, stale callback, retry, pause/resume, Activity/WebView destroy and process restart as applicable.

## Final acceptance gate

A workstream is not complete because it opened a PR or passed one local unit test. It is complete only when:
- the behavior is traced from source to every material consumer and recursively through its dependencies;
- one canonical owner and stable contract are established;
- all five apps are accounted for;
- implementation, regression tests and relevant CONTEXT/RULES/ownership docs agree;
- exact-SHA test evidence is recorded;
- all unresolved dynamic or external edges are named.

Use only these statuses:
- **COMPLETE** — graph closed, ownership/contracts verified, exact-SHA tests pass, no material unresolved edge.
- **COMPLETE WITH NAMED BLOCKERS** — inspectable graph closed and repaired; only bounded external validation remains.
- **NOT COMPLETE** — material path, owner, contract, lifecycle or validation remains unknown/unverified/broken.

## Suggested execution order

1. A1 establishes the Core/shared owner map first.
2. A2–A5 start their app traces in parallel, initially marking any unconfirmed shared owner PROVISIONAL.
3. A1 resolves shared-function handoffs without competing edits.
4. A6 continuously reconciles call graphs, contracts, overlap and PR dependencies.
5. The integration owner merges only after reviewing the combined graph and exact-SHA evidence.
