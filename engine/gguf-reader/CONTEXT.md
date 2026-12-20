# GGUF reader

Reads a model file's header: architecture, layers, experts, context length, vocabulary, size.

- Kind: converter · state: built · after: kernel/json, kernel/jscompat · web after: front/chat-kit, kernel/text, phone/termux-jobs

src/main/java/meridian/engine/gguf/:
- Gguf.java: read(first bytes) or readBase64(the Termux answer) -> Meta (arch, layers, heads, KV heads, key/value
  sizes, context, experts, vocabulary, the hybrid and MTP fields); bpwOf(file name); params(meta, bytes, file).
  paramsOf(given, meta, bytes, name, file): a model's size in billions, the old Chat paramsOf.
  The phone reads the first HEAD_BYTES (48 KB) of the file: the numbers come before the tokenizer.
- Js.java (public): how the old JavaScript turned values into numbers and text (Number(), String(), Math.round,
  JSON.stringify); other stations carried over from JavaScript use it too.
- Utf8.java, Base64Forgiving.java: TextDecoder and atob, so the answers stay the same.

Counts stay doubles, as they were: the KV and memory sums built on them (engine/fit) give the same results.

golden/: golden.js cuts ggufMeta, BPW, bpwOf and paramsFromMeta out of chat.js unchanged and runs them in node.
