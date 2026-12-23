# native/ — Meridian's Rust core

Two engines ported from the built Java with **identical results, bit for bit**, plus the JNI bridge. The Java side is the
station kernel/rust (RustCore.java); the Java these engines replaced was removed, and stays the reference at commit 601bc20.

| crate | what | from (built Java) |
|---|---|---|
| javacompat | Java semantics the ports need: java.util.Random, StrictMath.log (fdlibm), Math.max/min/round, Float/Double.compare, Double.toString, String.format %.Nf, String.hashCode, UTF-16 lengths | JDK |
| learning | Learning Kernel: voice (Learning: summarise, Learner, promotion, drift, proposals, approve, rollback, reset), state (AuralisStore's state.json), bandit (Arm, Ranker, Mind.rank, Mind.updateArm); new here: difficulty (how hard a message is, before a model sees it), answer (whether what came back is an answer at all) | voice/aurora Learning.java, AuralisStore.java, kernel/bandit, library/mind Mind.rank/updateArm |
| retrieval | Retrieval Engine: text (Text.tokens, simhash, Character tables), card_search (CardSearch terms/match/score, FixLibrary.search order), trust (Trust, Env, CardKnowledge.shownTrust, Mind.afterOutcome), mind (Mind.query's plan and ranking, ftsQuery, round, FixLibrary.hits score) | library/card-search, library/card, library/mind, library/fixes, kernel/text, kernel/trust |
| wire | the open line to Termux and the runner of programs, one small program (`libmeridian_wire.so`, only in Core's APK; Termux runs it from Core's library folder): frame (the line's language), main (many commands on one connection, their outputs, ends, costs, stops, pauses and limits), prove (many versions of a program tried at once under limits, the first that passes ends the rest) | nothing: new. Core's end is core/work TermuxWire.java |
| tune | the one optimizer: how a model runs fastest on this phone. set (a model's settings, in and out, and as llama-bench options), bench (what llama-bench said, and the one score: seconds for a typical turn), phone (core groups, the chip's published setup, the owner's table), plan (which run comes next, and what wins) | engine/bench-runner autotune.js, the speed test's and the sweep's own parsers, engine/proven-settings Tune.java, hardware/cpu-clusters SocPresets.java. Asked as engine.tune; its tests are phones whose true speeds are known |
| quick | what a program for one question needs: the phone's fast cores (cpufreq), and its question as one argument (base64) instead of a pipe through the shell's helpers | the base64 of edit and wire |
| scan | the project reader (`libmeridian_scan.so`, beside the wire in Core's APK; Termux runs it): lexer and parse (12 languages: definitions, imports, uses, and who can see a name from another file), cache (one binary index per project, only changed files are read again), graph (who leans on whom, by each language's own way of reaching a name), ops (index, map, find, search, uses, impact, edges), around (whole functions at a line, their callers and what they use) | nothing: new. Asked through build.look (agent/look) |
| edit | puts a model's edits into files (`libmeridian_edit.so`, beside the wire in Core's APK; Termux runs it): matcher (six steps from exact to nearest, one place or none), merge (only what the edit changes goes in, never the model's slips), patch (unified diffs), check (brackets, strings, comments), undo; all edits or none. Its own README has the numbers | nothing: new. The Coder uses it (coder.py by_editor) |
| meridian_jni | cdylib libmeridian_jni.so for meridian.kernel.rust.RustCore: JSON in/out, catch_unwind on every entry, typed errors | — |

Only pure logic moved. SQLite FTS5 still finds the candidates (bm25()); Rust builds the MATCH text and ranks what SQLite returns.

## Algorithm map

- **Learning.summarise** (frames of one turn → TurnSummary): voiced = pitch present and conf > 0.5; pitch in semitones from
  100 Hz, p10/p90 quantiles; level = median dB of frames above 2×floor; SNR = level − dB(floor); clipped share; syllable
  rate = loudness peaks ≥100 ms apart over turn seconds (when > 0.4 s voiced); gate reasons TOO_SHORT, LOW_SNR, CLIPPED,
  LOW_VOICED_RATIO, PITCH_UNSTABLE, ECHO_CONTAMINATED, ROUTE_CHANGED → REJECT / HOLD / ACCEPT. All float (f32).
- **Learner**: accepted turns → finishSession (≥ minTurns): per-feature median, MAD, confidence (n/12 × 1/(1+MAD/scale));
  pauses as p85; sessions kept (keepSessions); drift (|session − identity| > 3×max(MAD, scale/2)); promotion over the last
  8 sessions when ≥ minSessions, ≥ minVoicedMin voiced minutes, and agreement (share within 2 spreads of the median) ≥
  minAgreement; history of 30 revisions; ledger of 500 events with fixed English details (%.1f half-up as Java formats).
  Proposals: endSilenceMs = clamp(p85+250, 450, 1400) rounded down to 10; riseDb = clamp(SNR/2, 6, 18), at confidence ≥ 0.5.
- **State** (Core files auralis/state.json): {profile:{revision, identity:{FEATURE:{median,mad,n,conf}}, applied:{k:int},
  sessions:[{at,turns,voicedMin,features}]}, history:[profile…], ledger:[{at,type,detail,revision}] (last 500)}. Read like
  org.json opt* (missing → 0 / NaN, unknown features skipped); pending turns are not kept (as in Java).
- **Bandit**: Beta(α,β) per action|ctx, update α=λα+r, β=λβ+(1−r), floor 1e-3; mean ranks (stable); Thompson sampling with
  Marsaglia–Tsang gamma over java.util.Random (nextGaussian uses StrictMath.log). Mind.rank: arms learner:action|ctx, prior
  Beta(1,1) or given, λ=0.98, highest sample first; Mind.updateArm for mind.outcome.
- **CardSearch**: terms = distinct lower-case letter/digit runs of ≥2 UTF-16 units, ≤12, query clipped to 500 units;
  match = "t1* OR t2*"; score = 10·hits/n + Σbest/n + 0.1·ln(1+count), best = 3 sig / 2 error text / 1.5 file / 1 code (prefix
  match); FixLibrary order: score, count, at (descending).
- **Mind.query**: ftsQuery = distinct tokens longer than 1, quoted, OR, ≤24; SQL LIMIT limit×4; then kinds filter, one hit
  per id|text hash, quarantined only when asked, trust scoped by environment (Env), score = round(bm25 × (1+0.15·trust) ×
  (0.5+use)), best first, ≤ limit. FixLibrary.hits adds × (1+0.05·ln(1+count)).

Unicode: Character.isLetterOrDigit/toLowerCase come from tables generated from JDK 17 (Unicode 13,
parity/java/UnicodeGen.java). On a phone, ART's Character follows the ICU of that Android release; letters added in later
Unicode versions may tokenize differently there than here (rare scripts only).

The one deliberate difference: clipping text to 1,200 / 500 UTF-16 units through the middle of a surrogate pair leaves the
whole pair out; Java keeps a lone high surrogate, which no UTF-8 text (Rust, JSON, JNI's hand-over) can carry. Seen 5 times
in the vectors; the generator leaves those lone halves out too.

## Tests

    sh native/parity/gen.sh          # builds the replaced Java from 601bc20, writes parity/vectors.json and retrieval/src/unicode_tables.rs
    cd native && MERIDIAN_PARITY=1 cargo test --release --locked   # without vectors.json (CI) the parity cases are skipped
    cargo fmt --all --check && cargo clippy --locked --all-targets -- -D warnings
    cargo deny --locked --config deny.toml check licenses advisories   # cargo-deny 0.22.3, rules in deny.toml
    sh native/parity/gen.sh bench    # the Java timings (parity/java/Bench.java); the Rust ones:
    cargo run --release -p meridian_jni --example bench

The JVM tests of every station that reaches kernel/rust load the host build (native/target/release); the root build.gradle
builds it first (task rustHost). The Rust version is native/rust-toolchain.toml (1.100.1).

## Wiring

- Build: tools/build/natives.json "rust-core" and tools/build/android_deps.py run native/build.sh (arm64-v8a, 16 KB pages)
  for every app whose stations include kernel/rust; no Java fallback. CI uses cargo-ndk and the NDK (the app workflows set
  up Rust with tools/build/rust-toolchain.sh); on the phone (MERIDIAN_TOOLCHAIN=termux) Termux's own cargo builds it.
- voice/aurora: AuralisService holds a RustCore.Learner opened from auralis/state.json (AuralisStore is file IO only) and
  closed on its analysis lane when it ends; turns go through "summarise" (TurnJson) and "observe"; Auralis's profile,
  proposals, approve, rollback, reset and ledger are learner ops.
- library/fixes FixLibrary.search: "cardQuery" (words and MATCH text) before the SQL, one "cardRank" with every candidate.
- library/mind Mind.query: "queryPlan", the SQL unchanged, "rankHits" with each record's use mean; Mind.rank reads the
  asked arms and calls "mindRank" with 48 bits of Core's Random; Mind.updateArm: "armUpdate".
- native/meridian_jni/src/api.rs lists every op and its JSON.
