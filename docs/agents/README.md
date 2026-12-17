# Meridian agent work orders — 2026-12-17

**Purpose:** coordinate independent, evidence-based audits without creating disconnected PRs or duplicating shared ownership.

## Mandatory procedure

Read these files before touching code:

1. `MERIDIAN_END_TO_END_FUNCTION_TRACE.md` — the governing end-to-end trace procedure supplied for this project.
2. `docs/agents/00-COORDINATION-AND-BOUNDARIES.md` — shared rules, sequencing, branch/PR rules and scope exclusions.
3. Your assigned work order below.

| Workstream | Work order | Primary boundary |
|---|---|---|
| Core | [01-AGENT-CORE.md](01-AGENT-CORE.md) | Canonical shared owners, composition, bridges and contracts |
| Chat | [02-AGENT-CHAT.md](02-AGENT-CHAT.md) | Chat entry points, model routing and Core consumers |
| Gaming | [03-AGENT-GAMING.md](03-AGENT-GAMING.md) | Gaming lifecycle, telemetry, profiles and Core consumers |
| Parallel | [04-AGENT-PARALLEL.md](04-AGENT-PARALLEL.md) | Termux, execution, Fixer, diagnostics and Core consumers |
| NullCloud | [05-AGENT-NULLCLOUD.md](05-AGENT-NULLCLOUD.md) | Research Studio, fetch pipeline and Core consumers |
| Integration | [06-INTEGRATION-AGENT.md](06-INTEGRATION-AGENT.md) | Cross-app graph, conflicts, docs and evidence reconciliation |

## Required output from every workstream

Each agent returns: exact branch + base SHA + final SHA; changed files; behavior acceptance criteria; inbound/outbound dependency matrix; all-five-app usage matrix; owner/contract/lifecycle findings; tests with exact commands and exit codes; NOT RUN items; unresolved edges; and one strict status: COMPLETE, COMPLETE WITH NAMED BLOCKERS, or NOT COMPLETE.

**Do not merge. Do not delete branches. Do not force-push. Do not claim completion without evidence on the exact final SHA.**
