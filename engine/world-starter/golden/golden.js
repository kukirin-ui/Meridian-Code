// Records the old start script: node golden/golden.js <clean-meridian>
// Cut from chat.js unchanged: meshScript, killMain, killPort, MAIN_PORT, fwWatch and everything they call that settings-to-flags and
// config-composer carry (sq, meshPath, meshNgl, meshTs, llamaEnv, smeMode, smeEnv, thinkFlags, loadMode, meshOpts, specOpts, memOpts,
// draftFor, draftFind, draftFlags, familyOf, adapterBaseKey, advOk, ADV_*, slotsOn, meshTuneFor, meshTune, tuneMigrate, maskCores, portTune).
// Stand-ins, given by each case: slotSaveBeforeKill's line, the adapter set, the extra ports (MeridianPorts.syncExtra), a port's environment.
"use strict";
const fs = require("fs"), vm = require("vm");
const R = process.argv[2] + "/apps/chat/web/";
const chat = fs.readFileSync(R + "chat.js", "utf8"), ports = fs.readFileSync(R + "ports-page.js", "utf8");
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
  + line(chat, "const THINK_BUDGET = ") + fn(chat, "function thinkFlags(tu)") + fn(chat, "function meshOpts(tu, m)") + fn(chat, "function meshNgl(m, tu)")
  + fn(chat, "function meshTs(tu)") + fn(chat, "function adapterBaseKey(file)") + fn(chat, "function meshPath(f)") + fn(chat, "function isEmbeddingModel(m)") + fn(chat, "function meshModels()")
  + fn(chat, "function meshTune()") + fn(chat, "function meshTuneFor(m)") + fn(chat, "function portTune(tu, m, port)")
  + line(chat, "const MAIN_PORT = ") + fn(chat, "function killMain()") + fn(chat, "function killPort(port, sig)") + fn(chat, "function fwWatch(port)") + fn(chat, "function meshScript(m, o)")
  + "var MeridianPorts = (function () { " + line(ports, "var ROLE = ") + fn(ports, "function role(port, raw, big)") + " return { role: role, env: function (p) { return ENV; }, syncExtra: function () { return EXTRA; } }; })();\n"
  + "function xclipse() { return XCL; }\nfunction slotSaveBeforeKill() { return SLOT; }\nfunction meshAdapterSet(m) { return ADS; }\n"
  + "this.set = function (o) { X = o.X; XCL = o.XCL; ENV = o.ENV; EXTRA = o.EXTRA; SLOT = o.SLOT; ADS = o.ADS; };\n"
  + "this.run = function (name, args) { return eval(name).apply(null, args); };";
const ctx = { Number: Number, String: String, Math: Math, JSON: JSON, Object: Object, Array: Array, isFinite: isFinite, parseInt: parseInt, navigator: { hardwareConcurrency: 8 } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var X, XCL, ENV, EXTRA, SLOT, ADS;\n" + code, ctx);

/* mulberry32 */
let seed = 20261208; function rnd(n) { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
function pick(a) { return a[rnd(a.length)]; }
const FILES = ["Qwen3-30B-A3B-Q4_K_M.gguf", "/sdcard/models/Qwen3-4B-Q8_0.gguf", "~/models/qwen3-0.6b-q4_0.gguf", "it's a model.gguf", "Qwen3-4B-MTP-Q4_0.gguf", "gemma-3-12b-it.gguf"];
function rawTune() {
  const t = {};
  if (rnd(2)) t.backend = pick(["cpu", "gpu", "hybrid", "gpu-ffn", "gpu-attn", "auto"]);
  if (rnd(2)) t.threads = pick([4, "6", 2]);
  if (rnd(2)) t.ngl = pick([0, 12, "20", 99, ""]);
  if (rnd(3) === 0) t.ctx = pick([4096, "16384"]);
  if (rnd(3) === 0) t.fa = pick(["on", "off", "auto"]);
  if (rnd(2)) t.ctk = pick(["f16", "q8_0", "q4_0"]);
  if (rnd(3) === 0) t.think = pick([true, false]);
  if (rnd(4) === 0) t.extra = pick(["--no-mmap", "-c 4096 \"x\"", "--temp \"0.5\""]);
  if (rnd(2)) t.cores = pick(["6-9", "0,1,2", ""]);
  if (rnd(3) === 0) t.spec = pick(["auto", "mtp", "ngram", "draft", "off"]);
  if (rnd(4) === 0) t.mlock = "on"; if (rnd(4) === 0) t.mmap = "off";
  if (rnd(4) === 0) t.slots = pick(["on", "off"]); if (rnd(4) === 0) t.ncmoe = "12";
  return t;
}
function enc(v) { return JSON.stringify(v, function (k, x) { return typeof x === "number" && isNaN(x) ? "__NaN__" : x === undefined ? "__undef__" : x; }); }
const out = [];
for (let k = 0; k < 1500; k++) {
  const m = { id: "m", name: "M", file: pick(FILES), meta: rnd(4) ? { layers: pick([0, 28, 48]), experts: pick([0, 8]), vocab: 151936 } : null, bytes: 4e9, tune: rawTune() };
  const set = { X: { mesh: { models: [m], tune: rnd(2) ? { threads: 4 } : undefined, dir: pick(["/sdcard/models", undefined]) } }, XCL: rnd(3) === 0,
    ENV: pick(["", "export GGML_VK_DISABLE_F16=1\n"]), EXTRA: pick([[], [{ port: 8090 }], [{ port: 8080 }, { port: 8091 }, { port: 8092 }]]),
    SLOT: pick(["", "curl -s ... SLOT_SAVED\n"]), ADS: pick([[], [{ file: "/sdcard/models/qwen3-4b.chat.lora.gguf" }], [{ file: "/a b/x.lora.gguf" }, { file: "it's.lora.gguf" }]]) };
  ctx.set(set);
  const o = {};
  if (rnd(2)) o.port = pick([8080, 8081, 8082, 8090]);
  if (rnd(3) === 0) o.log = pick(["~/.meridian/helper.log", "$HOME/x.log"]);
  if (rnd(3) === 0) o.kill = ctx.run("killPort", [o.port || 8080]);
  if (rnd(5) === 0) o.noLora = true;
  const useTu = rnd(4) === 0;
  if (useTu) o.tu = ctx.run("portTune", [ctx.run("meshTuneFor", [m]), m, o.port || 8080]);
  const raw = JSON.parse(JSON.stringify(m.tune));
  const port = o.port || 8080, tu = o.tu || ctx.run("portTune", [ctx.run("meshTuneFor", [m]), m, port]);
  m.tune = raw;   // meshScript composes again from the raw settings, as the page did
  const script = ctx.run("meshScript", [m, o]);
  out.push(enc({ m: Object.assign({}, m, { tune: raw }), set: set, o: o, tu: tu, script: script }));
}
const kills = [[], [8090], [8080, 8091], [8081, 8082, 8085]].map(function (e) { ctx.set({ EXTRA: e.map(function (p) { return { port: p }; }) }); return [e, ctx.run("killMain", []), ctx.run("killPort", [e[0] || 8080]), ctx.run("killPort", [8081, "-9"])]; });
process.stdout.write('{"cases":[' + out.join(",") + '],"kills":' + JSON.stringify(kills) + '}');
