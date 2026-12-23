> **Historical audit record — 2026-12-16 snapshot.** This report records work performed against the then-current source/archive snapshot and is not a statement that the present repository is fully audited, built, or device-verified. The source archive checks below apply only to the supplied archive; they must not be represented as current-HEAD test results.
>
> **Reconciliation against the current `integration-audited` branch:** the two production/test areas that differed on the original engineering branch have since been superseded by merged PRs:
> - PR [#17](https://github.com/kukirin-ui/Meridian-Code/pull/17) supplies the Node 22 `File`-metadata clone handling in the current origin-migration test fixture.
> - PR [#18](https://github.com/kukirin-ui/Meridian-Code/pull/18) supplies lossless UTF-16 code-unit hashing/staging for origin migration. The current `MoveDir` writes a marked UTF-16 format and still reads legacy UTF-8 staging records; do not cherry-pick the older unmarked engineering-branch implementation over it.
>
> **Disposition:** no production-code cherry-pick from `engineering/meridian-audit-2026-12-16` is required based on this comparison. Preserve this report as an audit artifact. Its archive-only checks, static source assertions, and explicitly blocked tests retain their original scope and must not be upgraded to current passing-test claims.
>
> The original report below is retained verbatim as the dated work record.
>
> ---
>
# Meridian-Code engineering progress log

Date: 2026-12-16
Repository: `kukirin-ui/Meridian-Code`
Authoritative baseline: `integration-audited` at `faf093dca91febc91abaa4d4c1cc0acfb958e7a4`
Working branch for this audit: `engineering/meridian-audit-2026-12-16`

## Source-of-truth and archive comparison

- The supplied `Meridian-Code-source.tar` extracted successfully. It has no `.git` metadata and cannot establish branch ancestry or working-tree status.
- GitHub repository metadata confirms the default branch is `integration-audited`; its HEAD is `faf093dca91febc91abaa4d4c1cc0acfb958e7a4`.
- A recursive Git tree query returned 3,336 blobs (53,726,192 bytes) and 2,895 tree entries. The API response was not truncated.
- The archive is stale relative to HEAD. Blob hashes were compared for the files changed by merged PRs #8–#16: all 12 affected paths differ from the live branch; three new paths are absent from the archive. Do not copy the archive over the live branch.
- The live source was inspected directly through GitHub for the following changes:
  - PR #8: isolate asynchronous model-port health probes.
  - PR #9: preserve and consume the current PhoneReader idle callback.
  - PR #10: make Setup inventory and removal asynchronous and isolated.
  - PR #11: make Health aggregation asynchronous and isolated.
  - PR #12: make elevation state asynchronous and isolated.
  - PR #13: make the mock elevation route return the asynchronous result.
  - PR #14: preserve partial split databases unless a legacy source is verified; validate WAL checkpoints and target databases.
  - PR #15: synchronize WorkService start/idle completion and make the service reference volatile.
  - PR #16: declare Core page async state in strict-mode scope.
- The 12 affected paths are:
  - `front/core/src/android/java/com/meridian/core/CoreActivity.java`
  - `front/core/test/uefitest.js`
  - `front/core/web/core-page.js`
  - `front/core/web/mock-core.js`
  - `core/work/src/android/java/com/meridian/core/work/PhoneReader.java`
  - `core/work/src/main/java/meridian/core/work/IdleCallback.java` (new)
  - `core/work/src/test/java/meridian/core/work/IdleCallbackTest.java` (new)
  - `library/mind/src/android/java/com/meridian/core/mind/AndroidDb.java`
  - `library/mind/test/fourdbtest.js`
  - `core/work/src/android/java/com/meridian/core/work/WorkService.java`
  - `core/work/test/workservicetest.js` (new)
  - `docs/audits/CORE_WIRING_AUDIT_2026-12-16.md` (new)

## Current live-source static verification

Fetched the exact live-branch contents for CoreActivity, Core page, mock bridge, PhoneReader, IdleCallback, AndroidDb, WorkService and the associated regression tests. Ran 31 explicit source-contract assertions against those fetched HEAD contents:

- 5 long-running bridge route classifications: PASS.
- 5 executor lifecycle/shutdown checks: PASS.
- 5 asynchronous route-to-executor checks: PASS.
- 5 Core page async bridge-use checks: PASS.
- Mock elevation async response: PASS.
- PhoneReader callback ownership and idle lock: PASS.
- IdleCallback non-null replacement and one-shot consumption: PASS.
- SQLite checkpoint, quick_check, backup, marker and safe cleanup checks: PASS.
- WorkService synchronization and volatile service reference: PASS.
- Core UI, database migration and WorkService regression-test presence: PASS.

Result: **31/31 source-contract assertions passed**. These are static assertions against current GitHub source, not execution of the full current-branch test suite.

## Checks executed against the supplied archive

Passed in this session:
- `python3 tools/gen/registry.py --check` — 169 stations; registry/atlas OK.
- `python3 tools/gen/genports.py --check`.
- `python3 tools/gen/gensecrets.py --check`.
- `python3 tools/build/termux_bundle.py --check`.
- `python3 tools/integration_audit.py` — all five apps assembled; 0 failures, 0 warnings.
- `node tools/check/test_stations.js front/core` — Core UEFI test file passed (1 file, 0 failures; ~20 seconds).
- All 306 repository JavaScript files passed `node --check`.
- All repository shell scripts and station `run`/`check` entrypoints passed `bash -n`.
- `python3 -m compileall` passed.

Blocked or incomplete:
- `python3 tools/check/check.py --check` — exits 1 because `tools/node_modules/acorn`, `eslint-scope` and `globals` are unavailable.
- `npm ci --prefix tools --offline` — fails because the npm cache lacks the locked `globals@15.15.0` tarball. The environment cannot resolve GitHub or npm hosts from the shell, so dependencies cannot be fetched here.
- Full `node tools/check/test_stations.js` did not complete: the runner remained in the agent/coder tests beyond 270 seconds. This is recorded as timed out, not passed or failed.
- Individual area runs also encountered missing Acorn dependencies and timeouts in longer tests. No failures are attributed to application code where the test could not initialize.
- The live current-branch test files from PRs #8–#16 have not been executed against a local checkout, because the archive is stale and a shell `git clone` attempt failed with DNS resolution failure.
- No Gradle/JUnit, Rust, Android SDK/NDK, APK, signing, install, or physical-device checks were possible in this environment.

## Architecture and integration review status

The live source and metadata confirm five app frontends (Chat, Gaming, Parallel, NullCloud, Core), a shared family shell for the four family apps, Core's separate privileged Android activity, station-based Java modules, typed ports, and a Rust/JNI workspace. The current Core page's 37 unique bridge method names are covered by Android routes according to the existing Core wiring audit; the live code additionally has isolated workers for slow port, setup, health and elevation operations.

The current Core wiring audit explicitly limits itself to Core and the Boot routes; it is not a repository-wide runtime audit. Its own validation notes state that Android compilation and device tests were not performed.

## Git and change record

- Created this dedicated branch from live HEAD: `engineering/meridian-audit-2026-12-16`.
- This progress-log commit is intentionally documentation-only. No application source changes have been made on this branch yet.
- No existing branch, commit, pull request or user work was overwritten or force-pushed.
- No Actions workflow was retriggered.

## Additional regression repair — Node 22 File fixture

A repository test exposed a real test-harness compatibility failure: `node front/shell/test/originmovetest.js` failed only the File metadata assertion under Node v22.16.0. The simulated IndexedDB stored values with `structuredClone()`; Node's official v22 documentation records that File instances become cloneable starting in v23.0.0. This test fixture therefore lost the File name and lastModified fields even though the Android WebView IndexedDB path is expected to preserve them.

- Official reference: https://nodejs.org/download/release/v22.22.0/docs/api/all.html (Buffer `File` history: File instances become cloneable in v23.0.0).
- Repair: `front/shell/test/originmovetest.js` now uses a small fixture clone helper that explicitly preserves File name/type/lastModified, clones Blob/typed arrays/ArrayBuffers, and delegates ordinary values to native structuredClone. Production migration code was not changed.
- Local verification: `node front/shell/test/originmovetest.js` — all 35 assertions passed.
- Git commits on this branch: `b5cb028` (fixture helper) and `e4d1278` (native structuredClone fallback correction). The final branch version has the corrected fallback.

## Remaining engineering work

1. Obtain a full checkout (or exact current-source archive) of `integration-audited@faf093d...` with Git metadata and a build-capable environment. The provided archive cannot serve as the source baseline.
2. Run the full current-branch station tests, negative tests, Gradle/JUnit, Rust fmt/clippy/tests and cargo-deny with locked dependencies available.
3. Continue the repository-wide source audit beyond Core: every app frontend, Java/Kotlin, Rust/JNI, JS, station dependency, manifests, ports, services, databases, permissions, model lifecycle, workflows and package/build scripts.
4. Implement only root-cause defects demonstrated by current source and regression tests, as isolated commits on this branch; do not make speculative architecture or port changes.
5. Perform an independent second review and confirm a clean Git state.
6. Physical Android build/install and end-to-end checks for Binder/provider, Termux, elevation, model ports, GPU, persistence recovery, lifecycle, performance and peer networking remain device-dependent.

## Status

**Engineering work is in progress; completion is not claimed.** The current GitHub source has been reconciled as the authority, several recent Core changes have been statically verified, and archive-level checks pass where dependencies permit. The live source has not yet been built or fully tested, and non-Core subsystems still require a complete repository-wide audit.
