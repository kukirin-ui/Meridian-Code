# Repository audit — integration-audited (MASTER.md workstreams A–L)

**Branch:** `integration-audited`. **Base:** `30631f7`, recorded in `docs/BASELINE.md`. Each section says what is done, what was found, and what is still open. Nothing here claims behaviour on a phone: that is tested only on the phone.

## Where the evidence lives

| document | written by | checked by |
|---|---|---|
| `docs/INVENTORY.md`, the counts block in each area's `CONTEXT.md` | `tools/genstations.py` | `tools/check.py --check` |
| `docs/FOUND.md`: every harvested file and its disposition | `tools/genstations.py` | `tools/check.py --check` |
| `docs/JS_COUPLING.md`: the pages' dependencies between stations | `tools/jsdeps.py` (from `tools/jsgraph.js`) | `tools/check.py --check`: 0 wrong, every one declared in `web_after` |
| `tools/layers.json`: who may depend on whom | by hand, each exception with a reason | `tools/check.py --check` |
| `docs/OWNERSHIP.md`: one owner per capability | by hand | the tests it names |
| `docs/DUPLICATES.md`: overlaps, decisions, next steps | by hand | the tests it names |
| `docs/BASELINE.md`: the starting point | by hand | — |

## What the repository checks on every push

**Workflow `check`:**
- **Stations:**
  - `python3 tools/check.py --check`: station metadata, unknown fields, `merged` targets, loops across areas, layers, the generated registry, ports, secrets, the Termux bundle, the inventory, the page coupling, and `found/` kept out of the apps;
  - `python3 tools/test_check.py`: 25 negative cases, each breaking one rule and expecting the checker to fail with that rule's message;
  - a built station has no `TASK.md`, its own rules in `RULES.md` each with what checks it, and run/check scripts that no longer say NOTBUILT (`tools/check.py`).
- **Code:** `gradle test`.
- **Page tests:** `node tools/test_stations.js` runs each station's own `test/*.js` (39 files: the old node tests carried over and new ones) in its own process.
  - That includes the Library parity test `SameAsOldEngineTest`: 1,347 recorded questions, the same cards in the same order, scores to 1e-9, all five model sizes; the fixture is versioned in git.
  - It includes the contract tests listed in `docs/OWNERSHIP.md`.
- **App builds:** `chat`, `core`, `gaming`, `parallel` and `nullcloud` build their APKs from the stations' `after` closure.

**What CI does not prove:** behaviour on the phone, whether two differently named pieces of code do the same thing, or code quality.

## Workstream by workstream

| | work | done here | open |
|---|---|---|---|
| A | baseline | branch relation recorded; `work` merged so nothing on it can be lost; checks and CI IDs recorded; two local-only test failures explained (one fixed) | `third/qrcodegen` fails `-Werror` on JDK 20+ (vendored upstream code) |
| B | ownership | `docs/OWNERSHIP.md`; one layer file enforced on every `after`, `web_after` and page use; the page graph read by a scope analysis; 228 declarations moved to their owners, upward and looping uses replaced by a redraw slot, events and slots (`front/chat-kit`); the 143 guarded upward uses ("optional hooks") are gone: data moved down to its owner, and where a lower part needs a higher one the higher part hands it in through `kernel/page` (60 named capabilities, each with its owner, checked) | the MASTER corrections still open are listed in OWNERSHIP |
| C | six overlaps | C1, C3, C4, C5, C6 resolved and tested; C2 decided as intentionally separate; Parallel's second read-only guard removed | — |
| D | contracts, integrated | contracts written for the boundaries changed here: `fixer.readonly`, the `engine.memory` consumer test; "connected" in the engine's CONTEXT now says only what code calls | no `integrated` state: the inventory's "used by" is structural only, and a station counts as integrated when a test shows the call (stated in `tools/genstations.py`) |
| E | Kernel | Kernel's direction enforced by layers (kernel depends only on kernel) | `library/search`'s hand-written BM25, the Mind's in-page BM25, the pages' own Beta sampling: recorded in DUPLICATES with next steps |
| F | Library | parity test runs in CI, fixture versioned, the old engines only in `found/` | `meridian-mind.js`'s in-page ranking needs the owner's decision |
| G | Fixer | inventory generated; read-only guard: 48 adversarial cases closed, 31 reads kept, Parallel asks it; fingerprints no longer split by folder; every Fixer station built, with its own rules and checks | — |
| H | duplicates | no page global is defined in two stations; no Java class is in two places (both enforced) | a semantic duplicate search beyond these rules (AST comparison) is not done |
| I | CI layers | negative tests for the checker; the coupling and layer rules run with it | contract and integration tests have no job of their own; they run in `gradle test` |
| J | docs | the counts are generated and checked; stale typed counts and "nothing is connected" replaced | — |
| K | legacy | `docs/FOUND.md`: 262 files in 74 stations, each a reference, none built into an app (enforced) | — |
| L | this audit | — | sign-off per area is the owner's |

