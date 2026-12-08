// Records the old settings composer's answers: node golden/golden.js <clean-meridian>
// Cut unchanged: chat.js meshTune, meshTuneFor, portTune, samplingFor, tuneMigrate, maskCores, smeMode, ADV_KEYS, ADV_GONE, ADV_FLAGS, advOk,
// and for fitCtx's estimate fitEstimate, KVB, kvLayers, recurrentBytes, paramsOf, paramsFromMeta, BPW, bpwOf, draftFor, familyOf, adapterBaseKey,
// meshPath, meshModels, isEmbeddingModel; model-cards.js whole; ports-page.js ROLE, role; tweaks-pro.js RUN_KEYS and the run part of capture,
// apply and clean (cut by hand below: the build and driver parts belong to the build stations); autotune.js CTX_STEPS, fitCtx, layers,
// nglOf, mask, coresMask. Stand-ins: the GPU's name (xclipse) and the core count.
"use strict";
const fs = require("fs"), vm = require("vm");
const R = process.argv[2] + "/apps/chat/web/";
const chat = fs.readFileSync(R + "chat.js", "utf8"), ports = fs.readFileSync(R + "ports-page.js", "utf8"), cards = fs.readFileSync(R + "model-cards.js", "utf8"),
  tp = fs.readFileSync(R + "tweaks-pro.js", "utf8"), at = fs.readFileSync(R + "autotune.js", "utf8");
function fn(src, head) {
  const i = src.indexOf(head); if (i < 0) throw new Error(head);
  let d = 0, j = src.indexOf("{", i);
  for (; j < src.length; j++) { const c = src[j]; if (c === "{") d++; else if (c === "}" && --d === 0) break; }
  return src.slice(i, j + 1) + (src[j + 1] === ";" ? ";" : "") + "\n";
}
function line(src, head) { const i = src.indexOf(head); if (i < 0) throw new Error(head); return src.slice(i, src.indexOf("\n", i)) + "\n"; }
function lines(src, head, n) { const i = src.indexOf(head); let j = i; for (let k = 0; k < n; k++) j = src.indexOf("\n", j) + 1; return src.slice(i, j); }
const code = line(chat, "const TERMUX_HOME = ") + lines(chat, "const ADV_KEYS = ", 3) + fn(chat, "const ADV_FLAGS = ") + fn(chat, "function maskCores(mask)") + line(chat, "const ADV_GONE = ")
  + fn(chat, "function tuneMigrate(t)") + fn(chat, "function smeMode(v)") + line(chat, "const advOk = ") + fn(chat, "function meshTune()") + fn(chat, "function meshTuneFor(m)")
  + fn(chat, "function portTune(tu, m, port)") + fn(chat, "function samplingFor(lm, think)")
  + line(chat, "const KVB = ") + fn(chat, "function kvLayers(meta)") + fn(chat, "function recurrentBytes(meta)") + fn(chat, "function fitEstimate(m, ctx, ctk)") + fn(chat, "function paramsOf(m)")
  + fn(chat, "function paramsFromMeta(meta, m)") + line(chat, "var BPW = ") + fn(chat, "function bpwOf(name)") + fn(chat, "function draftFor(m, tu)") + fn(chat, "function familyOf(file)")
  + fn(chat, "function adapterBaseKey(file)") + fn(chat, "function meshPath(f)") + fn(chat, "function isEmbeddingModel(m)") + fn(chat, "function meshModels()")
  + cards.slice(cards.indexOf("(function (W)"))
  + "var MeridianPorts = (function () { " + line(ports, "var ROLE = ") + fn(ports, "function role(port, raw, big)") + " return { role: role }; })();\n"
  + "var Pro = (function () { " + line(tp, "var RUN_KEYS = ")
  + "function captureRun(m) { var p = {}; RUN_KEYS.forEach(function (k) { var v = (m.tune || {})[k]; if (v !== undefined && v !== \"\") p[k] = v; }); return p; }\n"   /* capture(): its parts.run line */
  + "function applyRun(p, m) { var r = {}; RUN_KEYS.forEach(function (k) { if (p.run[k] !== undefined) r[k] = p.run[k]; }); m.tune = Object.assign({}, m.tune || {}, r); }\n"   /* apply(): its p.run line */
  + "function cleanRun(o) { var run = {}; RUN_KEYS.forEach(function (k) { if (o.run[k] !== undefined) run[k] = typeof o.run[k] === \"boolean\" ? o.run[k] : String(o.run[k]).slice(0, 120); }); return run; }\n"   /* clean(): its o.run line */
  + "return { RUN_KEYS: RUN_KEYS, captureRun: captureRun, applyRun: applyRun, cleanRun: cleanRun }; })();\n"
  + "var Auto = (function () { " + line(at, "var CTX_STEPS = ") + fn(at, "function fitCtx(m, d, tu)") + fn(at, "function layers(m)") + fn(at, "function nglOf(m, s)") + fn(at, "function mask(ids)") + fn(at, "function coresMask(c)")
  + " return { fitCtx: fitCtx, nglOf: nglOf, coresMask: coresMask }; })();\n"
  + "function xclipse() { return XCL; }\n"
  + "this.run = function (name, args) { return eval(name).apply(null, args); };";
