> **Note (added 2026-12-20, moved here from `reports/`).** This record says "do not merge", and PR #100 was merged anyway:
> the record was committed as `cdcc946f` at 11:33 on 2026-12-18 and the merge is `26c15e4f` at 11:36 the same day. The
> checks it asks for could not run before the merge: GitHub Actions was unavailable (both runs ended in
> `startup_failure` with no jobs), so nothing below was ever a passing result. At the merge commit itself `check.py
> --check` fails (5 errors, among them out-of-date generated files and CI path filters).
>
> The first commit on `integration-audited` after the merge where the full checks pass is **`6b857ca9`** (2026-12-18
> 21:38, 49 commits later), found by bisecting `check.py --check` and then running CI's whole check job there:
> `check.py --check` (stations ok), `test_check.py` (every case caught), `test_pages.js` (11 passed),
> `test_stations.js` (138 files, 0 failed) and `gradle test` (passed). Run on 2026-12-20 in a clean worktree; the Rust
> job and the Android builds were not run at that commit. One station test (`engine/start-port/test/killtest.js`) failed
> once while APK builds loaded the machine and passed when run again: it depends on timing.

# PR #100 — validation record

Date: 2026-12-18
Repository: `kukirin-ui/Meridian-Code`
Branch: `feat/semantic-knowledge-tree-routing`
Base: `integration-audited`

## Change set reviewed

Code head reviewed: `8d401a0d0278a69455af5d9d752d06780a434e7e`

- Added a Knowledge Tree skill fixture to the isolated reindex test and explicit `MERIDIAN_REPO` setup.
- Added typed `skill` and `fix` retrieval assertions to the reindex test.
- Made repository ancestor discovery safe for shallow temporary test paths.
- Exposed the embedding search implementation through the existing `search.embedding` page capability.
- Changed the Knowledge Pack to consume that capability and refresh the bridge before semantic skill retrieval.
- Declared the capability dependency in the Knowledge Pack station and removed the reverse Search Index dependency.
- Declared Router's Knowledge Pack dependency and removed its direct Search Index station dependency.
- Updated the semantic routing contract test to assert the capability boundary and typed browser bridge.

## Validation evidence

- At the recorded code head, PR #100 was open and mergeable; its compare was 29 commits ahead and 0 behind.
- The validation report was then committed as `cdcc946f2e256ceb7f0d4e6b482fa51ca20b5597`; the branch became 30 commits ahead and 0 behind.
- GitHub Actions push run `50276976244` for code head `8d401a0d0278a69455af5d9d752d06780a434e7e` completed with conclusion `startup_failure`.
- The report commit triggered check run `50277090571`, also with conclusion `startup_failure`.
- Both runs exposed no jobs; station tests and Python checks therefore did not execute.
- A retry request for run `50277090571` was rejected by GitHub with HTTP 403 (`This workflow run cannot be retried`).
- No local Termux test execution was available from this session.
- No test is marked passed by this report. Reindex, semantic routing, JS dependency, Python checks, and Android builds remain pending execution.

## Required next validation

1. Run `node tools/check/test_stations.js engine/search-index`.
2. Run `node tools/check/test_stations.js engine/router`.
3. Run `python3 tools/check/jsdeps.py --check`.
4. Run `python3 tools/check/check.py --check`.
5. Run the full station test suite and the Android build checks.
6. Attach the complete output and exit codes to a follow-up validation record before merge.

## Merge gate

Do not merge PR #100 until the required checks have actually run and passed. A GitHub Actions startup failure is infrastructure failure, not a passing test result.

## CI path filter follow-up

The generated app workflow filters were updated so the three affected app workflows watch the Search Index station:
- `.github/workflows/gaming.yml` — commit `a6a3e8ab1a87e09ef42ffef182deeaddbdc156f0`
- `.github/workflows/nullcloud.yml` — commit `df7028bb6405e274e3f9bff0c5a6985d437b97f2`
- `.github/workflows/parallel.yml` — commit `e5a917c45956d7f8a0dd1f796b7ceef6a0b7620a`

The observed push runs for Gaming and Parallel also ended in `startup_failure` before jobs were created (`50277306151`, `50277323384`). No test result can be inferred from those runs. The NullCloud workflow produced no run associated with its workflow-file commit.
