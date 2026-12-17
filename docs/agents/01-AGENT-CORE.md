# Agent 01 — Meridian Core audit and canonical ownership

## Mission

Audit Core first as the shared capability owner and composition boundary for the Meridian family. Establish the canonical source and contracts that the other four app workstreams must consume.

## Scope

Trace Core behaviors from real entry points through:
- Android Activity/service/receiver and WebView entry points;
- Java/Kotlin bridges and dispatchers;
- provider registration and Core composition/wiring;
- shared ports, events, callbacks and typed request/response contracts;
- privilege/elevation and permission ownership;
- state ownership, persistence boundaries, executor/thread ownership and lifecycle;
- consumers in Chat, Gaming, Parallel and NullCloud;
- final observable UI/system effects.

Inspect all Core-relevant source and tests, including cross-module call sites. Do not treat Core's own test pass as proof that consumers are correct.

## Priority paths

Start with the exact current Core composition and public APIs. Trace each public capability both backward (all callers and registration paths) and forward (all dependencies and side effects). Pay special attention to:
- CoreApp composition and provider/dispatcher registration;
- CoreActivity bridge routes and long-running/asynchronous method classification;
- shared mirror/data bridge and event delivery contracts;
- elevation pairing, permission checks and stale/cancelled callback handling;
- model/engine routing ownership and warm-up lifecycle;
- Knowledge/Playbook/Aurora/Roster outward call contracts and consumers.

For Knowledge Library, obey the exclusion in `00-COORDINATION-AND-BOUNDARIES.md`: trace API boundaries and consumers, but do not inspect individual cards or exhaustively audit the tree internals.

## Required deliverables

1. Canonical Core owner map: capability, owner station/path, public API, contract, executor/lifecycle owner, consumers.
2. Inbound/outbound trace matrices for every material shared capability reviewed.
3. Explicit five-app matrix: Core, Chat, Gaming, Parallel, NullCloud. Mark USES / DOES NOT USE / UNRESOLVED with file/test evidence.
4. Duplicate/local-workaround inventory and migration recommendation.
5. Findings for other app agents, with exact call path and owner recommendation.
6. Repairs only at canonical Core owner, with regression tests and updated CONTEXT/RULES/ownership docs.
7. Exact-SHA validation report and strict completion status.

## Constraints

- Do not redesign or duplicate a shared owner to make one consumer pass.
- Do not change public contracts without documenting and testing all callers.
- Do not edit Knowledge Library internals except the narrowest necessary inspection to prove a concrete API-boundary defect.
- Do not merge or delete branches.
