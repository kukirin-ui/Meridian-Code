# MASTER.md: how to work on Meridian

Read this whole file before you touch anything. It is written for any coding agent (ChatGPT, Codex or another), including one that forgets everything between sessions. When this file and your habits disagree, this file wins. When this file and a station's own `CONTEXT.md` or `RULES.md` disagree, stop and report it instead of guessing.

Owner: Alen Požun (@termuxSolutions, Zagreb). He builds and tests mostly on his phone, in Termux. He writes Croatian, but replies to him are in English.
Repo: `kukirin-ui/Meridian-Code`. Default and integration branch: **`integration-audited`** (not `main`; see `docs/GIT_BRANCH_POLICY.md`).
Old code: Clean-Meridian (`5cc46d73`) is a source of facts (measured numbers, flag names), never of behaviour to copy.

---

## 0. The five laws (the short version)

1. **Finish, don't pile up.** Do not make 100 commits and then leave them unmerged. Every piece of work ends as one focused PR, verified, merged into `integration-audited`, with the branch state recorded. Work that is not merged does not exist.
2. **Overwrite, don't stack.** A wrong function is replaced in its owner station. Never keep old and new code side by side, never patch around, never add a second copy.
3. **One owner per function.** Reuse what exists. Before writing anything, search the repo for it.
4. **No claim without proof.** Report exact commit SHA, exact command, exit code. Say NOT RUN where you could not run something. Static checks are not device success.
5. **Never leak.** No keys, tokens or passwords in git. Models (`*.gguf`, `.litertlm`) stay out of git.

---

## 1. What Meridian is

Meridian is a suite of five Android apps that run local AI on the phone and use one shared, centrally orchestrated capability system. The suite has one logical Engine capability, not five app-specific engines. Core coordinates the system; the Engine area owns model execution and routing; Phone owns device and Termux execution.

| App | Role |
|---|---|
| **Core** | The central control and composition app. Its `CoreApp` is the suite's composition root for Core-owned services and shared APIs. It coordinates jobs and shared state, permissions, lifecycle and arbitration. It does not absorb the separate `engine/` or `phone/` ownership areas. |
| **Chat** | Local chat with models, rooms, history, attachments, tools, web search. |
| **Gaming** | Game-mode profiles, telemetry, benchmarks, performance. |
| **Parallel** | Debugging, the Fixer, the Lab, Sandbox, Recipes. |
| **NullCloud** | Private/offline cloud-like workspace, studio, citations. |

The family shell in `front/shell` provides shared Android shell infrastructure, including `com.meridian.shell.MainActivity` for the apps that declare it. Core is the documented exception: its launcher is `com.meridian.core.CoreActivity`, with `com.meridian.core.CoreApp` as its Application/composition root. Do not claim that all five APKs launch through one identical Activity.

Rule of the suite: every app remains independently launchable (standalone). Connected, they form one suite with shared capability owners and one logical Engine. **Core is the central coordinator and composition root, not the owner of every implementation.** The `engine/` area owns model execution, model routing and model lifecycle; `phone/` owns device and Termux execution; other stations own their declared capabilities. Apps consume those capabilities through declared contracts and must not create competing copies.

Heavy work runs in Termux where appropriate (scripts, llama.cpp servers, Python). Android Java/Kotlin components provide app lifecycle, permissioned bridges, services and UI integration; pages are JS/HTML in WebViews. Keep device execution in `phone/`, model execution/routing in `engine/`, and composition in Core. Do not move all work into Termux or Core merely to satisfy the phrase “one engine.”

---

## 2. Architecture rules (from `RULES.md`, binding)

1. **One authoritative owner per capability**: the owning station contains the implementation and its private helpers. Callers, public contracts, adapters, generated bindings and tests may exist elsewhere, but they must not become competing implementations.
2. **Stations communicate through declared dependencies and public contracts.** In this repository, Java station dependencies are declared in `station.json` under `after`; page dependencies use `web_after`. The public API/contract must be documented and tested. A station must not reach into another station's private folder or implementation.
3. **Kernel = framework**: JSON, files, running a command, text. Basics only, no app logic.
4. **Stations own capabilities; apps compose them.** `core/`, `engine/`, `phone/`, `fixer/`, `library/`, `hardware/` and other areas retain their separate ownership. `front/core` is the Core app composition root; it wires Core-owned services and exposes shared routes. It does not replace the Engine or Phone areas.
5. **Each port is its own**: its own build and preset, checked once; no port uses another's build or settings. Which port a job goes to, and the backup when it is down or busy, is the router's job (`engine/router`, `engine/backup-chain`), never the port's.
6. **No patch-around fixes.** A wrong behavior is corrected at its authoritative owner: update the station's specification, rules and regression test, then repair the implementation. Do not hide the defect behind a second implementation, compatibility shim or UI workaround unless that adapter is an explicitly owned and tested part of the design.
7. Modularity is the point: if you cannot identify the authoritative station and its declared contract, stop and resolve ownership before writing. A shared system may contain multiple cooperating owners; that is not duplication when each has a distinct responsibility.

