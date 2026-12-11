#!/usr/bin/env node
/* Tests of page behaviour that has no Java twin, run in Node's vm with a stand-in browser (CI: the check workflow).
   2. The Sandbox's memory budget and its queue (below).

   1. Parallel's doctor and Core's read-only guard: a command Core judged read-only runs as a check; one Core says changes
      something is shown for review; when Core did not answer, the step is shown for review and asked again before it runs
      (MeridianDiag.recheck), and once Core answers "read-only" it is a check again, as it was written. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.dirname(__dirname);

function doctor(answer) {
  const store = new Map();
  const g = { console, JSON, Math, Date, Object, Array, String, Number, Boolean, RegExp, Error, Promise, Map, Set, setTimeout() { }, clearTimeout() { },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    MeridianData: { call: (m, json) => answer(m, JSON.parse(json)) } };
  g.window = g; g.self = g;
  vm.createContext(g);
  for (const f of ["kernel/page/web/meridian-page.js", "fixer/flow/web/meridian-diag.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), g, { filename: f });
  return g.MeridianDiag;
}
/* a failure no method knows: the doctor's one step is the read-only "Show the state around the error" */
function report(MD) {
  const snap = MD.snapshot({ cmd: "frobnicate --now", out: "frobnicate: something odd happened\nexit 9", exitKnown: true, exit: 9 }, { getItem() { return null; }, setItem() { } });
  const cls = MD.classify(snap);
  return MD.analyse(snap, cls, [], {});
}
let n = 0;
const later = [];
function test(name, fn) { later.push(async function () { await fn(); n++; console.log("ok  " + name); }); }

test("Core says read-only: the step is a check", function () {
  const MD = doctor(() => JSON.stringify({ ok: true, readOnly: true }));
  const f = report(MD).fixes[0];
  assert.strictEqual(f.level, "inspect"); assert.strictEqual(f.guard, undefined);
});
test("Core says it changes something: shown for review, not asked again", function () {
  let asked = 0;
  const MD = doctor(() => { asked++; return JSON.stringify({ ok: true, readOnly: false }); });
  const f = report(MD).fixes[0];
  assert.strictEqual(f.level, "repair"); assert.strictEqual(f.guard, "changes"); assert.match(f.changes, /not on the read-only allowlist/);
  const before = asked; assert.strictEqual(MD.recheck(f), "changes"); assert.strictEqual(asked, before);
});
test("Core does not answer: shown for review, and a check again once Core answers read-only", function () {
  let up = false;
  const MD = doctor(() => up ? JSON.stringify({ ok: true, readOnly: true }) : "");
  const f = report(MD).fixes[0];
  assert.strictEqual(f.level, "repair"); assert.strictEqual(f.guard, "unknown"); assert.match(f.changes, /did not answer/);
  assert.strictEqual(MD.recheck(f), "unknown"); assert.strictEqual(f.level, "repair");
  up = true;
  assert.strictEqual(MD.recheck(f), ""); assert.strictEqual(f.level, "inspect"); assert.strictEqual(f.guard, undefined);
  assert.match(f.changes, /Nothing/);
});
test("Core answers with an error: the same as no answer", function () {
  const MD = doctor(() => JSON.stringify({ ok: false, why: "could not read the request" }));
  assert.strictEqual(report(MD).fixes[0].guard, "unknown");
});
/* 2. The Sandbox's memory: Core's free RAM reading is the budget (85%), RAM Plus only with the owner's switch; a session
      waits while its memory does not fit next to the ones running, one alone always starts, and its ceiling is the budget */
