# Duplicate responsibilities — decisions (MASTER.md, workstream C and H)

Each entry was compared at source level. The register records:
- the candidates;
- how they differ in behaviour;
- the canonical owner;
- what was done, and what the next step is when nothing was done yet.

"Resolved" means one implementation decides and a test pins the caller to it.

## C1. Model fallback — decided, not yet migrated

- **Candidates:**
  - `engine/router` `Router.resolve` (chain jobs: the first server of the job's order that is up and not cooling down; `Breaker` cools a failed port for 60 s), run by `core/work` `WorkService` `http` with a `job`.
  - `agent/turn` `coreAnswerNow`: Chat sends a direct `url` for 8080. When the answer matches `SEAT1_DOWN` (connection refused …), it retries once on the helper seat with that seat's model.
- **How they differ:**
  - The router also handles busy and loading servers, holds another app's job on Chat's seat, wakes a server and records the route.
  - Chat's retry only reacts to a dead connection.
  - Chat computes the request body for seat 1's model before it knows where the request goes: adapters (`lora`), sampling and thinking are per model.
- **Canonical owner:** `engine/router` (fallback is a routing decision; Core is the final authority over servers).
- **Why it is not migrated yet:** sending `{job:"chat"}` instead of a `url` would let Core route a body built for seat 1's model to 8081, whose adapters are numbered differently.
- **Next step:**
  1. Add a read-only `route` kind to `WorkService`, which answers `Router.resolve` without holding.
  2. Chat asks where the request goes, builds the body for that port's model, and sends it there.
  3. On a dead connection it asks `route` again: the `Breaker` now cools 8080, so the router answers 8081.
  4. `coreAnswerNow`'s own `SEAT1_DOWN` decision is then deleted.
- **Test:** a JVM test of `route`, and a phone test of seat 1 stopped mid-answer.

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

## C4. Configuration presets — decided, not yet migrated

- **Candidates:**
  - `engine/proven-settings/web/soc-presets.js`: per-SoC starting points with sources.
  - `engine/proven-settings/conf/baselines.json`: per-model starting points, read by Java `Tune`.
  - `engine/build-manager/web/tweaks-pro.js` `BUILTIN`: named one-tap run sets.
  - `ports/<PORT>/conf/preset.env`: what a port runs now.
- **How they differ:** each answers a different question (the device, the model, a named bundle, the port's current run). But the S26 numbers appear three times:
  - `soc-presets.js`'s `exynos2600`;
  - the `BUILTIN` "Alen S26 (measured)" set;
  - a `baselines.json` row that says it is "the measurement in Chat's SoC presets".
- **Canonical owner:** `engine/proven-settings`, for measured device facts.
- **Next step:**
  1. Move `soc-presets.js`'s list into `engine/proven-settings/conf/soc-presets.json`, read by both the page and `Tune`.
  2. `BUILTIN` names refer to an entry by id instead of repeating numbers.
  3. The `baselines.json` S26 row refers to the same id.
- **Test:** a schema test, plus a test that no device value appears in two files.

## C5. Benchmarking — two methods kept, one result schema still to come

- **Candidates:**
  - `engine/bench-runner/web/model-lab.js` `speed`: llama-server `/completion`, 192 tokens, the server's own timings.
  - `autotune.js`: llama-bench `-p 512 -n 64 -o jsonl`, a grid of placements.
  - Java `Bench`: `bench.sh` → `Measured` → a `BuildCard` in the Mind.
  - `front/chat/web/port-windows.js` `speed` **only displays** stored results; it is not a third benchmark.
- **How they differ:** server timings measure the whole serving path; llama-bench measures the kernels at fixed sizes. Both are legitimate, and their numbers are not comparable.
- **Decision:** both methods stay.
- **Next step:**
  1. Both write one result shape (the `BuildCard` fields plus a `method: "server" | "llama-bench"` field) through Core.
  2. The page's own result store (`L.results`) reads from there.

## C6. Starting a model server — one script, one owner; one transport left

- **Candidates:** `meshLoadNow` (8080), `roleStart` (role seats) and `extraStart` (other ports) all call one function, `MeridianEngine.start(port, preset)` in `engine/start-port/web/engine-start.js`. It writes the preset and asks Core to `wake` the port (`WorkService` → `Wake` → `start.sh`).
- **How they differ:** the three are callers for different roles, not three start paths. They are already one.
- **Left:** when Core's work bridge is not available, `engine-start.js` runs the same `start.sh` itself, through `startDetached`. That second transport skips Core's fit check, leases and arbitration.
- **Decision:** Core owns starting.
- **Next step:**
  1. Without Core, `start` answers "Meridian Core starts the model servers".
  2. `startDetached` and its progress bookkeeping are then deleted from `chat-engine-start-port.js`.
- **Why it is not applied yet:** Chat without Core then cannot start a model, which needs to be seen on the phone first.

## Found by this work

- **Read-only guard — resolved.**
  - `front/parallel/web/meridian-diag.js` kept its own copy of the read-only allowlist. It was the older one, with the holes `fixer/checks` `ReadOnlyGuard` had already closed, and it is the guard that decided which diagnostics Parallel runs as checks.
  - It now asks Core (`fixer.readonly` through `MeridianData.call`), and fails closed when Core does not answer.
  - Third round of the guard (`ReadOnlyGuard.expand`):
    - A command substitution inside double quotes was not looked at, so `echo "$(rm -rf ~/x)"` counted as read-only. It is now judged as a script of its own; a backtick and a process substitution are refused.
    - A value the shell fills in (`f=-delete; find . $f`) is taken by a program with writing options only after `--`.
    - Arithmetic may only use variables the script sets to numbers.
  - `ReadOnlyGuardTest.theDoctorsOwnReadStepsRunAsChecks` runs every read step the doctor can offer (`doctor-read-steps.txt`, generated). All of them run as checks except 8 that run a program, each listed with why.
  - The doctor now keeps "Core says it changes something" and "Core did not answer" apart. The second is asked again before the step runs and when the report is shown (`MeridianDiag.recheck`; `tools/test_pages.js`).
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

## Kernel primitives copied above Kernel (workstream E) — recorded, not migrated

A search for BM25, JSON parsing and Beta/Thompson sampling outside `kernel/` found:

- **Not copies (no change needed):**
  - `library/fixes`, `library/mind`, `library/episodes` and `library/learned` rank with SQLite FTS5's own `bm25()` inside their queries.
  - `bus/ports` `PortRules.parse` calls `kernel/json` `Json.parse`.
- **`library/search` `Search`:** writes BM25 out by hand (k1 1.2, b 0.75, per field) instead of calling `kernel/text` `Text.bm25`. It is the same formula, applied per word group and field.
  - `SameAsOldEngineTest` pins its output to the old engine: 1,347 questions, the same cards in the same order, scores to 1e-9.
  - **Next step:** call `Text.bm25` per field and keep the test green. Not done now: the parity test runs 84 s, and a rounding change would show in it.
- **`library/mind/web/meridian-mind.js`:** keeps an in-process BM25 over the mirror, on purpose (no IPC per keystroke). That is a second retrieval ranking next to Core's FTS5.
  - **Decision needed from the owner:** keep it as a display-speed cache whose results are always confirmed by `mind.query` before a model sees them, or drop it.
- **`agent/turn/web/cognitive.js` and `front/nullcloud/web/nullcloud-studio.js`:** sample Beta arms in the page (NullCloud with its own Marsaglia–Tsang). `kernel/bandit` is the Java owner.
  - **Next step:** the page asks Core for the arm to pull (`engine.*` or `mind.*`), and Core samples with `kernel/bandit`. The pages then keep only the display.
