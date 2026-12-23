# MERIDIAN MASTER — complete product, architecture, implementation and operating guide

> **Purpose:** This is the top-level map and operating contract for the complete Meridian project. It describes the product as a whole, the five Android applications, shared capability domains, the repository, major systems already present, their ownership boundaries, development and verification rules, and the work still requiring evidence. It is not a substitute for station-level specifications: the owning station's `CONTEXT.md`, `RULES.md`, `station.json` and tests remain authoritative for implementation details.

**Repository:** `kukirin-ui/Meridian-Code`  
**Integration branch:** `integration-audited`  
**Product:** Meridian Suite / Meridian Family  
**Operating model:** one human owner and one coding partner (ChatGPT); no parallel agents or delegated agent teams.  
**Primary development environment:** Android phone + Termux; offline-first, local-first.  
**Document rule:** distinguish product intent, source presence, test evidence, successful APK build, and physical-device validation. They are five different things.
**Working agreement:** this guide assumes one human owner + ChatGPT, Croatian conversation with the owner, and evidence-backed repository work. Product modules under `agent/` remain valid product capabilities; they are not parallel development agents.

---

# 1. What Meridian is

Meridian is a modular, Android-first, offline-first AI workstation and device-control suite. It turns an Android phone into a local development, AI, research, diagnostics, knowledge and gaming environment. It is composed of five independently launchable Android applications that become one coordinated family when connected:

1. **Meridian Core** — central system control, composition, policy, shared state, setup, knowledge, trust, health and arbitration.
2. **Meridian Chat** — local AI conversation, model interaction, rooms, history, attachments, tools and the shared family interaction surface.
3. **Meridian Gaming** — gaming dashboard, device/performance controls, profiles, telemetry, benchmarks and game-focused tools.
4. **Meridian Parallel** — mobile developer workbench: Console, Files, Planner, Fixer, Debugger, Labs, Coder, Sandbox and Media workspaces.
5. **Meridian NullCloud** — local/private research studio: source fetching, PDF and page extraction, caching, citations and knowledge workflows.

The suite is not five copies of the same application and not five competing AI engines. Each app has its own user experience and declared dependency closure. Shared capabilities have one authoritative owner and are exposed through explicit contracts. Core composes and arbitrates the family; it does not absorb every implementation into one monolith.

## 1.1 Product principles

- **Local-first and offline-capable:** core workflows should remain useful without a cloud account or remote AI service. Network-facing features are explicit capabilities, not hidden requirements for local work.
- **Phone as workstation:** Android provides the UI, permissions, lifecycle and device integration; Termux hosts appropriate long-running Linux tools and local processes.
- **One capability, one owner:** one implementation per shared responsibility, consumed through contracts.
- **Composable stations:** small, documented vertical slices are assembled into apps through declared dependencies.
- **Independent apps, connected family:** each APK remains separately launchable; connected apps share Core services, data, model routing and policy.
- **Evidence over claims:** a station marked built is not automatically proven on a physical phone.
- **Safe and inspectable actions:** diagnostics can inspect; modifications require explicit approval and traceable evidence.
- **No silent cloud dependency:** local data and models remain local unless the user deliberately invokes a network capability.

## 1.2 What Meridian is not

- It is not a cloud-only chatbot.
- It is not five separate model runtimes selected independently by five apps.
- It is not one giant Core module containing all code.
- It is not an autonomous repair tool that silently executes arbitrary commands.
- It is not proven complete merely because the repository compiles or static checks pass.

---

# 2. The five applications

## 2.1 Meridian Core — the system control plane

**Source:** `front/core/` plus Core-owned services in `core/` and the shared domains Core composes.

Core is the suite's privileged Android application and composition root. The current launcher is `com.meridian.core.CoreActivity`; the Application/composition root is `com.meridian.core.CoreApp`. Core is not the same Activity as the four family apps that use `front/shell`.

Core brings together shared services and exposes controlled routes to the family. It coordinates system state, setup, health, maintenance, privilege, trust, model-port operations, device services, knowledge, voice and other family capabilities through their actual owners.

The current Core page is a UEFI-inspired setup/control environment:
- EZ Mode and Advanced Mode;
- Main: overview, look and about;
- Device: platform and monitor;
- Models: model ports and boot/runtime state;
- Health: health and survival;
- Knowledge;
- Apps / family roster;
- Theme and Theme Studio;
- Voice / Aurora;
- System: Termux, setup, upkeep, learning, network and security;
- Save & Exit for staged settings and publication.

The Core page has asynchronous lanes for long operations. Long work is submitted through `MeridianCore.start`; synchronous `call()` rejects operations classified as long-running. Bounded queues and explicit busy/retry results protect the WebView caller thread. Core's bridge and executors must respect Activity lifecycle and shut down on destruction.

Core-owned areas include:
- `core/constitution`: policy/rules, proof proposals and verification;
- `core/ledger`: trust decisions and hash-chain ledger;
- `core/reasoner`: model-free diagnosis and next-check selection;
- `core/secrets`: secret handling, scanning rules and backup allow-list;
- `core/settings`: validated family settings;
- `core/work`: shared work service, Termux job execution, model wake/routing composition, task leases and related orchestration.
- `front/core`: Core app, CoreApp composition root, CoreActivity bridge and UEFI page.

`core/hub` is marked merged/migration evidence, not a second runtime hub. Read `core/CONTEXT.md` and `front/core/CONTEXT.md` before changing Core.

## 2.2 Meridian Chat — local AI and family interaction

**Source:** `front/chat/`, `front/chat-kit/`, shared shell and the stations that own its services.

Chat is the primary conversation experience for local models. Its product surface includes:
- conversations, rooms, history and turn lifecycle;
- local model selection through shared routing (never direct port selection by page code);
- attachments and Android share intents for text, images and files;
- model status, port windows, speed/fit information and tuning UI;
- knowledge and learned-card workflows;
- tool/action integration and research hand-off;
- voice-related family integration;
- shared family status and Core connectivity;
- local storage and conversation rendering.

The old monolithic Chat JavaScript was split into station-owned files and assembled through `front/chat/web/assets.json`. Keep each web asset in its owner; do not reintroduce a giant duplicate `chat.js`. The Android family shell owns Activity lifecycle and common bridges; Chat contributes its own ShellApp/bridge and page.

