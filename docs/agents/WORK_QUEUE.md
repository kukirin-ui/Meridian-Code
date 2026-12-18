# Meridian engineering work queue

Updated: 2026-12-18
Repository: kukirin-ui/Meridian-Code
Canonical integration branch: integration-audited
Single active engineering branch: engineering/core-audit-completion

## Completed and merged

- PR #94 merged into integration-audited.
- Merge commit: fd6f25dac9999395450510970a92abe5eab4b763.
- Engineering branch fast-forwarded to the merge commit.
- PR #94 includes the station/document structure repairs, generated registry/manual/inventory updates, download/PDF/Gaming station rules, art checker compatibility, and the original ten reported test corrections/implementation changes.
- Mind writer-lock assertion updated to recognize the current explicit if/else implementation while retaining the actual writer-lock assertion. The merged integration version of library/mind/test/fourdbtest.js contains the updated assertion.

## Evidence available

- The old Termux test run at source SHA 4b4cece54cff506bea10996310cd85d5e2bf562a is stale relative to merge commit fd6f25dac9999395450510970a92abe5eab4b763. Its 13-failure count must not be attributed to the merged tree without rerunning.
- The old checker output of 27 errors is also from that pre-merge source snapshot.
- Local uploaded snapshot at synthetic SHA 55b7476d941e8d722433c914b12b2d1b405c1b85 is not the GitHub merge commit and is not authoritative for merged-tree verification.
- On that local snapshot, python3 tools/integration_audit.py returned RESULT: 0 failures, 0 warnings.
- On that local snapshot, node library/mind/test/fourdbtest.js returned all passed.
- On that local snapshot, python3 tools/check/check.py --check reported six errors because tools/node_modules/eslint-scope was absent in this separate environment. Termux later confirmed acorn, eslint-scope, esrecurse and estraverse are installed there.
- The full station runner on the local snapshot exceeded the execution time limit while running agent/coder tests; this is NOT a test pass or a confirmed code failure.

## Remaining work — mandatory order

1. Re-run the repository checks and the complete station suite on the exact merged commit fd6f25dac9999395450510970a92abe5eab4b763 (or a descendant of integration-audited). Record exact SHA, command, exit code and full output. Do not reuse the pre-merge 13/27 counts as current.
2. If any station tests still fail, extract every failing test name and full stdout/stderr. Trace each failure to its owning source and all affected callers/consumers. Fix implementation defects; update a test only when the test contract is demonstrably stale. Add/retain regression coverage.
3. Re-run focused failing tests, then the full suite. Distinguish timeout, missing dependency, environment limitation and assertion failure.
4. Re-run python3 tools/integration_audit.py and python3 tools/check/check.py --check on the same SHA. Regenerate stale generated artifacts only with their source generators.
5. Review the complete diff against integration-audited, update each changed station's CONTEXT.md/RULES.md, then open and merge the follow-up PR. Record merged=true and the merge SHA.
6. Gradle/Rust/Android device checks remain separate evidence classes. Run locally where the complete toolchain exists; otherwise mark NOT RUN with the exact environment blocker.

## Do not

- Do not mark the stale 13-failure or 27-error outputs as current.
- Do not remove, weaken, skip or fake tests to obtain a green result.
- Do not commit node_modules or machine-specific dependency caches.
- Do not claim a merge, test pass, build or device result without its exact GitHub/test evidence.
- Do not create parallel agents or competing feature branches.
