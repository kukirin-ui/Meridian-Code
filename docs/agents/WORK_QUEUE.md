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

## Audit repair pass — report SHA 431f5ba

The Termux report identified four station failures, a Java compile failure, and stale architecture/generated artifacts. Repairs now committed to `engineering/core-audit-completion` after the report baseline:

- Search index: corrected the background log assertion to expect the four-card fixture (three recipe cards plus one Knowledge Tree skill); semantic cache identity and Croatian retrieval tests remain intact.
- Fixer diagnostics: ESLint CLI selection now detects the installed major version and uses the matching no-config flag (ESLint 8: `--no-eslintrc`; ESLint 9+: `--no-config-lookup`).
- Chat native timeout regression: the fixture now forces the loopback custom provider path so it actually reaches the native agent bridge and registers the 15-minute timeout.
- NullCloud late-response regression: the test yields one microtask after starting Write so the model request is in flight before Stop is issued; it then verifies the late callback cannot publish a draft.
- Cloud Java tests: corrected over-escaped JSON literals in `ChatClientTest.java`, which were preventing Java compilation.
- Router: recipe lookups now read the exported `window.MeridianKnowledge` object rather than an undeclared lexical global.
- Architecture (corrected ownership pass): the first move exposed that the port-preset and stop-port JavaScript adapters were also Chat page code, not engine-owned browser services. Moved `chat-engine-port-preset.js`, `ports-page.js`, `preset-from-page.js`, and `chat-engine-stop-port.js` into `front/chat-kit/web/`; updated the Chat asset map; removed those page adapters from `engine/port-preset/web/` and `engine/stop-port/web/`. Their station manifests no longer depend on the Chat page. `front/chat-kit` now declares the actual lower-level runtime dependencies (`bus/ports`, `hardware/cpu-clusters`, `hardware/system`, `kernel/page`, `kernel/text`, `phone/termux-jobs`).
- Agent stop intent: added the `agent.turnState` page capability. Agent Actions now reads stop intent through that handoff instead of probing an upward global.

**Not yet re-run:** all changes above are source edits on the engineering branch. The four focused station tests, Gradle/JUnit, `tools/check/check.py`, JS dependency report generation, manual/inventory/CI-path generators, and full master audit must be re-run against the latest branch SHA before merge. Do not treat the previous report as evidence for the new SHA.

### Required generated-artifact refresh before the next master audit

```sh
python3 tools/gen/registry.py
python3 tools/check/jsdeps.py --declare
python3 tools/check/jsdeps.py --check  # inspect; do not baseline new upward/loop edges
python3 tools/check/jsdeps.py          # regenerate docs/baseline only after the diff is understood
python3 tools/gen/manual.py
python3 tools/gen/genstations.py
python3 tools/gen/ci_paths.py
python3 tools/check/check.py --check
```

Review and commit only the generated changes produced by these commands; then run the report-backed master suite. Keep the report branch separate from the engineering branch.

### Follow-up architecture ownership correction (latest)

The Termux JS dependency output correctly caught that the initial adapter move was incomplete: chat-engine-port-preset.js still consumed Chat's meshTuneFor and related page state while being registered under engine/port-preset. The same ownership issue applied to the Ports settings page and its preset bridge, and the Stop Port adapter was Chat page integration rather than an engine page API.

The complete ownership correction is now committed on engineering/core-audit-completion:

- Moved chat-engine-port-preset.js, ports-page.js, and preset-from-page.js from engine/port-preset/web/ to front/chat-kit/web/.
- Moved chat-engine-stop-port.js from engine/stop-port/web/ to front/chat-kit/web/.
- Updated Chat's asset manifest to load all four files from their new owner.
- Removed the four old engine-owned copies.
- Removed the page dependency lists from engine/port-preset/station.json and engine/stop-port/station.json.
- Made front/chat-kit/station.json own the lower-level browser dependencies used by these adapters.

This is a source/ownership correction, not yet a passing-test claim. Regenerate the registry, JS coupling report, manual, station inventory and CI path filters from the latest branch, inspect the generated diff, then run the focused and full audits on that exact SHA.
