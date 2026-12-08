// Records the old MoE fit (Chat's moe.js, the plan's reference for MoE): node golden/moe-golden.js <clean-meridian>
// Cut unchanged: moe.js from its first var to "the Master" (info, kvMB, tier, fit and their constants); chat.js paramsOf,
// paramsFromMeta, BPW, bpwOf, kvLayers. Stand-ins: meshTuneFor (the case's context and cache type), the phone probe (the case's).
"use strict";
const fs = require("fs"), vm = require("vm");
const R = process.argv[2] + "/apps/chat/web/";
const chat = fs.readFileSync(R + "chat.js", "utf8"), moe = fs.readFileSync(R + "moe.js", "utf8");
function fn(src, head) {
  const i = src.indexOf(head); if (i < 0) throw new Error(head);
  let d = 0, j = src.indexOf("{", i);
  for (; j < src.length; j++) { const c = src[j]; if (c === "{") d++; else if (c === "}" && --d === 0) break; }
  return src.slice(i, j + 1) + "\n";
}
function line(src, head) { const i = src.indexOf(head); if (i < 0) throw new Error(head); return src.slice(i, src.indexOf("\n", i)) + "\n"; }
const a = moe.indexOf("  var REAL_BUDGET_MB"), b = moe.indexOf("  /* ---------------------------------------------------------------- the Master");
if (a < 0 || b < 0) throw new Error("moe.js changed");
const code = fn(chat, "function paramsOf(m)") + fn(chat, "function paramsFromMeta(meta, m)") + line(chat, "var BPW = ") + fn(chat, "function bpwOf(name)") + fn(chat, "function kvLayers(meta)")
  + "function meshTuneFor(m) { return TU; }\nfunction saveX() {}\n" + moe.slice(a, b) + "\nthis.info = info; this.fit = fit; this.kvMB = kvMB; this.tier = tier;";
const ctx = { Number: Number, String: String, Math: Math, JSON: JSON, Date: Date };
ctx.window = ctx; vm.createContext(ctx); vm.runInContext("var X = { moe: {} }, TU;\n" + code, ctx);
let seed = 20261208; function rnd(n) { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
function pick(x) { return x[rnd(x.length)]; }
const out = [];
for (let k = 0; k < 4000; k++) {
  const meta = { experts: pick([0, 1, 8, 32, 64, 128, 256, "128"]), expertsUsed: pick([0, 1, 2, 8, 9]), layers: pick([0, 24, 28, 40, 48, 94]), nEmb: pick([0, 1024, 2048, 4096]),
    expFfn: pick([0, 512, 768, 1536]), ffn: pick([0, 2048, 6144]), nKv: pick([0, 2, 4, 8]), kDim: pick([0, 64, 128]), vDim: pick([0, 64, 128]), fullAttn: pick([0, 0, 4]),
    sizeLabel: pick(["", "30B-A3B", "15B-A2.5B", "235B-A22B", "8x7B"]), nHead: 32, vocab: 151936, ffn2: 0 };
  const m = { name: pick(["Qwen3-30B-A3B", "MiniCPM5-15B-A2.5B", "model", "big 120B"]), file: pick(["a.gguf", "Qwen3-30B-A3B-Q4_K_M.gguf", "m-Q8_0.gguf"]),
    bytes: pick([0, 9115883936, 18.6e9, 4.9e9, 6e10, 1.2e11]), meta: rnd(12) ? meta : null };
  if (rnd(5) === 0) m.params = pick([30.5, 15, "235", 0]);
  const tu = { ctx: pick([0, 2048, 8192, 32768, 131072]), ctk: pick(["f16", "q8_0", "q4_0", ""]) };
  const p = rnd(4) ? { ramMB: pick([7800, 11000, 11631, 15800]), availMB: pick([0, 1500, 3000, 5944, 9000]), diskGB: pick([20, 59, 60, 200]) } : null;
  vm.runInContext("TU = this.__tu; X.moe = {};", Object.assign(ctx, { __tu: tu }));
  out.push({ m: m, tu: tu, p: p, info: ctx.info(m), fit: ctx.fit(m, p) });
}
process.stdout.write(JSON.stringify({ cases: out }));
