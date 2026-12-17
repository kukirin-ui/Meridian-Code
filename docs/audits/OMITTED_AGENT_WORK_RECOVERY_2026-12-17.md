# Omitted agent work recovery audit — 2026-12-17

## Finding

No branch was deleted by the 45-branch audit. The earlier conclusion that the 45-branch audit was complete was nevertheless wrong: it treated the merged Agent 06 PR branch as equivalent to the later `agent-06/gaming-final-audit-20261216` follow-up branch.

The original Agent 06 frontend PR #36 merged `agent-06/gaming-frontend-execution` at `6224c0cc62656838cffdbc3966b5fa4d06884699`. The separate final-audit branch is a descendant of that merge and contains 81 commits after it. Compared with the current integration tree, it has 14 changed paths: nine Gaming paths and five Parallel paths. Those differences must be reviewed semantically; the branch is stale relative to current integration and must not be merged wholesale.

## Confirmed omitted behavior recovered in PR #77

1. `front/gaming/web/gaming-helper.js`: the helper's visibility handler previously rebound only when visible and did not release its telemetry subscription when hidden. It now calls `releaseTelemetry()` on background and rebinds only when visible and the helper panel exists.
2. `front/gaming/web/index.html`: WebGL benchmark previously accepted shader compilation/link failures, did not reject missing shader inputs, did not check context loss or GL errors, and divided by requested duration rather than measured elapsed time. It now validates vertex/fragment compilation, program link, attribute/uniform setup, context state and GL errors; invalid runs return no score and FPS uses the measured interval.
3. `front/gaming/web/index.html`: starting a new benchmark now clears the previous result card; each Run All item clears native metadata before execution; native status `error` ends polling rather than waiting for timeout.
4. `front/gaming/test/corefirsttest.js`: regression assertions now cover helper background release and the benchmark validity/state rules.
5. The Gaming Activity pause/resume, profile watcher ownership, pending restore, Usage Access and permission-path changes were selectively ported earlier in this PR. Current integration's newer Android cleanup is preserved rather than replaced by the stale branch.

## Differences intentionally NOT copied

### Gaming
- The stale branch changed missing CPU/GPU sensor samples back into zero-valued graph points. Current integration correctly preserves unavailable samples; do not regress this.
- The stale branch removed benchmark score units and some shader/link/context/error checks. The valid checks are restored, but the old display implementation is not copied.
- The stale branch describes Android non-Normal thermal status as actual CPU/GPU throttling. That is not equivalent evidence. Current wording correctly distinguishes Android thermal status from measured throttling.
- The stale branch's Smart Gaming profile path drops the current `gpSave()` failure handling and may launch despite failed persistence/synchronization. Keep current fail-closed behavior.
- The stale branch's `ProfileWatchService`, `GamingPhone` and profile UI differ from the current integration. Only missing lifecycle/ownership behavior was ported; current newer worker cleanup and error handling remain authoritative.
- The old profile-plan test contains assertions tied to an older watcher implementation. PR #77 adds current ownership-specific tests instead of copying stale assertions verbatim.
- The stale branch's `FRONTEND_AUDIT.md` is an earlier audit document, not a safe replacement for the current audit. Its useful handoff findings are captured here; it is not copied over current docs.

### Parallel
- The stale branch's `ParallelPhone.java` contains an older hand-built, one-page PDF writer. Current integration uses Android `PdfDocument`, Unicode-capable system fonts, text wrapping and pagination checks. Keep the current implementation.
- The stale Parallel Android audit is older and shorter than current `ANDROID_WORKBENCH_AUDIT.md`.
- `Platforms.java` and `ParallelShell.java` are byte-identical between the stale branch and current integration.
- The stale Parallel bridge test has fewer assertions than current `androidbridgeaudit-test.js`. No test rollback is appropriate.

