# Meridian engineering archive and recovery ledger

Last updated: 2026-12-17
Repository: kukirin-ui/Meridian-Code
Preservation target: integration-audited

## Purpose
This file preserves the engineering decisions, test evidence, known limitations, failed approaches, and branch inventory accumulated during the December 2026 consolidation. It is an evidence ledger, not a claim that the entire repository has passed audit.

## Branch policy
- `integration-audited` is the protected integration baseline.
- `core/work` is the intended single general development branch.
- `core/scripts` is the dedicated branch for scripts, test runners, audit tooling, and automation.
- Audit, tests, features, contracts, performance, security, docs, Fixer, coding agents, Code on Request, Media Coder, and other agents are work categories/ownership records, not permanent branches.
- One active engineering agent coordinates changes. Do not create a branch per agent or per feature.
- Do not delete any branch until its unique commits and artifacts have been compared with the preserved integration baseline and archived.
- Never force-update a branch without checking its current SHA and preserving unique work.

## Repository branch inventory captured 2026-12-17
The following remote branches were visible when this archive was prepared:
```
agent-06/gaming-final-audit-20261216
audit/core-gamewatch-transaction-20261217
audit/core-pr85-report-20261217-162544
audit/final-audit-gaming-core-recovery-20261217
audit/gaming-core-termux-end-to-end-20261217
audit/gaming-posture-recovery-20261217
audit/gaming-profile-transaction-recovery-20261217
audit/gaming-watch-state-fields-20261217
audit/gaming-watch-state-fields-current-20261217
audit/gaming-watch-state-fields-final-20261217
audit/health-mind-pulse-deck-20261217
audit/termux-stream-auth-timeout-20261217
core/agent-02-uefi-frontend
core/audit
core/contracts
core/docs
core/features
core/performance
core/scripts
core/security
core/test
core/work
engineering/core-final-audit-20261217
fix/core-knowledge-bridge-async-20261217
fix/game-bubble-surfaceflinger-capture-20261216
gaming/end-to-end-audit-20261217
gaming/final-audit-20261217
gaming/final-integration-20261217
integration-audited
test-reports/audit-final-audit-gaming-core-recovery-20261217-20261217T171345Z-f3b6da3a
test-reports/audit-final-audit-gaming-core-recovery-20261217-20261217T175749Z-1e525059
test-reports/audit-final-audit-gaming-core-recovery-20261217-20261217T180104Z-53a5fc1c
test-reports/audit-final-audit-gaming-core-recovery-20261217-20261217T180320Z-927ada0f
test-reports/audit-final-audit-gaming-core-recovery-20261217-20261217T180842Z-d64263dc
test-reports/audit-final-audit-gaming-core-recovery-20261217-20261217T183224Z-94eb091e
```
This is a point-in-time inventory. Branches may have changed since capture. The report branches may contain test evidence and must be inspected before deletion.

## Consolidation history

### PR #90
- Merged into `integration-audited`.
- Merge commit: `2a07658edafd55bf1f93d91b8b7a333b5bed28f7`.
- https://github.com/kukirin-ui/Meridian-Code/pull/90

### PR #92
- Retargeted to `integration-audited`, marked ready, then merged.
- Merge commit: `8d16da9fe3f913c716eea9acb75d7cccb57bae4`.
- https://github.com/kukirin-ui/Meridian-Code/pull/92

### PR #84
- Closed as superseded by consolidated PRs #90/#92.
- Do not merge its stale branch independently.
- https://github.com/kukirin-ui/Meridian-Code/pull/84

### Prior branch comparison
- `audit/final-audit-gaming-core-recovery-20261217` compared against `integration-audited`: 0 ahead, 5 behind, 0 file differences at the time checked.
- This means no file diff was present; it does not mean branch histories were identical.

## Gaming test assertion corrections carried by consolidated work
These were stale test assertions, not three confirmed product-code defects:
1. Smart Gaming visibility listener: test expected a one-line form, while implementation used `document.addEventListener` with a multiline callback.
2. Benchmark telemetry ownership: test expected direct `MeridianTelemetry.want`, while implementation used a local `telemetry` reference.
3. Malformed-sensor heat guard: test exercised malformed sensor data before setting the 45°C threshold; test setup was corrected.

## Test harness defects and corrections
1. Report self-test initially failed due to ERR trap behavior in command substitution. The runner was corrected; the 18:32 report showed self-test PASS.
2. Gradle/JUnit initially failed to resolve Cargo although preflight `cargo --version` passed. Build configuration/master runner was changed to use an explicit absolute Cargo path. The 18:32 report showed BUILD SUCCESSFUL, 74 tasks, including `:hardware:profiles:test` and `:core:work:test`.
3. Audit suite incorrectly passed JavaScript `tools/check/test_stations.js` to `bash -n`. Fixed on `integration-audited` in commit `1239cf8329d4fd1e96356ad499bf1db16b5bef5d`; JavaScript remains validated with `node --check`.

