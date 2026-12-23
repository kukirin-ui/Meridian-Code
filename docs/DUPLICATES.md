# Duplicate responsibilities — decisions (MASTER.md, workstream C and H)

Each entry was compared at source level. The register records:
- the candidates;
- how they differ in behaviour;
- the canonical owner;
- what was done, and what the next step is when nothing was done yet.

"Resolved" means one implementation decides and a test pins the caller to it.

## C1. Model fallback — resolved

- **Candidates:**
  - `engine/router` `Router.resolve` (chain jobs: the first server of the job's order that is up and not cooling down; `Breaker` cools a failed port for 60 s), run by `core/work` `WorkService`.
  - `agent/turn` `coreAnswerNow`: Chat sent a direct `url` for 8080 and, when the answer matched `SEAT1_DOWN` (connection refused …), retried once on the helper seat.
- **Canonical owner:** `engine/router` (fallback is a routing decision; Core is the final authority over servers).
- **What was done:**
  1. `WorkService` has a read-only `route` kind: it answers `Router.resolve(job)` (the port, and a route record) without holding a server.
  2. Before each answer Chat asks `route` for `{job:"chat"}` and builds the body for that port's model (adapters, sampling and thinking are per model), so a body made for 8080's model never goes to 8081.
  3. After a failed answer (not stopped by the user) Chat asks `route` again; the `Breaker` now cools 8080 and Core answers 8081.
  4. `SEAT1_DOWN` and Chat's own retry are deleted.
- **Test:** `engine/router` `RouterTest.aRouteAfterADeadSeat1IsSeat2`. On the phone: stop 8080 in the middle of an answer.
- **Cost:** one call to Core before each Chat turn (a few milliseconds through the work bridge; 8 s timeout, then 0 = no route).

## C2. Model routing — intentionally separate, boundary written down

- **Candidates:** `engine/router` `Router` picks a **port** for a job, for every app. `engine/router/web/chat-engine-router.js` `meshRoute` picks **which of Chat's own models** answers a Chat turn: by difficulty level, the loaded model first, the MoE master when active.
- **How they differ:** these are different questions. `meshRoute` chooses the model for Chat's own seat, which only Chat owns. `Router` chooses among servers for jobs.
- **Decision:** both stay. `meshRoute` must not choose a port for another app's job, and `Router` does not choose Chat's model.
- **Overlap:** they meet only in fallback (C1).

## C3. Memory and fit estimate — resolved

- **Candidates:** `engine/fit` `Memory.estimate` (Java; reached through `fitEstimate` → `engine.memory`), and `engine/model-catalog/web/moe.js` `fit`.
- **How they differed:** `moe.js` had its own resident-RAM formula, `restGB` (the file minus the experts' share by the metadata) + KV + 400 MB. Java's `stream` is the shared weights + a working set of experts (4× the active ones) + KV + recurrent + work buffers. The two could disagree on whether a model fits.
- **What was done:**
  - `moe.js` now takes the resident figure from `fitEstimate`: `stream` for a mapped MoE model, `need` otherwise.
  - With no estimate it says the fit is not known, instead of guessing.
  - The tier and the 6 GB budget stay in `moe.js`: they are the MoE master's policy, not an estimate.
- **Test:** `engine/fit` `MoeFitContractTest`: resident part only, whole model without streaming, no estimate means not known.

## C4. Configuration presets — resolved

- **Candidates:** the per-SoC list in the page (`soc-presets.js`), the per-model table `engine/proven-settings/conf/baselines.json` (read by Java `Tune`), Tweaks' one-tap sets `BUILTIN` (`engine/build-manager/web/tweaks-pro.js`), and `ports/<PORT>/conf/preset.env` (what a port runs now). The S26 numbers were in three of them.
- **Canonical owner:** `hardware/cpu-clusters` for device facts (moved there from `engine/proven-settings`: a fact about the phone's SoC belongs with the phone's readings, and the engine's page code may use it without reaching upwards).
- **What was done:**
  1. One file: `hardware/cpu-clusters/conf/soc-presets.json` (every value `[value, how]`, `how` = a listed source or a stated rule). The page's `soc-presets.js` is generated from it (`tools/gen/gensoc.py`; `check.py` fails when it is stale). Java reads it with `SocPresets`.
  2. Tweaks' `BUILTIN` names the S26 set by id (`{ soc: "exynos2600", builtin: true }`), filled at load from the SoC list.
  3. The `baselines.json` small-model row is a generic starting point; it no longer repeats the phone's measurement.
- **Test:** `hardware/cpu-clusters` `SocPresetsTest` (every value has a source; the phone is matched by SoC or GPU; a device fact is in one file only).

## C5. Benchmarking — resolved

- **Candidates:** Model Lab's speed test (llama-server `/completion`, the server's own timings), Auto-tweak (`llama-bench -p 512 -n 64`), Java `Bench` (`bench.sh` → `BuildCard`). `port-windows.js` `speed` only displays.
- **Decision:** both methods stay (the serving path and the kernels are different measurements; their numbers are not compared).
- **What was done:**
  1. `BuildCard` has `method` (`server` or `llama-bench`). The id carries the method only when it is not `server` (old ids stay). A server card needs the real RAM; a llama-bench card may have none. `Proven` and `Tune` rank only server cards.
  2. The page writes the same card: `engine/bench-runner/web/bench-card.js` (same id, body and Data line as Java). Every benchmark run writes a server card; Auto-tweak writes a llama-bench card for each setup it confirms.
  3. Model Lab's streamed speed test writes a server card too: the configuration is the port's preset, the RAM is the running server's RssAnon read right after the run (`engine/port-health`'s `health.sh`, as `bench.sh` reads it). Without a RAM reading the card records that the run did not count.
  4. Core's Mind has a read-only `mind.cards` route (`Mind.family`: a card family by the start of its ids, newest first); `MeridianBenchCard.read(port, {model, method, ok})` reads the cards back, and Model Lab shows Core's newest server card for the model when the page has no result of its own.
- **Test:** `library/mind` `BuildCardTest`, `MindTest.aPageReadsACardFamilyNewestFirstAndOnlyByItsStart`; `tools/check/test_pages.js` "Bench card" (the page's id, body and Data line are Java's; the cards read back filtered).
- **2026-12-23, one optimizer:** Auto-tweak, the speed test, the thread sweep, the search model's test, Core's unused `Tune` ring
  and Turbo each chose and judged settings their own way. All of it is `native/tune` now (`engine.tune`): one plan, one
  reader of llama-bench, one score. The largest context that fits is `engine/fit` `Room` for the page and for Turbo, and
  Parallel's Model fit page asks the one Fit too.

## C6. Starting a model server — resolved; standalone Chat starts its own (2026-12-13)

- **Candidates:** `meshLoadNow` (8080), `roleStart` (role seats) and `extraStart` (other ports) all call `MeridianEngine.start(port, preset)` (`engine/start-port/web/engine-start.js`).
- **Canonical owner:** Core, connected: it writes the preset and wakes the port (its Fit, leases and arbitration first).
- **Standalone (the suite's rule, bus/organism atlas principle):** without Core, Chat starts its own model on 8080 itself, through its own Termux link, with the same `start.sh` and preset (one engine, two callers); every other port answers `NOCORE` with "Port N needs Meridian Core", and Chat says that no memory check ran. `startDetached` and its bookkeeping stay deleted.
- **Test:** `tools/check/test_pages.js` "Start: without Meridian Core Chat starts its own 8080 itself …".

## Found by this work

- **Read-only guard — resolved.**
  - `front/parallel/web/meridian-diag.js` kept its own copy of the read-only allowlist. It was the older one, with the holes `fixer/checks` `ReadOnlyGuard` had already closed, and it is the guard that decided which diagnostics Parallel runs as checks.
  - It now asks Core (`fixer.readonly` through `MeridianData.call`), and fails closed when Core does not answer.
  - Third round of the guard (`ReadOnlyGuard.expand`):
    - A command substitution inside double quotes was not looked at, so `echo "$(rm -rf ~/x)"` counted as read-only. It is now judged as a script of its own; a backtick and a process substitution are refused.
    - A value the shell fills in (`f=-delete; find . $f`) is taken by a program with writing options only after `--`.
    - Arithmetic may only use variables the script sets to numbers.
  - `ReadOnlyGuardTest.theDoctorsOwnReadStepsRunAsChecks` runs every read step the doctor can offer (`doctor-read-steps.txt`, generated). All of them run as checks except 8 that run a program, each listed with why.
  - The doctor now keeps "Core says it changes something" and "Core did not answer" apart. The second is asked again before the step runs and when the report is shown (`MeridianDiag.recheck`; `tools/check/test_pages.js`).
  - Two behaviours moved into the one guard: the fixed Python location probe, which is allowed; and `./gradlew`, which is refused because it runs the project's code.
  - `ReadOnlyGuardTest` checks that the page keeps no allowlist of its own.
- **Read-only guard holes — fixed.** These forms were allowed though each writes, changes the phone or runs another program:
  - `2> file` and `&> file`;
  - process substitution;
  - any command inside `if`/`for`/`while`/`{ }` (those lines were skipped whole);
  - `X=1 cmd`, and `PATH=`/`LD_PRELOAD=`;
  - `sort -o`, `uniq in out`, `git --output`/`--ext-diff`/`branch -D`/`remote add`, `logcat -f`;
  - `ip … set`, `mount -o`, `date -s`, `dmesg -c`;
  - awk pipes/getline/`print >`/`-f`, sed `e`/`w`, `vulkaninfo --json`.
  - Sources: GTFOBins' file-write and command entries, and the OpenClaw safe-bins advisory (GHSA-4685-c5cp-vp95).
- **Error fingerprint — fixed.** `dir/file.c:12:5:` left its directory behind as a path, so the same missing header in two folders made two fingerprints. The whole position now normalises.
- **Hidden page coupling.** See `docs/OWNERSHIP.md` and `docs/JS_COUPLING.md`. No page global is defined in two stations.

## Kernel primitives copied above Kernel (workstream E) — resolved (2026-12-13)

- **Not copies (no change needed):** `library/fixes`, `library/mind`, `library/episodes` and `library/learned` rank with
  SQLite FTS5's own `bm25()` inside their queries; `bus/ports` `PortRules.parse` calls `kernel/json` `Json.parse`.
- **BM25 — one formula.** `kernel/text` `Text.bm25Term` (and `Text.bm25Idf`) is the one BM25 of the system:
  `Text.bm25` uses it, and `library/search` `Search` calls it per field and word group instead of writing it out.
  `SameAsOldEngineTest` still passes: 1,347 questions, the same cards in the same order, scores to 1e-9.
- **The Mind page's own BM25 — gone.** `library/mind/web/meridian-mind.js` keeps no index: `MeridianMind.search` asks
  Core's one search (`mind.query`) and shows the mirror's own cards; the page adds only the share of the message's words
  a card holds. The mirror stays for showing knowledge, not for searching it.
- **Beta/Thompson sampling in the pages — gone.** Core samples with `kernel/bandit` (`mind.rank`, `Mind.rank`) over the
  arms `mind.outcome` teaches. `agent/turn/web/cognitive.js` (the knowledge answer) and
  `front/nullcloud/web/nullcloud-studio.js` (search providers, extraction rules) keep no arms and sample nothing; NullCloud
  shows the arms from the mirror. Tests: `MindRankTest`, `library/mind/test/oneenginetest.js`.

## C7. Reading the hardware — resolved for the pages; Gaming's own reader kept as fallback

`hardware/platform` is the one builder of what the phone is and can do (the profile, prm.platform); `hardware/system` reads
what changes (tlm.phone). Before, the device's names and the CPU's features rode on every tlm.phone reading.

- **Resolved:** `PhoneTlm` no longer reads the names and features; `MeridianTelemetry.props()`/`features()` are gone; Chat's
  phone page and Auto-tweak read `MeridianPlatform`. The Labs read the phone's properties and kernel release from the
  profile too (it now keeps the Treble, API-level, debuggable and hypervisor properties); their own getprop is gone,
  except the live service states (init.svc.*). Core's page reads only the profile and the readings (tested: it holds
  no getprop, /proc, /sys, vulkaninfo or dumpsys).
- **Not duplicates:** the Vulkan probes in Termux (`engine/build-manager` Tweaks Pro, `engine/port-preset` Ports,
  `engine/bench-runner` Auto-tweak) ask the Vulkan llama.cpp sees in Termux, which can load another driver (vk_icd); the
  profile records the driver's answers to Android. Diagnose's `vulkaninfo` steps check the tool itself.
- **Resolved for Gaming's page:** Gaming reads Core first. The chip and GPU come from the profile (`MeridianPlatform.caps()`),
  memory, swap and the GPU clock from `MeridianTelemetry` while it is fresh, and CPU load (`cpuPct`, `load1`) and network
  rates (`rx`, `tx`) when that reading published them (front/gaming `coreFacts`/`coreLive`, test corefirsttest.js).
  `cpuPct` and the rates are computed in `core-telemetry.js` from two `tlm.phone` readings (`stat` jiffies and `net` counters).
  The `cpu` field stays a temperature. Each value says where it came from (`from`: core, core-profile, gaming).
- **Resolved (2026-12-13): one phone reader.** Gaming's own reader moved into `hardware/system` as `PhoneRead`: what any
  app may read without ADB or root (RAM Plus, zram, battery current and charge, the display, memory, load, network). Core's
  `PhoneReader` takes it in Core for every app and publishes it on `tlm.phone` (`probe`, `status`) next to what its
  elevated helper reads (`PhoneTlm`); without the helper that part still goes out. Connected, Gaming reads nothing itself
  (front/gaming `coreReading`, test corefirsttest.js); standalone it takes the same `PhoneRead` in its own process. One
  code, two places it may run: the suite's rule (bus/organism/conf/atlas.json, principle).