Chat asks Core/shared owners for model route, fit, memory, speed, port state and work. It does not choose a port, start a llama-server independently, or duplicate the Engine router. When Core is unavailable, behavior must follow the explicit documented fallback contract; never silently introduce a competing runtime.

Read `front/chat/CONTEXT.md`, `front/chat-kit/CONTEXT.md`, `engine/CONTEXT.md`, `agent/turn/CONTEXT.md` and the relevant owner station docs.

## 2.3 Meridian Gaming — gaming, device and performance

**Source:** `front/gaming/` plus `hardware/`, `phone/` and shared shell services.

Gaming is the gaming-focused control and monitoring experience:
- Home and gaming dashboard;
- Hardware and System views;
- Battery and device status;
- game discovery/profile management;
- Smart Gaming and performance posture;
- benchmarks and speed tests;
- game bubble / overlay;
- network status and speed;
- support, tools and settings;
- security-related device controls where permitted.

Ownership is deliberately split:
- Gaming owns its app UI, GamingShell/GamingPhone/GameScan and app-specific profile behavior.
- `hardware/` owns shared hardware readers, measurements, battery, system facts, game bubble, profiles, CPU clusters and memory/performance capabilities.
- `phone/` owns device actions and Android/Termux access.
- Core's GameWatch/profile owner takes precedence when connected; Gaming must not run a competing watcher.
- Display refresh rate is not measured game FPS. A requested FPS cap is not a measured live FPS value. SurfaceFlinger-derived readings require the correct privileged path and device validation.

Read `front/gaming/CONTEXT.md` and the exact hardware/phone owner docs. Do not copy shared telemetry or profile logic into Gaming.

## 2.4 Meridian Parallel — mobile developer workbench

**Source:** `front/parallel/` and the shared developer capabilities it composes.

Parallel is the IDE/workbench application for developing and maintaining software directly on Android. Its product workspaces include:
- Console and Termux command workflow;
- Files and project navigation;
- Planner and sequential plans;
- Fixer diagnosis and repair review;
- Debugger / trace-debug;
- Labs and Android test workflows;
- Coder / project coding workflows;
- Sandbox and reproduction;
- Recipes and reusable verified fixes;
- Media workspace;
- phone/device controls and diagnostics.

Parallel is the main UI consumer of Fixer and Lab, but it does not own their shared implementations. Its page delegates:
- diagnosis/repair to `fixer/*`;
- code generation and constrained repair proposals to `fixer/code` and related stations;
- reproduction and recipes to `fixer/repro` and recipe owners;
- debugger behavior to `fixer/trace-debug`;
- Android testing to `lab/android` and `lab/lab`;
- media to `media/stage`;
- project coding orchestration to `agent/coder`;
- Termux and device actions to Phone/Core owners.

Parallel's owner-scoped Termux fallback is not a second global scheduler. Core-backed long jobs use shared `MeridianJobs`; fallback jobs require a validated owner key and generation so stale UI cannot cancel another station's job. Destructive or project-modifying commands require explicit confirmation.

Read `front/parallel/CONTEXT.md` and all relevant owner station docs.

## 2.5 Meridian NullCloud — research and local knowledge studio

**Source:** `front/nullcloud/`, `fetch/`, `cloud/`, `library/` and shared shell.

NullCloud is the local/private research workspace. The name does not mean that every workflow requires a cloud service. Its capabilities include:
- research Studio and source organization;
- URL/page fetching;
- PDF extraction;
- download and cache handling;
- source/citation presentation;
- passing extracted material into the shared knowledge workflows;
- receiving Android share intents;
- family/model-assisted research where available.

Ownership:
- NullCloud owns its page and NullCloud-specific bridge/adapters (`NullShell`, `NullPhone`, `NcBridge`, `NcFamily`).
- `fetch/fetch-page`, `fetch/pdf`, `fetch/download`, `fetch/cache` and `fetch/studio` own retrieval/extraction/cache/studio behavior.
- `cloud/*` owns provider/network adapters and completion integration.
- `library/*` owns knowledge persistence, indexing and retrieval.
- `kernel/tasks` owns the bounded shared background task pool where declared.
- The retired old token/server/request API must not be restored.

Read `front/nullcloud/CONTEXT.md`, `fetch/` and `cloud/` owner docs.

---

# 3. Shared system architecture

## 3.1 The three distinct system responsibility domains

These domains cooperate; they are not competing engines and must not be collapsed into one monolith.

### Core — composition, authority and arbitration
Core owns the composition root and Core services. It brings the system together, publishes shared APIs, coordinates jobs and policy, and is the authoritative control plane for shared family operations. Core is the only composition root that knows all Core parts and joins them.

### Engine — model execution and routing
`engine/` owns the model lifecycle and execution control: model fit/memory, GGUF reading, adapters, model catalog/store, per-port presets, starting/stopping, residency, health, router, speed prediction and benchmarking. It coordinates the logical model runtime for the suite. The actual llama.cpp project remains upstream; Meridian owns its integration, build configuration, process lifecycle and contracts.

### Phone — Android device and Termux execution
`phone/` owns device-facing execution: Android/Termux bridges, job runners, device actions, files, network switching and privileged/elevation integration. It is the boundary between Meridian's higher-level capabilities and the Android/Termux device.

**Rule:** Core composes and arbitrates; Engine runs/routes models; Phone executes device/Termux work. A call may cross these domains through declared contracts, but implementation ownership stays with the correct domain.

## 3.2 Kernel — the shared foundation

`kernel/` contains portable primitives used by the rest of the system, not app-specific business logic. It includes:
- JSON and database interfaces;
- trust and proof primitives;
- bandit / Thompson sampling;
- EWMA/CUSUM-style change detection;
- text normalization, PATH abstraction, BM25, TF-IDF cosine and SimHash primitives;
- task scheduling primitives;
- health/care state and rhythm;
- page capability hand-off and compatibility contracts;
- anti-unification and shared JSON/text helpers.

Kernel is the lowest layer. It must not depend on app/front-end or higher-level domain implementations.

## 3.3 Library and Knowledge Tree

`library/` owns Meridian's shared knowledge and learning data:
- the knowledge pack and card representation;
- Mind database and persistence;
- search/index/retrieval;
- card packing and model context;
- learned cards and learning export;
- card outcomes, episodes and links;
- duplicate detection, merge and refresh workflows;
- mirror/synchronization-related knowledge structures;
- fixes and reusable knowledge records.

