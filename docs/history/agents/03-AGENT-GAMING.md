# Agent 03 — Meridian Gaming end-to-end audit

## Mission

Trace every Gaming behavior from UI/system trigger through Android/native/telemetry dependencies to the final HUD/profile/user-visible effect, and verify all calls into Core.

## Scope

Inspect Gaming frontend, Android host/bridge, telemetry readers, SurfaceFlinger integration, profile and watcher ownership, benchmark paths, events, permissions, services and lifecycle. Include all inbound triggers and all consumers of resulting state.

## Required trace areas

- Activity/WebView create, start, resume, pause, stop, destroy and process restart.
- HUD activation, view switching, subscription creation/release and duplicate listener prevention.
- FPS/SurfaceFlinger capture: source, parser, sampling, thread, permissions, failure and stale-data behavior.
- Profile save/apply/restore, watcher ownership, handoff, retry and incomplete restoration.
- Core/Gaming Usage Access and permission ownership; do not infer permission success from a request being launched.
- Native and JS benchmark start/cancel races, partial results and aborted state.
- All Core ports/providers/events consumed by Gaming and all outputs returned to Gaming.
- Thermal/performance/device telemetry ownership: verify canonical owner and do not introduce app-local hardware readers if Core owns the capability.
- Errors, missing permissions, timeout, cancellation, pause/resume and stale callbacks.

## Required deliverables

1. Behavior inventory and inbound/outbound dependency matrices.
2. Telemetry and profile ownership matrix, including exact source and lifecycle owner.
3. Five-app matrix for every shared capability Gaming uses or does not use.
4. Regression tests for lifecycle, watcher handoff, benchmark cancellation and consumer-visible state.
5. Updated Gaming CONTEXT/RULES and affected docs.
6. Exact-SHA validation report, including device-only checks as NOT RUN if unavailable.
7. Strict completion status.

## Hard constraints

- Do not duplicate Core-owned hardware/permission/telemetry decisions.
- Do not inspect Knowledge Cards or Knowledge Tree internals; trace only Gaming's calls to those APIs if any.
- Do not merge, delete branches or force-push.