## What changed in behaviour (to check on the phone)

1. **Parallel's doctor:** whether a command only reads is now decided by Core's guard.
   - Commands that were wrongly allowed before now go to review instead of running as a check (`2>file`, `if … then rm`, `sort -o` …).
   - `./gradlew` now goes to review.
   - Without Core every command goes to review.
2. **The MoE master's fit:** it now uses Core's one memory estimate, which keeps a working set of experts in RAM. A MoE model at the edge of the 6 GB budget may now say "does not fit" where it said "fits" before.
3. **Error fingerprints:** the same error in another folder now groups with the first one. Fixes recorded under the old fingerprint of such an error are found again only after it happens once more.
4. **Fixed bugs the old checks could not see:**
   - **Chat › Tweaks thread sweep:** a finished llama-bench sweep called `mSet`, a name local to the model list. It threw before keeping the threads and batch it found; now it keeps them.
   - **Parallel › Model fit:** the page called `loadModelFiles`, which an earlier rewrite (dd7d8be) had removed with the KV-cache selector's listener. The model list and the selector work again.
   - **Parallel's doctor:** it now recognises an error message pasted as a command. The check used `D.`, a name nothing defined, so it never ran.
5. **Doctor steps:**
   - A read step whose command contains `"$(…)"` or a value the shell fills in is now judged properly. A step that only reads but used to be sent to review now runs as a check.
   - When Core did not answer, the step says so and asks again before it runs.
6. **Sandbox memory (Parallel):** the Sandbox's budget is 85 % of the free real RAM (a loaded 8080 model is already not free). Settings › Parallel › "RAM Plus for the Sandbox" (off by default) adds the free RAM Plus. A session waits in the queue until its memory fits; a heavy task may use up to the whole budget.
7. **Chat's model fallback (C1):** before each answer Chat asks Core which seat answers; when 8080 fails mid-answer, Core answers 8081 and Chat sends it there with 8081's model settings. One call to Core before each turn.
8. **Starting a model needs Core (C6):** without Meridian Core, Chat no longer starts a model server itself; it says "Meridian Core starts the model servers".
9. **Auto-tweak on the Exynos 2600 (C4):** it now starts from the measured set: flash attention off, K cache f16.
10. **Benchmarks are kept (C5):** every benchmark run and every setup Auto-tweak confirms is written to the Mind as a build card.
11. **Hooks between the parts of a page:** the theme, the shell and the engine's pages now ask for what an app hands in (`kernel/page`). A hook that tested `window.X` for a name declared with `let`/`const` never fired before and fires now. The Android Lab's self-check runs to the end in Parallel (it stopped with a TypeError before).
12. **Chat, apart from 7–10:** nothing should look or act differently. The same page loads; only who owns each piece changed. Test on the phone:
   - a chat turn;
   - Tweaks › a model's settings;
   - a model download finishing (it joins the list);
   - Ports (the start scripts are written again after a change).
