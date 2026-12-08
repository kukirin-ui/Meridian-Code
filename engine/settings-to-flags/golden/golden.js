// Records the old start-script settings code's answers: node golden/golden.js <clean-meridian>
// Cut from chat.js unchanged: sq, ADV_KEYS/SPEC_KEYS/MEM_KEYS, ADV_FLAGS, maskCores, ADV_GONE, tuneMigrate, llamaEnv, smeMode, smeEnv,
// advOk, familyOf, draftFor, draftFind, DRAFT_PMIN, draftFlags, specOpts, slotsOn, memOpts, loadMode, THINK_BUDGET, thinkFlags,
// meshOpts, meshNgl, meshSplit, meshTs, adapterBaseKey, meshPath, isEmbeddingModel, meshModels, meshTune, meshTuneFor, portTune;
// from ports-page.js ROLE and role. Stand-ins: the GPU's name (xclipse), the core count and MeridianPorts.env (the case gives them).
"use strict";
const fs = require("fs"), vm = require("vm");
const chat = fs.readFileSync(process.argv[2] + "/apps/chat/web/chat.js", "utf8"), ports = fs.readFileSync(process.argv[2] + "/apps/chat/web/ports-page.js", "utf8");
function fn(src, head) {
  const i = src.indexOf(head); if (i < 0) throw new Error(head);
  let d = 0, j = src.indexOf("{", i);
  for (; j < src.length; j++) { const c = src[j]; if (c === "{") d++; else if (c === "}" && --d === 0) break; }
  return src.slice(i, j + 1) + (src[j + 1] === ";" ? ";" : "") + "\n";
}
function line(src, head) { const i = src.indexOf(head); if (i < 0) throw new Error(head); return src.slice(i, src.indexOf("\n", i)) + "\n"; }
function lines(src, head, n) { const i = src.indexOf(head); let j = i; for (let k = 0; k < n; k++) j = src.indexOf("\n", j) + 1; return src.slice(i, j); }
const code = line(chat, "const TERMUX_HOME = ") + fn(chat, "function sq(v)") + lines(chat, "const ADV_KEYS = ", 3) + fn(chat, "const ADV_FLAGS = ") + fn(chat, "function maskCores(mask)")
  + line(chat, "const ADV_GONE = ") + fn(chat, "function tuneMigrate(t)") + fn(chat, "function llamaEnv(tu, port)") + fn(chat, "function smeMode(v)") + fn(chat, "function smeEnv(tu)")
  + line(chat, "const advOk = ") + fn(chat, "function familyOf(file)") + fn(chat, "function draftFor(m, tu)") + fn(chat, "function draftFind(m)") + line(chat, "const DRAFT_PMIN = ")
  + fn(chat, "function draftFlags(tu)") + fn(chat, "function specOpts(m, tu)") + fn(chat, "function slotsOn(tu)") + fn(chat, "function memOpts(m, tu)") + fn(chat, "function loadMode(tu, m)")
  + line(chat, "const THINK_BUDGET = ") + fn(chat, "function thinkFlags(tu)") + fn(chat, "function meshOpts(tu, m)") + fn(chat, "function meshNgl(m, tu)") + fn(chat, "function meshSplit(m, tu)")
  + fn(chat, "function meshTs(tu)") + fn(chat, "function adapterBaseKey(file)") + fn(chat, "function meshPath(f)") + fn(chat, "function isEmbeddingModel(m)") + fn(chat, "function meshModels()")
  + fn(chat, "function meshTune()") + fn(chat, "function meshTuneFor(m)") + fn(chat, "function portTune(tu, m, port)")
  + "var MeridianPorts = (function () { " + line(ports, "var ROLE = ") + fn(ports, "function role(port, raw, big)") + " return { role: role, env: function (p) { return ENV(p); } }; })();\n"
  + "function xclipse() { return XCL; }\n"
  + "this.run = function (name, args) { return eval(name).apply(null, args); };";
