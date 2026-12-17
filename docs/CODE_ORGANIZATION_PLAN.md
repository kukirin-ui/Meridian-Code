# Code organization plan — category separation without breaking station ownership

**Baseline:** `4289758e8c6d4cc61a85110bc52973937c18ccc6`  
**Scope:** 169 stations and 3,448 tracked files.  
**Status:** architecture plan; no bulk file moves are implied by this document.

## Goal

Keep the repository capability-oriented at the outer level and category-oriented inside each capability. A station remains the single owner of a capability; its implementation is internally divided by responsibility. This avoids a global `services/` or `functions/` folder that would mix unrelated app domains and make dependency direction harder to enforce.

## Target layout inside a station

The outer station contract stays unchanged: `station.json`, `CONTEXT.md`, `RULES.md`, `run`, `check`, `src/`, `web/`, `conf/`, `data/`, `test/`, and `log/`.

For Java/Kotlin production code, use packages under the station's existing source set:

| Package role | Responsibility | Rule |
|---|---|---|
| `contract` | interfaces, DTOs, typed events, stable inputs/outputs | no Android or UI dependency |
| `policy` | decisions, permission rules, invariants, arbitration | deterministic and unit-testable where possible |
| `function` | pure calculations, parsers, transforms, ranking algorithms | no lifecycle or I/O ownership |
| `service` | orchestration, lifecycle, queues, workers | depends on contracts and policies; owns cancellation |
| `adapter` | Android, Termux, JNI, model runtime, filesystem, network | isolates platform/provider APIs |
| `store` | persistence, schema, migrations, cache/index access | one authoritative writer per dataset |
| `diagnostic` | evidence, health checks, trace and recovery reporting | must not silently mutate production state |

These are package roles, not mandatory empty directories. Create a package only when the station has code in that role. Keep public API small and name files after the capability, not generic words such as `Utils`, `Common` or `Manager`.

For browser code, keep the current station-owned `web/` boundary and split by actual runtime responsibility when extraction is safe:

- `web/ui/`: view rendering, templates and styles;
- `web/controller/`: page state and user interaction;
- `web/adapter/`: Android bridge, bus, storage and browser boundary;
- `web/contract/`: typed message shapes and event names;
- `web/function/`: pure formatting, parsing and calculations.

Do not create these directories as a mass migration. Existing standalone scripts and inline scripts stay in place until their imports, load order, CSP assumptions, bridge names and app packaging are mapped and tested.

Data placement remains:
- `conf/`: editable configuration, policy tables, schemas and presets;
- `data/`: station-owned domain data and static catalogues;
- `src/main/resources/`: build-time resources packaged with the station;
- `src/test/resources/` and `test/fixtures/`: test-only fixtures;
- `log/`: runtime output only, never canonical product data.

## Cross-station ownership

| Capability | Owner | Consumers must use |
|---|---|---|
| Shared app/Core messages and port topology | `bus/` | typed bus/port contract |
| privileged shared operations and arbitration | `core/` | Core work/service API |
| device reads, capability profile and game profile ownership | `hardware/`, `phone/` | one declared reader/bridge contract |
| model selection, routing, residency and server lifecycle | `engine/`, `ports/` | model/port contracts |
| Knowledge Tree, Mind, retrieval and persistence | `library/` | canonical library API; no duplicate stores |
| diagnosis, fault localization and repair | `fixer/` | evidence and repair contracts |
| Android and Termux boundary | `phone/` | narrow adapter API |
| app-specific interaction | `front/<app>` | that app's own controller and bridge |
| shared shell and visual system | `front/shell`, `front/theme` | shared shell/theme contracts |
| research ingestion and cache | `fetch/` | fetch/cache contracts |
| optional provider/network integration | `cloud/` | optional adapter with offline fallback |
| native portable algorithms | `native/`, `kernel/rust` | JNI/native contract and parity tests |

A consumer must not copy an implementation to avoid a dependency. If the owner is too high in the dependency graph, extract a genuinely lower-level contract/primitive and update `station.json`, `tools/check/layers.json`, the generated registries and tests together.