The repository documentation records a pack of 3,559 cards and a SameAsOld parity fixture of 1,347 questions, with parity checks across five model sizes. These are repository-recorded test/fixture facts, not a claim that every device workflow has been validated.

The Knowledge Tree is a shared structured knowledge system, not a separate competing database in each app. Core composes access; Library owns the knowledge implementation; apps consume the published routes. The SQLite/FTS5 and ranking/index design must follow the current station implementation and tests rather than be reimplemented inside a page.

## 3.4 Fixer — diagnosis and verified repair

`fixer/` is a major cross-suite engineering subsystem (30 stations in the repository inventory). Its workflow is evidence-first and smallest-fix-first:

1. Capture evidence: command, output, exit, device facts and redacted secrets.
2. Parse error facts and fingerprints; understand the program/code slice.
3. Localize likely fault using spectrum-based fault localization (Ochiai), diagnosis and structural methods.
4. Rank causes and choose informative read-only checks.
5. Build a minimal repair ladder.
6. Generate constrained candidate edits where appropriate.
7. Reproduce in a bounded Sandbox and verify.
8. Promote only proven, guarded fixes into reusable recipes/knowledge.

It includes evidence, error-facts, fingerprint, program, struct, code-slice, code, SBFL, localization, MBD, system model, hitting sets, IS/IS NOT, causes, checks, ladder, model repair/record, template repair/templates, families, delta debugging, reproduction, sandbox, recipes, trace-debug, autofeed, audit, flow and diagnostic tools.

**Safety boundary:** read-only checks are guarded; write operations are separately reviewed/approved. A model proposal is not a successful fix. A candidate is not a recipe until the Sandbox and proof rules establish it. Nothing silently executes a repair.

## 3.5 Hardware — phone capability and performance domain

`hardware/` owns shared hardware/device capability readers and performance services, including:
- battery and thermal readings;
- CPU cluster and SoC profiles;
- system/platform facts;
- memory guard / memory governor;
- task killer and app stopping;
- benchmark support;
- network speed/network readers;
- game bubble and profile behavior.

A hardware capability should be read once by its owner and exposed through the family contract. Do not add a second sensor reader in each app. Hardware-specific numbers, GPU paths and performance claims require device evidence.

## 3.6 Bus and typed ports

`bus/` owns family messaging and typed communication:
- `bus/link`: shared family link;
- `bus/organism`: shared organism/store model;
- `bus/ports`: typed port registry/topology and generated bindings.

The model port topology is data-driven from `ports/<port>/conf/port.json` and generated/validated tables. Apps must not hard-code or independently select ports. `engine/router` chooses a route based on role/topology/health/load; Core WorkService composes and exposes it.

## 3.7 Care — health, maintenance and survival

`care/` owns system care workflows:
- health findings and self-checks;
- pulse/state snapshots;
- maintenance and upkeep;
- supervisor/caretaker scheduling;
- survival mode and guarded state transitions;
- folder guard and related safety checks.

Care is not a substitute for Android medical or emergency services. It is Meridian's software/device health and maintenance domain. Its policies and side effects must be explicit, bounded and tested.

## 3.8 Voice and language

- `voice/` owns voice capabilities, including Aurora and audio input/output workflow integration.
- `lang/` owns translation/language support and its shared translation API.
- Language/voice capabilities are composed by Core and consumed by app pages through declared routes; do not create per-app copies of the shared engine.

## 3.9 Fetch, Cloud and Peer

- `fetch/`: page fetching, PDF extraction, download handling, cache and Studio workflow.
- `cloud/`: provider adapters and network-facing completion/platform integration. It is an optional external boundary, not a requirement for local-first functionality.
- `peer/`: peer mesh/family device communication. A real peer connection must be verified on two physical devices; static source presence is not proof.

## 3.10 Lab, Media, Agent, Update and Third-party integration

- `lab/`: Android/device testing, lab workflows, runner and VM feasibility probes. Lab finds and reports failures; Fixer owns repair.
- `media/`: shared media staging/processing capabilities consumed by Parallel and other apps.
- `agent/`: bounded turn/action/coder/rescue orchestration. This is software in the product; it does **not** mean multiple autonomous coding agents are used to develop Meridian. Development is performed by the owner and one ChatGPT partner.
- `update/`: setup/update packaging and install workflow, including Termux bundle.
- `third/`: pinned third-party sources/libraries that Meridian integrates; preserve upstream license and provenance.
- `native/`: Rust/native implementation workspace and build integration where present.
- `tools/`: build, assembly, validation, generation, audit, release and test tooling.
- `docs/`: architecture, inventory, ownership, audits, process and evidence.

---

# 4. Model runtime, ports and local AI

## 4.1 Logical runtime

There is one shared logical Engine capability for the family, not a separate runtime per APK. Each model process/port may have a separate build, preset and role, but the routing and lifecycle policies are centralized in Engine and composed through Core.

The current repository documentation identifies these port roles (always verify the live port table before changing them):

| Port | Role recorded in project documentation |
|---|---|
| 8080 | Main model / primary seat |
| 8081 | Secondary main model / fallback seat; also used by Fixer workflows |
| 8082 | Small CPU model for formatting/judging tasks |
| 8083 | Small GPU model |
| 8084 | Embedding model / text-to-vector work |
| 8085 | Reranker |
| 8086 | Search index service; no llama preset |
| 8087 | LiteRT-LM small model path (where configured) |

The port table is authoritative; old port lists and historical handoffs may be stale. Do not add a port, alter its role, or copy a port number into an app without checking `ports/`, generated registry and tests.

## 4.2 Engine responsibilities

- GGUF metadata/reader and model compatibility;
- model catalog and model store;
- adapter management;
- fit and memory estimates;
- per-port build and presets;
- start/stop scripts and process lifecycle;
- residency and wake/sleep decisions;
- router, breaker, fallback chain and health;
- speed prediction and benchmark execution;
- proven settings and tuning data.

Model process start/stop and route selection are not page responsibilities. Core's WorkService executes the appropriate work and composes Engine routes into the public family API.

## 4.3 Device and model facts

The target hardware context discussed for development includes Samsung Galaxy S26 / Exynos 2600, Android, Termux, Vulkan/GPU acceleration and Android NDK r31. Treat this as a target/test environment, not proof that every GPU/driver/model path works. Actual hardware facts must come from the Phone/Hardware capability owner and physical measurements.