let X = {}, XCL = false, ENV = function () { return ""; };
const ctx = { Number: Number, String: String, Math: Math, JSON: JSON, Object: Object, isFinite: isFinite, parseInt: parseInt, navigator: { hardwareConcurrency: 8 } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var X, XCL, ENV;\n" + code, ctx);

/* mulberry32: the plain LCG before it tied picks together (every role case had the same threads and port) */
let seed = 20261208; function rnd(n) { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
function pick(a) { return a[rnd(a.length)]; }
const FILES = ["Qwen3-30B-A3B-Q4_K_M.gguf", "/sdcard/models/Qwen3-4B-Q8_0.gguf", "~/models/qwen3-0.6b-q4_0.gguf", "unsloth_Qwen3-1.7B-Q4_K_M.gguf", "Qwen3-4B-MTP-Q4_0.gguf",
  "gemma-3-12b-it.gguf", "gemma-3-1b-it-q4_0.gguf", "llama.3.1-8b.f16.gguf", "x.gguf", "", "qwen3-0.6b.lora.gguf", "qwen3-0.6b-mmproj.gguf", "~", "Qwen3.5-35B-A3B-UD-IQ2_XXS.gguf"];
const ADV_V = { mlock: ["on", "off", ""], mmap: ["off", "on", ""], ncmoe: ["12", "1234", "x", ""], moe: ["auto", "off", "x"], prio: ["0", "3", "4"], poll: ["50", "200", "x"],
  cpustrict: ["on", "off"], cram: ["-1", "512", "123456", ""], slots: ["on", "off", ""], slotcap: ["64", "4096", "1"], temp: ["0.7", "1", "1.234", "x"], topk: ["40", "1000"],
  topp: ["0.95", "1.0", "1.5"], minp: ["0.05", "0"], tb: ["4", "123"], ropes: ["2", "4", "3"], spec: ["auto", "mtp", "ngram", "draft", "draft", "draft", "off", "x"], dmax: ["3", "16", "100"] };
function rawTune() {
  const t = {};
  if (rnd(2)) t.backend = pick(["cpu", "gpu", "hybrid", "gpu-ffn", "gpu-attn", "auto", ""]);
  if (rnd(2)) t.threads = pick([4, "6", "", 0, "x"]);
  if (rnd(2)) t.ngl = pick([0, 12, "20", 99, "", "x", 200]);
  if (rnd(3) === 0) t.ctx = pick([4096, "16384", ""]);
  for (const k of ["b", "ub"]) if (rnd(3) === 0) t[k] = pick(["512", 256, "x", ""]);
  if (rnd(3) === 0) t.fa = pick(["on", "off", "auto", ""]);
  if (rnd(2)) t.ctk = pick(["f16", "q8_0", "q4_0", ""]);
  if (rnd(4) === 0) t.bin = pick(["build", "package", "x"]);
  if (rnd(3) === 0) t.n = pick(["512", 1024, "x", ""]);
  if (rnd(3) === 0) t.think = pick([true, false, "true", "false"]);
  if (rnd(3) === 0) t.extra = pick(["--no-mmap", "-c 4096; rm -rf $HOME", "  --foo `x` \\ bar\nnext  ", "", "--n-gpu-layers 5 | tee"]);
  if (rnd(3) === 0) t.sme = pick(["off", "4", "9", "auto", ""]);
  if (rnd(2)) t.cores = pick(["6-9", " 2 - 5 ", "0,1,2", "6-9;x", "x", ""]);
  if (rnd(4) === 0) t.cpumask = pick(["0x3C0", "f", "0x0", "zz", "0xFF00"]);
  if (rnd(5) === 0) { t.ropes = pick(["2", "8"]); t.creuse = 1; t.draft = "x"; }
  if (rnd(6) === 0) t.v37 = 1;
  for (const k in ADV_V) if (rnd(4) === 0) t[k] = pick(ADV_V[k]);
  return t;
}
function meta() { if (rnd(4) === 0) return null; return { layers: pick([0, 1, 28, 36, 48]), experts: pick([0, 1, 8, "128"]), vocab: pick([0, 151936, 151669, 32000]) }; }
function model() {
  const m = { id: "m" + rnd(1000), file: pick(FILES), meta: meta(), bytes: pick([0, 4.9e9, 5e8]), tune: rawTune() };
  if (rnd(6) === 0) m.draftSeen = { file: pick(FILES), bytes: pick([0, 3e8]) };
  return m;
}
function enc(v) { return JSON.stringify(v, function (k, x) { return typeof x === "number" && isNaN(x) ? "__NaN__" : x === undefined ? "__undef__" : x; }); }
const out = [];
for (let k = 0; k < 2500; k++) {
  const models = []; for (let i = 0, n = rnd(5); i < n; i++) models.push(model());
  if (rnd(4) === 0) models.push({ id: "e", file: "nomic-embedding-0.5b.gguf", bytes: 1 });
  const m = model(); if (rnd(2)) models.push(m);
  const meshTuneRaw = rnd(3) ? { threads: pick([4, "", "x"]), ngl: pick([null, "", 50, "x"]), ctx: pick([0, 32768]), think: pick([true, false]), n: pick(["256", "", 5]) } : undefined;
  const scan = rnd(2) ? { list: [{ path: "/sdcard/m/" + pick(FILES).replace(/^.*\//, ""), bytes: pick([0, 3e8]) }, { path: "/sdcard/m/qwen3-0.6b-q8_0.gguf", bytes: 6e8 }] } : undefined;
  X = { mesh: { models: models, tune: meshTuneRaw, scan: scan, dir: pick(["/sdcard/models/", "/data/data/com.termux/files/home/models", "", undefined]) } };
  XCL = rnd(3) === 0; ctx.navigator.hardwareConcurrency = pick([8, 10, 12]);
  const envText = pick(["", "export GGML_VK_DISABLE_F16=1\n", "export A='b c'\n"]); ENV = function () { return envText; };
  vm.runInContext("X = this.__X; XCL = this.__XCL; ENV = this.__ENV;", Object.assign(ctx, { __X: X, __XCL: XCL, __ENV: ENV }));
  const port = pick([8080, 8081, 8082, 8085, 8090, undefined]);
  const tu0 = ctx.run("meshTuneFor", [m]), tu = ctx.run("portTune", [tu0, m, port || 8080]);
  const spec = ctx.run("specOpts", [m, tu]);
  out.push(enc({ m: m, models: models, scan: scan, dir: X.mesh.dir, meshTune: meshTuneRaw, xcl: XCL, cores: ctx.navigator.hardwareConcurrency, env: envText, port: port,
    tu0: tu0, tu: tu, ngl: ctx.run("meshNgl", [m, tu]), split: ctx.run("meshSplit", [m, tu]), ts: ctx.run("meshTs", [tu]), llamaEnv: ctx.run("llamaEnv", [tu, port]),
    spec: { mode: spec.mode, draft: spec.draft === undefined ? "__undef__" : spec.draft, sh: spec.sh }, mem: ctx.run("memOpts", [m, tu]), load: ctx.run("loadMode", [tu, m]),
    think: ctx.run("thinkFlags", [tu]), opts: ctx.run("meshOpts", [tu, m]), family: ctx.run("familyOf", [m.file]), base: ctx.run("adapterBaseKey", [m.file]),
    path: ctx.run("meshPath", [m.file]), draftFind: ctx.run("draftFind", [m]) }));
}
/* the draft model, case by case: vocabularies 128 apart and more, the same size twice, a reranker of the family, the scan, one the script saw */
const drafts = [];
for (let k = 0; k < 600; k++) {
  const me = { id: "me", file: pick(["Qwen3-4B-Q8_0.gguf", "unsloth_Qwen3-8B-Q4_K_M.gguf", "Qwen3-4B-MTP-Q4_0.gguf"]), meta: rnd(4) ? { vocab: pick([151936, 0]) } : undefined, bytes: 4e9 };
  if (rnd(5) === 0) me.draftSeen = { file: pick(["/x/qwen3-0.6b.gguf", "/x/gemma-1b.gguf", ""]), bytes: pick([0, 5e8]) };
  const models = [me];
  for (let i = 0, n = rnd(6); i < n; i++) models.push({ id: "d" + i, name: pick(["", "Qwen3 Reranker", "Qwen3 embedding", "tiny"]), file: pick(["qwen3-0.6b-q4_0.gguf", "Qwen3-1.7B-Q8_0.gguf", "qwen3-0.6b.lora.gguf", "qwen3-0.6b-mmproj.gguf", "qwen3-1.5b.gguf", "qwen3-1.6b.gguf"]),
    bytes: pick([0, 4e8, 4e8, 9e8]), meta: rnd(3) ? { vocab: pick([151936, 151936 + 128, 151936 + 129, 151936 - 129, 0]) } : undefined });
  const scan = rnd(2) ? { list: [{ path: pick(["/sdcard/m/qwen3-0.6b-q8_0.gguf", "/sdcard/m/qwen3-1.6b.gguf", "/sdcard/m/qwen3-0.6b.lora.gguf"]), bytes: pick([0, 6e8, 3e8]) }, { path: "/sdcard/m/qwen3-1.0b.gguf", bytes: pick([0, 3e8]) }] } : undefined;
  X = { mesh: { models: models, scan: scan, dir: pick(["/sdcard/models", undefined]) } };
  vm.runInContext("X = this.__X;", Object.assign(ctx, { __X: X }));
  const r = ctx.run("draftFor", [me, { adv: {} }]);
  drafts.push(enc({ models: models, scan: scan, dir: X.mesh.dir, draft: r }));
}
const masks = ["0x3C0", "3c0", "f", "0x0", "", "zz", "0xFF00", " 0x1", "1g", "0X0F0F", "ffffffff", "0x8000000000"].map(function (v) { return [v, ctx.run("maskCores", [v])]; });
const sqs = ["a", "it's", "''", "", "a b", 5, "x'y'z"].map(function (v) { return [v, ctx.run("sq", [v])]; });
process.stdout.write('{"cases":[' + out.join(",") + '],"drafts":[' + drafts.join(",") + '],"masks":' + JSON.stringify(masks) + ',"sq":' + JSON.stringify(sqs) + '}');