## Required migration method

Every proposed move is a small, independently reviewable change. For each symbol/file:

1. Identify the current source of truth and owning station.
2. Find every caller, reflection/string lookup, generated reference, Android manifest/resource reference, WebView script inclusion and build/packaging rule.
3. Classify it as contract, policy, pure function, service, adapter, store, UI or diagnostic.
4. Decide whether it is misplaced or merely has an unclear name. Do not move a file only to match a category label.
5. If ownership changes, update the station dependency metadata and all affected Java `after` / web `web_after` edges.
6. Move with history-preserving Git rename where possible; update all references in the same commit.
7. Add a regression test that checks behavior and public contract, not exact source formatting.
8. Run station tests, `tools/check/check.py --check`, `tools/integration_audit.py`, page-load checks, Gradle/JUnit and affected app builds.
9. Record the old path, new path, owner, consumers, tests and evidence in the audit report.
10. Stop if the dependency closure is incomplete; do not delete the old implementation until all consumers are migrated and parity is proven.

## Execution order

### Phase A — repository-wide map
- Maintain `docs/CODE_CLASSIFICATION.md` as the exhaustive tracked-path register.
- Keep `docs/INVENTORY.md`, `docs/OWNERSHIP.md`, station metadata and dependency layers synchronized.
- Distinguish source, generated output, fixtures, vendor code, product data, tests and documentation.
- Mark uncertain semantic roles as review-required instead of guessing from filenames/extensions.

### Phase B — shared boundaries
- Audit `kernel/`, `bus/`, `phone/`, `hardware/` and `core/` for duplicate readers, bridges, runners, stores and policy implementations.
- Confirm the one authoritative owner and the complete source-to-consumer path for each shared capability.
- Keep app screens out of privileged implementation and keep platform APIs behind adapters.

### Phase C — high-value product systems
- Audit Chat and Parallel first because they have the broadest orchestration and developer workflows.
- Follow Coding Agent, Fixer, error generation, model routing, Termux execution, diagnostics and multitasking from trigger to final result.
- Preserve Gaming as a focused app; do not expand it into a second Core or telemetry owner.
- Keep NullCloud's fetch/research capabilities independent from cloud-provider availability.

### Phase D — internal package separation
- Extract clear contracts and pure functions before moving lifecycle services.
- Separate Android/Termux/JNI adapters from portable logic.
- Split very large web pages only after script dependency/load-order checks prove the extraction safe.
- Introduce Rust only for portable, deterministic, performance-sensitive shared algorithms with JVM/JS parity tests and a clear native boundary.

### Phase E — verification and cleanup
- Run static repository checks and all station tests.
- Run Gradle/JUnit and Cargo host tests with the correct host target/toolchain.
- Build each affected APK and validate installation/runtime on the phone.
- Verify standalone mode, suite-connected mode and fully offline mode.
- Remove old paths/branches only after all consumers, generated outputs and tests are verified.

## Protected constraints

- Do not restructure or rewrite `library/mind` / Knowledge Tree during unrelated classification.
- No Smali implementation. Keep Android code in supported Java/Kotlin/NDK/Rust paths.
- Do not add a second implementation of an existing capability to satisfy folder symmetry.
- Do not introduce cloud/provider dependence into offline-first paths.
- Do not mark an app or station complete based only on static tests; distinguish host, build, install and device evidence.
- Do not merge or delete branches as part of a classification pass.

## Acceptance criteria

- Every tracked path has a deterministic first-pass artifact role and a capability owner.
- Every production symbol has one authoritative owner and a documented contract where consumed cross-station.
- No undeclared dependency, duplicate implementation, broken generated copy or package/asset omission is introduced.
- Tests verify externally observable behavior and source-to-consumer wiring.
- The five apps retain standalone behavior and gain shared capabilities only through declared contracts.
- Offline behavior, operation status, cancellation, failure and recovery are explicit where applicable.
- Every move is traceable from its old location through all callers to its new implementation and tests.
