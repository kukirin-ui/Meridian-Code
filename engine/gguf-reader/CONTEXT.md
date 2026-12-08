# GGUF reader

Reads a model file's header: architecture, layers, experts, context length, vocabulary, size.

- Kind: converter · state: built · after: kernel/json (only to read its golden in the tests)

src/main/java/meridian/engine/gguf/:
- Gguf.java: read(first bytes) or readBase64(the Termux answer) -> Meta (arch, layers, heads, KV heads, key/value
  sizes, context, experts, vocabulary, the hybrid and MTP fields); bpwOf(file name); params(meta, bytes, file).
  The phone reads the first HEAD_BYTES (48 KB) of the file: the numbers come before the tokenizer.
- Js.java, Utf8.java, Base64Forgiving.java: how the old JavaScript turned header values into numbers and text (Number(),
  String(), Math.round, TextDecoder, atob), so the answers stay the same.

Counts stay doubles, as they were: the KV and memory sums built on them (memory-estimator) give the same results.

golden/: golden.js cuts ggufMeta, BPW, bpwOf and paramsFromMeta out of chat.js unchanged and runs them in node.