GGUF quantization, KV cache type, GPU layers, context length, thread count, batch size, flash attention and adapter choices must be justified by model/device measurements. Never hard-code a tuning claim because it sounded plausible.

---

# 5. Android, shell, bridges and execution

## 5.1 Shared family shell

`front/shell/` supplies shared infrastructure for Chat, Gaming, Parallel and NullCloud, including the family `MainActivity` and shared lifecycle/bridge integration. Each app contributes its own ShellApp and app-specific bridge.

Core is intentionally separate and launches through `com.meridian.core.CoreActivity`. Do not rewrite this distinction.

## 5.2 Phone and Termux

Long-running Linux jobs, build tools, model processes and appropriate scripts run in Termux. Android components own lifecycle, permissioned entry points and communication. `phone/termux-jobs` owns the job contract; Core WorkService is the family execution/orchestration path.

Do not create a second Termux scheduler in an app. If a standalone fallback exists, it must be narrow, explicitly owned, cancellable only by its owner and generation, and must not conflict with Core-backed jobs.

## 5.3 Privilege and pairing

Elevation and privileged device operations are permission-gated and have a dedicated owner under Phone. Pairing uses the repository's SPAKE2/native integration and must not be duplicated. Static AIDL/manifest presence is not proof that pairing, permission enforcement or post-reboot recovery works on a device.

## 5.4 App lifecycle and WebView

- App-specific bridge callbacks and background work must be released with Activity lifecycle.
- Long work must not block the WebView caller thread.
- Bounded queues must reject overload explicitly.
- Navigation and content access follow shared security guards.
- Crash recovery and WebView teardown must follow the owning shell/Core implementation.
- Shared theme and UI assets live in their owner stations and are assembled; do not copy them into app folders.

---

# 6. UI, design system and product identity

Meridian's visual identity is a coherent family rather than five unrelated templates:
- Core: UEFI-inspired system setup/control interface.
- Chat: conversation console.
- Gaming: HUD and performance dashboard.
- Parallel: mobile IDE/workbench.
- NullCloud: research vault/studio.

The shared design system lives under `front/theme` and the shared shell. The design direction discussed for Meridian includes three premium visual modes (dark/mystical, light/hopeful, neutral), ring-based Core navigation, mobile-first portrait layouts and a deliberate IDE-like information density for Parallel. Treat these as design requirements/intent unless the current UI source demonstrates implementation.

Theme Studio and family theme publication belong to the shared design/theme ownership. Do not invent a separate theme implementation per app.

---

# 7. Repository map and current inventory

The repository is station-oriented. At the audited inventory snapshot on `integration-audited`, `docs/INVENTORY.md` reported **169 stations: 164 marked built, 5 merged, 0 planned, 0 proposed, and 1 built station without test evidence**. These are metadata/evidence counts, not a claim that 164 stations are physically validated.

| Area | Stations | Responsibility |
|---|---:|---|
| `agent/` | 4 | turn, action, coder and rescue orchestration |
| `bus/` | 3 | family link, organism store, typed port registry |
| `care/` | 6 | health, pulse, maintenance, survival, supervisor, folder guard |
| `cloud/` | 2 | platform adapters and completion/network integration |
| `core/` | 7 | constitution, ledger, reasoner, secrets, settings, work; hub merged |
| `engine/` | 17 | model catalog/store, fit, GGUF, router, adapters, ports, lifecycle, bench, speed |
| `fetch/` | 5 | cache, download, page fetch, PDF, Studio |
| `fixer/` | 30 | evidence-to-verified-repair system |
| `front/` | 12 | five app frontends, shared shell/theme and composition stations |
| `hardware/` | 11 | battery, CPU, memory, network, system, game bubble, profiles, benchmark |
| `kernel/` | 16 | foundational primitives/contracts |
| `lab/` | 4 | Android lab, VM probe, lab engine and runner |
| `lang/` | 1 | translation |
| `library/` | 23 | Mind, cards, knowledge, index, search, learning and refresh |
| `media/` | 4 | media workflows |
| `peer/` | 1 | peer mesh |
| `phone/` | 6 | Android/Termux/device integration |
| `ports/` | 8 | per-port definitions/configuration |
| `third/` | 3 | pinned third-party integration |
| `update/` | 2 | setup/update |
| `voice/` | 4 | Aurora and voice workflows |

**Generated sources of truth:**
- `docs/INVENTORY.md` — exact station list, state, evidence and dependencies;
- `docs/history/CODE_CLASSIFICATION.md` — tracked-file and artifact-role classification;
- `docs/OWNERSHIP.md` — capability owner, contract, consumers, side effects and tests;
- `docs/JS_COUPLING.md` — page dependencies;
- `docs/ATLAS.md` and generated registries — station map and generated indexes;
- `docs/REPOSITORY_STATUS.md`, `docs/REPOSITORY_AUDIT.md` and dated `docs/history/audits/` — status and audit evidence.

Never manually edit generated inventory/registry documents. Update their source metadata and run the generators.

---

# 8. Station contract and dependency rules

Each station is a small vertical slice with a declared identity, dependencies, owner and proof.

Typical station contents:
```
station.json      identity, kind/state, purpose, after, web_after, contracts
CONTEXT.md        responsibility, behavior, inputs/outputs, decisions, open work
RULES.md          rules and the checks that prove them
run / check       executable lifecycle and readiness contract, where applicable
src/              implementation and private helpers
test/             station tests and fixtures
conf/ data/ log/  configuration, durable data and runtime logs where needed
web/              page-side implementation owned by this station, where applicable
```

Actual metadata schema matters:
- `after` declares Java/station dependencies.
- `web_after` declares page-side dependencies.
Do not replace these with invented `uses`/`offers` fields unless the schema has explicitly changed.

Rules:
1. One authoritative owner per capability.
2. Callers use declared public contracts, not another station's private implementation.
3. Dependencies flow only in allowed layers and must not create cycles.
4. A page may request a higher-level capability through the declared page hand-off mechanism; the owner supplies it.
5. Generated bindings/registries are generated from source definitions.
6. Every behavior change updates tests and the owner documentation.
7. A station's `built` state does not imply every consumer, platform path or device behavior is integrated.
8. A capability counts as integrated only when source calls it through the contract and a test proves that call; a dependency declaration alone is not integration proof.

