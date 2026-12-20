# Rust core

Meridian's Rust core (native/, libmeridian_jni.so) seen from Java: the Learning Kernel (learning how you speak, the bandit of mind.rank and mind.outcome) and the Retrieval Engine (the fix library's query words and ranking, the Mind's hit ranking), the same answers as the Java they replaced, bit for bit.

- Kind: rule · state: built · after: -

## The code

RustCore.java is the whole Java side: four native methods of libmeridian_jni.so (native/meridian_jni) and RustCore.Learner,
which owns one learner and closes it. JSON goes in and out; native/meridian_jni/src/api.rs lists every op.

| Rust crate | replaces |
|---|---|
| learning (voice, state) | voice/aurora Learning.java and AuralisStore's JSON |
| learning (bandit) | library/mind Mind.rank and Mind.updateArm's arithmetic (kernel/bandit stays for the Reasoner) |
| retrieval (card_search) | library/card-search CardSearch.java and FixLibrary.search's order |
| retrieval (mind, trust, text) | library/mind Mind.query's ranking after the SQL |

SQLite still finds the candidates (FTS5 bm25()); Rust builds the MATCH text and ranks the rows. Building: native/build.sh
(cargo-ndk with the NDK in CI, Termux's cargo on the phone; arm64-v8a, 16 KB pages) from tools/build/android_deps.py; the Rust version is native/rust-toolchain.toml.
The JVM tests load the host build (native/target/release), which Gradle builds before them.
