# Agent 10 — NullCloud frontend / Research Studio audit

Branch: `agent-10/nullcloud-frontend-research-studio-20261216`
Base: `integration-audited` at `cf51012b6fe0bca68bc224672b914ab0590a47c9`

## Scope and boundaries

This work is limited to `front/nullcloud/web/` and frontend regression tests under `front/nullcloud/test/`. Constitution C7 is unchanged. No Learn/Scrape operation limits are introduced or changed. No implementation under `library/mind`, `fetch/*`, shared Studio, or model routing is modified.

## Changes made

- Stop and OFF now cancel every tracked native Studio fetch, settle its JavaScript promise immediately, and remove its waiter/in-flight entry.
- Late native callbacks after cancellation are ignored; any late cache body is dropped.
- Search refuses to advance to another provider after Stop or OFF.
- Android bridge invocation errors are converted into ordinary failed fetch results instead of leaving a pending promise.
- The model stream stop hook is invoked through the same stop path when a live route exists.
- Citation checking now explicitly reports `verification: not_performed` and `supportVerified: false`.
- The Write UI no longer describes citation-marker presence as proof that a source supports a claim.
- Added `studiocanceltest.js` for OFF-before-request, OFF-during-request, late callbacks, and citation-verification semantics.

## Additional Write lifecycle finding and fix

- A Stop/OFF during Write's pending-source read could previously fall through into source planning, and a late successful model callback could still publish a plan after Stop. The frontend now checks the stop state after pending-source reads and after the model response, exits through the normal run finalizer, and never creates a draft after cancellation.
- Added regression coverage for cancellation during pending-source reads and for a late successful model response after Stop.
- This is a NullCloud frontend lifecycle defect; no shared model-routing or bridge implementation was changed.

## Read duplicate-fetch handling

- Read previously retried every non-successful response from the Studio fetch bridge through the legacy `fetchPage` path. A definitive HTTP failure could therefore trigger a second network request for the same URL.
- Read now uses the legacy path only when the Studio fetch bridge is unavailable or a successful response is a PDF that requires the reader's PDF extraction path. A definitive failed response is reported once.
- Added a regression test that simulates an HTTP 404 and asserts the fallback is not called.

## Read cancellation boundary

- Read fetches page content through the Studio's native bridge with the explicit reader flag; that path intentionally remains usable when Research Studio is OFF.
- The Read page's Stop previously invalidated the UI run and stopped the model stream, but did not cancel an in-flight Studio-backed page fetch. Also, the Studio's shared stop flag could block a later reader fetch after a Learn/Scrape stop.
- Added a dedicated `NcStudio.cancelFetches()` bridge-waiter cancellation method. Read's Stop invokes it independently of model cancellation, and the shared fetch guard now applies the Studio run-stop flag only to non-reader requests. Reader mode still bypasses Studio OFF by existing design.
- Added regression coverage for starting a reader fetch after Studio Stop/OFF and cancelling that reader fetch independently.
- No shared Android bridge or global networking policy was changed.

## Model page download lifecycle

- Model preset cards previously allowed starting another preset download while `cfg.dl` already tracked an active download. Starting the second one overwrote the only persisted download ID, leaving the first transfer untracked and without a reachable Cancel action.
- The model page now disables other preset downloads while one is active, and `startDownload` rejects a second start defensively. The active preset retains its Cancel control.
- Added regression coverage asserting that a second start does not invoke the native download or replace the active download record.

## Library quota data-preservation finding and fix

- The app Library's quota recovery previously popped oldest entries until any write succeeded. If the new item alone exceeded available storage, this could remove every previous item and then persist an empty library.
- The save path now preserves its original in-memory list when the newest item cannot fit; `addToLibrary` restores the pre-add list on failure. Older entries are evicted only when the new item can actually be persisted after eviction.
- Added a regression test that simulates quota failure for the new item and asserts the existing saved entry remains in both memory and localStorage.
- Legacy-note migration now uses repeatable entry IDs and marks migration complete only after the new library state is saved, so a quota failure does not permanently skip migration.
- This is NullCloud's local Library frontend/storage code; no shared storage implementation was changed.

