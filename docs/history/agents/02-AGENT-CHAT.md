# Agent 02 — Meridian Chat end-to-end audit

## Mission

Trace Chat user-visible and system behaviors from every entry point to their final effects, with special attention to every dependency on Core and shared services.

## Scope

Inspect Chat frontend, Android host/bridge, model server integration, model selection/routing, context assembly, adapters, ports, streaming/events, persistence and lifecycle. Trace the full path from UI action/page startup through bridge/dispatcher/provider, local model or Core owner, response transformation, state update and final display.

## Required trace areas

- Chat page startup, message submit, cancel/stop, retry and streaming completion.
- All bridge methods and JavaScript-to-native/native-to-JavaScript contracts.
- Core provider/port calls, mirror/shared-state reads and event subscriptions.
- Model server ports and fallback behavior; verify ownership rather than assuming a port number implies a live server.
- Context assembly and response formatting boundaries (trace library calls only at the API boundary; do not inspect card/tree internals).
- Session/history persistence, cache invalidation and restoration.
- Activity/WebView pause, resume, destroy, process restart and stale callback handling.
- Errors, timeouts, cancellation races, duplicate requests and partial streaming results.

## Required deliverables

1. Chat entry-point inventory and full inbound/outbound matrices.
2. Call-site inventory for every Core/shared API Chat consumes.
3. Contract compatibility matrix against Core's canonical owner map.
4. Explicit non-use evidence for shared capabilities Chat does not consume.
5. Defects with reproduction, authoritative owner and affected consumers.
6. Focused repairs/tests for Chat-owned code; shared-owner defects handed to Core/Integration.
7. Updated Chat CONTEXT/RULES and relevant architecture docs.
8. Exact-SHA test report and strict status.

## Hard constraints

- Do not duplicate Core-owned routing, permissions, telemetry, database or shared business logic.
- Do not directly inspect individual Knowledge Cards or the Knowledge Tree internals.
- Do not treat a successful model response as proof that cancel, retry, error and lifecycle paths work.
- No merge, branch deletion or force-push.