### Station anatomy

```
station.json   what it is; commands, readings, events, parameters; uses and offers
CONTEXT.md     what it does, why, how, decisions taken
RULES.md       each rule and the test that proves it
script/        Termux scripts as real .sh files (never built inside code)
conf/          parameters and presets
src/           its code and its own helpers; src/test = its tests
data/ log/     what it keeps / writes
```

Layout of the repo (top level): `agent` `bus` `care` `cloud` `core` `engine` `fetch` `fixer` `front` `hardware` `kernel` `lab` `lang` `library` `media` `native` `peer` `phone` `ports` `settings` `third` `tools` `update` `voice` `docs`.
~169 stations in 21 areas (`docs/ATLAS.md`, generated, do not edit by hand).

### Handling stations

- Before changing a station read its `CONTEXT.md`, `RULES.md`, `station.json` and tests.
- New station: `python3 tools/gen/scaffold.py new <area>/<id> --name ... --kind ... --purpose ...`
- After changing any `station.json` or atlas input, run the generators (`tools/gen/genstations.py`, `tools/gen/registry.py`, `tools/gen/manual.py`) so the generated docs are not stale.
- `python3 tools/check/check.py --check` must not get worse. It fails on stale generated docs, dependency loops (`jsdeps`), stray `*_AUDIT.md` files in station folders, and missing station rules. Do not add stray `.md` files to stations.
- Generated files (`docs/INVENTORY.md`, `docs/JS_COUPLING.md`, `docs/ATLAS.md`, `docs/manual/manual.json`) are never edited by hand.

---

## 3. Engineering procedure (mandatory for every change)

Follow `docs/process/END_TO_END_FUNCTION_TRACE.md` (the "End-to-End Function and Dependency Trace"). In short:

1. Start from the behaviour, not the file.
2. Trace backward (callers, entry points) and forward (dependencies, side effects, final consumer), including dynamic dispatch.
3. Check all five apps (Core, Chat, Gaming, Parallel, NullCloud) for consumers and integration impact. Do not assume all five should implement or own the function.
4. Keep one authoritative owner; update every consumer and its test.
5. Repair the source, then re-trace.
6. Layered tests: station test, integration, whole suite. Record exact SHA, command and exit code. **NOT RUN** where blocked.
7. Report one status only: **COMPLETE**, **COMPLETE WITH NAMED BLOCKERS**, or **NOT COMPLETE**.

---

## 4. Git discipline (this is where agents fail, read twice)