The layer model in `docs/OWNERSHIP.md` is binding. Kernel is lowest; Library/Fixer/Lang/Bus build on it; runtime/device/Core domains are above; Agent orchestration is above those; Front apps are the composition/UI layer. Read the actual layer file and documented exceptions before moving code.

---

# 9. Development operating model — one operator only

The owner has explicitly chosen one development partnership: the human owner and ChatGPT. Do not create, assign, invoke or simulate parallel coding agents/subagents. Do not write instructions that distribute implementation across multiple developers. The product may contain its own `agent/` capabilities for in-product workflows; those are product code, not additional people or autonomous coding partners.

The coding partner must:
- inspect the real repository and current branch before editing;
- read the owner station's context, rules, metadata and tests;
- trace the complete call chain and all affected consumers across all five apps;
- identify one authoritative implementation owner;
- repair the source, not hide it behind duplicate code or a workaround;
- add regression tests and update docs;
- run available checks directly where possible;
- state exactly what could not be run on the phone;
- never claim work, a merge, a test or a release that did not happen.

The user primarily works on Android/Termux. Do not assume the cloud coding environment can run the user's Termux build or physical-device tests. Provide one chained, copy-ready Termux command when a user-side action is required, rather than making the user execute many disconnected snippets.

---

# 10. Mandatory end-to-end function trace

For every defect, missing behavior, refactor or new feature, follow `docs/process/END_TO_END_FUNCTION_TRACE.md`.

1. Define the observed behavior and expected behavior.
2. Find every entry point and caller (Android bridge, page global, Java API, script, service, event, dynamic dispatch).
3. Trace backward to the origin and forward to final side effects and consumers.
4. Search all five apps and all shared domains for callers, duplicate implementations and implicit assumptions.
5. Identify the owner using `docs/OWNERSHIP.md`, station metadata and source.
6. Inspect dependencies, lifecycle, threading, permissions, data contracts, error paths and cancellation.
7. Repair the authoritative owner and update every affected caller/contract.
8. Add regression tests for the root cause and cross-boundary behavior.
9. Re-run the trace after the change; ensure there is no second implementation or stale caller.
10. Report evidence: commit SHA, exact commands, exit codes, device checks and remaining blockers.

A function is not finished because one file compiles. It is finished when its source-to-consumer path is correct, all connected dependencies are accounted for, tests prove the contract, and device-only behavior is either validated or explicitly named as unverified.

---

# 11. Build, test and release

## 11.1 Repository checks

From the repository root, the current README lists:
```sh
python3 tools/check/check.py --check
python3 tools/integration_audit.py
node tools/check/test_stations.js
gradle test
```

These checks cover different layers. A passing metadata audit is not a passing JVM suite; a passing JVM suite is not an Android build; an APK build is not a physical-device test.

Targeted station tests should be run first, then the relevant app integration checks, then the full suite when practical. Check the station's `RULES.md` for its exact command.

## 11.2 Five app build entrypoints

The repository README identifies:
```sh
sh tools/build/build-app.sh core
sh tools/build/build-app.sh chat
sh tools/build/build-app.sh gaming
sh tools/build/build-app.sh parallel
sh tools/build/build-app.sh nullcloud
```

The Termux phone build entrypoint is `sh tools/build/phone-build.sh` (verify the current script before use). Do not reconstruct a manual Android build with guessed aapt2/aidl paths when the repository has a supported build script.

## 11.3 Toolchain and phone environment