13. **Model Lab (C5):** after a speed test, Core keeps a build card with the server's real RAM; a model tested before shows Core's newest card when the page has no result of its own.
14. **Code moved into its own station, behaviour unchanged** (the same classes and page files, in the station that owns them):
   - Gaming: the bench and its signed card (`hardware/bench`), the speed test (`hardware/net-speed`), the bubble over a game (`hardware/game-bubble`; it now opens the app through its launcher), the network readings on the deck (`hardware/network`).
   - NullCloud: web fetch (`fetch/download`), PDF text (`fetch/pdf`), the Studio and the Morning Radar (`fetch/studio`); the Studio's saved pages now go through `fetch/cache`'s part store (tested off the phone): open a long page, page through it, clear the cache.
   - Aurora: the wake word (`voice/wake`) now gets her model pack, her speaking state and where a wake is kept from her. Say "Aurora" with the wake word on; change its sensitivity in her settings.
   - Parallel: Diagnose, the doctor, the model-based engine, repair, the Sandbox, the Auto feed, Code, Forge, Recipes, traces and the debugger, Labs and Repro Lab moved into `fixer/*` and `lab/*`; the fix audit chain is `fixer/audit`'s; Tools › ICM heal is `library/heal`'s. Open each screen once; open a Lab from Labs (the tab follows).