const ctx = { Number: Number, String: String, Math: Math, JSON: JSON, Object: Object, Array: Array, isFinite: isFinite, parseInt: parseInt, navigator: { hardwareConcurrency: 8 } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var X, XCL;\n" + code, ctx);
/* the three hand cuts must still be what tweaks-pro.js says */
for (const s of ['if (parts.run && m) { p.run = {}; RUN_KEYS.forEach(function (k) { var v = (m.tune || {})[k]; if (v !== undefined && v !== "") p.run[k] = v; }); }',
  'if (p.run && m) { var r = {}; RUN_KEYS.forEach(function (k) { if (p.run[k] !== undefined) r[k] = p.run[k]; }); m.tune = Object.assign({}, m.tune || {}, r);',
  'if (o.run && typeof o.run === "object") { p.run = {}; RUN_KEYS.forEach(function (k) { if (o.run[k] !== undefined) p.run[k] = typeof o.run[k] === "boolean" ? o.run[k] : String(o.run[k]).slice(0, 120); }); }'])
  if (tp.indexOf(s) < 0) throw new Error("tweaks-pro.js changed: " + s.slice(0, 60));

/* mulberry32: the plain LCG before it tied picks together (every role case had the same threads and port) */
let seed = 20261208; function rnd(n) { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
function pick(a) { return a[rnd(a.length)]; }
const ADV_V = { mlock: ["on", ""], mmap: ["off", ""], ncmoe: ["12", "x"], moe: ["auto", "off"], prio: ["0", "4"], poll: ["50", "x"], cpustrict: ["on"], cram: ["512", ""], slots: ["off", "on"],
  slotcap: ["64"], temp: ["0.7", "", " ", 0.5, "x"], topk: ["40", ""], topp: ["0.95", " "], minp: ["0.05", "0"], tb: ["4"], ropes: ["2", "8"], spec: ["auto", "draft", "off", "mtp"], dmax: ["3"] };
function rawTune() {
  const t = {};
  if (rnd(2)) t.backend = pick(["cpu", "gpu", "hybrid", "gpu-ffn", "gpu-attn", ""]);
  if (rnd(2)) t.threads = pick([4, "6", "", 0, "x"]);
  if (rnd(2)) t.ngl = pick([0, 12, "20", 99, "", "x"]);
  if (rnd(3) === 0) t.ctx = pick([4096, "16384", "", "x", 0]);
  for (const k of ["b", "ub", "bin", "extra"]) if (rnd(4) === 0) t[k] = pick(["512", 256, "build", ""]);
  if (rnd(3) === 0) t.fa = pick(["on", "off", "auto", ""]);
  if (rnd(2)) t.ctk = pick(["f16", "q8_0", "q4_0", ""]);
  if (rnd(3) === 0) t.n = pick(["512", 1024, "x", ""]);
  if (rnd(3) === 0) t.think = pick([true, false, "true", "false", 1]);
  if (rnd(3) === 0) t.sme = pick(["off", "4", "9", 3, ""]);
  if (rnd(2)) t.cores = pick(["6-9", " 2 - 5 ", "0,1,2", "6-9;x", "x", "", 7, "1,2-3, 5", "2\t-\u00a05", "6\n-9"]);
  if (rnd(4) === 0) t.cpumask = pick(["0x3C0", "f", "zz"]);
  if (rnd(6) === 0) t.v37 = 1;
  for (const k in ADV_V) if (rnd(4) === 0) t[k] = pick(ADV_V[k]);
  return t;
}
const NAMES = ["Qwen3-4B", "qwen 3 8b", "Qwen_3.5", "Llama 3.1 8B", "gemma", "", "QWEN-3"];
const FILES = ["Qwen3-30B-A3B-Q4_K_M.gguf", "Qwen3-4B-Q8_0.gguf", "qwen3-0.6b-q4_0.gguf", "gemma-3-12b-it.gguf", "llama-3.1-8b.Q8_0.gguf", ""];
function meta() { if (rnd(4) === 0) return null; return { layers: pick([0, 28, 36, 48]), nKv: pick([0, 4, 8]), kDim: pick([0, 128]), vDim: 128, nEmb: pick([0, 2048, 4096]), trainCtx: pick([0, 8192, 32768, 262144]),
  experts: pick([0, 8, 128]), expertsUsed: pick([0, 8]), vocab: pick([0, 151936]), fullAttn: pick([0, 4]), nextn: pick([0, 1]), ssmInner: 0, ssmState: 0, sizeLabel: "", nHead: 32, ffn: 0 }; }
function enc(v) { return JSON.stringify(v, function (k, x) { return typeof x === "number" && isNaN(x) ? "__NaN__" : x === undefined ? "__undef__" : x; }); }
const out = [];
for (let k = 0; k < 2500; k++) {
  const m = { id: "m", name: pick(NAMES), file: pick(FILES), meta: meta(), bytes: pick([0, 4.9e9, 1.8e10]), tune: rawTune() };
  const meshTuneRaw = rnd(3) ? { threads: pick([4, "", "x", 0]), ngl: pick([null, "", 50, "x"]), ctx: pick([0, 32768, "x"]), think: pick([true, false, 0, "x"]), n: pick(["256", "", 5, "x"]),
    freeRam: pick([false, true, undefined]), auto: pick([false, 0, undefined]), heatC: pick([0, 29, 30, "45", "x"]) } : undefined;
  const XCL_ = rnd(3) === 0, cores = pick([8, 10, 12]), port = pick([8080, 8081, 8082, 8085]);
  const X = { mesh: { models: [m], tune: meshTuneRaw, dir: "/sdcard/models" } };
  vm.runInContext("X = this.__X; XCL = this.__XCL;", Object.assign(ctx, { __X: X, __XCL: XCL_ })); ctx.navigator.hardwareConcurrency = cores;
  const raw0 = JSON.parse(JSON.stringify(m.tune));
  const mt = ctx.run("meshTune", []), tu0 = ctx.run("meshTuneFor", [m]), migrated = JSON.parse(JSON.stringify(m.tune)), tu = ctx.run("portTune", [tu0, m, port]);
  const think = rnd(2) === 0, samp = ctx.run("samplingFor", [m, think]);
  const memAvail = pick([0, 2e6, 6e6, 1.2e7]), fit = ctx.Auto.fitCtx(m, { memAvail: memAvail }, tu);
  const s = { backend: pick(["cpu", "gpu", "hybrid", "gpu-ffn", "gpu-attn", ""]), ngl: pick([0, 12, "20", 99, "", "x", 100]) };
  const preset = { run: Object.assign({}, rawTune(), rnd(5) === 0 ? { think: true, extra: "x".repeat(200), ctx: null } : {}) };
  const captured = ctx.Pro.captureRun(m), cleaned = ctx.Pro.cleanRun(preset), m2 = { tune: JSON.parse(JSON.stringify(m.tune)) }; ctx.Pro.applyRun(preset, m2);
  out.push(enc({ m: Object.assign({}, m, { tune: raw0 }), meshTune: meshTuneRaw, xcl: XCL_, cores: cores, port: port, mt: mt, tu0: tu0, migrated: migrated, tu: tu,
    think: think, samp: samp, memAvail: memAvail, fit: fit, s: s, ngl: ctx.Auto.nglOf(m, s), preset: preset, captured: captured, cleaned: cleaned, applied: m2.tune }));
}
const masks = ["6-9", "0,1,2", "2-5,8", "", "x", "1,1", "9-6", " 3 ", "0-60", "1,a,2", 7, "0-1100"].map(function (c) { return [c, ctx.Auto.coresMask(c)]; });
process.stdout.write('{"cases":[' + out.join(",") + '],"masks":' + JSON.stringify(masks) + ',"runKeys":' + JSON.stringify(ctx.Pro.RUN_KEYS) + '}');
