// Records the old Chat header reader's answers: node golden/golden.js <clean-meridian> | gzip > src/test/resources/golden-gguf.json.gz
// The old functions are cut out of chat.js unchanged (ggufMeta, BPW, bpwOf, paramsFromMeta) and run on random headers.
"use strict";
const fs = require("fs"), vm = require("vm");
const src = fs.readFileSync(process.argv[2] + "/apps/chat/web/chat.js", "utf8");
function cut(start, end) { const i = src.indexOf(start); if (i < 0) throw new Error(start); const j = src.indexOf(end, i); return src.slice(i, j); }
const code = cut("function ggufMeta(b64)", "/* parameters in billions") + cut("var BPW = ", "/* 3.0.00 layers that keep a KV cache");
const ctx = { atob: atob, TextDecoder: TextDecoder, Uint8Array: Uint8Array, DataView: DataView, Number: Number, String: String, Math: Math };
vm.createContext(ctx); vm.runInContext(code + "\nthis.ggufMeta = ggufMeta; this.bpwOf = bpwOf; this.paramsFromMeta = paramsFromMeta;", ctx);

/* mulberry32: the plain LCG before it tied picks together (every role case had the same threads and port) */
let seed = 20261208; function rnd(n) { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
const ARCHS = ["llama", "qwen3", "qwen3moe", "qwen35", "gemma3", "phi3", "", "x"];
const NUMKEYS = ["block_count", "embedding_length", "attention.head_count", "attention.head_count_kv", "attention.key_length", "attention.value_length", "context_length",
  "feed_forward_length", "expert_count", "expert_used_count", "expert_feed_forward_length", "full_attention_interval", "nextn_predict_layers",
  "ssm.conv_kernel", "ssm.state_size", "ssm.group_count", "ssm.inner_size", "ssm.time_step_rank"];
const LABELS = ["8B", "30B-A3B", "8x7B", "0.6B", "270M", "1.5b", "12 B", "135K", "x8B", "", "4x0.5B", "7B-instruct", "1.2T"];
const enc = new TextEncoder();
function u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; }
function u64(v) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt.asUintN(64, BigInt(v))); return b; }
function str(s) { const e = Buffer.from(enc.encode(s)); return Buffer.concat([u64(e.length), e]); }
function val(t, v) {
  switch (t) {
    case 0: case 1: case 7: { const b = Buffer.alloc(1); b.writeUInt8(v & 255); return b; }
    case 2: case 3: { const b = Buffer.alloc(2); b.writeUInt16LE(v & 65535); return b; }
    case 4: return u32(v); case 5: { const b = Buffer.alloc(4); b.writeInt32LE(v | 0); return b; }
    case 6: { const b = Buffer.alloc(4); b.writeFloatLE(v); return b; }
    case 8: return str(String(v));
    case 10: case 11: return u64(v);
    case 12: { const b = Buffer.alloc(8); b.writeDoubleLE(v); return b; }
  }
}
function header() {
  const kvs = []; const arch = ARCHS[rnd(ARCHS.length)];
  if (rnd(10)) kvs.push(["general.architecture", 8, arch]);
  if (rnd(2)) kvs.push(["general.name", 8, ["Qwen3 30B", "Llama 3.1 8B", "Ünïcødé model", ""][rnd(4)]]);
  if (rnd(2)) kvs.push(["general.size_label", rnd(8) ? 8 : 4, rnd(8) ? LABELS[rnd(LABELS.length)] : rnd(50)]);
  for (const k of NUMKEYS) if (rnd(3)) {
    const t = [4, 4, 4, 5, 10, 0, 2, 6, 12, 7, 8, 11, 1, 3][rnd(14)];
    const v = t === 8 ? ["12", "abc", "", " 7 ", "0x10", "1e3"][rnd(6)] : t === 6 || t === 12 ? [128, 0.5, 4096, 0][rnd(4)] : t === 7 ? rnd(2) : [0, 1, 4, 8, 28, 32, 48, 64, 128, 2048, 4096, 32768, 262144, 151936, -1, -300, 40000][rnd(17)];
    kvs.push([arch + "." + k, t, v]);
  }
  if (rnd(4) === 0) kvs.push([arch + ".rope.dimension_sections", 9, { et: 5, n: 4 }]);
  if (rnd(2)) kvs.push(["tokenizer.ggml.tokens", 9, { et: 8, n: rnd(6) }]);
  if (rnd(3) === 0) kvs.push(["tokenizer.ggml.scores", 9, { et: 6, n: rnd(5) }]);
  if (rnd(6) === 0) kvs.push(["odd.type", 13, 0]);
  for (let i = kvs.length - 1; i > 0; i--) { const j = rnd(i + 1); const x = kvs[i]; kvs[i] = kvs[j]; kvs[j] = x; }
  const parts = [Buffer.from("GGUF"), u32(3), u64(rnd(400)), u64(kvs.length + (rnd(10) === 0 ? 5 : 0))];
  for (const [k, t, v] of kvs) {
    parts.push(str(k), u32(t));
    if (t === 9) { parts.push(u32(v.et), u64(v.n)); for (let i = 0; i < v.n; i++) parts.push(v.et === 8 ? str("tok" + i) : Buffer.alloc(4)); }
    else if (t !== 13) parts.push(val(t, v));
  }
  let b = Buffer.concat(parts);
  const r = rnd(10);
  if (r === 0) b = b.subarray(0, rnd(b.length + 1));                       // cut anywhere, as head -c cuts a big file
  else if (r === 1) { b = Buffer.from(b); b[rnd(b.length)] ^= 1 << rnd(8); } // one bit wrong
  else if (r === 2) b = Buffer.concat([Buffer.from("GGUG"), b.subarray(4)]);
  return b;
}
const files = ["Qwen3-30B-A3B-Q4_K_M.gguf", "llama-3.1-8b-instruct.Q8_0.gguf", "model-IQ2_XXS.gguf", "gemma-bf16.gguf", "x.gguf", "phi-3-mini-q4_0.gguf", "big-F32.gguf", "", "m-Q3_K_L.gguf", "IQ1_M"];
const out = [];
for (let k = 0; k < 4000; k++) {
  let b64 = header().toString("base64");
  const r = rnd(20);
  if (r === 0) b64 = b64.replace(/=+$/, "");
  else if (r === 1) b64 = b64.slice(0, 10) + "\n *" + b64.slice(10);
  else if (r === 2) b64 = b64 + "=";
  else if (r === 3) b64 = "";
  else if (r === 4) b64 = b64.slice(0, b64.length - 1 - rnd(3));
  const meta = ctx.ggufMeta(b64);
  const m = rnd(3) ? { bytes: [0, 5e8, 18.6e9, 4.9e9, 123456789][rnd(5)], file: files[rnd(files.length)] } : null;
  out.push({ b64: b64, meta: meta, params: ctx.paramsFromMeta(meta, m), noMeta: ctx.paramsFromMeta(null, m), m: m });
}
const bpw = files.concat(["iq4_xs", "Q5_K_M", "q6_k", "fp16", "Q4_1", "q2_k", "IQ3_S", "Q5_0"]).map(function (f) { return [f, ctx.bpwOf(f)]; });
/* text as the old reader decoded it (TextDecoder, utf-8): random bytes, broken sequences and a leading BOM */
const utf8 = [];
for (let k = 0; k < 3000; k++) {
  const n = rnd(12), b = Buffer.alloc(n);
  for (let i = 0; i < n; i++) b[i] = [rnd(256), 0x80 + rnd(64), 0xc0 + rnd(64), 0x41 + rnd(26), 0xef, 0xbb, 0xbf, 0xed, 0xf4, 0x90][rnd(10)];
  const x = rnd(8) === 0 ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), b]) : b;
  utf8.push([x.toString("base64"), new TextDecoder().decode(x)]);
}
process.stdout.write(JSON.stringify({ cases: out, bpw: bpw, utf8: utf8 }));
