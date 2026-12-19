# Meridian Code

**Meridian** is a modular, Android-first software suite organized as independently owned stations and assembled into five Android applications:

- **Meridian Core** — privileged system composition, device services, setup, knowledge and arbitration.
- **Meridian Chat** — local model interaction and the shared family shell.
- **Meridian Gaming** — gaming controls, device telemetry and performance tools.
- **Meridian Parallel** — developer workbench, diagnostics, Fixer and labs.
- **Meridian NullCloud** — research, fetching and local knowledge workflows.

The repository is structured around capability-owned stations. Each station describes its purpose and dependencies in `station.json`, documents its behavior in `CONTEXT.md` and `RULES.md`, and keeps implementation, configuration and tests with the capability where practical. The dependency graph and generated registries are checked rather than maintained as informal conventions.

## Repository map

| Area | Responsibility |
|---|---|
| `kernel/` | Shared primitives and low-level contracts |
| `library/` | Knowledge, profession/competency catalog, cards, retrieval and persistence |
| `fixer/` | Diagnostics, evidence, localization and repair workflows |
| `bus/`, `ports/` | Inter-app messaging and model-port topology |
| `core/`, `engine/` | Core services, model routing and runtime |
| `phone/`, `hardware/` | Android/device integration and hardware capabilities |
| `front/` | Five application experiences and shared Android shell |
| `fetch/`, `cloud/`, `peer/` | Research, network-facing and peer capabilities |
| `care/`, `voice/`, `update/`, `lab/`, `lang/`, `agent/`, `media/` | Supporting capabilities and workflows |
| `tools/` | Generators, validation, build and audit tooling |
| `docs/` | Architecture, ownership, inventory, audits and operating guidance |

The generated station inventory is in [docs/INVENTORY.md](docs/INVENTORY.md). The exhaustive tracked-file and artifact-role classification is in [docs/CODE_CLASSIFICATION.md](docs/CODE_CLASSIFICATION.md). The capability ownership and dependency rules are in [docs/OWNERSHIP.md](docs/OWNERSHIP.md) and [RULES.md](RULES.md).

## Current source of truth

- **Default branch:** `integration-audited`.
- **Current repository status and Git hygiene:** [docs/REPOSITORY_STATUS.md](docs/REPOSITORY_STATUS.md).
- **Branch lifecycle policy:** [docs/GIT_BRANCH_POLICY.md](docs/GIT_BRANCH_POLICY.md).
- **Architecture and integration findings:** [docs/REPOSITORY_AUDIT.md](docs/REPOSITORY_AUDIT.md).
- **Current dated Core and integration reports:** [docs/audits/](docs/audits/).
- **Generated station inventory:** [docs/INVENTORY.md](docs/INVENTORY.md).

Dated handoffs, baseline snapshots and audit progress logs are historical evidence. Their contents should not be interpreted as the live state unless they explicitly identify the current commit and branch.

## Commands

Every command to run on the phone (build, release, model servers, the coding agent's bench, checks) is in
[COMMANDS.md](COMMANDS.md), one line each, kept current by `tools/check/check.py`.

## Validation

Run from the repository root:

```sh
python3 tools/check/check.py --check
python3 tools/integration_audit.py
node tools/check/test_stations.js
gradle test
```

These checks cover different layers; passing one does not imply the others passed. Android SDK/NDK builds, APK installation, Termux execution, model-server behavior, GPU acceleration, Binder/elevation and other device-dependent behavior require the appropriate Android environment and physical-device validation.

Build an individual app with the repository build entrypoint:

```sh
sh tools/build/build-app.sh core
sh tools/build/build-app.sh chat
sh tools/build/build-app.sh gaming
sh tools/build/build-app.sh parallel
sh tools/build/build-app.sh nullcloud
```

A successful static audit or JVM test is not a full product sign-off. See [docs/REPOSITORY_AUDIT.md](docs/REPOSITORY_AUDIT.md) and the dated audit reports for scope and known limitations.

## Engineering rules

1. Read the owning station's context, rules, tests and declared dependencies before changing it.
2. Keep one authoritative owner for each capability; consume it through its declared contract.
3. Update generated documentation through its generator, not by hand.
4. Add or update regression tests with behavior changes.
5. Keep changes scoped, reviewable and isolated on a task branch.
6. Merge only after reviewing the diff and running the relevant checks.
7. Do not claim device validation unless it was actually performed.

## Project status

This repository is actively developed. Treat feature presence, station state, test evidence, successful APK builds and physical-device verification as distinct claims. The inventory and audit documents state the evidence available for each area.

## License

Meridian is free software under the GNU General Public License version 3 ([LICENSE](LICENSE)). Anyone may use,
study, change and share it; a version that is passed on must stay under the same licence, with its source.

Designed and directed by Alen Požun, and written with AI coding agents, as each commit's `Co-Authored-By` line
records. Other people's code in the apps keeps its own licence: see [NOTICE](NOTICE), and Settings › Licences in
every app. Contact: kalyx.solutions@proton.me.
