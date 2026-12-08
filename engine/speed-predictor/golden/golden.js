// Records the old speed predictor's answers: node golden/golden.js <clean-meridian>
// speed-predict.js runs whole and unchanged; from chat.js, unchanged: meshNgl, meshTuneFor, meshTune, tuneMigrate, maskCores, smeMode, ADV_*,
// paramsOf, paramsFromMeta, BPW, bpwOf, meshPath, meshModels, isEmbeddingModel. Stand-ins: the fit tests kept (fitStore) and the GPU's name.
"use strict";
const fs = require("fs"), vm = require("vm");
const R = process.argv[2] + "/apps/chat/web/";
const chat = fs.readFileSync(R + "chat.js", "utf8"), speed = fs.readFileSync(R + "speed-predict.js", "utf8");
function fn(src, head) {
  const i = src.indexOf(head); if (i < 0) throw new Error(head);
  let d = 0, j = src.indexOf("{", i);
  for (; j < src.length; j++) { const c = src[j]; if (c === "{") d++; else if (c === "}" && --d === 0) break; }
  return src.slice(i, j + 1) + (src[j + 1] === ";" ? ";" : "") + "\n";
}
function line(src, head) { const i = src.indexOf(head); if (i < 0) throw new Error(head); return src.slice(i, src.indexOf("\n", i)) + "\n"; }
function lines(src, head, n) { const i = src.indexOf(head); let j = i; for (let k = 0; k < n; k++) j = src.indexOf("\n", j) + 1; return src.slice(i, j); }
const code = line(chat, "const TERMUX_HOME = ") + lines(chat, "const ADV_KEYS = ", 3) + fn(chat, "const ADV_FLAGS = ") + fn(chat, "function maskCores(mask)") + line(chat, "const ADV_GONE = ")
  + fn(chat, "function tuneMigrate(t)") + fn(chat, "function smeMode(v)") + fn(chat, "function meshTune()") + fn(chat, "function meshTuneFor(m)") + fn(chat, "function meshNgl(m, tu)")
  + fn(chat, "function paramsOf(m)") + fn(chat, "function paramsFromMeta(meta, m)") + line(chat, "var BPW = ") + fn(chat, "function bpwOf(name)")
  + fn(chat, "function meshPath(f)") + fn(chat, "function isEmbeddingModel(m)") + fn(chat, "function meshModels()")
  + "function xclipse() { return false; }\nfunction fitStore() { return FITS; }\n" + speed
  + "\nthis.set = function (o) { X = o.X; FITS = o.FITS; };";
const ctx = { Number: Number, String: String, Math: Math, JSON: JSON, Object: Object, Array: Array, Date: Date, isFinite: isFinite, parseInt: parseInt };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var X, FITS;\n" + code, ctx);
let seed = 20261208; function rnd(n) { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
function pick(a) { return a[rnd(a.length)]; }
const NAMES = ["Qwen3-30B-A3B", "Qwen3 4B", "big 35B-A3B", "x 8b_a1b", "gemma", "Llama 3.1 8B", "nomic embedding", "q 3B-A3B", "m 1.5B A0.5B"];
const FILES = ["Qwen3-30B-A3B-Q4_K_M.gguf", "Qwen3-4B-Q8_0.gguf", "a.gguf", "/sdcard/m/b.gguf", "gemma-3-12b-it.gguf", ""];
const BACKS = ["Vulkan", "CPU", "cpu + gpu", "hybrid", "OpenCL", "", "gpu", "Metal", "x"];
function model(i) {
  const m = { id: "m" + i, name: pick(NAMES), file: pick(FILES), bytes: pick([0, 4.9e9, 1.86e10, 8e8, "5e9"]),
    meta: rnd(3) ? { layers: pick([0, 28, 48]), nEmb: pick([0, 2048]), expFfn: pick([0, 768]), ffn: pick([0, 6144]), experts: pick([0, 1, 8, 128]), expertsUsed: pick([0, 2, 8, 128]), sizeLabel: pick(["", "30B-A3B"]), nHead: 32, nKv: 4, kDim: 128, vocab: 151936 } : null,
    tune: rnd(2) ? { backend: pick(["cpu", "gpu", "hybrid"]), ngl: pick([0, 12, 99, ""]) } : {} };
  if (rnd(5) === 0) m.params = pick([30, "4"]);
  if (rnd(2)) { m.benchRuns = []; for (let k = 0, n = rnd(4); k < n; k++) m.benchRuns.push({ tg: pick([0, 5.5, 12, 30, -1]), mode: pick(["cpu", "hybrid", "gpu", undefined]), backend: pick(BACKS), role: pick(["chat", "reader", undefined]), at: pick([0, 100, 200, undefined]) }); }
  return m;
}
const out = [];
for (let k = 0; k < 2000; k++) {
  const models = []; for (let i = 0, n = 1 + rnd(5); i < n; i++) models.push(model(i));
  const last = {}; models.forEach(function (m) { if (rnd(3) === 0) last[m.id] = { tg: pick([0, 8, 20]), label: pick(BACKS), at: pick([0, 150, undefined]) }; });
  const dir = pick(["/sdcard/models", ""]);
  ctx.set({ X: { mesh: { models: models, dir: dir } }, FITS: [] });   // meshPath reads the folder
  const fits = []; for (let i = 0, n = rnd(4); i < n; i++) { const mm = pick(models); fits.push({ ok: pick([true, false]), tg: pick([0, 9, 15]), file: rnd(4) ? vm.runInContext("meshPath", ctx)(mm.file) : "/nope", backend: pick(BACKS), date: pick(["2026-11-01", "", "x"]) }); }
  const X = { mesh: { models: models, dir: dir }, autotune: rnd(5) ? { last: last } : undefined };
  ctx.set({ X: X, FITS: fits });
  const S = ctx.MeridianSpeed, P = S.points();
  const m = pick(models), b = pick([undefined, "cpu", "gpu", "hybrid"]);
  out.push(JSON.stringify({ models: models, last: X.autotune ? last : null, fits: fits, dir: dir, mi: models.indexOf(m), backend: b === undefined ? null : b,
    bpt: models.map(function (x) { return S.bytesPerToken(x); }), current: models.map(function (x) { return S.current(x); }),
    ngl: models.map(function (x) { return Number(vm.runInContext("meshNgl", ctx)(x, vm.runInContext("meshTuneFor", ctx)(x))); }),
    points: P.map(function (p) { return { mi: models.indexOf(p.m), tg: p.tg, backend: p.backend, at: p.at, src: p.src }; }),
    figure: ["cpu", "gpu", "hybrid"].map(function (bk) { const f = S.figure(bk, P); return f ? { bps: f.bps, from: f.from.map(function (p) { return models.indexOf(p.m); }) } : null; }),
    predict: S.predict(m, b) }));
}
const cls = BACKS.concat(["CPU+GPU", "vulkan0", "cuda", "Hybrid split", null]).map(function (s) { return [s, ctx.MeridianSpeed.cls(s)]; });
process.stdout.write('{"cases":[' + out.join(",") + '],"cls":' + JSON.stringify(cls) + '}');
