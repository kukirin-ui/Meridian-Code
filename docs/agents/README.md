# Meridian engineering workflow

**Working model:** one operator — the user and ChatGPT. These documents are reference material for organizing the codebase; they do not define parallel agents or separate workers.

## How to work

1. Read `docs/agents/00-COORDINATION-AND-BOUNDARIES.md`.
2. Read the relevant station's `CONTEXT.md`, `RULES.md`, `station.json` and tests.
3. Trace the requested behavior from its entry point through every caller, dependency, side effect and final consumer.
4. Inspect and repair all affected areas, including Core, Chat, Gaming, Parallel, NullCloud, Health, Doctor, Mind, Pulse, Deck and shared services as required by the dependency graph.
5. Keep one canonical implementation owner for each shared function. This is an ownership rule, not a restriction against touching or integrating other areas.
6. Add regression tests for the owner and affected consumer contracts; update relevant docs and generated registries.
7. Validate the exact final commit and report commands, exit codes, passed/failed/skipped/not-run checks and remaining blockers.

## Reference work orders

The former work orders describe useful domain boundaries and audit topics:

| Reference | Area |
|---|---|
| [01-AGENT-CORE.md](01-AGENT-CORE.md) | Core composition, bridges and shared contracts |
| [02-AGENT-CHAT.md](02-AGENT-CHAT.md) | Chat flows, model routing and history |
| [03-AGENT-GAMING.md](03-AGENT-GAMING.md) | Gaming lifecycle, telemetry, profiles and benchmarks |
| [04-AGENT-PARALLEL.md](04-AGENT-PARALLEL.md) | Termux, execution, Fixer and diagnostics |
| [05-AGENT-NULLCLOUD.md](05-AGENT-NULLCLOUD.md) | Research Studio and fetch pipeline |
| [06-INTEGRATION-AGENT.md](06-INTEGRATION-AGENT.md) | Cross-app dependency and contract reconciliation |

These are not assignments to separate agents. Their "must not edit" wording, where present, must not be interpreted as a repository-wide ban on inspecting or repairing another area. Follow canonical ownership and dependency closure instead.

## Evidence and completion

A PR is not a progress marker. Report exact branch/base/final SHAs, changed files, complete dependency trace, regression tests and their exit codes, NOT RUN items, unresolved edges and a strict completion status. Never claim a build, CI run, device test or runtime behavior passed unless it was actually executed.
