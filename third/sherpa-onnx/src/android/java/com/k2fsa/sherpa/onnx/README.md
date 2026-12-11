# sherpa-onnx API (vendored, in Java)

From https://github.com/k2-fsa/sherpa-onnx, tag **v2.0.3** (commit 38016c6e), `sherpa-onnx/kotlin-api/`, translated to Java:
the same classes, field names, field types and native methods, because the native library reads the configuration fields
by name and calls the result classes' constructors (JNI). The data classes were converted mechanically; OnlineRecognizer,
OnlineStream, KeywordSpotter, Vad and OfflineTts by hand (OfflineTts without the callback and GenerationConfig calls Core
does not use). Apache License 2.0 (LICENSE here). Copyright (c) Xiaomi Corporation and the sherpa-onnx authors.

These files must match the native library exactly. Core's build puts that library into Core (`libsherpa-onnx-jni.so`,
`libonnxruntime.so`, arm64-v8a) from the same release, pinned by SHA-256. Changing the version means changing both together.

Used by Core's Auralis (com.meridian.core.auralis): OnlineRecognizer + Vad (ears), OfflineTts (voice), KeywordSpotter (wake).