## Write pending-source completeness

- Pending pages added from the Read/web pane were extracted and kept without checking the native response's `truncated`/`incomplete` flags. A partial response could therefore be saved as a normal SOURCE document.
- Pending-source ingestion now rejects truncated or incomplete responses, marks the entry unread, and keeps it out of the Write source set. The user can retry the source rather than receiving a false complete-source state.
- Added a regression test that supplies a successful-but-truncated native response and verifies it is not kept or offered to Write.

## Write source availability finding and fix

- The research list intentionally persists metadata rather than extracted page bodies. After an app restart (or when a pending web-pane read failed), a local entry could still be selected by Write with an empty body; the prompt packer could then fall back to its title and allow the model to cite a source it had not actually read.
- Write now uses a local research-list entry only when its extracted body is present in the current session and the entry is neither pending, unread, nor incomplete. Core Mind query hits remain the durable source path.
- Added regression coverage proving an unread/contentless local entry does not enter the Write source set or trigger a model call.
- This is a NullCloud frontend trust-boundary issue. The Core Mind persistence contract was not changed.

## Storage quota behaviour

- Local research metadata is stored in localStorage. On quota pressure, only finished topic summaries are eligible for removal; running topics are retained. The frontend now displays a warning when metadata is pruned or saving still fails. Core Mind documents are not deleted by this recovery.
- The native fetch cache uses PartStore and reserves 512 MiB for Android/suite needs. Its implementation is shared and was not changed.

## Findings reserved for the shared phase (not changed here)

1. `library/mind/web/meridian-mind.js` exposes `query(q, opts)` with a default limit of 8. NullCloud now requests the Mind API's maximum 50 source hits for Write. Core's Mind implementation clamps every query to `Mind.MAX_LIMIT = 50`, and the frontend wrapper exposes no paging cursor. This is a shared C7 gap: the Mind owner must design a capacity-based/paged retrieval contract; this PR does not change Mind or invent a new API.
2. `fetch/studio/.../NcStudio.java` schedules `HttpURLConnection.disconnect()` on the same bounded executor used for fetch work. Under a saturated executor, physical disconnect may be delayed. This is shared Studio/Android bridge work and is intentionally not changed in this frontend PR.
3. The older `fetchPage` compatibility fallback has no cancellation handle exposed to this frontend. The supported `MeridianStudio` bridge path is cancellable; a shared fetch API contract is needed before claiming physical cancellation for the fallback.
4. OFF is the Research Studio mode. The existing Read page deliberately calls the Studio fetch bridge with its reader flag and bypasses the Studio OFF guard. Whether OFF should also disable the separate Read experience is a product-policy decision; no broader app networking policy is silently changed here.
5. The current checker validates citation markers and dangling indices, not semantic entailment. The UI now says this plainly. Independent claim-to-source verification requires a Core/Mind verifier contract and must not be inferred from a citation marker or a SOURCE trust label.

## Validation status

Not run in this GitHub-only editing session: `node tools/check/test_stations.js front/nullcloud`, the full station test suite, Gradle tests/builds, and on-device cancellation/storage checks. The new regression test is committed as test source but is not claimed to pass until executed in a real checkout. No CI run has been fabricated or represented as a pass.

## Remaining Agent 10 verification

- Static control-flow review has covered Home, Read, Library, the model page, and the Learn/Scrape/Write lifecycle. It is not a substitute for executing the station tests.
- Run `node tools/check/test_stations.js front/nullcloud` and the full station suite from a real checkout; verify the new regressions actually execute and pass.
- Run Gradle/device tests and verify native cancellation, Read stop, storage quota recovery, and model download cancellation on Android.
- Confirm the shared-phase findings with the owners of Mind/C7, the Android Studio fetch executor, and the legacy fetchPage compatibility path.
