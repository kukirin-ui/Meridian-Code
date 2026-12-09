// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/k2fsa/sherpa/onnx/README.md, whole file (lines 1-11)
# sherpa-onnx Kotlin API (vendored)

From https://github.com/k2-fsa/sherpa-onnx, tag **v2.0.3** (commit 38016c6e), `sherpa-onnx/kotlin-api/`, unchanged.
Apache License 2.0 (LICENSE here). Copyright (c) Xiaomi Corporation and the sherpa-onnx authors.

These files must match the native library exactly (the JNI names and fields). CI puts that library into Core
(`libsherpa-onnx-jni.so`, `libonnxruntime.so`, arm64-v8a) from the same release, pinned by SHA-256
(`.github/workflows/build.yml`, step "sherpa-onnx native"). Changing the version means changing both together.

Used by Core's Auralis (com.meridian.core.auralis): OnlineRecognizer + Vad (step B), Tts (step C), KeywordSpotter (step D).
