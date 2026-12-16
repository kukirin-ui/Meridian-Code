# Integration Debt Register — 2026-12-16 closeout

**Repository:** `kukirin-ui/Meridian-Code`  
**Default branch:** `integration-audited`  
**Purpose:** Record verified cross-owner defects and device/build validation gaps found during the ten-agent closeout. This register does not authorize app agents to duplicate or patch shared capabilities.

## Priority 0 — safety, authority and data integrity

### ID-01 — Thermal guard must fail closed on unknown sensor state

- **Owner:** `hardware/bench` (shared hardware owner); Agent 11 coordinates.
- **Evidence:** `GamingBench.tooHot()` initializes the hottest reading to 0 °C and can reset it to 0 on an exception. Missing/unreadable thermal zones can therefore look like a safe cold device.
- **Risk:** Heat-limited benchmarks may continue when the temperature is unknown.
- **Required work:** Represent thermal state as known/unknown; refuse or abort a heat-limited benchmark when no trustworthy sensor reading exists. Add tests for empty zones, unreadable paths, exceptions, malformed values, and below/at/above threshold readings.
- **Source handoff:** `front/gaming/INTEGRATION_DEBT.md` (G-INT-03).
- **Status:** OPEN — no shared implementation change was made in the app PRs.

### ID-02 — Core elevation pairing lifecycle and SPAKE2 cleanup

- **Owner:** `phone/elevation` shared owner; Agent 01 supplies the audit evidence; Agent 11 coordinates.
- **Evidence:** Pairing discovery has no explicit multicast-lock lifecycle for affected Android releases; PairingSession executor/discovery cleanup is not guaranteed on every completion, timeout, interruption, failure and replacement path; SPAKE2 factory construction can leak a native context if PairingAuthCtx construction fails.
- **Required work:** Acquire/release multicast lock only around discovery; stop discovery and close/cancel the previous session deterministically in finally paths; destroy native SPAKE2 context on every factory failure path. Add deterministic JVM/native lifecycle tests.
- **Source handoff:** PR #39 audit document, Integration debt section.
- **Status:** OPEN — inspected, not changed by Core app PR.

### ID-03 — Core-authorized VM grant/revoke contract

- **Owner:** Core privilege/elevation owner and `lab/vm` owner; Agent 11 coordinates.
- **Evidence:** Parallel's AVF path depends on Core typed grant/revoke authorization. Agent 07 records a Core-owned revoke-marker issue; the target device permission/AVF path remains UNKNOWN / NOT PROBED.
- **Required work:** Verify caller identity, operation type, confirmation and revoke marker semantics; ensure failed/partial grants are revoked or reported explicitly. Add contract tests and perform the target-device AVF permission/start/revoke check.
- **Source handoff:** PR #48 `ANDROID_WORKBENCH_AUDIT.md` and `androidvmcontract-test.js`.
- **Status:** OPEN — source-contract evidence exists; device availability is unverified.

## Priority 1 — shared runtime lifecycle and telemetry correctness

### ID-04 — Game Bubble FPS parser and worker lifecycle

- **Owner:** `hardware/game-bubble`; Agent 11 coordinates.
- **Evidence:** Gaming audit reports incorrect fixed-column assumptions for gfxinfo/FrameTimeline output and SurfaceFlinger timestats parsing that does not match an exact layer. Follow-up found an untracked FPS probe thread that can publish after hide/destroy.
- **Required work:** Parse captured formats by header/known layout; match the exact layer; use a documented capture/dump lifecycle; track/cancel the probe worker and suppress stale UI updates. Add fixture-driven parser and lifecycle tests.
- **Source handoff:** `front/gaming/INTEGRATION_DEBT.md` GD-01/GD-03 and PR #51 follow-up.
- **Status:** OPEN — no shared overlay code changed.

### ID-05 — Shared speed-test cancellation

- **Owner:** `hardware/net-speed`; Agent 11 coordinates.
- **Evidence:** GamingSpeed performs blocking HTTP reads and does not expose a cancellation token/active-connection handle. Gaming's SpeedRunGate prevents stale publication and overlapping workers, but interrupt alone cannot guarantee cancellation.
- **Required work:** Add a shared cancellable API that disconnects active connections, checks cancellation between phases, bounds total elapsed time, and tests cancellation during connect/read/upload.
- **Source handoff:** `front/gaming/INTEGRATION_DEBT.md` GD-02.
- **Status:** OPEN — app-side mitigation is integrated; shared contract remains incomplete.

