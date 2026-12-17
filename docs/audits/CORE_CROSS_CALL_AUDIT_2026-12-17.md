# Core cross-call and responsiveness audit — 2026-12-17

## Baseline and scope

- Repository: `kukirin-ui/Meridian-Code`
- Base: `integration-audited` at `70bf1f34df88025d5eb4b948a808ea8f190f6a41`
- Scope: Core composition root, Android bridge, Core UEFI page, the direct methods called by that page, and the Core station's declared dependency/ownership documentation.
- This is a source-level audit. It does not claim a Gradle build, APK build, emulator run or physical-device validation.

## Dependency and call-chain model

Core is the composition root, not an isolated screen. Its app entry point wires the shared provider, Mind, Trust Ledger, mirror, refresh, settings, reasoner, engine, voice, elevation and maintenance capabilities. The Core page calls those owners through `CoreActivity`; the station's declared `after` list and `docs/OWNERSHIP.md` remain authoritative for cross-station ownership. A change to a Core bridge route must therefore be checked against:

1. the page call site and its redraw/lifecycle behavior;
2. `CoreActivity.answer()`, `isLong()`, executor dispatch and teardown;
3. the owning station's implementation and its blocking/IO behavior;
4. mock bridge behavior and page regression tests;
5. `front/core/CONTEXT.md`, `front/core/RULES.md`, station metadata and generated checks where affected.

## Confirmed cross-call defect repaired

### Knowledge and playbook database reads blocked page JavaScript

The Knowledge view synchronously called `knowledge.state` from `drawKnowledge()`. That route performs several Mind database operations: kind counts, trust aggregation, upkeep look (including the failing-card scan), and fix-library statistics. The EZ home page also synchronously called `playbooks.state`, which reads the Mind's skill records. These are database-backed aggregation paths and were executed inline during a WebView redraw. This was inconsistent with the existing Core policy that health, elevation, setup inventory and model-port probes use asynchronous bridge work.

### Repair

- Added `knowledge.state` and `playbooks.state` to the long-running bridge classification.
- Added a dedicated `meridian-core-knowledge-state` executor, separate from ordinary page jobs, upkeep, health, elevation, setup and port probes.
- Routed both database-backed methods through that executor and shut it down with the Activity.
- Core's page now caches the returned snapshots, requests them through `MeridianCore.start`, and renders a checking/error state rather than blocking a redraw.
- The mock bridge supports both methods through the same asynchronous entry point.
- Added regression coverage that rejects synchronous calls for the Knowledge view and verifies that the page first renders a checking state, then renders the returned Mind summary.
- Updated Core's context and rules so future work preserves this cross-call contract.

## Cross-component checks performed

- Confirmed the Knowledge page's statistics are read from `library/mind` and `library/fixes`; ownership remains with those stations. No duplicate database logic was added to Core.
- Confirmed playbook records remain owned by `library/mind`; Core only reads the `skill` records with the `pb-` prefix.
- Confirmed Core's long-running method list already includes Termux, elevation, health, model-port probes, model downloads, model changes and other Termux-backed operations; those routes remain unchanged.
- Confirmed Core page hardware access remains routed through `platform.profile` and `tlm.phone`; no hardware reader was added to the page.
- Confirmed the existing provider/ownership contracts and model-port topology are not modified by this repair.

## Validation

- Added a regression test that fails if the Knowledge view uses synchronous `MeridianCore.call` for `knowledge.state` or `playbooks.state`.
- Added source assertions for long-method classification, dedicated executor dispatch and executor shutdown.
- The repository's mounted TAR predates the current base and has an older Core UEFI test. Its old test assumes Health state is synchronously available and fails at `data-mode=write`; the current GitHub test already awaits the asynchronous Health callback. That stale TAR failure is not counted as a failure of this branch.
- The updated current-branch Core station test, Gradle tests and Android build still need execution against this branch in the repository's configured environment. No device behavior is claimed.

## Explicit non-changes

- No changes to the Mind schema, Trust Ledger, fix-library storage, shared provider, model routing, port numbers, hardware telemetry or app ownership.
- No branch deletion, force push or merge.


## Additional confirmed cross-call defect repaired: Aurora state on the page thread

The EZ home page and Aurora panel called `Auralis.handle(..., "state", ...)` through the synchronous `aurora` bridge. When Aurora's service was not running, `Auralis.state()` opened the local Rust learner to read its revision, then collected model and voice state. This is local work, but it can initialize JNI and open local data while the WebView JavaScript thread waits.

### Repair

- Added a dedicated `aurora.state` bridge route and classified it as long-running.
- Added a dedicated `meridian-core-aurora-state` executor, shut down with CoreActivity.
- The EZ home and Aurora panel now request the cached state through `MeridianCore.start`, show a checking/error state, and refresh only after the cache expires.
- Preserved the existing `aurora` operation route for user actions; only the state aggregation moved.
- Extended mock and regression tests to fail if the page calls `aurora.state` synchronously.

The Rust learner, voice/model ownership and Auralis API remain unchanged.


## Additional confirmed cross-call defect repaired: Apps roster on the page thread

The Apps panel called `roster` synchronously during redraw. `Maintenance.roster()` queries package metadata for every family app, reads shared crash/check-in/port records, and may write roster status transitions to the Trust Ledger. This was not a safe synchronous WebView bridge operation.

### Repair

- Classified `roster` as a long-running bridge method.
- Added a dedicated `meridian-core-roster-state` executor and shut it down with CoreActivity.
- The Apps page now caches the roster, requests it through `MeridianCore.start`, and renders a checking/error state until it arrives.
- The mock bridge and Core UEFI tests now exercise the asynchronous contract.


## Current Core asynchronous bridge inventory

The page-facing aggregation routes now covered by dedicated executors are `health.state`, `elev.state`, `knowledge.state`, `playbooks.state`, `aurora.state`, and `roster`. Termux/model/network operations remain on their existing dedicated or general worker routes. The Apps, Knowledge, EZ Aurora and Aurora panels cache their snapshots, show pending/error UI and never synchronously call these methods during redraw.
