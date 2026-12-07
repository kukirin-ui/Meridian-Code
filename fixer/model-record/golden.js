/* Runs the old model records of Parallel's fix step (meridian-diag-fix.js) over a long run of outcomes, task sizes and
   line set-ups, with a clock that ticks one second a call, and writes what it answers.
     node golden.js <clean-meridian>/apps/parallel/web <out-dir> */
"use strict";
const fs = require("fs"), vm = require("vm");
const [webDir, outDir] = process.argv.slice(2);
const store = {};
let clock = 1700000000000, engine = null;
class FixedDate extends Date { static now() { clock += 1000; return clock; } }
const W = { console: console, Date: FixedDate, Math: Math, JSON: JSON, Promise: Promise, setTimeout: setTimeout, setInterval: setInterval, clearInterval: clearInterval,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } };
W.window = W;
W.MeridianDiag = {};
W.MeridianWork = { available: () => "1" }; W.MeridianData = { available: () => "1" };
W.MeridianBus = { read: (p) => (p === "prm.engine" && engine ? { data: engine } : null) };
vm.createContext(W);
let src = fs.readFileSync(webDir + "/meridian-diag-fix.js", "utf8");
const hook = "  D.fixCase = fixCase;";
src = src.replace(hook, "  D.__r = { modelName: modelName, modelKey: modelKey, record: recordModelOutcome, row: calibrationRow, calibration: calibration, complexity: taskComplexity, recommend: recommendModels };\n" + hook);
vm.runInContext(src, W, { filename: "meridian-diag-fix.js" });
const R = W.MeridianDiag.__r;

let seed = 99;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const roles = ["fixer", "helper", "judge", "nobody"];
const models = ["Qwen2.5-Coder-1.5B", "chat:qwen2.5-coder-1.5b", "helper:DeepSeek-R1 1.5B", "judge:Phi 4 mini!", "", "x".repeat(150)];
for (let i = 0; i < 70; i++) models.push("model-" + i);   /* more than 64 rows: the oldest go */

const steps = [];
for (let i = 0; i < 400; i++) {
  const info = { role: pick(roles), model: pick(models), passed: rnd() < 0.4 ? true : pick([false, "yes", undefined]), changed: rnd() < 0.5, tries: pick([0, 1, 3, 7.6, 250, "x", undefined]) };
  const row = R.record(info);
  steps.push({ info: info, row: row, calibration: i % 25 === 0 ? R.calibration() : undefined });
}
const names = models.map((m) => [R.modelName("fixer", m), R.modelKey("helper", m)]);
const tasks = [{}, { files: [{ text: "a\nb" }] }, { files: [{ broken: "x\n".repeat(150) }, { text: "y" }] }, { files: [{ text: "z\n".repeat(400) }], error: "e".repeat(1300), run: { build: "cc" } },
  { files: [{ broken: "" }, { broken: null, text: "q\nq" }], error: { text: "boom" } }, { files: "not a list", error: "x" }];
const complexity = tasks.map((t) => R.complexity(t));
const engines = [null, { url: "http://127.0.0.1:8080", name: "Qwen2.5-Coder-1.5B", ctx: 4096 }, { url: "http://127.0.0.1:8080", name: "chat-model", helper: { url: "http://127.0.0.1:8081", name: "DeepSeek-R1 1.5B" }, judge: { url: "http://127.0.0.1:8082", name: "model-3", ctx: 2048 } }];
const recommend = [];
for (const e of engines) for (const t of tasks) { engine = e; recommend.push(R.recommend(t)); }
fs.writeFileSync(outDir + "/golden-record.json", JSON.stringify({ steps: steps, models: models, names: names, tasks: tasks, complexity: complexity, engines: engines, recommend: recommend, store: JSON.parse(store["md-model-calibration-v1"]) }));
console.log("model-record golden: " + steps.length + " outcomes, " + recommend.length + " recommendations");