## Test evidence and limitations
At 2026-12-17 18:32 UTC, tested SHA `3d24d771bb4bde3e35877e4a4597efae9839b217`:
- Gaming station tests: 5/5 passed.
- Core Work station tests: 2/2 passed.
- Gaming page-load test passed.
- Gradle: BUILD SUCCESSFUL, 74 tasks, including hardware profiles and Core Work tests.
- Report self-test passed.
- ADB was unavailable (`adb: command not found`); no Android device acceptance test was performed.
- GitHub Actions for head SHA `c5953f945c783b452c408c86db86260ceef865e8` had `startup_failure`; earlier workflow runs also had startup failures.
- A fresh complete master audit run was NOT performed after commit `1239cf8`. Therefore the aggregate suite must not be reported as passing.
- User does not want APK builds for this audit workflow. Prefer test-only commands unless a build is explicitly requested.

## Related commits on integration-audited
- `1239cf8329d4fd1e96356ad499bf1db16b5bef5d`: shell syntax-check list corrected; JS file no longer passed to bash -n.
- `e22e33a2ecd9f0e5dc9e27fee5cc69339367aa1b`: audit documentation updated with harness defects and caveat that the final shell syntax fix needs a fresh master run.
- `bc56c17b372db62a3e0b3673580b19885ca14e9a`: PR consolidation and superseded PR #84 documented.

## Known operating constraints
- GitHub Actions hosted CI minutes are unavailable/insufficient for dependable use. Do not make hosted CI the only validation path or claim CI passed without evidence.
- Local Termux test execution and saved reports are required.
- Do not request APK builds when test-only validation is intended.
- Do not delete historical branches or test-report branches until their unique content, commits, and evidence are inspected and preserved.
- Never overwrite scripts without tracing callers, side effects, inputs, outputs, and consumers.

## Meridian architecture context recovered from prior conversations
Meridian is an offline-first Android workstation suite with five apps:
- Meridian Core: system authority, arbitration, privileges, shared knowledge, hardware profile, elevation, and system services.
- Meridian Chat: local model serving and chat; historically owns model ports 8080 (primary), 8081 (classify/helper), 8082 (format), with NullCloud fallback 8083. Port 8084 was deprecated.
- Meridian Parallel: engineering workstation, Termux integration, agents, Fixer, diagnostics, Android Lab, and code workflows.
- Meridian Gaming: HUD, game profiles, performance telemetry and SurfaceFlinger integration.
- Meridian NullCloud: offline research studio, source acquisition/scraping, analysis, and knowledge ingestion.

Known architecture concepts and components from prior work (names are historical context; verify current source before assuming implementation):
- Core: Learning Kernel, Trust Ledger, Device Twin, Flight Recorder, ModelGate, IElevationService, SPAKE2 NDK pairing, Hardware Capability Profile and `tlm.phone`.
- Knowledge: SQLite with FTS5, BM25 ranking, TF-IDF cosine, knowledge cards, Knowledge Tree, PATH abstraction, card-index.json.
- Parallel: Engineering Kernel/Engine, Fixer, Termux console, diagnostics, Lab, sandbox, code generation, agent orchestration.
- Fixer-related modules/scripts previously named: `meridian-autofeed.js`, `meridian-gen.js`, `meridian-sandbox.js`, `meridian-diag.js`, `meridian-repair.js`, `meridian-mind.js`, `meridian-codegen.js`, `meridian-bus.js`. Verify exact current locations and ownership.
- Aurora was discussed as a shared Core-owned voice service with wake-word, STT/Ears, Kokoro TTS, interruption and lifecycle responsibilities. Verify implementation status.
- Other discussed areas: Doctor, Mind, Pulse, Deck, ProofGate, Media Coder, Code on Request, Android Lab, research agents. Do not assume every named subsystem is fully implemented.

## Engineering rules going forward
1. One active engineering agent coordinates and executes changes.
2. Trace each affected function from source through callers, contracts, dependencies, and final consumers.
3. Inspect adjacent functions and shared contracts before changing code.
4. Record each resolved issue: symptom, root cause, fix, tests/evidence, commit, and downstream effects.
5. Record failed approaches and why they failed.
6. Keep scripts isolated on `core/scripts`; other engineering work uses `core/work`.
7. Use temporary branches only when necessary; no permanent branch per agent, app, feature, or audit category.
8. Keep Gaming and other app ownership boundaries explicit; do not casually rewrite cross-app code.
9. Distinguish source facts, test results, assumptions, and unverified historical notes.
10. Before integrating, inspect full diff and run relevant test-only validation.

## Branch cleanup status
No remote branch has been deleted as part of this archive operation. The GitHub connector available in this session exposes branch search/create/update but no branch-delete action. Do not imply branch cleanup is complete. After confirming this archive commit exists on `integration-audited`, delete obsolete branches through GitHub's branch UI or an authorized git client, preserving `integration-audited` and any agreed working branches.
