# Agent coordination and audit boundaries

## 1. Governing source

The project-supplied `MERIDIAN_END_TO_END_FUNCTION_TRACE.md` is mandatory. It governs the audit method, trace matrix, test evidence and completion statuses. This work order supplements it; it does not weaken it.

## 2. Explicit scope exclusion: Knowledge Library internals

The user has explicitly excluded the largest internal-library review from this audit.

**Do not perform a direct, exhaustive audit of:**
- individual Knowledge Cards or their contents;
- the internal Knowledge Tree structure and traversal;
- card-by-card content correctness;
- the internal implementation of library indexing/ranking/search algorithms, unless a concrete defect in an external call contract requires a narrow inspection.

**Still mandatory:**
- trace every call into or out of a library/card/tree API at the boundary;
- identify caller, API/port, input shape, output shape, errors, async/sync behavior and final consumer;
- verify that callers handle empty, delayed, failed or stale results correctly;
- verify ownership and avoid duplicate library business logic in apps;
- inspect the implementation only as far as necessary to establish the call contract or prove a specific boundary defect;
- record excluded internals as OUT OF SCOPE, not as audited or verified.

Never use this exclusion to skip a caller, bridge, dispatcher, provider, event, cache, state transition or user-visible result.

## 3. Work sequencing

1. **Core owner map first.** The Core workstream identifies canonical shared owners and public contracts before app workstreams propose changes to shared code.
2. **App audits in parallel.** Chat, Gaming, Parallel and NullCloud trace their own entry points and all calls to Core/shared capabilities. They must use the Core owner map when available; if not, mark ownership as provisional and do not implement a competing owner.
3. **Integration workstream continuously reconciles.** It compares all findings, detects shared-file overlap, duplicate implementations, conflicting assumptions and dependency cycles.
4. **Shared-owner changes require coordination.** If an app agent finds a defect in a Core-owned function, it documents the complete path and submits the finding to Core/Integration. It must not silently fork or duplicate the shared implementation.
5. **Final integration audit.** Re-run affected traces in both directions after repairs, then validate each exact PR head.

## 4. Branch and PR isolation

- Start from the agreed current `integration-audited` base. Record its exact commit SHA before work.
- Use one clearly named branch per workstream: `agent/audit-core-20261217`, `agent/audit-chat-20261217`, `agent/audit-gaming-20261217`, `agent/audit-parallel-20261217`, `agent/audit-nullcloud-20261217`.
- Do not base one agent branch on another agent branch.
- Do not create a PR until the assigned audit and its evidence package are ready.
- PR base must be `integration-audited`, unless the integration owner explicitly documents a different dependency.
- Never merge, force-push, delete branches or rewrite shared history.
- Before editing a shared file, check whether another workstream owns or has changed it. Report overlap before editing.
- Keep each PR focused. If a repair crosses owners, coordinate the ownership split and document the handoff.

## 5. Required trace matrix

For every material behavior, include at least these columns:

| Step | Component/function | Caller/entry | Canonical owner | Contract/data | Side effect | Thread/lifecycle | Failure/cancel behavior | Evidence |
|---|---|---|---|---|---|---|---|---|

Add a row for each meaningful edge, fan-out branch and consumer. Do not replace the matrix with prose.

## 6. Evidence rules

- Every command must be run on the exact branch and final SHA being reported.
- Record command, working directory, exit code and pass/fail/skip/not-run counts.
- Syntax checks are not runtime tests. Mocks are not proof of native behavior. A completed Termux job is not proof of shell exit 0.
- Do not reuse test results from a stale TAR or another branch.
- If CI starts zero jobs, report CI as BLOCKED/NOT RUN, not passed.
- Do not report Gradle, emulator, physical-device, JNI or hardware tests as passed unless actually executed.
- Record exact unresolved dynamic edges and the evidence needed to close them.

## 7. Conflict protocol

If two workstreams touch the same owner, contract, file or state:
1. stop overlapping edits;
2. publish both trace matrices and proposed ownership;
3. Integration chooses one authoritative owner with evidence;
4. one workstream implements the owner change;
5. other workstreams update callers/tests only after the contract is agreed.

## 8. Completion language

Use only the strict definitions from the governing trace document:
- COMPLETE
- COMPLETE WITH NAMED BLOCKERS
- NOT COMPLETE

A workstream may be COMPLETE WITH NAMED BLOCKERS only when the inspectable graph is traced and repaired and the remaining external validation blockers are specific and bounded.