15. **All stations built (154: 149 built, 5 merged, 0 planned, 0 without evidence).** "Built" here means code, evidence (tests, page tests, an interface's implementations, the port topology check, or the app builds) and its own rules, each with what checks it. It does not mean tested on the phone. What changed in behaviour while finishing them:
   - **Diagnose › "Show the installed versions":** it lists each tool by name and runs only version probes, so the guard lets it run as a check; library links are read with `readelf -d` instead of `ldd` (ldd can run the program); `./gradlew` steps are "advanced".
   - **Diagnose › "Show the CPU and where the program came from":** `dpkg -S -- "$p"`, so it runs as a check instead of going to review.
   - **Adapters:** a topic about llama.cpp, whisper.cpp, ggml.cpp or stable-diffusion.cpp goes to the project's adapter, not the C++ one.
   - **Repro Lab:** a Python traceback is grouped by its exception line, not by the "Traceback" header (the old code grouped every Python crash together).
   - **Ports 8080–8085:** their run script no longer starts a model by itself (that would skip the RAM check); Core starts them through the residency manager. `check alive` asks `/health`.
   - **Gap for the look phase:** Core's new page has no playbook card (Parallel's playbooks work; the old Core hub card's test was removed with it).
16. **The Career Library (30 profession families) is in the Knowledge Tree.** `tools/career_library_import.py` made 30 cards (P-01..P-30, "Evidence U: unassessed") in their tree slots, and 271 workflow steps, questions and scenarios that Chat's Knowledge Tree search finds. About 85 % of the package is one template repeated in every family; that part was not imported. Ask Chat, for example, "how is a clinical handover done" or "what is accrual accounting".
17. **Core's new look: a UEFI frame.** Core opens in EZ Mode (one screen: system, CPU, GPU, memory, storage, battery, health, wireless debugging, the playbooks) once setup is done; Advanced Mode has tabs across the top (Main, Platform, Monitor, Health, Apps, Setup, Upkeep, Network, Security, Save & Exit), the item's help and keys at the bottom. Dark (neon) at 85 % by default; Look has five styles, the scale and the moving lights. A change waits for Save & Exit. Check: switch styles, Save, reopen Core (it keeps them); Discard.
18. **The Hardware Capability Profile (`hardware/platform`).** Built at Core's start, again only when the firmware, the patch or the read level changes (pairing wireless debugging rebuilds it with the shell's read). Platform tab: 13 sections, each value marked APP, PROP, SYS, SHELL or DERIVED; a row that needs wireless debugging says so. Check: open Platform before and after pairing; "Build again".
19. **Wireless debugging in Core's page (Security).** Pairing with the six-digit code and Reconnect were not on Core's new page; they are now. Check: pair; the state turns to "running"; Platform fills the SHELL rows.
20. **Monitor:** live temperatures, CPU clocks per cluster, memory and GPU load as graphs (from tlm.phone, every 2 s while open). Core's page now pauses when it is not on screen (a game in front, the screen off).
21. **The playbook card is back** (Main and EZ Mode): it sends the check to Parallel, which runs the four drills in its Sandbox.
22. **Boot tab:** every model port in port order, how it starts (kept running, on demand with its idle minutes, or by hand), whether it answers (Core's probe), the shipped preset's model, build and context; "Read processes" reads what runs there in Termux (pid, context, RAM). Start goes through Core's wake job, which checks RAM first; Stop asks for a second tap. Check: Start a port that is down, Stop one that is up.
23. **Knowledge tab:** the Mind's records by kind and trust label, what upkeep would find, and the fix library by language and source.
24. **Theme tab (suite theme):** 30 looks (Meridian's 9, 3 scene looks, 18 open-project palettes with their licences in `third/themes`). The new Core had no way to publish the suite theme; now Save & Exit publishes the chosen look on prm.theme and every app applies it. The per-part editors are in entry 28. Check: choose Dracula, Save, open Chat: it is Dracula; choose Meridian to go back.
25. **The profile at app level** now includes the properties any app may read (getprop as Core), so the identity and Android rows fill without wireless debugging. **The Labs** read the phone from the profile.
26. **Every Platform row now says how far it is proven:** verified (Meridian measured it: a build card whose run worked, in the new section "Measured by Meridian"), observed (read from the app, a property, /sys or the shell) or inferred (derived), with the time it was read, what follows from it (✓) and what is not proven (✕), e.g. "Vulkan (declared)" until a GPU build has run. There is no made-up confidence number. Check: Platform tab, the count of verified/observed/inferred at the top; after a GPU model build has run, the GPU rows turn verified.
27. **Aurora has a master switch in Core › Aurora.** Off is off in all five apps: her service stops, her button and window are not drawn, nothing listens or speaks, and the apps cannot start her (only Core can turn her on again). Check: Off, open Chat: no Aurora button; On again: she is back, and listening starts only when asked.
28. **Theme Studio in Core › Theme:** the old Core's editors, in the UEFI frame. Start from a look, then change the nine colours (or make the palette from one colour, dark or light), the effects (lens glass, tilt, depth, shadows), the shape, the typeface, the icon set, the background (with a moving preview), one app's accent, background and icons, or copy and paste the theme as text. The contrast line flags any unreadable colour with its ratio and a Fix button. Everything waits for Save & Exit. Check: Colours › Make the palette, Save, open Chat: the new palette; Per app › Gaming accent, Save: only Gaming changes; Back to Meridian, Save: the default again.
29. **The four apps in Core's frame:** Chat, Gaming, Parallel and NullCloud keep their pages and get Core's UEFI language over them: square windows with a light running round them and corner brackets, a running light under the header, mono titles, a one-line tab bar with the open tab lit. Each has its own: Chat a console (prompt line, ruled messages), Gaming a HUD (bracketed tiles), Parallel a workbench (grid under the work), NullCloud a vault (double rule). Core › Theme › Shape › Window frame: Classic gives the earlier look back. Check: open each app; then Classic, Save, and the apps change back.
30. **Gaming reads Core first:** chip and GPU from Core's profile; memory, swap and GPU clock from Core's readings. CPU load (`cpuPct` from `/proc/stat`, `load1`) and network rates (bytes per second from the counters) come from Core once a reading publishes them. Gaming's own reader stays for RAM Plus, zram, battery current and display, and for everything when Core is not installed. Check: with Core running, Gaming › Hardware shows the same chip and GPU names as Core › Platform, and after a second reading the CPU percent and the network rates are Core's.
31. **Port 8087, LiteRT-LM:** a new chat port that runs Google's LiteRT-LM format (.litertlm) on the NPU, GPU or CPU, whichever loads the model first. Setup installs LiteRT-LM 0.20.1's Android runtime for it (17 MB, no other packages) and creates `~/.meridian/ports/8087/dispatch` and `cache` empty. The model is Qwen3-0.6B (613722264 bytes, SHA-256 `c5f39b4191926786c3e6668b62af4d6eb15248dfc7a5348252a9b406f33f2108`, Apache 2.0), the CPU/GPU file, pinned by the Git LFS oid (re-read 2026-12-12; unchanged). Core › Boot shows it, what the profile knows of the NPU, and a Download model button. The NPU still needs the vendor's dispatch libraries in that folder and a model compiled for the chip. Meridian ships neither. It is the last fallback of the writing, reading and Aurora chains and starts only from Boot. Not run on a phone.
32. **The port machinery is wired into Core and setup.** Every setup run installs the engine scripts to `~/.meridian/engine` (start-port, including `litert-server.py` and `fetch-model.sh`, stop-port, port-health, fit, and port-preset's check) and replaces them even when search tools are already installed. A shipped preset is written to `~/.meridian/ports/PORT/preset.env` only when that file is missing. Core's build places `assets/topology` (each port's `port.json`, `preset.env` and, for 8087, `model.json`, plus `jobs.json`), so Boot lists the ports. Not run on a phone.
33. **Any model on any port, from Core › Boot, every change undoable:** each port shows the model its preset on the phone names. Change model offers the files on the phone of that port's kind (.gguf for llama.cpp ports, .litertlm for LiteRT-LM), Meridian's catalog (10 models pinned by checksum: Gemma 4 E2B/E4B and Qwen3 0.6B for LiteRT-LM; Qwen3.5 0.8B/4B/9B and Gemma 4 E4B; two embedding models; a reranker), and any Hugging Face file by its link. Download and use: the file is checked, becomes the port's model and the port starts with it. Undo goes back one change at a time; Back to the shipped preset; Remove puts a file in a trash (Restore, or Empty the trash after a second tap). Check: Boot › 8087 › Change model › Gemma 4 E2B; then Undo.
34. **Search follows the embedding model:** after the embedding model changes, search never mixes the two models: it says the index is being built again (Chat uses its keyword search meanwhile), builds the new index by itself and loads it without a restart. EmbeddingGemma now gets its own question and card wording. Check: Boot › 8084 › Change model › EmbeddingGemma; Chat's search status says the index is being built, then Ready.
35. **The search index's build, shown and fixed from Core, offline:** Boot › Search index shows how far a build is (done / total cards, with a bar; Chat's search status says the same). When a build stops, the search server reads its own log on the phone and names the problem and the fix: the embedding port did not answer (Start the embedding port), it stopped part way (Go on with the build), the model changed mid-build or an unknown error (Start the build over), no space, or the knowledge pack is missing (Setup). Show log shows the log's last lines. A failed build is tried again by itself after 30 s, never while one runs. The fix is a finding of Core's repair desk (Health), so it is in the Trust Ledger, and in read-write mode Core goes on or starts the embedding port by itself; Start over only on a tap. Check: stop 8084 while a build runs; Boot › Search index names it and offers Start the embedding port; then the build goes on.
36. **Coder, its own page in Parallel:** Code on request moved off the Fixer page into Coder › Write new (the Fixer page has an Open Coder button). Coder › Work on a project is an agent for a project folder in Termux that works like a coding agent: it gathers by itself without a model (the project's MERIDIAN.md and its "Check:" command, a map of the files, the files the task points at, Core's cards, the check before any change), the main model (router job agent: 8080 first) writes a plan and then edits one tool call at a time (read, search, edit as SEARCH/REPLACE, write, run, check, ask, finish), every edit is shown as a diff and waits for Allow (or Edits automatic / All automatic), an edit that breaks the syntax is put back by itself, finish needs a passing check, a second model (judge, 8082) reviews the diff, Undo puts every change back. Check: put a MERIDIAN.md with "Check: python3 test.py" in ~/projects/x, Coder › Work on a project › Start.

