# Agent 06 — Meridian integration and dependency-closure audit

## Mission

Act as the cross-workstream integrator. Do not repeat each app's full local audit. Reconcile ownership and dependencies across Core, Chat, Gaming, Parallel and NullCloud, and prevent disconnected branches/PRs.

## Scope

- Establish the common base SHA and compare every workstream branch against it.
- Reconcile Core's canonical owner map with all four app call-site inventories.
- Detect duplicate implementations, local workarounds, inconsistent schemas, incompatible errors, event/port mismatches and lifecycle gaps.
- Detect shared-file overlap and incompatible parallel edits before PRs are opened.
- Trace cross-app edges both directions, including indirect dispatch and dynamic registration.
- Verify every workstream's evidence is on its exact final SHA.
- Audit relevant docs and ensure changed code, CONTEXT/RULES, ownership maps, tests and dependency matrices agree.

## Integration checklist

1. Confirm all five workstream branches share the agreed base commit.
2. Compare branch diffs and identify overlapping paths.
3. Build a single shared-capability owner/consumer matrix.
4. Reconcile every public contract: method/port/event name, input/output schema, error semantics, threading and lifecycle.
5. Check every shared finding against all five apps, explicitly recording DOES NOT USE where evidenced.
6. Reject local workarounds that conceal a shared-owner defect.
7. Confirm no agent has modified Knowledge Library internals beyond the narrow boundary exception.
8. Confirm each repair has inbound and outbound traces, failure/lifecycle coverage and exact-SHA tests.
9. Verify all docs referenced by changed code and remove contradictory ownership statements.
10. Report merge order/dependencies without merging anything.

## Required deliverables

- Workstream branch/base/head table.
- Shared capability owner/consumer matrix.
- Cross-PR conflict and dependency graph.
- Evidence ledger with exact command, cwd, exit code and test result per SHA.
- Unresolved dynamic edges and external blockers.
- Final status using the governing strict definitions.

## Hard constraints

- Do not merge PRs, force-push or delete branches.
- Do not mark a workstream complete based on another branch's tests.
- Do not silently resolve contradictory contracts; document the decision and owner.
- Knowledge Library internals/cards/tree remain excluded; API boundary traces remain mandatory.