function sandbox(read) {
  const store = new Map();
  const g = { console, JSON, Math, Date, Object, Array, String, Number, Boolean, RegExp, Error, Promise, Map, Set, Uint8Array, TextEncoder, btoa, atob, unescape, escape, encodeURIComponent, decodeURIComponent,
    setTimeout: (f, ms) => { g.timers.push(f); return g.timers.length; }, clearTimeout() { }, timers: [],
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    MeridianTelemetry: { fresh: () => read(), latest: () => read() },
    jobOpen() { }, jobPoll() { }, jobCancel() { }, pjCore: () => true };
  g.window = g; g.self = g; g.crypto = { getRandomValues: a => a };
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "kernel/page/web/meridian-page.js"), "utf8"), g);
  /* Parallel hands its job runner in (kernel/page) */
  for (const [cap, name] of [["parallel.jobOpen", "jobOpen"], ["parallel.jobPoll", "jobPoll"], ["parallel.jobCancel", "jobCancel"], ["parallel.core", "pjCore"]]) g.MeridianPage.provide(cap, () => g[name]);
  for (const f of ["fixer/sandbox/web/meridian-sandbox-run.js", "fixer/sandbox/web/meridian-sandbox.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), g, { filename: f });
  return g;
}
const GB = 1024 * 1024;   /* kB */
test("Sandbox: the budget is 85% of free real RAM; RAM Plus counts only when switched on", function () {
  const g = sandbox(() => ({ at: Date.now(), memAvail: 4 * GB, swapFree: 6 * GB }));
  const S = g.MeridianSandbox;
  let m = S.memory();
  assert.strictEqual(m.budgetMB, Math.floor(4096 * 0.85)); assert.strictEqual(m.ramPlus, false);
  S.ramPlus(true); m = S.memory();
  assert.strictEqual(m.budgetMB, Math.floor((4096 + 6144) * 0.85)); assert.strictEqual(m.ramPlus, true);
  S.ramPlus(false); assert.strictEqual(S.memory().ramPlus, false);
});
test("Sandbox: a session waits until its memory fits, one alone always starts, and its ceiling is the budget", async function () {
  const g = sandbox(() => ({ at: Date.now(), memAvail: 2 * GB, swapFree: 0 }));
  const S = g.MeridianSandbox, budget = Math.floor(2048 * 0.85);
  assert.strictEqual(S._ceiling(512), budget);
  const started = [], ends = {};
  const job = (name, mem) => S._session(() => { started.push(name); return new Promise(r => { ends[name] = r; }); }, mem);
  job("big", 3000);                 /* more than the whole budget: alone, it still starts */
  job("a", 1000);
  await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(started, ["big"]);
  ends.big(); await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(started, ["big", "a"]);
  job("b", 1000);                   /* 1000 + 1000 > 1740: waits for a */
  await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(started, ["big", "a"]);
  job("c", 300);                    /* in order: c waits behind b */
  ends.a(); for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(started, ["big", "a", "b", "c"]);
});
test("Sandbox: without a reading each session gets what it asked for", function () {
  const S = sandbox(() => null).MeridianSandbox;
  assert.strictEqual(S.memory().budgetMB, null); assert.strictEqual(S._ceiling(768), 768);
});
/* 3. A benchmark's build card from the page is the card Java makes for the same configuration (BuildCardTest's ids) */
test("Bench card: the page's id, body and Data line are Java's BuildCard", async function () {
  const puts = [], outs = [];
  const g = { console, JSON, Math, Object, Array, String, Number, Promise, TextEncoder, Uint8Array, crypto: require("crypto").webcrypto,
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 16; SM-S942B Build/BP2A; wv) AppleWebKit/537.36" },
    MeridianMind: { available: () => true, put: r => { puts.push(r); return { ok: true }; }, outcome: o => { outs.push(o); return { ok: true }; } } };
  g.window = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "engine/bench-runner/web/bench-card.js"), "utf8"), g);
  const C = g.MeridianBenchCard, conf = { port: "8080", role: "chat", model: "Qwen3.5-2B-Q4_K_M.gguf", modelBytes: 1300000000, build: "package", ctx: "4096", threads: "3", cores: "6-8", ngl: "99", args: "-fa off",
    ok: true, pp: 412.5, tg: 21.25, rssMb: 1800 };
  assert.strictEqual(C.device(), "SM-S942B");
  let r = await C.put(Object.assign({ method: "server" }, conf));
  assert.strictEqual(r.id, "build-8080-12950fa1db133cd1");
  r = await C.put(Object.assign({ method: "llama-bench" }, conf, { rssMb: 0 }));
  assert.strictEqual(r.id, "build-8080-1365f335121eb6d0");
  const data = JSON.parse(puts[1].body.split("\nData: ")[1]);
  assert.strictEqual(data.method, "llama-bench"); assert.match(puts[1].body, /real RAM not measured/);
  assert.strictEqual(outs[0].scope, "measured"); assert.strictEqual(outs[0].reward, 1);
  assert.strictEqual((await C.put(Object.assign({ method: "server" }, conf, { rssMb: 0 }))).ok, false);   /* a server run without its RAM */
  assert.deepStrictEqual(JSON.parse(JSON.stringify(C.fromPreset("ROLE='chat'\nPORT='8083'\nMODEL='/x/m.gguf'\nCTX='4096'\nTHREADS='3'\nCORES='6-8'\nNGL='99'\nARGS='-fa on'\nBUILD='gpu'"))),
    { port: "8083", role: "chat", model: "m.gguf", build: "gpu", ctx: "4096", threads: "3", cores: "6-8", ngl: "99", args: "-fa on" });
});
test("Bench card: the cards Core keeps read back as the run that made them, filtered by model, method and result", async function () {
  const puts = [];
  const g = { console, JSON, Math, Object, Array, String, Number, Promise, TextEncoder, Uint8Array, crypto: require("crypto").webcrypto, navigator: { userAgent: "x; SM-S942B Build/x" },
    MeridianMind: { available: () => true, put: r => { puts.push(r); return { ok: true }; }, outcome: () => ({ ok: true }),
      cards: () => ({ ok: true, cards: puts.slice().reverse().map((p, i) => ({ id: p.id, body: p.body, at: 1000 - i })) }) } };
  g.window = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "engine/bench-runner/web/bench-card.js"), "utf8"), g);
  const C = g.MeridianBenchCard, base = { port: "8080", role: "chat", model: "a.gguf", build: "package", ctx: "4096", threads: "3", cores: "6-8", ngl: "99", args: "" };
  await C.put(Object.assign({ method: "server", ok: true, pp: 100, tg: 10, rssMb: 900 }, base));
  await C.put(Object.assign({ method: "llama-bench", ok: true, pp: 300, tg: 30, rssMb: 0 }, base));
  await C.put(Object.assign({ method: "server", ok: false, why: "no RAM reading", pp: 0, tg: 0, rssMb: 0 }, base, { threads: "4" }));
  const all = C.read("8080");
  assert.strictEqual(all.length, 3); assert.strictEqual(all[0].ok, false, "newest first");
  const best = C.read("8080", { model: "a.gguf", method: "server", ok: true });
  assert.strictEqual(best.length, 1); assert.strictEqual(best[0].tg, 10); assert.strictEqual(best[0].rssMb, 900);
  assert.strictEqual(C.read("8080", { model: "b.gguf" }).length, 0);
});
/* 4. C6: without Core nothing starts a model; the answer says Core does it */
test("Start: without Meridian Core the start says Core starts the model servers", async function () {
  const g = { console, JSON, Math, Object, Array, String, Number, Promise, btoa, unescape, encodeURIComponent, MeridianEngineSetup: { install: () => Promise.resolve() } };
  g.window = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "engine/start-port/web/engine-start.js"), "utf8"), g);
  const r = await g.MeridianEngine.start(8080, "PORT='8080'");
  assert.strictEqual(r.ok, false); assert.match(r.out, /^NOCORE/); assert.match(r.end, /^NOCORE/);
});
/* 5. library/heal: the ICM heal (the old tests/icmheal.py), run with bash in a temporary HOME */
test("ICM heal: cards get the six fields, skills their contract, a tree its bibliography, an old mesh.json the model list; a second run changes nothing", function () {
  const os = require("os"), cp = require("child_process");
  const g = { }; g.window = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "library/heal/web/meridian-icm-heal.js"), "utf8"), g);
  const script = g.MeridianIcmHeal.script;
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "icm-")), sk = path.join(h, "meridian-sandbox/skills-workspace/branch-5/gguf");
  fs.mkdirSync(path.join(sk, "references"), { recursive: true }); fs.mkdirSync(path.join(h, "meridian-mesh-v2"));
  fs.writeFileSync(path.join(sk, "references/M-09.md"), "# M-09 Quant choice\n## Why it matters\nSize vs quality.\n");
  fs.writeFileSync(path.join(h, "meridian-mesh-v2/mesh.json"), JSON.stringify({ models_dir: "~/models", roles: { scout: { model: "cpu_scout_0b5.gguf" }, lead: { model: "gpu_lead_7B.gguf" } } }));
  fs.symlinkSync("/etc", path.join(h, "meridian-sandbox/skills-workspace/link"));
  const f = path.join(h, "s.sh"); fs.writeFileSync(f, script);
  const run = () => cp.spawnSync("bash", [f], { env: Object.assign({}, process.env, { HOME: h }), encoding: "utf8", timeout: 60000 }).stdout;
  const out = run();
  const card = fs.readFileSync(path.join(sk, "references/M-09.md"), "utf8");
  assert.ok(["How it works", "What you can change", "How it is learned", "Proof of mastery", "Sources"].every(k => card.includes(k)) && card.split("Why it").length === 2, "a card gets the missing fields and keeps its own");
  const ctx = fs.readFileSync(path.join(sk, "CONTEXT.md"), "utf8");
  assert.ok(["## Inputs", "## Process", "## Outputs"].every(k => ctx.includes(k)) && fs.statSync(path.join(sk, "output")).isDirectory(), "the skill gets its contract and output/");
  assert.ok(fs.existsSync(path.join(h, "meridian-sandbox/skills-workspace/bibliography.md")), "the tree gets a bibliography");
  const m = JSON.parse(fs.readFileSync(path.join(h, "meridian-mesh-v2/mesh.json"), "utf8"));
  assert.deepStrictEqual(m.models.map(x => [x.file.split("/").pop(), x.level]), [["cpu_scout_0b5.gguf", 1], ["gpu_lead_7B.gguf", 4]]); assert.strictEqual(m.jobs.plan, 4);
  assert.ok(out.includes("MERIDIAN_ICM_HEAL_END") && /Fixes: [1-9]/.test(out), "the first run reports its fixes");
  assert.ok(run().includes("Fixes: 0."), "a second run changes nothing");
  assert.ok(!/\b(Scout|Scribe|Set B|set-b|Qwen roster)\b/.test(script), "no role names or fixed model sets in the script");
  assert.ok(!fs.existsSync("/etc/CONTEXT.md") && !fs.existsSync("/etc/output") && !fs.existsSync("/etc/bibliography.md"), "the link out of the tree was not followed");
  fs.rmSync(h, { recursive: true, force: true });
});
(async function () { for (const t of later) await t(); console.log(n + " page tests passed"); })().catch(e => { console.error(e); process.exit(1); });
