// Records the old memory estimate's answers: node golden/golden.js <clean-meridian>
// Cut from the old code unchanged: chat.js KVB, kvLayers, recurrentBytes, fitEstimate, paramsOf, paramsFromMeta, BPW, bpwOf,
// ADV_FLAGS, advOk, estTok, msgChars, fitToContext, realCtx; speed-predict.js bytesPerToken. Stand-ins only for what a model's
// settings and draft are (meshTuneFor, draftFor): the case gives them.
"use strict";
const fs = require("fs"), vm = require("vm");
const chat = fs.readFileSync(process.argv[2] + "/apps/chat/web/chat.js", "utf8"), speed = fs.readFileSync(process.argv[2] + "/apps/chat/web/speed-predict.js", "utf8");
function fn(src, head) {   // a whole function or const block, by its braces
  const i = src.indexOf(head); if (i < 0) throw new Error(head);
  let d = 0, j = src.indexOf("{", i);
  for (; j < src.length; j++) { const c = src[j]; if (c === "{") d++; else if (c === "}" && --d === 0) break; }
  return src.slice(i, j + 1) + (src[j + 1] === ";" ? ";" : "") + "\n";
}
function line(src, head) { const i = src.indexOf(head); if (i < 0) throw new Error(head); return src.slice(i, src.indexOf("\n", i)) + "\n"; }
const code = line(chat, "const KVB = ") + fn(chat, "function kvLayers(meta)") + fn(chat, "function recurrentBytes(meta)") + fn(chat, "function fitEstimate(m, ctx, ctk)")
  + fn(chat, "function paramsOf(m)") + fn(chat, "function paramsFromMeta(meta, m)") + line(chat, "var BPW = ") + fn(chat, "function bpwOf(name)")
  + fn(chat, "const ADV_FLAGS = ") + line(chat, "const advOk = ") + fn(chat, "function estTok(chars)") + fn(chat, "function msgChars(list)")
  + fn(chat, "function fitToContext(messages, m)") + fn(chat, "function realCtx(m)") + fn(speed, "function bytesPerToken(m)")
  + "function meshTuneFor(m) { return m.__tu; }\nfunction draftFor(m, tu) { return m.__draft; }\n"
  + "this.fitEstimate = fitEstimate; this.paramsOf = paramsOf; this.advOk = advOk; this.fitToContext = fitToContext; this.bytesPerToken = bytesPerToken; this.kvLayers = kvLayers; this.recurrentBytes = recurrentBytes;";
const ctx = { Number: Number, String: String, Math: Math, JSON: JSON };
ctx.window = ctx;   // in the page, window is the global object
vm.createContext(ctx); vm.runInContext(code, ctx);

