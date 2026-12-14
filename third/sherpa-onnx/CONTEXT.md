# sherpa-onnx

The sherpa-onnx Java bindings (k2-fsa, Apache-2.0, `src/android/java/com/k2fsa/sherpa/onnx/`, with its LICENSE and README),
vendored unchanged: keyword spotting (voice/wake), streaming recognition (Aurora's ears) and offline speech (her voice).
Moved here from voice/aurora so the wake word and Aurora can both use them without needing each other.

The native libraries (libsherpa-onnx-jni.so, libonnxruntime.so) are not committed: the app build fetches them, pinned by
URL and sha256, from `tools/build/natives.json` (its `station` is this one).

- Kind: converter · state: built · after: -
