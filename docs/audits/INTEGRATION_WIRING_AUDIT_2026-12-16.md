# Integration and wiring audit — 2026-12-16

## Scope and method

Reviewed the current default branch `integration-audited` at the audit baseline (commit `20640403cc8dc33de472c5c14c5015e69422fa35`), repository branch inventory, open/closed pull requests, recursive Git tree, station inventory, Gradle configuration, CI workflow, phone build scripts, and Core's Android/WebView bridge.

This is a repository/source integration audit. It is not a claim that the APKs were installed or exercised on a device. No source was changed merely to make an uncertain integration look complete.

## Executive result

- Default branch: `integration-audited`.
- Open pull requests at audit time: none.
- Station registry: 169 stations; 164 marked `built`, 5 marked `merged`, 0 planned, 0 proposed.
- Evidence inventory reports 1 built station without evidence: `library/mind`. This is a verification gap, not proof that its implementation is absent.
- All five app entry points are present in the station inventory: Chat, Core, Gaming, NullCloud, Parallel.
- Core's UEFI navigation and Termux connection work from PRs #1 and #2 are already present in the default branch. The old feature branches are ancestors/stale histories, not missing features to merge again.
- Core documentation audit PR #3 is also merged.
- The older documentation-alignment branch is divergent and stale. Its principal Fixer source files and most associated tests are byte-identical to the default branch; it must not be merged wholesale.
- CI is currently non-diagnostic: the latest run has zero jobs and ends in `startup_failure`. The same pattern appears repeatedly in recent runs. This is a workflow/runner startup failure, not a reported failing test.

## Branch and pull-request reconciliation

| Branch / PR | State relative to default | Conclusion |
|---|---|---|
| PR #1 `feature/core-uefi-navigation-termux` | PR merged; branch now behind | UEFI navigation and Termux page are already integrated. |
| PR #2 `fix/core-termux-connect-ui` | PR merged; branch has old divergent history | Termux Connect/Reconnect, asynchronous bridge, bounded RUN_COMMAND handshake and docs are already integrated. Do not merge the stale branch again. |
| PR #3 `audit/core-docs-2026-12-16` | PR merged; branch has old divergent history | Core docs/comments audit is already integrated. |
| `audit/documentation-alignment-2026-12-15` | Diverged (53 ahead / 14 behind in GitHub compare) | Do not merge wholesale. The checked Fixer implementation files (`ReadOnlyGuard`, `Program`, `CauseRanker`, `Cause`) and their tests were compared with the default branch; the production files and most tests are identical. Its Program test is older than the default branch version. |
| `claude/cleanup-ci-mesh-setup-tools` | Behind default | No unique commits to integrate. |
| `audit/core-docs-2026-12-16` | PR #3 already merged | Historical branch only. |

No currently open PR or confirmed unmerged functional feature was found in the repository branch list.

## Integration map

### App composition

The station inventory lists the app-level dependency roots as:

- `front/chat`: agent turn, bus link, care health, cloud completion/platforms, Core secrets, model store, fetch, shell/theme, device and network/Termux services, setup, voice.
- `front/core`: Core work/settings/secrets/ledger/constitution/reasoner, care and survival, ports, engine router/fit/speed predictor, knowledge stores, hardware/memory/battery, Termux jobs/elevation, theme/shell, mesh, voice, Fixer checks, and related platform services.
- `front/gaming`: shell, apps/device actions, task killer, system/battery, benchmark/network/game overlay/profile and QR support.
- `front/nullcloud`: shell, apps/device actions, fetch/download/PDF/studio and tasks.
- `front/parallel`: shell, apps/device actions/files, fetch, voice, hardware and lab VM.

The station registry and generated inventory are the current declared dependency map. A dependency listed in `station.json` is a build/dependency edge; it does not, by itself, prove every user-facing control is reachable. Conversely, a station with no `used by` edge may still be reached from page code, generated registries or runtime discovery.

### Core bridge