### ID-06 — Chat model-role registry alignment

- **Owner:** `bus/ports` / port registry owner; Agent 11 coordinates.
- **Evidence:** Chat audit reports registry naming mismatch: 8081 is `helper`, 8082 is `cpu`, while Chat requests `judge`; `MAIN_PORT = 8080` remains in the shared Chat kit.
- **Required work:** Reconcile intended roles against authoritative `bus/ports` topology and generated registry. Update consumers and contract tests without hardcoding numeric port assignments.
- **Source handoff:** PR #46 `FINAL_CONVERSATION_AUDIT_2026-12-16.md`.
- **Status:** OPEN — app code did not modify shared registry.

### ID-07 — Shared Studio / fetch cancellation and bounded ownership

- **Owner:** `fetch/studio`, `fetch/fetch-page` and relevant Android fetch owners; Agent 11 coordinates.
- **Evidence:** NullCloud frontend Stop/OFF now settles JS waiters and calls native cancellation, but physical cancellation depends on native executor/connection behavior. Legacy `fetchPage` cancellation remains incomplete. Mind query limit is clamped at 50 with no paging cursor.
- **Required work:** Ensure cancellation reaches active sockets/readers and cannot publish stale cache content; add deterministic tests for cancellation and late callbacks. Treat Mind paging as a separate C7-compatible design decision; do not change Knowledge Tree/Mind limits in this workstream.
- **Source handoff:** PR #49 `AGENT10_AUDIT.md`.
- **Status:** OPEN — frontend mitigation integrated; shared cancellation and paging constraints documented.

### ID-08 — Parallel shared job cancellation gaps

- **Owner:** `media/stage`, `lab/lab`, shared job bridge owners; Agent 11 coordinates.
- **Evidence:** Parallel audit records no Stop/cancel handle for model-backed media solve/question; detached install/build/backup jobs lack Stop/cancel; log refresh is one-shot. The `.blend` picker/reader contract is inconsistent.
- **Required work:** Define job ownership, cancellation and terminal states through the shared job lifecycle; connect UI Stop to the owning job; reconcile the `.blend` picker/reader contract. Do not add Parallel-local job engines.
- **Source handoff:** PR #47 `FINAL_AUDIT.md`.
- **Status:** OPEN — findings documented, shared implementations untouched.

## Priority 2 — shared shell/files lifecycle and validation

### ID-09 — Shared WebView and FilesBridge lifecycle

- **Owner:** `front/shell` / `phone/files`; Agent 11 coordinates.
- **Evidence:** Chat Android follow-up notes `Page.call` does not guard a destroyed WebView; `FilesBridge.readShared` has no cancellation/completion handle and can forward provider exception messages. Real URI-grant lifetime needs device coverage.
- **Required work:** Guard bridge calls against destroyed WebViews; make shared-file reads cancellable/settled exactly once; sanitize provider errors; verify URI grant lifecycle across warm intents and Activity recreation.
- **Source handoff:** PR #43 audit note.
- **Status:** OPEN — Chat-side readiness race fixed; shared contracts unchanged.

### ID-10 — Full local validation and physical-device matrix

- **Owner:** Agent 11 coordinates; app and station owners execute their respective checks.
- **Evidence:** PR descriptions consistently state that full current-branch station tests, Gradle/JUnit tests, APK builds and device checks were not run in the GitHub-only agent sessions. No hosted CI is permitted by project policy.
- **Required work:** On a current checkout of the merged default branch, install the repository's pinned test dependencies, run the repository checker and all station tests, run Gradle tests and all five app builds. Then test share/URI grants, pairing, Termux, PDF export, TTS, benchmark abort, Isolate confirmation, AVF availability, Studio Stop/OFF and network cancellation on supported Android devices.
- **Status:** OPEN — no current-branch full test/build/device evidence exists.

## Rules for closing debt

1. The named station owner implements the shared fix; app agents must not create local duplicates.
2. Update the owning station's `CONTEXT.md`, `RULES.md`, tests and ownership documentation together.
3. Run focused station tests first, then cross-app tests and relevant Gradle tests.
4. Record exact commands and observed output. Do not convert source inspection into a runtime PASS.
5. Keep Knowledge Tree, Mind, Cards, Library and Trust Ledger unchanged unless a separately approved task explicitly authorizes that work.
6. Do not use hosted CI or GitHub Actions; the project has no CI minutes.