/* mulberry32: the plain LCG before it tied picks together (every role case had the same threads and port) */
let seed = 20261208; function rnd(n) { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
function pick(a) { return a[rnd(a.length)]; }
function meta() {
  if (rnd(5) === 0) return null;
  const layers = pick([0, 24, 28, 36, 40, 48, 64, 94]), nHead = pick([0, 8, 16, 32, 64]), nEmb = pick([0, 896, 2048, 3072, 4096, 5120]);
  const m = { arch: pick(["llama", "qwen3moe", "qwen35"]), layers: layers, nEmb: nEmb, nHead: nHead, nKv: pick([0, 2, 4, 8, nHead]), kDim: pick([0, 64, 128, 256, nHead ? nEmb / nHead : 0]),
    vDim: pick([0, 64, 128, 256]), trainCtx: pick([0, 32768, 262144]), sizeLabel: pick(["", "", "30B-A3B", "8B", "0.6B", "4x7B"]), ffn: pick([0, 3072, 12288]),
    experts: pick([0, 0, 1, 8, 128]), expertsUsed: pick([0, 2, 8, 128]), expFfn: pick([0, 768]), vocab: pick([0, 151936, 32000]), fname: "",
    v: pick([2, 2, 0]), fullAttn: pick([0, 0, 1, 4]), nextn: pick([0, 0, 1]), ssmConv: pick([0, 4]), ssmState: pick([0, 128]), ssmGroups: pick([0, 16]), ssmInner: pick([0, 4096]), ssmRank: pick([0, 32]) };
  return m;
}
const NAMES = ["Qwen3-30B-A3B", "Llama 3.1 8B", "gemma-3-1b", "E4B", "Phi-3 3.8B", "model", "qwen2.5-0_5b", "", "big 70B", "x 12.5b chat"];
const FILES = ["/sdcard/m/Qwen3-30B-A3B-Q4_K_M.gguf", "llama-3.1-8b.Q8_0.gguf", "gemma-3-1b-it-q4_0.gguf", "m.gguf", "", "deepseek-16B-A2.4B-IQ2_XXS.gguf"];
function model() {
  const m = { name: pick(NAMES), file: pick(FILES), bytes: pick([0, 0, 4.9e9, 18.6e9, 8.5e8, 1.2e9, 1e7]), meta: meta() };
  if (rnd(4) === 0) m.params = pick([1.5, 8, "30", 0, 1, 2.5, 5, 10, 35, "5"]);
  if (rnd(4) === 0) m.mtp = pick([0, 1]);
  if (rnd(3) === 0) m.nctx = pick([0, 4096, 16384]);
  m.__tu = { ctx: pick([2048, 4096, 8192, 32768]), n: pick(["", "512", "0", "x", 256, "2048"]), adv: rnd(5) === 0 ? null : { spec: pick(["auto", "mtp", "ngram", "draft", "off", "bogus", ""]), mmap: pick(["off", "on", "0", ""]), mlock: pick(["on", "1", "", "off"]) } };
  m.__draft = rnd(2) ? null : { bytes: pick([0, 5.3e8, 3e8]), meta: rnd(2) ? null : { layers: pick([0, 24, 28]), nKv: pick([0, 2, 8]), kDim: 64, vDim: 64, fullAttn: pick([0, 4]) } };
  if (m.overhead === undefined && rnd(2)) m.overhead = pick([0, 600, 1500, null]);
  return m;
}
const out = [];
for (let k = 0; k < 3000; k++) {
  const m = model(), speedOn = rnd(4) !== 0;
  ctx.MeridianSpeed = speedOn ? { bytesPerToken: ctx.bytesPerToken } : undefined;
  const c = pick([2048, 4096, 8192, 32768, 131072]), ctk = pick(["f16", "q8_0", "q4_0", "q5_1", ""]);
  const tu = m.__tu;
  out.push({ m: { name: m.name, file: m.file, bytes: m.bytes, meta: m.meta, params: m.params === undefined ? null : m.params, mtp: m.mtp === undefined ? null : m.mtp, draft: m.__draft },
    paramsOf: ctx.paramsOf(m), bpt: speedOn ? ctx.bytesPerToken(m) : null,
    spec: ctx.advOk(tu, "spec") ? tu.adv.spec : "auto", mmapOff: ctx.advOk(tu, "mmap"), mlockOn: ctx.advOk(tu, "mlock"),
    ctx: c, ctk: ctk, est: ctx.fitEstimate(m, c, ctk) });
}
/* fitting a conversation into the context: the oldest history goes first, then the attached material is cut */
const fits = [];
for (let k = 0; k < 1500; k++) {
  const m = { id: "m" + k, nctx: pick([0, 0, 2048, 4096, 600]), __tu: { ctx: pick([2048, 4096, 8192, 1000]), n: pick(["", "512", "0", 300, "4096"]) } };
  if (rnd(2)) m.overhead = pick([0, 600, 3000, null]);
  const msgs = [];
  if (rnd(2)) msgs.push({ role: "system", content: "s".repeat(pick([10, 2000, 9000])) });
  for (let i = 0, n = rnd(12); i < n; i++) msgs.push({ role: pick(["user", "assistant"]), content: rnd(10) === 0 ? [{ type: "text", text: "x".repeat(rnd(3000)) }] : "é".repeat(rnd(6000)) });
  const before = JSON.parse(JSON.stringify(msgs));
  const r = ctx.fitToContext(msgs, m);
  fits.push({ nctx: m.nctx, tctx: m.__tu.ctx, n: m.__tu.n, overhead: m.overhead === undefined ? "none" : m.overhead, before: before, after: msgs, r: r });
}
process.stdout.write(JSON.stringify({ cases: out, fits: fits }));