- Start: `git fetch origin integration-audited` (never plain `git fetch origin`, it can fail on this repo), record the base SHA in your notes.
- One workstream = one branch from the current `integration-audited`, named `fix/<topic>-YYYYMMDD`, `feature/<topic>` or `docs/<topic>`.
- Small, focused PR. Maximum a handful of related commits. If a branch has grown past ~10 commits unmerged, **stop adding work and merge or split first**.
- Before opening the PR: rebase or merge the latest `integration-audited`, run the checks in section 9, review the **full diff** against the target, not just your last commit.
- Merge flow: open PR, report verification, and merge it into `integration-audited` once the checks pass. Use `gh api -X PUT repos/kukirin-ui/Meridian-Code/pulls/N/merge -f merge_method=merge` (GraphQL is blocked here; use REST: `gh api repos/kukirin-ui/Meridian-Code/...`).
- After a merge: verify the merged tree (`git diff` of PR head vs the merged result), then record it. A closed PR is **not** proof of a merge: check `merged=true`. (PR #78 was closed unmerged once.)
- Never leave finished work only on a side branch. Never keep two competing branches for one fix.
- Never `git branch -D` as cleanup. Before bulk cleanup: `git bundle create <file> --all`. Remote deletion is a separate, explicit act.
- **No `Co-Authored-By` line** on commits. Do not add agent attribution lines to the owner's commits.
- The owner has no GitHub Actions minutes: CI does not run (`startup_failure`). Test locally and say so. Do not wait for CI and do not call CI green.

---

## 5. Fixer and the systems behind it (`fixer/*`, ~30 stations)

The Fixer is Meridian's repair engine: from a failure to a verified fix, with evidence, in words the user can read. It was ported from Parallel's old JS (`apps/parallel/web/meridian-*.js`) to Java, and each Java station is **held to the old engine's answers by "SameAsOld" tests** (for example `RepairSameAsOldTest`, `MbdSameAsOldTest`, `StructSameAsOldTest`). Never loosen those tests to make code pass.

How a failure moves through it (read each station's `CONTEXT.md` and `fixer/ORDER` for the exact order):

- **Evidence** (`fixer/evidence`): failure to a snapshot: what ran, printed, how it ended, device facts. Secrets are redacted (`Redactor`), the earliest real error is found (`ErrorReader`).
- **Facts and parsing**: `error-facts`, `fingerprint`, `program` (a program as the repair engine reads it, 10 languages, strings and comments masked, scope of a line, nearest names), `struct`, `code-slice`, `code`.
- **Localization**: `sbfl` (Ochiai spectrum fault localization), `localize`, `mbd` (model-based diagnosis with probabilities and the next most informative check), `system-model`, `hitting-sets`, `isisnot`.
- **Causes and checks**: `causes`, `checks`.
- **Repair**: `ladder` (fix rungs smallest first, a failed verification goes back to diagnosis, nothing runs by itself), `model-repair`, `model-record`, `template-repair`, `templates`, `families`, `ddmin` (minimise a failing input).
- **Reproduce and learn**: `repro`, `sandbox` (generated programs run in Termux, queued by memory), `recipes` (from "it worked once" to a recipe safe to run again; the rule for when a fix may become a recipe is `kernel/proof`, one rule for every learner), `trace-debug`, `autofeed`, `audit`, `flow`, `diag-tools` (`analyze.py`, `monitor.py`).
- **Models**: the Fixer's first line is port 8081 (with 8080 it also carries Android Lab and research). It reaches models only through `engine/router`.

Rules for the Fixer:
- A fix that writes becomes REPAIR and is reviewed. Nothing repairs silently.
- Evidence first, fix second. No fix without a failing reproduction or a recorded measurement.
- Secrets never leave the snapshot. Redaction has tests; do not weaken them.
- Some Fixer stations are still `state: planned` (for example `sandbox`, `recipes`: moved from Parallel's page unchanged). Do not pretend they are built.

---

## 6. Lab (`lab/*`) and the build toolchain

Lab is Parallel's place for testing Android on this phone. Stations: `lab/lab` (test engine, knowledge tree, library of sources, runner UI, Android generator and map), `lab/vm` (Android VM phase 0: does this phone run a VM via Android's Virtualization Framework; `Probe` decides from device facts), `lab/labs-runner` (work a phone cannot do, on GitHub: `emulator.sh`, `kernel.sh`, `result.py`; runs only when started, because there are no Actions minutes), `lab/android`.

- Lab does not repair. A Lab that needs a repair **hands the failure to the Fixer** (`fixer/repro`). Do not rebuild repair logic inside Lab.
- Long Android kit jobs (install, five-app build, backup) run as foreground Termux jobs.
- The owner has the **Android NDK r31** and the other tools installed in Termux. The kit expects `ANDROID_NDK="$ANDROID_HOME/ndk/31.0.16996043"` (see `tools/build/phone-build.sh`, which checks clang and the CMake toolchain file). Required tools there: `java`, `javac`, `python3`, `cmake`, `ninja`, `make`, `cargo-ndk`, `sha256sum`, `unzip`. The Gradle build in Termux needs a **JDK 17** (a recent run failed with "Cannot find a Java installation matching languageVersion=17" for `:kernel:db:compileJava`). Never change the NDK or JDK versions without evidence from the build itself.
- Build and install on the phone: `sh tools/build/phone-build.sh` (not hand-assembled aapt2/aidl overrides, which break). Termux has no `/tmp`; use `$TMPDIR` or `~/.cache`.
- Licence prompts (NDK/Google packages) and the Labs checkbox are handled by the kit scripts that already exist; do not duplicate them.
- Release: `tools/release-all.sh phone` builds, signs (asks for the key password), publishes to `meridian-releases`, updates the website's "What's new" only if `docs/highlights/<ver>.md` exists, and installs. It needs a clean tree and HEAD == origin. Signing: `tools/sign-app.sh` is the only signature on the phone.
- Release rule: a **bug fix** gets signing and release only (versionCode up, same version name; no notes, website or X post). An **upgrade** gets everything (new version, release notes, website What's new, X post).

---

## 7. Chat and ports

**Chat** (`front/chat`, `front/chat-kit`): the page is assembled into the app's `www/` from `front/chat/web/assets.json`; every web file lives once, in the station it belongs to. Do not add a second copy of a file. The old 5,016-line `chat.js` was split; its state and start-up are in `chat-main.js`. A dead global like the old `pickSend` (removed state, still referenced) is exactly the kind of bug to grep for after removing features. Chat consumes model capability through Core's public routes and `engine/router`; it never picks a port or starts a model server itself.

**Ports** (`ports/80xx`, each with `conf/port.json`, `conf/preset.env`, `conf/build.env`, `conf/model.json`; one table, read by Java from `ports/<port>/conf/port.json`):

| Port | Role |
|---|---|
| 8080 | Main model, seat 1: Chat's answers first; with 8081 carries Fixer, Android Lab, research |
| 8081 | Main model, seat 2: Fixer's first line and its adapters; answers Chat if 8080 is down |
| 8082 | CPU build: a small model on the CPU (format, judge) |
| 8083 | GPU build: a small model on the GPU |
| 8084 | Embedded model (text to vectors): search by meaning for Core knowledge, Fixer, Lab |
| 8085 | Reranker: orders the cards the embedder found; wakes on first search, sleeps after idle |
| 8086 | Search index server (vectors, then the reranker); no llama preset |
| 8087 | LiteRT-LM (`.litertlm`) small chat model on NPU/GPU/CPU, first that loads it |

Rules: each port has its own build and preset; apps never choose a port. The shared routing capability is owned by `engine/router` and its declared collaborators (`Breaker`, `backup-chain`, `port-health`, `start-port`, `stop-port`, `residency-manager`); Core's `core/work` runs the work service and composes the route into the family API. The router picks by topology, health and load. Do not hard-code a port number in an app. Do not change a preset without a measurement.

---

## 8. Other open-source projects and the web (mandatory research habit)

- **Watch other open-source projects** that solve parts of Meridian's problems (llama.cpp and its server flags, LiteRT-LM, Termux and termux-packages, ADB/wireless-debugging tools, Android's AVF, fault-localization and program-repair research, F Prime, Fuchsia components, vertical slices). Take what fits and adapt it to Meridian's rules: the station model, one owner, declared uses/offers. Never paste foreign code or copy behaviour wholesale; record the source URL and licence in the station's `CONTEXT.md` ("Where it came from").
- **Use the internet and web search for every decision you cannot make from the repo, or that may be out of date**: library and tool versions, flags, APIs, prices, licences, Android behaviour. Prefer primary sources (official docs, release notes, source repos). Say which source and date. If you cannot verify, write UNFILLED. Never invent a flag, version, paper, benchmark or measurement.
- Check licences before adopting anything (the owner already handles licence acceptance for the NDK/Google packages through the kit).

---

## 9. Verify before you say "done"

Commands (run from the repo root; always state which you ran and the exit code):

- `python3 tools/integration_audit.py` (expect 0 failures)
- `python3 tools/check/check.py --check` (do not add errors; state the count before and after)
- One station: `node <station>/test/<name>.js`, or `gradle :<area>:<id>:test` where Gradle works
- Whole suite: `node tools/check/test_stations.js` (about 10+ minutes; run it in the background and read the end). The phone run publishes a report with `tools/check/test-run-and-publish-report.sh` to a `test-reports/*` branch.
- Pure-Java stations can be compiled with `javac` and JUnit; Android-side Java needs `android.jar`/Gradle and is otherwise **NOT RUN**.
- Device behaviour (ADB pairing, Termux connection, boot, navigation) can only be proven on the phone. Never claim it from static checks.

Known state to avoid blaming yourself: a number of station tests were already red on the base (stale tests, for example `uefitest`, `labstest`, Chat `turnstoptest`/`livetest`/`nativeagenttimeouttest`, `bridge-contract-test`, NullCloud `studiocanceltest`). Fix a stale test by updating it to the new correct behaviour in the same PR as the cause, never by deleting the check. Do not claim the base is green.

Final report format: status (COMPLETE / COMPLETE WITH NAMED BLOCKERS / NOT COMPLETE), SHA, commands with exit codes, what is NOT RUN, what is left. One short paragraph for the owner in plain English.

---

## 10. Working with the owner

- Reply in English. Be direct; no filler, no flattery, no claims you did not verify.
- He is on a tight budget of usage and money: do not waste turns. Do the whole job in one pass, then report briefly.
- Ask before starting implementation only when the choice is expensive to undo or genuinely his. Do not ask what you can find out yourself (read the code, search the web, check the device facts). When he says go, act without questions.
- Do not build duplicates; keep shared features shared across the apps.
- Do not spawn background agents or subagents for ordinary work; do it directly.
- With every bundle or patch he also wants: a technical X post text, the website "What's new" update for `meridian-site` (only for upgrades, not bug fixes), and one chained Termux command that applies, bumps, builds and releases.
- If you cannot finish, leave `docs/agents/WORK_QUEUE.md` current: what is done, what is next, the exact command that must go green. The next agent starts from that file, not from your memory.
