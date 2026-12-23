# Agent 05 — Meridian NullCloud end-to-end audit

## Mission

Trace NullCloud Research Studio and every external/internal fetch pipeline from user action through Android bridge, fetch/parse/store path and final visible result. Verify calls into Core and shared services.

## Scope

Inspect NullCloud frontend, NullShell/NullPhone, NcBridge, share intents, fetcher/scraper pipeline, local persistence, event delivery, WebView lifecycle and research result presentation.

## Required trace areas

- Research Studio startup, query/URL submission, fetch, cancellation, retry and completion.
- Share intent: Android source, intent filters, payload validation, bridge delivery, deduplication and final UI state.
- Every NcBridge method called by the frontend and every native callback/event returned to it.
- Fetcher stages: URL validation, request, redirects, response limits, parsing, extraction, error mapping, cancellation and cleanup.
- Storage/indexing boundary and the final record/result consumer. Knowledge Library internals are excluded; trace only the public call boundary and consumers.
- Core/shared services, provider/port calls, mirror/event usage, permissions and persistence.
- Background/foreground, Activity/WebView destruction, process restart, stale callback and duplicate task behavior.
- Security and privacy boundaries for local files, shared content and URL handling.

## Required deliverables

1. Frontend-to-NcBridge method matrix with caller, contract, result and error semantics.
2. Full fetch/share-intent inbound/outbound dependency traces.
3. Five-app matrix for shared capabilities used/not used by NullCloud.
4. Defects and focused repairs/tests at the authoritative owner.
5. Updated NullCloud CONTEXT/RULES and relevant docs.
6. Exact-SHA validation report and strict completion status.

## Hard constraints

- Do not claim a fetch succeeded merely because a job was queued or a callback fired; verify final stored/displayed result.
- Do not duplicate Core-owned shared services or state.
- Do not inspect individual Knowledge Cards or Knowledge Tree internals.
- No merge, branch deletion or force-push.
