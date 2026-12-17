# Single-operator coordination and audit boundaries

## 1. Working model

This repository is maintained in this workflow by one operator: the user and ChatGPT working together. Do not assume, create, assign work to, or wait for parallel agents or independent workstreams.

The same operator may inspect and repair any Meridian area, including Core, Chat, Gaming, Parallel, NullCloud, Health, Doctor, Mind, Pulse, Deck and shared services. There is no blanket application-level "do not touch" restriction.

## 2. Scope and ownership

All application areas are open for end-to-end inspection and repair. A task may cross app or station boundaries whenever the dependency graph requires it.

The following engineering constraints remain mandatory:
- Each shared function has one canonical implementation owner.
- Before changing a shared function, trace all inbound callers and outbound dependencies, including indirect/dynamic dispatch and side effects.
- Update every affected consumer and regression test when a shared contract changes.
- Do not create duplicate implementations or frontend workarounds for a broken native/shared owner.
- Keep station contracts, ports, permissions, lifecycle, generated registries and documentation synchronized.
- Preserve existing behavior unless a verified defect or explicitly requested change requires changing it.

A canonical owner is an implementation boundary, not a prohibition on inspecting, testing, repairing or integrating its consumers. The single operator is responsible for coordinating all affected parts in one coherent change.

## 3. Knowledge Library boundary

The previously agreed narrow exclusion remains limited to exhaustive content review of individual Knowledge Cards and card-by-card Knowledge Tree content correctness. It does not prohibit work on Health, Mind, Pulse, Gaming, Doctor, Deck, library APIs, callers, bridges, indexing defects or integration contracts.

For every library-facing path, trace the API boundary, caller, input/output shape, errors, asynchronous behavior, state changes and final consumer. Inspect internals when necessary to prove and repair a concrete defect. Never label uninspected internals as verified.

## 4. Branch and PR discipline

- Work from the current `integration-audited` head unless the user selects another branch.
- Use one task branch for the complete coherent repair; do not create one branch per imaginary agent.
- Do not base work on stale branches or copy entire old branches over current source.
- Inspect the complete diff and affected dependency closure before committing or opening a PR.
- Do not merge, delete branches or force-push unless the user explicitly asks for that action.
- Record exact base/head SHAs and test evidence.

## 5. Required trace and evidence

For every material behavior, record:
- entry point and every meaningful caller/callee edge;
- canonical owner and public contract;
- data shape, state and side effects (database, files, network, permissions, services, JNI/native, ports/events);
- thread/executor, resource lifetime and lifecycle;
- failure, timeout, cancellation, retry, stale callback and teardown behavior;
- affected consumers and regression evidence.

Every command must record its exact working directory, branch/SHA and exit code. Syntax checks, mocks, CI, Gradle tests, Android builds and physical-device tests are distinct evidence types. Anything not actually run must be marked NOT RUN with its blocker.

## 6. Completion

A repair is complete only when the affected dependency closure is understood, the canonical owner and consumers agree on the contract, implementation and regression tests are updated, and exact-SHA evidence is recorded. Name unresolved edges and external validation blockers explicitly.
