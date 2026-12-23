# End-to-End Function and Dependency Trace

## Purpose

This procedure defines how to investigate, change and verify a Meridian behavior without fixing only the file where a symptom appears. Start from the externally observable behavior, identify its authoritative station, trace every relevant dependency and consumer, repair the owner, and prove that the repaired contract still holds.

This procedure is required by `docs/history/agents/MASTER.md` and applies to code, configuration, scripts, generated contracts and tests.

## 1. Establish the baseline

Before editing:

1. Read the repository's `RULES.md`, `docs/GIT_BRANCH_POLICY.md`, the applicable area documentation and this procedure.
2. Fetch the current `integration-audited` branch using the repository's documented workflow and record its exact commit SHA.
3. Confirm the working tree and branch state. Use one task branch for one focused workstream.
4. Read the target station's `CONTEXT.md`, `RULES.md`, `station.json`, implementation and tests. Read the same files for directly connected stations as the trace expands.
5. Record the observed behavior, reproduction or measurement, expected behavior, and the exact evidence source. If the behavior cannot be reproduced, mark that fact; do not invent a reproduction.

Do not infer that the base is green. Record pre-existing failures separately from regressions introduced by the task.

## 2. Define the behavior and its boundary

Describe the behavior in observable terms:

- Trigger: what starts the operation (UI action, command, event, boot/lifecycle callback, scheduled task, IPC or API call).
- Inputs: values, configuration, device facts, permissions and environmental assumptions.
- Expected result: returned value, state transition, emitted event, file/network/process effect or user-visible outcome.
- Failure behavior: errors, cancellation, timeout, unavailable dependencies and recovery.
- Final consumer: the component or user that relies on the result.

Search for the behavior by its public name, command/event/reading identifiers, data keys, relevant strings and implementation symbols. Do not assume the first matching file owns it.

## 3. Find the authoritative owner

Use station metadata and contracts to identify ownership:

1. Inspect the station's `station.json` metadata and dependency declarations: Java dependencies are listed in `after`, and page dependencies are listed in `web_after`. Find the public command/event/API contract in the owning station's documentation and implementation; do not assume `station.json` contains a `uses`/`offers` schema.
2. Find the station whose responsibility and declared interface own the behavior.
3. Inspect duplicate implementations, wrappers, compatibility paths and old code. Determine whether each is an intentional adapter/consumer or an accidental second owner.
4. Keep one authoritative implementation. If ownership is ambiguous or station declarations conflict, stop the implementation and document the conflict for resolution; do not create another copy.
5. Treat the kernel as framework/basic infrastructure, not a place to move application behavior.

A consumer may call an owner's declared interface. It must not reach into another station's folder or private implementation.

## 4. Trace backward: all entry points and callers

Starting at the owning function or contract, find every way it can be reached:

- UI actions and WebView-to-Java bridges;
- Android lifecycle, boot and service callbacks;
- commands, events, IPC, ports and router dispatch;
- scripts, CLI entry points and scheduled/background work;
- tests, generators and generated registries;
- reflection, dependency injection, service lookup, registries and dynamic dispatch.

For each caller, record the call/contract, the data passed, the caller's assumptions and what it does with success, failure and cancellation. Search for references by symbol and by contract name; dynamic or string-based references may not appear as ordinary function calls.

Do not stop at the first caller. Continue until the relevant entry-point set is accounted for or an explicit unresolved edge is recorded.

## 5. Trace forward: dependencies, effects and final consumers

Follow the behavior through every declared dependency and observable effect:

- direct and transitive station dependencies;
- data transformations, serialization, validation and defaults;
- permissions, trust decisions and security boundaries;
- storage reads/writes, cache behavior and migrations;
- process execution, files, sockets, ports and external APIs;
- asynchronous work, queues, callbacks, cancellation and timeouts;
- state ownership, lifecycle, concurrency and resource cleanup;
- emitted events, telemetry, logs and user-visible output;
- fallback, retry, backup-chain and degraded-mode behavior.

Identify the final consumer and confirm that it receives the intended result, not merely that the owner returns successfully. Check whether errors are swallowed, translated, retried or surfaced, and whether side effects happen exactly once where required.

For every edge, record its source, destination, interface/contract, data or control passed, and evidence used to verify it. If an edge cannot be followed statically, identify the runtime evidence needed and mark it NOT VERIFIED until obtained.

## 6. Check suite-wide consumers and shared contracts

