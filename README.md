# Meridian Family 4.2.15

**On-Device Android Lab, Sandbox-Verified Fixer, Deterministic Media Engine & Rootless Engineering Workbench**

*Five modular Android apps. One on-device engineering core. Designed, built, and tested directly on an Android phone using Termux. No root required. No PC required. GPL-3.0-or-later.*

[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)
[![Platform: Android 11+](https://img.shields.io/badge/platform-Android%2011%2B-3DDC84)](https://kukirin-ui.github.io/meridian-site/)
[![Release: v4.2.15](https://img.shields.io/badge/release-v4.2.15-1F6FEB)](https://github.com/kukirin-ui/Meridian-Code/releases/latest)
[![Offline-first](https://img.shields.io/badge/offline-first-555)](phone/net-switch/)

<a href="https://www.producthunt.com/posts/meridian-family?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-meridian-family" target="_blank"><img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1373199&theme=dark" alt="Meridian Family on Product Hunt" width="250" height="54" /></a>

![Meridian Fixer and Coder](docs/media/01-fixer-and-coder.jpg)

**What it is.** Five free Android apps that turn a phone into a workbench: talk to language models that run on the phone itself, find and repair faults in code, build Android apps, read and keep what is on the web, and see and set what the hardware does. Everything runs on the phone through Termux. No account, no root, no PC.

**Large models, on the phone, without a cloud.** Measured on a Galaxy S26 with 12 GB of memory, with Meridian's own engine, which keeps the experts a model needs in memory and reads the rest from storage. The 35B was measured again on 30 and 31 December 2026, in real answers; the other three are from 28 and 29 December:

| Model | Tokens a second |
|---|---|
| MiniCPM5 15B | 14 to 16 |
| Qwen3.5 4B | 15 |
| gpt-oss 20B | 8.7 |
| Qwen3.6 35B | about 3 |

Core › Models › Compare the models measures them on your phone, one after the other.

**Easy from the first minute.**

- **One button sets everything up.** Core › Setup says what is missing, and Run setup puts it in place in the right order.
- **EZ or Advanced.** EZ Mode shows what matters in one window; Advanced Mode has every setting.
- **Hold any button in Core** and it says in a sentence what it does, before you press it. The Guide leads you through a job step by step.
- **You see what fills the phone.** The memory drawn in layers with what each model holds, the heat, and the limit at which heavy work pauses.

**For whom.** People who develop for Android or tinker with it, who want language models without a cloud, or who want to know what their phone is really doing.

**What to install.** Meridian Core first: it sets up Termux, keeps the models, the knowledge and the running jobs, and the other apps need it. Then add the ones you want.

**Why trust it.** All of the source is here. A repair is kept only after it ran in a sandbox and passed, every saved fact says where it comes from, and Core keeps a log on the phone that shows if anyone changed it afterwards. It is tested on one phone, a Galaxy S26; on others something may not work, and we want to hear about it.

### The Five APKs (v4.2.15)

| APK | Size | Role |
|---|---|---|
| [meridian-core.apk](https://github.com/kukirin-ui/Meridian-Code/releases/download/v4.2.15/meridian-core.apk) | 72.21 MB | **Install this first.** Setup, models, knowledge, running jobs, health |
| [meridian-parallel.apk](https://github.com/kukirin-ui/Meridian-Code/releases/download/v4.2.15/meridian-parallel.apk) | 59.99 MB | Android Lab (AVF/Builds/Runner), Fixer, Coder, Forge, Media |
| [meridian-chat.apk](https://github.com/kukirin-ui/Meridian-Code/releases/download/v4.2.15/meridian-chat.apk) | 58.57 MB | Models on the phone, Tool Agent, Model Lab, Score Cards |
| [meridian-gaming.apk](https://github.com/kukirin-ui/Meridian-Code/releases/download/v4.2.15/meridian-gaming.apk) | 56.00 MB | Live Telemetry, Thermal Bench, Game Bubble & Profiles |
| [meridian-nullcloud.apk](https://github.com/kukirin-ui/Meridian-Code/releases/download/v4.2.15/meridian-nullcloud.apk) | 55.79 MB | Research Studio, PDF/Web Cache, Morning Radar |

### First steps

- Android 11 or newer (no root required).
- Install **meridian-core.apk** first, then whichever of the other four apps you want.
- Core's Setup installs Termux and Termux:API verified against upstream SHA-256 release checksums and connects Termux in one tap.
- Enable Wireless Debugging once during initial pairing if you want rootless shell helper features (Game profiles, AVF permission grants, dumpsys, task controls).

### Links

- **[GitHub Releases](https://github.com/kukirin-ui/Meridian-Code/releases/latest)**: Latest signed APKs (v4.2.15) and `SHA256SUMS.txt`
- **[Issue Tracker](https://github.com/kukirin-ui/Meridian-Code/issues)**: Bug reports and feature requests
- **[Project Site](https://kukirin-ui.github.io/meridian-site/)**: Documentation, interactive showcase, and release history
- **[XDA Developer Thread](https://xdaforums.com/t/app-11-gplv3-meridian-family-4-0-5-on-device-android-lab-avf-vm-on-phone-builds-sandbox-fixer-media-engine-rootless-workbench.4813857/)**: Community discussion and technical Q&A

---

## 1. Android Lab (Inside Parallel)

An on-device Android engineering environment for ROM developers, kernel developers, hardware tinkerers, and anyone who wants to explore Android internals directly from a phone.

- **Android Virtual Machine through AVF**: Probes the device for `android.software.virtualization_framework`, `VirtualMachineManager` capabilities, and required permissions. Requests VM permissions through Meridian Core with explicit user confirmation, downloads a SHA-256-pinned Alpine Linux 3.25.0 aarch64 virtual machine kernel and initramfs, unpacks the arm64 Linux `Image` from EFI zboot, and boots a non-protected Linux guest VM directly on the device with a live 4,000-line console retained while the app is in the background.
- **On-Phone Android Build Kit (No Debian, No NDK)**: Installs the Android build toolchain directly from Termux packages (using `android.jar` from Google after license acceptance), builds all five Meridian applications directly on the phone, checks native `.so` libraries for Android 16 KB page alignment, backs up the build kit to Android's `Download` directory, and runs repository checks, page tests, and Gradle tests inside Termux.
- **Android Internals Testing**: Dedicated Lab sessions for investigating Hardware Abstraction Layers (HALs), drivers and hardware behavior, kernel behavior and device trees, SELinux policies and enforcement, and Android init and system services. Every session keeps its own jobs, runs, evidence, and timeline, coordinated through Core so work stays independent of Parallel's foreground lifecycle and cancelling one session does not cancel unrelated sessions.
- **Android Parts Generator & Fault Drills**: Generates, repairs, and builds Android components using real device-oriented structures (including HAL stacks), provides fault-injected practice scenarios, maintains a dedicated knowledge tree and source library, and connects generated components with reproducible tests and engineering evidence.
- **On-Demand GitHub KVM Runner**: For workloads a phone physically cannot run, Labs dispatches GitHub Actions KVM jobs directly from the UI to boot and test a virtual Android device (boot time, services, HALs, SELinux, crashes, ANRs, packages, app launch, second boot) or compile the Android Common Kernel (GKI `Image` and modules) with clang, pulling structured `results.json` evidence back into the phone.

---

## 2. Fixer (Evidence-First Debugging & Proven Repair)

Fixer behaves like a bench engineer, not a blind autocomplete box:

- **12-Language Error Parsing & SBFL Fault Localization**: Parses errors and source across 12 programming languages, captures full evidence snapshots (command, stdout/stderr, exit code, device facts, redacted secrets), and ranks suspect lines using stack frames, spectrum-based fault localization (SBFL), and passing/failing runs.
- **Model-Free Diagnosis First**: Runs model-based diagnosis (MBD), hitting sets, and Kepner-Tregoe IS / IS NOT comparisons to rank likely root causes and select the single discriminating check before touching any model.
- **Delta Debugging & Repro Packages**: Reduces failing inputs with Zeller's `ddmin` algorithm and packages failures into repeatable reproduction bundles.
- **Real Termux Sandbox Verification**: Every candidate fix executes inside a real Termux sandbox. Unproven patches are rolled back automatically; only verified fixes are kept and promoted into reusable recipes and regression-guarded rules.
- **Read-Only Termux Analyzers & Full Audit Trail**: Runs installed Termux compilers and linters (including ESLint 8 and 9) without modifying your project, logs a replayable audit trail for every attempt, and offers an optional Auto Feed that turns proven repairs into library cards.

---

## 3. Media Engine (Deterministic Graphics, 3D, Audio & Diagrams)

No blurry diffusion outputs. Media is a deterministic scene renderer and code-driven diagram engine:

- **Deterministic Scene Painter**: Renders exact scenes to PNG, frame sequences, lit 3D solids (`box3d` and triangle meshes with depth sorting and lighting), script-free SVGs, and synthesized WAV audio (up to 4 tracks of sine/square/saw/noise at 22,050 Hz, up to 10 minutes). Identical scene input always produces bit-consistent shapes and deterministic noise.
- **Local Asset Inspection**: Reads Wavefront OBJ meshes, WAV audio, PNG/JPEG backdrops, and checks MP4 duration and audio/video tracks directly on the phone.
- **Sandboxed & Verified Output**: Generated code requesting network or system access is rejected before execution; outputs are checked against requested shapes, colors, tone, and frames before acceptance.
- **Fact-Only Technical Diagrams (10 Layouts)**: Generates architecture, workflow, sequence, timeline, waterfall, tree, dataflow, lifecycle, ERD, and class diagrams directly from real JS/Python imports and classes or Coder project maps. Missing facts stay missing; import cycles and hub files are flagged from actual source.
- **Shareable Score Cards**: Exports verified run metrics as themed PNG cards using strictly recorded numbers.

---

## 4. Coder, Forge & Reverse Engineering (Inside Parallel)

- **Fails-First Coding Agent**: Before modifying a project folder in Termux, Coder writes a minimal failing reproducer; edits are only accepted once both the reproducer and the project's own checks pass.
- **Explicit Approval & Full Undo**: Every file write and shell command waits for your confirmation unless you open a scoped time window. Stop halts Termux execution immediately, and any change can be undone individually or all at once.
- **Binary & APK Reverse Engineering**: Reads compiled headers, linked libraries, and exported functions, and decompiles APK, JAR, or DEX files back to Java source on confirmation.
- **Write New, Forge & Live Step Graph**: Generates and sandbox-tests new programs from a prompt, runs end-to-end staged Forge builds with per-stage evidence, and visualizes every engine run live step by step (green pass, red fail) in one shared work sheet across all five apps.

---

## 5. Core, Rootless Elevation, Gaming, NullCloud & Optional Local AI

- **Resource Governor, Knowledge & Unified Self-Check (Core)**: Arbitrates RAM, CPU cores, GPU, mic, and network across heavy jobs (throttling or holding work on high heat or low battery). Every knowledge record carries an evidence tier (`UNVERIFIED`, `INFERRED`, `SOURCE`, `OBSERVED`, `VERIFIED`) in a log on the phone that shows any later change, with a **Core > Knowledge** browser and exporter for everything learned. Includes a unified, Aurora-orchestrated **Self-Check** writing PASS/FAIL/BLOCKED reports to `Download/Meridian`.
- **Protected Rootless Wireless Debugging Elevation (Core)**: Pairs once over Android 11+ Wireless Debugging via SPAKE2 (BoringSSL `libmeridian_spake2.so`) and starts a shell-user helper on a local socket protected by a per-session token and signature permission (`com.meridian.permission.ELEVATION`). Debugging ports close once the helper is running, caller UID identity is strictly verified, and every supported elevation call is logged. This is a rootless, permission-controlled mechanism; it does not grant Android root access or bypass the OS security model.
- **Meridian Gaming (Hardware Telemetry & Game Profiles)**: Live CPU cluster, GPU, battery, memory, thermal, and network telemetry collected through Core; thermal-cutoff CPU/GPU/memory benchmarks; Game Bubble FPS overlay; per-game profiles (DND, game mode, FPS caps, downscaling, refresh rate, model pause/restore); safe task killer protecting Termux, Core, launchers, keyboards, and System UI; and a built-in network speed test.
- **Meridian NullCloud (Research Studio)**: A local-first research environment for public web sources. Fetches public HTTPS pages and PDFs gated by a master internet switch, caches pages in parts, extracts PDF text using Android's native reader, runs a daily Morning Radar feed, and stores learned knowledge cards only when supported verbatim by two independent sources. Optional; not required for the other Meridian apps.
- **Meridian Chat, Aurora & Hardened Command Deck (Optional Local AI and Voice)**: Supports local GGUF models through `llama.cpp` in Termux, and LiteRT-LM models using available NPU/GPU/CPU acceleration (local models only: online providers are switched off in this release), backed by ~4,500 built-in knowledge cards, an optional offline Croatian/English translator, and an opt-in local LAN phone-to-phone model mesh. **Aurora** and **Voice Studio** are wired directly into Core as well as across the five apps; Aurora routes and pre-fills requests for Android Lab, Fixer, Media, Coder, or NullCloud without automatically executing them. Command Deck automation blocks password, secret, and risky controls (including cross-app `deck-go`), while file writes, renames, and deletes require explicit native confirmation (`NativeConfirm`).

---

## What Actually Makes Meridian Different?

Meridian is built around three engineering principles, each backed by concrete stations in this repository:

1. **Evidence before execution**: Every candidate repair runs in a real sandbox and is kept only when the check passes; the Coder writes a failing reproducer first; two proven fixes generalize into a rule only if the regression guard accepts it; every knowledge record carries a trust label (`UNVERIFIED`, `INFERRED`, `SOURCE`, `OBSERVED`, `VERIFIED`) that only Core's evidence can raise. Stations: `fixer/template-repair`, `agent/coder`, `kernel/unify`, `core/fixer`, `kernel/trust`, `library/mind`.
2. **Deterministic engineering outputs**: Media assets, diagrams, test results, and live molecule step traces are generated from explicit inputs and inspectable source data rather than opaque guesses. Stations: `front/steps`, `media/`, `lab/`.
3. **One shared core, five independent applications**: Chat, Gaming, Parallel, NullCloud, and Core stay modular while Core arbitrates RAM, CPU/GPU, mic, network, setup reports, and persistent jobs, with Aurora routing cheapest-first (fixed rules before models). Stations: `hardware/memory-guard`, `engine/fit`, `engine/router`, `core/work`, `voice/aurora`, `update/setup`, `phone/elevation`, `phone/net-switch`.

---

## Release Details (v4.2.15)

<details>
<summary><strong>Signing Certificate & SHA-256 Checksums (v4.2.15)</strong></summary>

All five APKs are signed with the same release certificate so they update cleanly and only bind to each other:

```text
Certificate SHA-256:
18:58:EA:52:80:F2:7D:41:68:1B:73:DC:32:D7:AF:CD:69:39:21:DE:E2:97:B8:A3:8B:23:98:89:10:95:FA:B7
```

APK SHA-256 checksums (published in `SHA256SUMS.txt` on the [v4.2.15 release page](https://github.com/kukirin-ui/Meridian-Code/releases/tag/v4.2.15)):

<!-- sums -->
```text
dab1005117e1a2740f6ca96d1f47ab337a32e3e6a809538ba2cf8b06d3d01fe5  meridian-core.apk
e18ccdeddf23e55bd9c0c609da287c93642de2aa3af7441a7ebd4242a94c0246  meridian-parallel.apk
72c2902080164d7edc27d7cfc55ce7241fc509f6889ff5aa814efcf8f9883d92  meridian-chat.apk
1379d151406570cd4c28c1cbdfb6a14669b787fb5b13402166cd2f5424969bc6  meridian-gaming.apk
1e3faa89433cf935fa8d73ef1fe94e0aef72feccd436f59e8ca43e96fba51007  meridian-nullcloud.apk
```
<!-- /sums -->

</details>

---

## Architecture & Building From Source

```mermaid
flowchart LR
  Chat["Meridian Chat<br/>local chat and agent"]
  Parallel["Meridian Parallel<br/>Android Lab, Fixer, Coder, Forge, Media"]
  Gaming["Meridian Gaming<br/>performance and telemetry"]
  NullCloud["Meridian NullCloud<br/>reading and research"]
  Core(("Meridian Core<br/>jobs · memory · knowledge · Aurora · setup"))
  Termux["Termux<br/>build kit, sandbox and model servers (ports/)"]
  Chat <--> Core
  Parallel <--> Core
  Gaming <--> Core
  NullCloud <--> Core
  Core <--> Termux
```

The apps talk to each other through Core, over typed ports declared once (`bus/ports`). Core starts, routes, and stops persistent jobs and model servers. Every function, by app and engine, with the station that implements it: [CAPABILITIES.md](CAPABILITIES.md).

### Build & Test on the Phone (Termux Only, No Debian, No NDK)

```sh
git clone https://github.com/kukirin-ui/Meridian-Code.git ~/Meridian-Code
cd ~/Meridian-Code && sh tools/build/phone-kit.sh       # once: the build kit (Termux packages + android.jar)
cd ~/Meridian-Code && sh tools/check/phone-test.sh      # the long tests: every check, page test and Gradle test
cd ~/Meridian-Code && sh tools/check/phone-test.sh quick # the quick ones, once the long ones have passed
cd ~/Meridian-Code && sh tools/build/phone-build.sh     # all five apps, unsigned, in ~/mapk
```

Every other command (model servers, release, benches, checks) is in [COMMANDS.md](COMMANDS.md), one line each.

<details>
<summary><strong>Start Here & Repository Map (166 Stations)</strong></summary>

If you are reading the code for the first time, these five stations show how Meridian works. Each has a `CONTEXT.md` and its tests run with Node alone (`node tools/check/test_stations.js <station>`):

- [`voice/aurora`](voice/aurora): the front door. One sentence in, and it decides where the work goes (Chat, Fixer, Coder, Media, Labs), with fast rules first, then embeddings, then a small model with a grammar.
- [`fixer/autofeed`](fixer/autofeed): the overnight loop. Breaks code on purpose, tries to repair it, and keeps only what the Sandbox proves.
- [`agent/coder`](agent/coder): the Coder. Plans, edits, runs the project's own check, turns a proven fix into a reusable card, and reads compiled programs (radare2, jadx).
- [`library/career`](library/career): knowledge with sources. A claim is marked SOURCE only with a link, read date, and supporting passage; everything else is UNVERIFIED.
- [`tools/check`](tools/check): the rules that keep 166 stations in order. `python3 tools/check/check.py --check` must say `stations ok` before anything is pushed.

Meridian is organized into 166 stations (each a folder with `station.json`, `CONTEXT.md`, `RULES.md`, and tests):
`kernel/`, `library/`, `fixer/`, `agent/`, `core/`, `engine/`, `ports/`, `bus/`, `phone/`, `hardware/`, `front/`, `fetch/`, `cloud/`, `peer/`, `care/`, `voice/`, `lang/`, `lab/`, `media/`, `update/`, `native/`, `third/`, `tools/`, `docs/`, `reports/`.

Generated station list: [docs/INVENTORY.md](docs/INVENTORY.md). Ownership rules: [docs/OWNERSHIP.md](docs/OWNERSHIP.md) and [RULES.md](RULES.md). Findings of the 20 December 2026 audit: [docs/history/reviews/PUBLIC-READY.md](docs/history/reviews/PUBLIC-READY.md).

</details>

## Status, Verification & Project History

**Verified in this repository (without a phone):**
- `python3 tools/check/check.py --check`: station graph, generated files, and commands list.
- `node tools/check/test_stations.js`: station unit and behavioral tests.
- `node tools/check/test_pages.js`: assembled page tests across all five apps.
- `gradle test`: JVM tests.
- Router and coding-agent benches in `tools/bench/`.

**Device & cloud validation:**
- Hardware-dependent paths (APK installs, Termux jobs, model servers, GPU throughput, wireless debugging elevation in `phone/elevation`, Aurora voice, and on-device Self-Check) are validated on a single primary physical test phone plus Firebase Test Lab matrix runs.
- A passing repository check does not claim broad multi-OEM device validation.

**Where the project stands (history & state for developers and agents):**
- Tagged release history: [CHANGELOG.md](CHANGELOG.md)
- Earlier audits, reviews and working notes: [docs/history](docs/history/README.md)
- Pre-publication audit of 20 December 2026 (most findings fixed since): [docs/history/reviews/PUBLIC-READY.md](docs/history/reviews/PUBLIC-READY.md)
- Full 166-station inventory & capability map: [docs/INVENTORY.md](docs/INVENTORY.md), [CAPABILITIES.md](CAPABILITIES.md), [COMMANDS.md](COMMANDS.md)

---

![Five Apps One Core](docs/media/02-five-apps-one-core.jpg)

![Local Models No Cloud](docs/media/03-local-models-no-cloud.jpg)

---

## Feedback & Bug Reports

Meridian includes **Report a problem** inside each application's Settings. It prepares the app name, version, and relevant device facts for your review before submission.

You can also:
- Open an issue on the [GitHub Issue Tracker](https://github.com/kukirin-ui/Meridian-Code/issues).
- Post in the [XDA Developer Thread](https://xdaforums.com/t/app-11-gplv3-meridian-family-4-0-5-on-device-android-lab-avf-vm-on-phone-builds-sandbox-fixer-media-engine-rootless-workbench.4813857/) with your Android version and relevant logs.

Please include reproduction steps and relevant logs whenever possible.

## Contributing, Security & Licence

- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Security: report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
- Licence: Free software under the GNU General Public License, version 3 or any later version (GPL-3.0-or-later, [LICENSE](LICENSE)). Third-party notices: [NOTICE](NOTICE) and Settings > Licences in every app.

Designed and directed by Alen Požun, and written with AI coding agents as recorded in commit `Co-Authored-By` lines. Contact: kalyx.solutions@proton.me.

*Meridian Family 4.2.15: Five apps. One on-device engineering core. No root. No PC. No cloud dependency for the core workflows.*
