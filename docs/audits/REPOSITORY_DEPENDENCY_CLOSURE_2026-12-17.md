# Meridian-Code repository and dependency-closure audit — 2026-12-17

## Baseline

- Repository: \`kukirin-ui/Meridian-Code\`
- Audited integration branch: \`integration-audited\`
- Baseline commit: \`70bf1f34df88025d5eb4b948a808ea8f190f6a41\` (after PR #76)
- Branch inventory: 45 total branches (integration plus 44 work branches); 41 work branches already ancestors of the integration head; three divergent branches received semantic inspection and selective recovery; no branch was deleted or force-pushed.
- Recovery PR: #77. Follow-up dependency-closure PRs: #78, #79 and #80. All remain open; none was merged by this audit.

## Repository documentation structure

A recursive Git tree inventory at the baseline found:

- 169 station manifests.
- Every station has \`CONTEXT.md\`, \`RULES.md\`, \`run\` and \`check\`.
- 967 Markdown files total.
- 190 \`RULES.md\` files; none are empty or placeholder-sized.

The changed-scope documentation was reviewed and updated in the relevant PRs: Core, Elevation, Build Manager, Port Preset, Router, ownership, branch recovery and agent execution contracts. This is a structure-wide inventory plus a scoped content audit, not a claim that every paragraph in all 967 Markdown files was individually line-reviewed.

## Confirmed defects and submitted repairs

### Core page/bridge composition — PR #78
- \`knowledge.state\` synchronously aggregated Mind counts, Trust totals, upkeep and Fix-library statistics during redraw.
- \`playbooks.state\` synchronously read Mind/playbook data on the EZ page.
- Aurora state could open/inspect the local Rust learner and voice/model state synchronously.
- \`roster\` queried package metadata, shared crash/check-in/port records and could append Trust Ledger transitions synchronously.
- Added dedicated executors, async \`start\` calls, cached loading/error states, mock parity and UEFI regressions. Updated Core CONTEXT/RULES and the call-chain audit.

### Elevation pairing lifecycle — PR #79
- \`PairingSession.succeed()\` could accept a success after \`cancel()\` had already won, due to the success path not checking cancellation.
- Added a synchronized \`PairingOutcome\` terminal gate and serialized discovery notification with cancellation.
- Preserved the existing 14-point PairingSession/Elevation/ADB/mDNS/SPAKE2/JNI/manifest source audit and added three cancel-race checks.
- Added a JVM state-machine test with 500 concurrent cancel/success races.

### Build Manager, Port Preset and Engine Router — PR #80
- Environment apply previously cleared \`envDirty\` without verifying the Termux shell exit code; \`termuxRun.ok\` only means the job ended and was not lost.
- Optional Vulkan diagnostics could mask a required write failure or turn a successful write into a false failure. Environment script now uses \`set -e\`, with optional diagnostics non-fatal.
- Per-port RADV selection previously reused an old driver without checking for a newer archive and could report a completed nonzero Termux job as success. It now checks freshness, validates a temporary extraction and atomically replaces the library; actions parse \`exit N\`.
- The \`engine.*\` dispatcher was registered inside Router, coupling Router to Core's \`FamilyDataProvider\`. Registration now belongs to \`CoreApp.wire\`; Router is a provider-independent handler and warm-up entry point.

## Validation and blockers

- Core UEFI changed JS sources and Elevation/Engine/Port Preset test sources pass JavaScript syntax parsing.
- The Elevation lifecycle source-contract test was executed against current branch files: 17/17 checks passed.
- The Port Preset driver and Engine Router composition source-contract tests were executed against current branch files: 5/5 and 8/8 checks passed.
- The PairingOutcome Java class was compiled and exercised locally: three deterministic state tests plus 500 concurrent cancellation/success races passed.
- Build Manager \`envApplied\` and Port Preset \`exitCode\` helpers were exercised with success, nonzero exit, missing-driver and lost-job fixtures. The generated RADV env script was checked to retain an existing driver when no newer archive exists.
- The supplied \`Meridian-Code.tar\` is older than the current GitHub baseline. Its local \`check.py --check\` reports stale generated artifacts and missing RULES content that are different in the current GitHub tree; its local Core UEFI runner also lacks Acorn and contains old expectations. Those archive results are not attributed to the current branch.
- \`core-docs.py\` passed on the mounted archive, but this is not a substitute for running current checks on the current GitHub head.
- GitHub Actions runs for this repository end in \`startup_failure\` with zero jobs; no full current CI pass exists. Gradle/Android builds, emulator runs, physical device tests, Android NSD and Vulkan runtime tests remain unverified.

## Completion status

**Complete with named blockers — audit and source repairs are submitted in PRs #77–#80; they are not merge-validated.** Do not merge until a working CI workflow is restored and the full station/Gradle/device checks run against the exact PR heads.
