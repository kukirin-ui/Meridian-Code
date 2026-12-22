# Rust core: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. Every answer is the replaced Java's, bit for bit: the Java at cd789494 writes the vectors, Rust must match every one  
   Checked by: sh native/parity/gen.sh, then cargo test --locked in native/ (tests/parity.rs of learning and retrieval)
2. A bad input is an IllegalArgumentException with the Java's message; a panic or JNI failure is an IllegalStateException, never a crash  
   Checked by: gradle :kernel:rust:test (RustCoreTest); cargo test (meridian_jni api tests)
3. A learner reads and writes AuralisStore's state.json unchanged, so what a phone learned carries over  
   Checked by: cargo test (learning parity: state.json from Java, and the round trip); gradle :kernel:rust:test (RustCoreTest)
4. No Kotlin and no reference copies in native/; no Java fallback: an app that names this station carries the library  
   Checked by: tools/check/check.py; tools/build/android_deps.py (fails without the NDK and cargo-ndk, or Termux's cargo on the phone)