The inspected `CoreActivity.answer()` switch exposes concrete routes for health/maintenance, setup, Termux connection and install state, diagnostics, care, learning, survival, network probe, platform profile/build, model ports, port start/stop, model/catalog/progress/search/change/undo/get/files/fit, and further Core operations.

The page declares the intended boundary: synchronous `MeridianCore.call` for quick operations and asynchronous `MeridianCore.start` for long operations. Core's page is hosted by `CoreActivity`; the bridge is not a separate app or an implicit JavaScript global.

This static review confirms the bridge entry points exist. It does not establish that every page control has been exercised against a real Android runtime. The next verification must be a device smoke test covering each tab/action and the failure paths.

### Build composition

- `settings.gradle` discovers station projects from `station.json` plus `src/main/java`.
- `build.gradle` derives project dependencies from each station's `after`, adds `jvm_only` and `test_with` dependencies, and configures Java compilation with release 11 on a Java 17 toolchain.
- The CI workflow has separate station/check, Java test and Rust validation jobs.
- `tools/build/phone-build.sh` builds Core alone or all five APKs, verifies the APK ZIPs and Core's ARM64 Translator library, and intentionally does not sign, publish, bump versions, install packages or delete old APKs.
- `phone-build-core.sh` is a thin Core-only entry point.

The build scripts' existence is verified; an Android build was not run as part of this source-only audit.

## Findings and follow-up

### 1. CI startup failure blocks trustworthy integration status — high priority

The latest workflow run for the audited commit is `49784539876`, conclusion `startup_failure`, with zero jobs returned by the jobs endpoint. Recent runs show the same startup-failure pattern. Because no job starts, none of the station checks, Java tests or Rust checks can be considered passed or failed from these runs.

**Action:** repair the GitHub Actions runner/workflow startup configuration before treating CI as a merge gate. Inspect the repository's `MF_RUNNER` variable and runner availability/labels first; the workflow uses `vars.MF_RUNNER || 'ubuntu-latest'` for its jobs. Do not silently remove the custom runner setting without confirming why it exists.

### 2. One built station has no inventory evidence — medium priority

The generated inventory marks `library/mind` as built with no evidence. The inventory says this station owns the Mind store and is depended on by several other stations, so its status matters.

**Action:** add a focused test or explicit verifiable evidence for the Mind station, then regenerate and check `docs/INVENTORY.md`.

### 3. Station dependency edges are not a full runtime call graph — medium priority

The registry gives declared build/ownership dependencies, but UI reachability and Android bridge calls also exist in JavaScript, Java, generated assets, and runtime service discovery.

**Action:** keep the existing generated dependency checks, and add/maintain explicit page-action-to-bridge contract tests for every app. For Core, assert that each literal `call()`/`start()` method used by the page is handled by `CoreActivity`, and that each user-visible action has a reachable route. The existing page-load tests do not alone prove Android bridge behavior.

### 4. Old branches are not safe merge candidates

The remaining audit/documentation branches contain histories that have diverged from the default branch. The inspected Fixer source implementations already match the default branch; wholesale merges would reintroduce stale history and create unnecessary conflicts.

**Action:** close/archive stale branches after confirming no unreviewed local work remains. Do not cherry-pick files whose blob hashes already match the default branch.

## Verification boundary

Verified from GitHub source metadata and file contents:
- current default branch and branch heads;
- no open PRs;
- merged state of PRs #1–#3;
- station inventory counts and declared app dependency roots;
- selected Core bridge routes;
- Gradle station discovery/dependency rules;
- phone build script behavior by source inspection;
- CI startup failure and zero jobs for the latest run;
- equality of the inspected Fixer production files across the divergent audit branch and default branch.

Not verified in this audit:
- execution of `tools/check/check.py` on a working checkout;
- Gradle/JUnit or Rust test results;
- APK build, install, permissions or runtime behavior on a phone;
- end-to-end UI action coverage for all five apps;
- whether the missing `library/mind` evidence can be supplied by an existing untracked/local test.

No claim of a passing build or passing CI is made.
