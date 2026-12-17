# Meridian Core final audit — 2026-12-17

## Baseline and scope

- Repository: `kukirin-ui/Meridian-Code`
- Target: `integration-audited`
- Exact base commit: `90469269afff25350f7e727b75be104585f48a4f` (merge of PR #83).
- Work branch: `engineering/core-final-audit-20261217`
- Scope is Core only: `front/core/` and Core-specific audit documentation.
- No Gaming, Chat, Parallel, NullCloud, shared Knowledge/Mind implementation, Elevation, or shared shell files are modified.

## Existing Core work confirmed already integrated

- PR #39 (Core Android bridge, lifecycle, pairing and API 26 hardening) is merged.
- PR #45 (Core UEFI frontend) is merged.
- PR #82 (Knowledge/Aurora/roster async bridge and mirror pack lifecycle) is merged. PR #78 was explicitly superseded by #82.
- Current integration head contains the #82 changes: dedicated executors and async state reads, mirror pack extraction outside the Data monitor, memory remap/read serialization, and version-gated snapshot caching.
- No stale branch was merged or cherry-picked into this work. The old `core/agent-02-uefi-frontend` branch is superseded; the recovery audit says not to port its old tree.

## New Core-only repairs in this PR

### 1. Bound Activity-owned executor queues

Previously every Activity lane was created with `Executors.newSingleThreadExecutor`, whose work queue is unbounded. The page bridge accepted asynchronous jobs into those queues, so a burst/repeated call pattern could accumulate an unbounded backlog while long Termux, model, health, or local state work was running.

- Added one Core-owned lane factory using `ThreadPoolExecutor` and `ArrayBlockingQueue(16)`.
- All Activity-owned lanes now share the same finite-queue policy while retaining their existing one-thread isolation and ownership.
- `AbortPolicy` rejects overload; it does not run long work on the WebView/bridge caller thread.
- Bridge rejection returns `Core is busy; try again.`; Activity teardown still returns `Core is closing`.
- Lifecycle maintenance submissions are wrapped so a full queue cannot throw from `onCreate`/`onResume`; duplicate maintenance is skipped and logged.
- No shared executor, WorkService, station owner, or app-to-app contract was changed.

### 2. Deterministic WebView teardown

Android's current WebView memory guidance says the host must explicitly detach and destroy WebView instances to release native renderer resources and avoid Activity-context retention.

- Invalidate `CoreActivity.web` before teardown so queued bridge callbacks cannot reach the old renderer.
- Stop WebView loading.
- Remove the WebView from its parent `ViewGroup`.
- Call `destroy()` after detachment.

This preserves the existing renderer recovery, trusted local asset origin, navigation guard, bridge validation, and all page lifecycle behavior.

### 3. Regression coverage and ownership documentation

- Extended `front/core/test/bridge-contract-test.js` to assert finite executor queues, AbortPolicy, retryable overload response, safe lifecycle resubmission, and stop/detach/destroy ordering.
- Updated `front/core/CONTEXT.md` and `front/core/RULES.md` with the queue and teardown invariants.
- No duplicate business logic or second data store was added.

## Current Core design observations retained, not rewritten

- Core remains the family composition root through `CoreApp`; Mind, Trust Ledger, Library, Mirror, Aurora, Termux and Elevation remain with their declared owners.
- The Core page's bridge surface remains routed through `CoreActivity`; the current source inventory/test protects literal page methods and long-running classification.
- Knowledge, playbooks, Aurora state, roster and mirror pack stay asynchronous.
- Model ports continue to resolve through the existing generated port topology.
- Android minSdk remains 26; no new API level dependency or external library was introduced.

## External current guidance consulted

- Android WebView guidance warns that `addJavascriptInterface` exposes the object to all frames and requires all loaded HTML/JavaScript to be trusted; it also recommends preventing untrusted navigation. Existing Core bridge hardening and LinkGuard remain in place: https://developer.android.com/develop/ui/views/layout/webapps/webview and https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges
- Android's WebView memory guidance recommends explicitly removing the WebView from its parent and calling `destroy()`: https://developer.android.com/develop/ui/views/layout/webapps/manage-webview-memory
- Android's WebView startup guidance recommends Jetpack WebKit `startUpWebView` for apps that need to optimize startup. This was not added here: Core has no verified Jetpack WebKit dependency or startup measurement in this bounded patch; introducing a dependency and changing startup sequencing without build/device validation would be speculative: https://developer.android.com/develop/ui/views/layout/webapps/optimize-webview-startup
- Perfetto is the recommended route for measuring WebView startup/jank on device; no trace can be claimed from this environment: https://developer.android.com/develop/ui/views/layout/webapps/trace-webview

## Validation actually performed

- GitHub live-source inspection at the exact base and PR history; not the supplied TAR.
- Source assertions against the exact final branch blobs for:
  - bounded queue capacity and AbortPolicy;
  - no remaining unbounded `newSingleThreadExecutor` in CoreActivity;
  - explicit busy/closing rejection behavior;
  - lifecycle maintenance rejection handling;
  - WebView invalidation, stop, detach, destroy order;
  - regression assertions and CONTEXT/RULES alignment.
- The updated bridge contract test source parses in V8.
- No full `node tools/check/test_stations.js front/core` run: the live Git checkout/station runner is not mounted in this execution environment.
- No Gradle/JUnit, Android SDK/NDK, APK build, emulator, install, Android 26–35 runtime, renderer-process, or physical-device tests are claimed. GitHub Actions for the inspected integration head ended in `startup_failure` before jobs were created; this is not a CI pass.

## Remaining verification / limits

1. Run the exact Core station suite on this PR head: `node tools/check/test_stations.js front/core`.
2. Run the configured Core Android build and JVM tests in the repository's supported Termux/Android toolchain.
3. On Android 26 and current Android, verify WebView teardown/recreation, process death recovery, pairing, notification permission, and bridge saturation behavior.
4. Capture Perfetto/WebView memory traces on the target Galaxy device before claiming startup or renderer-memory performance improvements.

**Status: PASS WITH LIMITATIONS — Core-only source changes ready for review; full station, Gradle, APK and device validation remain outstanding.**


## Termux validation follow-up — 2026-12-17

The first owner-run Core station run on the PR head exposed additional issues. The result was **2 station files failed**; it is not a pass and the PR must not be merged yet.

Findings and corrective commits on this same PR branch:

- `bridge-contract-test.js` found that the page's small synchronous `mirror.index` call had no native route. Added the explicit `MirrorApi.index()` route and its missing `MirrorApi` import in `CoreActivity`. The large `knowledge.pack` payload remains on its existing async worker route.
- Aurora's action handler previously kept rendering the old cached state after a successful power/listening/model action. It now invalidates the snapshot and requests authoritative state again through `aurora.state`.
- Explicit Health and Security refreshes now clear the stale snapshot while the asynchronous refresh is pending, so the UI accurately shows the checking state instead of presenting old data as current.
- UEFI tests now wait for asynchronous model-port state and model-download progress. The async Health/Elevation tests wait for EZ Mode's initial state request to finish, then exercise the explicit delayed refresh path. The source-scope assertion was corrected to account for the complete declaration rather than expecting a semicolon after one variable in a comma-separated declaration.

After these corrections, JavaScript syntax parsing passed for the changed page and station test files, and source inspection confirmed the `mirror.index` import/route. The complete station suite has **not yet been rerun** against this latest head. Android compilation and device tests are also still outstanding.

**Current status: NOT MERGE-READY — latest Termux retest required.**