For a shared behavior, inspect all five apps: Core, Chat, Gaming, Parallel and NullCloud. Also inspect any other affected areas identified by the dependency graph, including Health, Doctor, Mind, Pulse, Deck, Fixer, Lab and shared services.

This is a dependency-closure check, not a requirement to edit every app. Change only affected owners and consumers. Preserve standalone app behavior and the suite's shared-engine ownership rules.

For ports and model execution, trace the request through the router and its health/load/fallback decisions. Apps must not select or hard-code a port. For station-to-station calls, verify that the dependency is declared in `station.json` and that the caller uses the declared interface.

## 7. Build the change at the source

Before writing code:

1. Search for an existing implementation, helper, contract, test and generator. Reuse the canonical owner.
2. Identify the smallest authoritative change that corrects the behavior.
3. Update the station specification and `RULES.md` testable requirements when behavior or contract changes.
4. Update `station.json` when station metadata or Java/page dependencies change (`after` / `web_after`). Update the owning station's documented public contract and its tests when commands, readings, events, parameters or API behavior change.
5. Update the owning implementation and every affected consumer.
6. Add or update regression tests at the owner and consumer boundaries.
7. Remove obsolete or competing implementation paths when the corrected source replaces them. Do not leave old and new implementations side by side.
8. If station metadata or atlas inputs change, run the documented generators. Never edit generated inventory, coupling, atlas or manual outputs by hand.

Do not weaken an existing regression test to make an implementation pass. In particular, Fixer `SameAsOld` tests remain authoritative and must not be loosened.

## 8. Re-trace after the repair

Repeat the backward and forward trace against the changed tree:

- every known entry point still reaches the authoritative owner;
- every consumer uses the declared contract;
- no duplicate owner or stale reference remains;
- inputs, outputs, errors, cancellation and side effects remain coherent;
- all affected apps and stations are accounted for;
- obsolete paths and dead references are removed;
- tests cover the original failure and relevant neighboring contracts.

A repair is not complete merely because the local function or one unit test passes.

## 9. Verify in layers and record evidence

Run the repository checks and the narrowest relevant station tests first, then integration and whole-suite checks as feasible. Use the exact commands documented in `docs/history/agents/MASTER.md` and the relevant station. Do not invent test commands.

For each check record:

| Field | Required record |
|---|---|
| Command | Exact command and working directory |
| Result | Exit code and concise output/result |
| Scope | What the check actually covers |
| Status | PASS, FAIL, BLOCKED or NOT RUN |
| Evidence | Commit/tree tested and report or log location, if available |

Separate failures already present on the base from new regressions. A skipped CI workflow is not a pass. Static checks do not prove Android device behavior. A device-only behavior is NOT RUN until tested on the phone.

## 10. Required trace record

For each material behavior changed, include a concise record in the PR description or linked engineering notes:

| Item | Evidence |
|---|---|
| Behavior and reproduction | Trigger, input, observed result and expected result |
| Authoritative owner | Station and owning contract |
| Backward trace | Entry points and callers found |
| Forward trace | Dependencies, side effects and final consumers |
| Cross-app impact | Core, Chat, Gaming, Parallel, NullCloud and other affected areas |
| Change | Files/stations changed and why |
| Regression coverage | Owner and consumer tests |
| Verification | Exact commands, exit codes and tested SHA |
| Unverified edges | Explicit NOT VERIFIED / NOT RUN items |
| Remaining risk | Named blocker or none found within the inspected scope |

Do not describe a trace as complete when dynamic dispatch, runtime-only edges or consumers remain unverified. Name the missing evidence and the next exact action.

## 11. Git and completion

Follow `docs/GIT_BRANCH_POLICY.md` and `docs/history/agents/MASTER.md`: one focused task branch, a small PR into `integration-audited`, full-diff review, and verification of the actual merged tree before branch cleanup. Do not accumulate unrelated commits or delete branches as routine cleanup.

Use exactly one final status:

- **COMPLETE** — the requested behavior and its dependency closure are repaired and verified within the stated scope.
- **COMPLETE WITH NAMED BLOCKERS** — the implementation is complete within the verified scope, with specific external/device/runtime checks still blocked or not run.
- **NOT COMPLETE** — implementation, dependency closure or required verification remains incomplete.

Always report the base SHA, tested head SHA, exact commands and exit codes, what was NOT RUN, unresolved edges, and remaining work. Never claim more than the recorded evidence proves.
