# Meridian engineering work queue

Updated: 2026-12-18 (after PR #100 merge)
Repository: kukirin-ui/Meridian-Code
Canonical integration branch: integration-audited
Single active engineering branch: engineering/core-audit-completion

## Current source baseline

- `integration-audited` HEAD: `26c15e4ffe6fdf93bd3d07ea6c01a972aa32cc8a` (merge commit for PR #100).
- PR #100 (`feat(search): fuse semantic Knowledge Tree skills into ICM routing`) is merged into `integration-audited`.
- `engineering/core-audit-completion` was safely fast-forwarded from `7226f412efbe90e4712fe4f6c8c82279044b716a` to the same integration HEAD; GitHub compare confirms both branches are identical.
- The earlier 27-error / 10-station-failure evidence remains historical and must not be reused as a result for this SHA.
- PR #96 / `feat/knowledge-retrieval-tuning` was closed as superseded after its useful changes were ported and expanded in draft PR #101. Its old branch is retained for provenance and was not merged.

## Ported follow-up changes

1. `agent/turn/station.json`: declare the page's actual `phone/files` dependency; retain `rescue` in the same list.
2. `fetch/fetch-page/station.json`: remove redundant `phone/net-switch` from `web_after`; it is already declared in `after`.
3. `phone/termux-jobs/station.json`: remove stale `front/chat-kit` from `web_after`.
4. `agent/coder/test/codertest.js`: when `rustc` is absent, assert the actual no-semicolon edit result without assuming a trailing newline; preserve the no-invented-parser contract.
5. This queue records the current source identity and remaining verification; it is not a test-pass claim.

## Historical evidence — do not reuse as current

- The 27-error checker output and 10 station-test failures were recorded against old source SHA `4b4cece54cff506bea10996310cd85d5e2bf562a`, before PR #94 and the subsequent integration commits.
- PR #94 moved/fixed the station structure and audit documents, added the fetch/download and fetch/pdf station rules, updated Gaming rules, and made the art check compatible with CI's explicit Pillow/NumPy installation.
- The old report is useful for identifying regressions, but its counts are not results for the current integration HEAD.
- The old report's `reports/` files are report-only artifacts; they do not belong in the product branch.

## Required verification

Run against the exact new integration descendant:

1. `npm ci --prefix tools`.
2. `python3 -m pip install --user pillow numpy` where the environment permits it.
3. `python3 tools/check/check.py --check`.
4. `python3 tools/check/test_check.py`.
5. `node tools/check/test_pages.js`.
6. `node tools/check/test_stations.js`.
7. `gradle --no-daemon test`.
8. `python3 tools/integration_audit.py`.
9. Review `git diff --check` and the complete PR diff.

Record exact SHA, command, exit code and full output. Distinguish missing tools, runner startup failure, timeout and assertion failure. Do not mark an unrun check as PASS.

## Merge discipline

- Do not merge until the focused tests, repository checks and full diff review have passed.
- Do not weaken, skip or fake tests to obtain a green result.
- Do not commit `node_modules`, local caches, credentials, signing material or report output.
- Android device verification and APK builds remain separate evidence; no APK build is requested here.

## Knowledge retrieval follow-up after PR #100

- Source baseline for this follow-up: `26c15e4ffe6fdf93bd3d07ea6c01a972aa32cc8a`; implementation branch: `engineering/core-audit-completion`; retrieval implementation commit: `a39c7a6041959338a759814b08f82f171541f50e`; draft PR: #101.
- Ported the useful, non-stale parts of PR #96 rather than merging its 48-commit-behind branch.
- `engine/search-index/web/embedding-search.js`: the semantic result cache is now keyed by card kind and query as before, and is invalidated whenever the health identity changes: Knowledge Pack hash, index model, serving embedding model, vector dimension, or indexed card count. Cache is also cleared when the search service becomes unavailable, so offline/recovery does not reuse an old result set.
- `library/search/web/chat-library-search.js`: one shared tokenizer now folds Croatian diacritics (including đ) before tokenization and includes common Croatian stop words. This path is shared by skill-card, Knowledge Tree Q&A, and recipe retrieval.
- Regression tests updated/added: `engine/search-index/test/embeddingflowtest.js` covers kind-separated caching and all five identity dimensions; `library/search/test/croatian-retrieval-test.js` covers accented/unaccented skill, Knowledge Tree Q&A, and recipe retrieval.
- These are source changes and test additions only. The new tests have **not** been executed in this session. They must be run on the exact branch SHA using the two focused station filters and the full report-backed master suite. Do not mark them PASS until the report contains their real exit codes and output.

### Required focused verification for the retrieval follow-up

```sh
node tools/check/test_stations.js engine/search-index
node tools/check/test_stations.js library/search
bash tools/check/run-audit-master.sh
```

The master command now records both focused retrieval test groups before the full station suite, then runs the complete checker, page tests, syntax checks and Gradle/JUnit suite; it publishes exact evidence to a report-only branch. A report-upload PASS is not a test PASS. No APK build or device test is requested in this phase.
