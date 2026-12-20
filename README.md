# Meridian

**A phone that runs its own models, keeps its own knowledge and proves its fixes before it keeps them. No root, no PC, no cloud required.**

Meridian is a family of five Android apps built around an on-device core. Meridian Core runs the local models, holds
the family's knowledge and decides which job gets the phone's memory. The other four apps (Chat, Parallel, Gaming
and NullCloud) ask Core for what they need. Fixes are proven by running them, and what was proven becomes knowledge.
The models and the knowledge work with the internet switched off.

[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)
[![CI](https://github.com/kukirin-ui/Meridian-Code/actions/workflows/ci.yml/badge.svg?branch=integration-audited)](https://github.com/kukirin-ui/Meridian-Code/actions/workflows/ci.yml)
[![Platform: Android](https://img.shields.io/badge/platform-Android-3DDC84)](https://kukirin-ui.github.io/meridian-site/)
[![Offline-first](https://img.shields.io/badge/offline-first-555)](phone/net-switch/)

<a href="https://www.producthunt.com/posts/meridian-family?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-meridian-family" target="_blank"><img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1373199&theme=dark" alt="Meridian Family on Product Hunt" width="250" height="54" /></a>

## What makes it different

- **One core decides who gets the phone.** Every heavy job asks Core's Governor for RAM, cores, the GPU, the
  microphone and the network, and gets yes, wait or no, each with a reason. The Fit says whether a model, with its
  settings, fits this phone now. Apps never pick a model port: the router does. Stations: `hardware/memory-guard`, `engine/fit`,
  `engine/router`, `core/work`.
- **Fixes are proven, not guessed.** The Fixer runs each candidate fix in a real sandbox and keeps only what that run
  proves. The Coder first makes a program fail on the problem, and that program judges the change. Two proven
  fixes become one general rule, which is kept only if the regression guard accepts it. Stations:
  `fixer/template-repair`, `agent/coder`, `kernel/unify`, `core/fixer`.
- **Knowledge carries its evidence.** Every record is labelled UNVERIFIED, INFERRED, SOURCE, OBSERVED or VERIFIED.
  Only Core's own evidence raises a label: a writer can claim SOURCE at most. Stations: `kernel/trust`, `library/mind`.
- **Aurora's front door sends a request to the engine that does it, cheapest first.** Fixed rules come first, and
  meaning comes only when the rules cannot tell. Small talk and plain questions never wake a model. A pasted error
  goes to the Fixer, and a link goes to NullCloud only when you ask for it to be read. Station: `voice/aurora`.
- **You see the work happen.** Every engine's run is drawn live as a molecule: each stage a ball, green for what
  passed and red for what failed. Station: `front/steps`.
- **Setup installs everything and says what is really there.** One tap installs Termux, checked against its
  published SHA-256. Then come the packages and the models. The report ends with what is on the phone now, read
  from the phone rather than assumed. Station: `update/setup`.
- **Offline by default.** Models, search by meaning, Croatian ⇄ English translation, and Aurora's voice, ears and wake
  word all run on the phone. Online models are used only when you set them up and the internet switch allows it.
  Stations: `ports/`, `lang/translate`, `voice/`, `phone/net-switch`, `cloud/`.

Every function, by app and engine, with the station that does it: [CAPABILITIES.md](CAPABILITIES.md).

## How the family fits together

```mermaid
flowchart LR
  Chat["Meridian Chat<br/>local chat and agent"]
  Parallel["Meridian Parallel<br/>Fixer, Coder, Labs, Media"]
  Gaming["Meridian Gaming<br/>performance and telemetry"]
  NullCloud["Meridian NullCloud<br/>reading and research"]
  Core(("Meridian Core<br/>jobs · memory · knowledge · Aurora · setup"))
  Termux["Termux<br/>the model servers (ports/)"]
  Chat <--> Core
  Parallel <--> Core
  Gaming <--> Core
  NullCloud <--> Core
  Core <--> Termux
```

The apps talk to each other through Core, over typed ports that are declared once (`bus/ports`). Core starts, routes and stops
the model servers. The knowledge lives in Core's Mind (`library/mind`).

## Quick start

Download the apps from the [Meridian site](https://kukirin-ui.github.io/meridian-site/), open Meridian Core and follow
its Setup.

To build and test from source on the phone, in Termux only (no Debian, no NDK):

```sh
git clone https://github.com/kukirin-ui/Meridian-Code.git ~/Meridian-Code
cd ~/Meridian-Code && sh tools/build/phone-kit.sh       # once: the build kit (Termux packages + android.jar)
cd ~/Meridian-Code && sh tools/check/phone-test.sh      # every check, page test and Gradle test
cd ~/Meridian-Code && sh tools/build/phone-build.sh     # all five apps, unsigned, in ~/mapk
```

Every other command (model servers, release, benches, checks) is in [COMMANDS.md](COMMANDS.md), one line each.

## Start here

If you are reading the code for the first time, these five stations show how Meridian works. Each one has a
CONTEXT.md that explains it, and its tests run with Node alone (`node tools/check/test_stations.js <station>`).

- [`voice/aurora`](voice/aurora): the front door. One sentence in, and it decides where the work goes (Chat, the
  Fixer, the Coder, Media, Labs), with fast rules first, then embeddings, then a small model with a grammar.
- [`fixer/autofeed`](fixer/autofeed): the overnight loop. Meridian breaks code on purpose, tries to repair it, and
  keeps only what the Sandbox proves, so it learns without a person watching.
- [`agent/coder`](agent/coder): the Coder. It plans, edits, runs the project's own check, and turns a proven fix into
  a card the rest of the system can reuse. It also reads compiled programs (radare2, jadx).
- [`library/career`](library/career): knowledge with sources. A claim is marked SOURCE only with a link, the date it
  was read and the passage that supports it; everything else is UNVERIFIED.
- [`tools/check`](tools/check): the rules that keep 158 stations in order. `python3 tools/check/check.py --check`
  must say `stations ok` before anything is pushed.

What is known to be weak is listed openly in [docs/audit/PUBLIC-READY.md](docs/audit/PUBLIC-READY.md).

## Repository map

Meridian is made of 158 stations. A station is one folder with `station.json` (its purpose and what it needs first),
`CONTEXT.md`, `RULES.md` and its own tests.

- `kernel/`: shared primitives (trust, text, JSON, clock, proof).
- `library/`: knowledge, cards, search and the Mind.
- `fixer/`: diagnosis, evidence, fault localisation and repair.
- `agent/`: the Coder and Chat's agent.
- `core/`, `engine/`: Core's services; model fit, routing and residency.
- `ports/`: one folder per model port.
- `bus/`: how the apps talk through Core.
- `phone/`, `hardware/`: Android, Termux and device readings.
- `front/`: the five apps and their shared shell.
- `fetch/`, `cloud/`, `peer/`: reading the web, optional online models, phone to phone.
- `care/`: health, upkeep and self-repair of the system.
- `voice/`: Aurora.
- `lang/`: translation.
- `lab/`: Android Labs.
- `media/`: the media engine and renderer.
- `update/`: setup and updates.
- `native/`: the Rust core.
- `third/`: vendored third-party code.
- `tools/`: checks, generators and build.
- `docs/`: inventory, ownership and audits.
- `reports/`: what a measuring tool last wrote (Chat's measure, `tools/bench/chat/measure.js`).

The generated station list is [docs/INVENTORY.md](docs/INVENTORY.md). The ownership rules are in
[docs/OWNERSHIP.md](docs/OWNERSHIP.md) and [RULES.md](RULES.md).

## Status

Tested in this repository, without a phone:
- `python3 tools/check/check.py --check`: the station graph, the generated files and the commands list;
- `node tools/check/test_stations.js`: every station's tests;
- `node tools/check/test_pages.js`: every app's assembled page;
- `gradle test`: the JVM tests;
- the router and coding-agent benches in `tools/bench/`.

The latest full run and its open findings are in [docs/audit/PUBLIC-READY.md](docs/audit/PUBLIC-READY.md).

Still needs the phone: building and installing the APKs, Termux jobs, the model servers and GPU speed, shell rights
through wireless debugging (`phone/elevation`), Aurora's voice and the setup report. A passing check here is not
device validation, and this repository does not claim it.

## Contributing, security, licence

- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
- Security: report a vulnerability privately as described in [SECURITY.md](SECURITY.md).
- Licence: Meridian is free software under the GNU General Public License, version 3 or any later version
  (GPL-3.0-or-later, [LICENSE](LICENSE)). Anyone may use, study, change and share it. A version that is passed on
  must stay under the same licence, with its source.
  Other people's code keeps its own licence: see [NOTICE](NOTICE), and Settings › Licences in every app.

Designed and directed by Alen Požun, and written with AI coding agents, as each commit's `Co-Authored-By` line
records. Contact: kalyx.solutions@proton.me.
