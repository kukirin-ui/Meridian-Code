# native/ — Meridian's Rust core

Two engines, ported from the built Java with **identical results, bit for bit**, plus the JNI bridge. Not wired into the
Android build yet (see "Wiring" below); the Java side is a proposal in java-proposal/.

| crate | what | from (built Java) |
|---|---|---|
| javacompat | Java semantics the ports need: java.util.Random, StrictMath.log (fdlibm), Math.max/min/round, Float/Double.compare, Double.toString, String.format %.Nf, String.hashCode, UTF-16 lengths | JDK |
| learning | Learning Kernel: voice (Learning: summarise, Learner, promotion, drift, proposals, approve, rollback, reset), state (AuralisStore's state.json), bandit (Arm, Ranker, Mind.rank, Mind.updateArm) | voice/aurora Learning.java, AuralisStore.java, kernel/bandit, library/mind Mind.rank/updateArm |
| retrieval | Retrieval Engine: text (Text.tokens, simhash, Character tables), card_search (CardSearch terms/match/score, FixLibrary.search order), trust (Trust, Env, CardKnowledge.shownTrust, Mind.afterOutcome), mind (Mind.query's plan and ranking, ftsQuery, round, FixLibrary.hits score) | library/card-search, library/card, library/mind, library/fixes, kernel/text, kernel/trust |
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

    sh native/parity/gen.sh                       # runs the Java at this commit, writes parity/vectors.json and retrieval/src/unicode_tables.rs
    cd native && cargo test --release            # parity + unit tests
    cargo run --release -p meridian_jni --example bench   # with parity/java/Bench.java for the Java side

## Wiring (later, after the tools/ reorganisation)

tools/natives.json — add an entry like lang/spake2:

    "rust-core": { "station": "kernel/rust", "script": "native/build.sh", "lib": "libmeridian_jni.so" }

tools/android_deps.py — next to the lang and spake2 blocks: when PIN["rust-core"]["station"] is in the app's stations and
ANDROID_NDK is set, run sh native/build.sh <out>/rust-build arm64-v8a and copy rust-build/arm64-v8a/libmeridian_jni.so into
libdir; for core, exit like the others when ANDROID_NDK is missing, and add libmeridian_jni.so to the "need" list.

Also needed (not tools/): a station folder kernel/rust (station.json, RULES.md, CONTEXT.md, src/main/java with
java-proposal/meridian/kernel/rust/RustCore.java), voice/aurora and library/mind naming kernel/rust in "after"; the build
machine needs rustup (targets aarch64-linux-android at least) and cargo-ndk; native/parity/gen.sh plus cargo test --release
as the check that keeps Java and Rust the same until the Java is removed.

Call sites (Java fallback not needed: the library ships in every APK that names the station, and a missing library fails
at System.loadLibrary, loudly, at start):
- voice/aurora AuralisService: Learning.summarise(...) → RustCore.call("summarise", ...); the Learning.Learner field →
  RustCore.Learner opened with AuralisStore's state text; observe / finishSession / proposals / approve / rollback / reset →
  learner.call(op, ...); AuralisStore.save writes learner.call("state", "") and load passes the file text to the constructor.
  Learning.java and AuralisStore's JSON code are then removed (no second implementation).
- library/fixes FixLibrary.search: CardSearch.terms/match/score → RustCore.call("terms"/"match"/"cardScore"); better one call per
  search with all candidate rows, so the JNI and JSON cost is paid once (a per-row call would cost more than the score).
- library/mind Mind.query: plan via "queryPlan", SQL unchanged, then "rankHits" with the rows and their use means;
  Mind.rank: read the arms for the actions, then "mindRank" with a seed from Core's RND.nextLong(); Mind.updateArm: "armUpdate".