### Core
- `core/agent-02-uefi-frontend` is an older divergent branch. Its UEFI page changes are superseded by `core/agent-02-uefi-current` and PR #45, already integrated. Current `core-page.js` is byte-identical to the newer branch; current UEFI tests are larger and cover newer contracts. Do not copy the old Core implementation.
- The old Core audit document is superseded by the newer current audit.

### SurfaceFlinger
- `fix/game-bubble-surfaceflinger-capture-20261216` has two changed paths in the branch comparison, but the exact `Scripts.java` and `ScriptsTest.java` blob SHAs are identical to current integration. No source recovery is needed.

## Ten-agent PR disposition

| Agent | Main merged work | Follow-up / status |
|---|---|---|
| 01 — Core Android | PR #39 | Merged; follow-up for Agent 02's `net.probe` contract recorded in PR #39 comments and implemented with PR #45. |
| 02 — Core frontend | PR #45 | Merged from the newer `core/agent-02-uefi-current` branch; stale `core/agent-02-uefi-frontend` superseded. |
| 03 — Chat Android | PR #37 | Share-delivery follow-up PR #43 merged. |
| 04 — Chat frontend | PR #41 | Merged. |
| 05 — Gaming Android | PR #40 | Audit/closeout PR #44 and worker/Isolate follow-up PR #51 merged. |
| 06 — Gaming frontend | PR #36 | Original branch merged; later `agent-06/gaming-final-audit-20261216` follow-up work was not wholly represented by PR #36. Missing valid behavior is recovered in PR #77. |
| 07 — Parallel Android | PR #42 | DNS single-flight follow-up PR #48 merged. |
| 08 — Parallel frontend | PR #38 | Workbench/PDF audit follow-up PR #47 merged. |
| 09 — NullCloud Android | PR #50 | Merged. |
| 10 — NullCloud frontend | PR #49 | Merged. |

PR #76 is a later integration fix for Core async tests and Chat fetch-origin handling; it is part of the current baseline, not a missing agent branch.

## Validation in this recovery PR

- Gaming inline HTML: 14/14 script blocks pass JavaScript syntax parsing.
- Changed Gaming helper and regression test files pass JavaScript syntax parsing.
- Targeted source assertions: helper releases telemetry on background; benchmark clears stale state; vertex and fragment shaders compile; program links; WebGL context loss and GL errors invalidate a run; measured elapsed time is used; native error status terminates polling. All 8 targeted checks pass.
- Termux port-console parser checks: normal log/build/status markers and an empty status marker pass.
- These are source/runtime-slice checks, not a full station suite, Gradle build, APK build, emulator run or physical-device validation.

## Conclusion

The missing work was not a wholesale missing agent merge. It was a set of follow-up commits on a stale descendant branch, mixed with already-integrated Parallel work and older implementations that must not be restored. PR #77 now recovers the confirmed Gaming lifecycle/benchmark gaps and records why the remaining branch differences are superseded or regressions.


## Follow-up shared-function dependency audit

The deeper review confirmed that branch ancestry alone does not establish that a cross-component behavior is correct. The follow-up PRs audit the callers, callees, owners and side effects around the discovered shared paths:

- Core page → Core bridge → Mind/Trust Ledger, playbook owner, Aurora local model/voice owner and Maintenance roster.
- Elevation UI → PairingSession → AdbMdns/Android NSD → ADB manager epoch/socket → PairingConnectionCtx/PairingAuthCtx → SPAKE2/JNI.
- Build Manager UI → envScript → Termux job status/exit marker → runtime env file and Vulkan diagnostics.
- Port Preset UI → useDriver → RADV archive freshness/extraction → loader/ICD file → next port start.
- Core composition → FamilyDataProvider prefix → EngineApi handler → Ask → speed/fit/memory/token/learning/pulse/pack owners.

Agent guidance now requires a transitive dependency-closure matrix, not only a file-level diff or a direct caller search. See \`agent/DEPENDENCY_CLOSURE.md\`.