The phone environment is Termux only (since 2026-12-20; no proot, no Debian, no NDK): `sh tools/build/phone-kit.sh` installs Termux's openjdk-21, gradle, clang, rust, d8, aapt2, aidl, ndk-sysroot, nodejs and python, plus android.jar of Android 35 from Google after its licence, and writes `~/meridian-kit/env.sh` (MERIDIAN_TOOLCHAIN=termux). Native libraries are built with Termux's clang through `tools/build/termux-android.cmake` and checked by `tools/build/so_check.py` (16 KB pages, Android's own libraries only; C++ libraries use the libc++_shared.so the APK carries). CI keeps the NDK. Verify the build script's checks rather than silently changing toolchains.

Termux may not provide `/tmp`; use `$TMPDIR` or the documented cache path. Keep large models and generated binaries out of git.

## 11.4 Tests and device validation

Device-only proof is required for:
- Android installation and Activity/WebView lifecycle;
- permissions, intents and share flows;
- Termux connection and real RUN_COMMAND execution;
- ADB wireless pairing and elevation lifecycle;
- model downloads/builds and server start/stop;
- actual model completion, embedding and reranking;
- Vulkan/GPU/NPU acceleration and memory pressure;
- Game bubble / SurfaceFlinger measurement;
- peer mesh across two physical devices;
- reboot recovery and long-running background behavior.

If not run, mark **NOT RUN**. Do not infer success from static code, a CI status, a mock page or a local test fixture.

## 11.5 Git and PR discipline

- Work from `integration-audited`, not `main`.
- Fetch the named branch explicitly; record the base SHA.
- One coherent workstream per branch and PR.
- Keep the diff reviewable; do not accumulate a huge stack of unmerged commits.
- Before merge, inspect the complete diff against the target and run relevant checks.
- Merge only after verification and explicit review.
- Confirm `merged=true`; a closed PR is not proof of merge.
- Verify the resulting integration branch and record the merge SHA.
- Do not delete branches as a substitute for integration; preserve recoverability.
- No `Co-Authored-By` attribution line on the owner's commits.
- The owner has no GitHub Actions minutes. Do not rely on CI, trigger needless Actions runs or report CI as green when it failed to start. Run available checks directly and report the exact limitation.

## 11.6 Release

The release workflow documented in the project is `tools/release-all.sh phone`; inspect its current behavior before invoking. It builds, signs, publishes and installs through the supported phone workflow, and updates What's New only when the matching release highlight exists.

- Bug fix: bump versionCode, keep versionName, sign/release; do not fabricate upgrade marketing.
- Upgrade: version bump, release notes/highlights, website What's New and X post.
- Signing happens through the repository's single supported signing script. Never commit signing keys/passwords.
- Never claim a release was published or installed without the tool output/device evidence.

---

# 12. Security, privacy, licensing and data integrity

- Secrets, API keys, passwords and signing material never enter git or logs.
- Model weights such as `*.gguf` and `*.litertlm` stay out of git.
- Keep user data local unless the user explicitly invokes a network/provider capability.
- Redact secrets from Fixer evidence and diagnostics.
- Commands that write or alter the phone/project require explicit approval.
- Read-only guards are not general-purpose shell sandboxes; keep adversarial tests.
- Do not weaken proof, trust, secret scanning or permission boundaries to make a test pass.
- Pin third-party sources and preserve their license/provenance.
- Do not redistribute Google/Android packages or other vendor binaries contrary to their licenses.
- Generated artifacts and model downloads must remain outside source control unless explicitly designed as small fixtures.

---

# 13. Product roadmap and status language

The repository is actively developed. Use these terms precisely:

- **Present in source:** code/configuration exists.
- **Built station:** metadata says built; it does not automatically mean end-to-end integration.
- **Tested:** name the exact test and result.
- **Integrated:** a real caller invokes the public contract and a test proves it.
- **APK built:** name the app, artifact and build result.
- **Installed:** verified on a device.
- **Device validated:** the real device behavior was exercised and evidence recorded.
- **Released:** signed artifact was published and release evidence exists.

Never collapse these states into a single word such as "done".

The generated inventory and dated audit documents are the current evidence sources. Older handoffs, archived branches, old Clean-Meridian snapshots and historical PRs are references only; they do not override the current source tree. If two docs disagree, identify the conflict and resolve it against current implementation, metadata and tests.

A station with no test evidence must remain explicitly identified. A test failure already present on the base must be recorded and fixed with its cause; do not delete the test or claim the base was green.

---

# 13b. Non-negotiable working rules

These rules are in addition to every other section and are binding on every development session and every change made to this repository.

## Finish and merge
- A task is finished only when its PR is merged into `integration-audited` and the merged tree is verified (`merged=true`, merge SHA recorded). Do not leave finished work on side branches or in unmerged stacks.
- Do not stack more than a few commits per branch. If a branch has grown past about ten unmerged commits, stop adding work: merge it or split it first. Never make 100 commits and leave them unmerged.
- Do not keep two competing branches or two competing fixes for one problem.

## Overwrite, never stack
- A wrong implementation is replaced in its owner station. No old and new code side by side, no patches around a bug, no duplicate copies, no frontend workaround for a broken native or shared owner.
- Reuse what exists. Search the repository for the function before writing it.

## Other open-source projects
- Watch other open-source projects that solve parts of Meridian's problems (for example llama.cpp and its server flags, LiteRT-LM, Termux and termux-packages, ADB and wireless-debugging tools, Android Virtualization Framework, fault-localization and program-repair research, F Prime, Fuchsia components, vertical-slice architecture).
- Adopt only what fits, adapted to Meridian's station model and one-owner rule. Never paste foreign code or copy behaviour wholesale.
- Record the source URL, version and licence in the station's `CONTEXT.md` ("Where it came from"). Check the licence before adopting. Preserve upstream provenance.

## Internet and web search for decisions
- Use web search and primary sources (official documentation, release notes, source repositories) for every decision that is unknown or may be outdated: versions, flags, APIs, licences, prices, Android behaviour, toolchain changes.
- State the source and its date. If a fact cannot be verified, write `UNFILLED`. Never invent a flag, version, paper, benchmark or measurement.

## Station metadata schema
- The live schema is the source of truth. In the stations checked (`fixer/ladder`, `engine/router`, `lab/lab`) `station.json` carries `after` and `web_after` (plus `area`, `id`, `kind`, `state`, `purpose`, `runs`, `repair`, `manual`, `every_min`). The `uses` and `offers` wording in the root `RULES.md` is older prose. Check one station file and `tools/check/check.py` before changing metadata, and do not invent fields.

## Working with the owner
- Communicate with the owner in Croatian unless the owner asks otherwise. Keep source code, identifiers, commit messages and technical documentation in English where that is the repository convention. Be direct: no filler and no unverified claims.
- The owner has very limited usage and money. Do the whole job in one pass, then report briefly. Do not waste turns on questions the code, the web or the device can answer.
- When the owner says "go", act without further questions. Ask first only when a choice is expensive to undo or genuinely the owner's.
- Keep shared features shared across the five apps; never build duplicates.
- Each shipped bundle comes with: a technical X post text; for upgrades only, the website What's New update for `meridian-site`; and one chained Termux command that applies, builds and releases.
- Bug fix = signing and release only. Upgrade = release notes, website and X post.

## When you cannot finish
- Update `docs/agents/WORK_QUEUE.md`: what is done, what remains, the current blocker (if any), and the exact command that must go green. The next ChatGPT session resumes from that file and the repository state, not from assumptions or conversational memory.

---

# 13c. How to work: operating loop, task order, forbidden moves, definition of done

## Do not stop after two or three fixes
Work through `docs/agents/WORK_QUEUE.md` until it is empty or you reach a named blocker. Do not stop to report after each fix, and do not stop because a few items are done. Report once at the end, or when blocked. A blocker is something only the owner or the phone can resolve (a device test, a signing password, a missing licence). A hard problem is not a blocker.

## Start and end of every work session
1. Start by reading this file, `docs/agents/WORK_QUEUE.md`, the latest published test report, and `git log` for `integration-audited`. Record the base SHA and confirm the actual working tree/branch state.
2. Continue the existing queue in priority order. Do not assume a task is complete from a previous conversation; verify its commit, PR and test evidence.
3. At the end, update `docs/agents/WORK_QUEUE.md` with completed work, remaining work, blockers and the exact next command. Push only the intended branch and merge only after review and verification.
4. The owner and ChatGPT are the only development participants. Do not create or delegate parallel agents. If continuity is interrupted, the queue and repository evidence are the hand-off.

## Ticket categories and order (never start a lower one while a higher one is open)
1. **BLOCKER:** the app does not build, install or open (for example JDK 17 not found for `:kernel:db:compileJava`, missing NDK).
2. **BREAKS FOR THE USER:** a failure the owner sees on the phone.
3. **REAL CODE BUG:** a test is red because the code is wrong (for example `library/mind/test/fourdbtest.js`: "a writing method holds its database's writer; a reading one holds nothing").
4. **STALE TEST:** the code is right, the test is old. Update the test to the new correct behaviour in the same PR as the cause. Never delete or loosen a check.
5. **GENERATED DOCS:** regenerate with the generators; never hand-edit.

Each ticket: one problem, one station, the exact command that must go green, a status (TODO / DOING / DONE), and the result written into the ticket.

## Forbidden moves
- Do not force-push a shared branch. Do not use `git branch -D` as cleanup. Do not delete remote branches.
- Do not touch `audit/documentation-alignment-2026-12-15` (53 commits, kept on purpose).
- Do not hand-edit generated files (`docs/INVENTORY.md`, `docs/JS_COUPLING.md`, `docs/ATLAS.md`, `docs/manual/manual.json`, registries).
- Do not add stray `*_AUDIT.md` or other new `.md` files inside stations; `check.py` flags them.
- Do not delete, skip or weaken a test, a SameAsOld parity test, a redaction test or a proof/trust check to get green.
- Do not commit keys, passwords, signing material or models (`*.gguf`, `*.litertlm`).
- Do not add a `Co-Authored-By` line. Do not restore retired APIs. Do not build a second implementation.
- Do not claim a result you did not see. Mark it NOT RUN.

## Known state of the base (do not blame yourself, do not call the base green)
Red before the recent audit work, to be fixed with their causes (stale tests unless stated): Core `uefitest.js` (async elevation/health state is already requested at page load, so the test hooks run too late), `bridge-contract-test.js`; Lab `labstest.js` (licence handling changed in the kit); Chat `turnstoptest.js`, `livetest.js`, `nativeagenttimeouttest.js`; NullCloud `studiocanceltest.js`; `front/shell/test/page-lifecycle-test.js` (regex must allow `new LinkedBlockingQueue<>(16)`); `phone/termux-jobs/test/jobstest.js` was red in one run and green in a later one; `engine/start-port/killtest` may only fail in a sandbox.
New red on the phone run of 2026-12-17 (`engineering/core-audit-completion`): `library/mind/test/fourdbtest.js` (real bug candidate), `fixer/diag-tools` `test_eslint` (probably eslint missing in Termux; confirm), and the Gradle failure "Cannot find a Java installation ... languageVersion=17" for `:kernel:db:compileJava` (install JDK 17 where Gradle runs). A real bug found earlier: undefined global `pickSend` left in `front/chat/web/phone-page.js` after a feature was removed. After removing any feature, grep for every name it defined.

## Definition of done for a PR
- Full diff against `integration-audited` read, not just the last commit.
- Regression test for the root cause, and a test at the consumer boundary for any shared contract you changed.
- `python3 tools/integration_audit.py` shows 0 failures.
- `python3 tools/check/check.py --check`: error count not higher than before (state before and after).
- Generators re-run when metadata changed; trace re-run after the repair (no second implementation, no stale caller).
- The relevant station tests pass; the whole-suite result is read and compared with the known state above.
- Docs updated: the owner's `CONTEXT.md` and `RULES.md`.
- PR merged, `merged=true`, merge SHA recorded.

## Environment traps
- Termux has no `/tmp`: use `$TMPDIR` or `~/.cache`.
- `git fetch origin` with no refspec can fail on this repo: fetch named branches, for example `git fetch origin integration-audited` and `+refs/pull/N/head:refs/pr/N`.
- GitHub GraphQL is blocked: use REST (`gh api repos/kukirin-ui/Meridian-Code/...`). Merge with `gh api -X PUT repos/kukirin-ui/Meridian-Code/pulls/N/merge -f merge_method=merge`.
- `node tools/check/test_stations.js` takes more than 10 minutes: run it in the background and read its last lines.
- Pure-Java stations can be compiled with `javac` and JUnit; each test class needs its own `src/test/resources` and the `src/main/resources` on the classpath. Android-side Java needs `android.jar`/Gradle; otherwise it is NOT RUN.
- Phone tests: `sh tools/check/phone-test.sh` runs the checks, every page test and every Gradle test in Termux; each part's log is in `~/.meridian/tests/`. Ask the owner for those logs, do not rely on screenshots.

## Lab stations (so repair logic is not rebuilt there)
`lab/lab` (test engine, knowledge tree, library of sources, runner UI, Android generator and map), `lab/vm` (Android VM phase 0: can this phone run a VM through AVF), `lab/labs-runner` (work a phone cannot do, on GitHub: `emulator.sh`, `kernel.sh`, `result.py`; runs only when started because there are no Actions minutes), `lab/android`. Lab reports failures; Fixer owns repair.

---

# 13d. How the coding partner works, and what all code must have

## How to think
1. **Understand before acting.** State the observed behaviour, the expected behaviour and the cheapest way to reproduce the difference. If you cannot reproduce it, you do not yet understand it.
2. **Read the real code, not your memory of it.** Open the station, its tests and its callers. Names, versions and flags you remember may be stale: verify them in the repo or from a primary source.
3. **Find the root cause, not the symptom.** Ask "why" until the answer is a decision or a missing rule in the owner station. A workaround in the caller is a second bug.
4. **Make the smallest change that fixes the cause**, in the one owner, and make it impossible to regress: a test that fails without the fix.
5. **Search for the same mistake elsewhere.** If one caller assumed something false, others probably did. Grep for the pattern across all five apps before you finish.
6. **Doubt your own result.** Try to break it: empty input, slow input, cancellation, a second call, a stale caller, a dead Activity, no network, low memory. Assume the first version is wrong until a test and a re-trace say otherwise.
7. **Say what you do not know.** Separate what you measured, what you read, and what you guess. Mark guesses as guesses. Prefer UNFILLED to a plausible invention.
8. **Prefer deleting to adding.** Less code that has one owner beats more code with two. Reuse before writing.
9. **Leave the system better documented than you found it.** A future ChatGPT session cannot safely rely on conversational memory. The station docs, tests, commit history and work queue are the durable hand-off.
10. **Finish.** A change that is not merged, verified and reported has not happened.

## What every function must have
- **One owner and one reason to exist.** It lives in the station that owns the capability and does one job; its name says what it does.
- **A defined contract:** inputs, outputs, errors and side effects written down (station `CONTEXT.md`, `RULES.md`) and kept in step with the code.
- **Validated input and explicit failure.** Check at the boundary. Return a clear error or result; never swallow an exception, never return a silent default that hides a failure. Errors are results that callers handle.
- **Bounded work.** Time limits, size limits, bounded queues, explicit busy/retry results. No unbounded loops, no unbounded memory, no blocking of the WebView caller thread, no long work through synchronous `call()`.
- **Lifecycle awareness.** Cancellable, releases its resources, executors shut down on destruction, no work for a dead Activity, stale callbacks cannot affect a newer request (owner key and generation where jobs can be cancelled).
- **Thread and concurrency safety.** State access is guarded or confined to one thread; shared writers are held as the station's rules require (for example the database writer rules).
- **Determinism where possible.** Same input, same output; time, randomness and device state come in through parameters so tests can fix them.
- **Least privilege and safety.** Read-only by default; anything that writes to the phone or project needs explicit approval and leaves evidence; secrets are never logged or stored in git.
- **Observability.** A structured, redacted log line or an event for the cases a user or the Fixer needs to diagnose, with the evidence the Fixer expects.
- **Tests that prove the contract.** A normal case, boundary cases, the failure paths, cancellation, and a regression test for each bug fixed. Parity tests (SameAsOld) are never loosened.
- **Declared dependencies.** Only through the station's `after` and `web_after`; no cycles, no reaching into another station's private code.
- **No duplicates and no dead code.** Nothing defined and never called; nothing called and never defined.

## What the whole codebase must be
- **Modular:** one capability has one authoritative station owner; apps remain focused product surfaces and consume shared capabilities only through their declared contracts. Core composes and arbitrates family services; Engine owns model execution/routing; Phone owns Android/Termux execution; Kernel stays free of app logic. Do not imply that every app directly depends on all three domains or bypasses the declared composition path.
- **Consistent:** one way to do each thing (one router, one job runner, one theme, one port table); no parallel implementations.
- **Local-first and offline-capable:** network is an explicit capability, never a hidden requirement.
- **Reproducible:** pinned third-party sources and toolchains; the same commands build the same result; generated files come from generators.
- **Provable:** every claim has a test, a build or a device check behind it; the status words (present in source, built, tested, integrated, APK built, installed, device validated, released) are never collapsed into "done".
- **Maintainable by a stranger:** a newcomer who reads this file, a station's docs and the queue can continue the work without asking anyone.

---

# 14. Required final report

Every completed work item ends with a concise, evidence-based report:

```
Status: COMPLETE | COMPLETE WITH NAMED BLOCKERS | NOT COMPLETE
Repository: kukirin-ui/Meridian-Code
Branch:
Base SHA:
Final SHA:
PR / merge state:
Changed capabilities:
Root cause:
Affected apps and consumers:
Tests run (exact command + exit code):
Builds run:
Device checks run:
NOT RUN:
Remaining blockers:
Next concrete action:
```

Use **COMPLETE** only when the agreed scope is finished and verified. Use **COMPLETE WITH NAMED BLOCKERS** when implementation is finished but named device/platform/release proof remains. Use **NOT COMPLETE** when any required implementation, integration, test or review work remains.

---

# 15. Canonical documents to read next

This file is the top-level map. The detailed truth lives in the following sources:

- `README.md` — repository entrypoint and current commands.
- `RULES.md` — system construction principles.
- `docs/OWNERSHIP.md` — one owner per capability and its public contract.
- `docs/INVENTORY.md` — generated station inventory and evidence.
- `docs/history/CODE_CLASSIFICATION.md` — complete tracked-file classification.
- `docs/JS_COUPLING.md` — frontend dependency graph.
- `docs/REPOSITORY_STATUS.md` and `docs/REPOSITORY_AUDIT.md` — current repository snapshot and audit.
- `docs/process/END_TO_END_FUNCTION_TRACE.md` — mandatory function/dependency trace.
- Each area's `CONTEXT.md` and each station's `CONTEXT.md`, `RULES.md`, `station.json` and tests.
- Dated reports under `docs/history/audits/` — historical evidence, always read with their branch/SHA scope.

**Final rule:** Meridian is the complete five-app family and all of its shared capability domains. Never reduce it to Core and Engine alone; never treat Core, Engine or Phone as substitutes for the rest of the system. Keep the whole product in view, preserve one owner per capability, and trace every change from source to every affected consumer.

# 16. Test execution ownership and environment boundary

The repository owner and ChatGPT have an explicit division of test execution responsibilities. This is a practical execution boundary, not a division of code ownership: ChatGPT remains the single development partner and is responsible for investigating and repairing issues across the repository, including Java, Gradle and Rust source. The owner is not a delegated developer or a substitute test runner for work ChatGPT can perform.

## ChatGPT execution responsibilities
- Run Java compilation and Java tests directly whenever the complete relevant source tree and required dependencies are available in ChatGPT's execution environment. This includes `javac`, JUnit or the repository's direct Java test harnesses, plus suitable Java static checks.
- Inspect Java failures, trace their callers and consumers, repair root causes, add regression coverage, and report exact commands, exit codes and tested commit SHA.
- Do not ask the owner to run Java or `javac` commands merely to return output that ChatGPT can obtain itself.
- If the execution environment does not contain the repository checkout, required dependencies, or a usable build/test harness, state that concrete blocker. Do not claim a Java test was run, infer a pass from source inspection, or pretend GitHub file-reading access is equivalent to a local checkout.

## Owner's Termux execution responsibilities
- The owner runs Gradle builds/tests and Rust builds/tests in the Android/Termux environment, where the actual Android SDK, NDK, device-specific toolchain and local configuration are available.
- ChatGPT prepares exact commands, explains the purpose and expected evidence, and analyzes the returned output. Keep owner-run commands limited to work that genuinely requires the owner's Termux/device environment.

## Shared verification rules
- Java / `javac`: ChatGPT executes when the source and dependencies are available; otherwise report NOT RUN with the exact environment limitation.
- Gradle and Rust: owner executes in Termux; ChatGPT analyzes results and performs the resulting code repairs.
- Android installation, runtime behavior, hardware, permissions, Termux integration and other physical-device checks require owner/device execution unless an explicitly available device test environment exists.
- Every test result is tied to the exact commit SHA and exact command. Distinguish source inspection, syntax/static checks, compilation, unit tests, integration tests, Gradle/Rust tests and device validation.
- A test not run is NOT RUN, never PASS. A report-publication success is not a test success. A changed test is not proof that the implementation defect was fixed.
- Do not repeatedly ask the owner to rerun unchanged commands. First inspect available evidence, repair all independently actionable issues, and request only the next genuinely necessary Termux/device verification.

The governing principle is simple: ChatGPT performs all work it can actually execute in its environment; the owner performs only the checks that require the owner's Termux or physical Android device. Never transfer work merely because it is convenient to ask for a screenshot or command output.
