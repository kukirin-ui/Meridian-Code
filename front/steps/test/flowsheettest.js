/* The steps sheet's molecule: every engine that says its steps here is drawn the same way. A run's steps become a chain
   of phases (each stretch of one kind: violet a model, teal the system), its steps hang on them (gold running, green
   passed, red failed); an engine may hand in its own picture (run.flow); in Parallel's whole page the sheet reaches the
   shell's graph and Code on request draws its stages.   node tools/check/test_stations.js front/steps */
"use strict";
const path = require("path");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "..", "kernel", "clock", "web", "meridian-clock.js"));
require(path.join(__dirname, "..", "..", "..", "kernel", "page", "web", "meridian-page.js"));
require(path.join(__dirname, "..", "web", "meridian-steps.js"));
const S = globalThis.MeridianSteps;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };

const r = S.begin("Fixer", "repair case 7");
const a = r.step("search", "Localize"), b = r.step("search", "Rank cards"); r.done(a, true); r.done(b, true, "3 cards");
const m1 = r.step("model", "Ask the fix model"); r.done(m1, true, "a patch");
const t1 = r.step("tool", "Sandbox run"); r.done(t1, false, "exit 1\nAssertionError");
const m2 = r.step("model", "Ask again");
let sp = S.flowSpec(r.id);
const ph = sp.phases.map((p) => p.kind + ":" + p.label + ":" + p.state).join(" | ");
ok(ph === "system:Search ×2:done | model:Ask the fix model:done | system:Sandbox run:failed | model:Ask again:active", "each stretch of one kind is a phase: violet for the model, teal for the system; the working one is active", ph);
const it = {}; sp.items.forEach((i) => { it[i.label] = i; });
ok(it["Rank cards"].state === "ok" && /3 cards/.test(it["Rank cards"].info) && !it["Sandbox run"] && /AssertionError/.test(sp.phases[2].info) && !it["Ask again"], "the steps hang on their phase: passed, failed with its words, running", sp.items);
r.done(m2, false); r.end(false, "not fixed");
sp = S.flowSpec(r.id);
ok(sp.phases[sp.phases.length - 1].state === "failed", "a run that failed: its last phase is red");

const big = S.begin("Lab", "many");
for (let i = 0; i < 40; i++) { const k = i % 2 ? "model" : "tool"; big.note("step " + i, "", true, k); }
sp = S.flowSpec(big.id);
ok(sp.phases.length <= 12, "a long run stays a picture of at most 12 balls", sp.phases.length);
const loop = S.begin("Fixer", "asks and runs in turn");
for (let i = 0; i < 12; i++) { loop.note("Asked the Run engine: code", "", true, "core"); loop.note("t" + i, "", true, "tool"); loop.note("u" + i, "", true, "tool"); }
sp = S.flowSpec(loop.id);
ok(sp.phases.length === 2 && sp.phases[0].label === "Asked the Run engine: code ×12" && sp.phases[1].label === "Tool ×24" && sp.links.length === 1, "what comes again is the same ball with its number, never the same name twice", sp.phases.map((p) => p.label));

const own = S.begin("Coder", "fix add");
own.step("search", "Gather");
own.flow(function () { return { phases: [{ id: "gather", label: "Gather", kind: "system", state: "active" }], items: [], links: [] }; });
ok(S.flowSpec(own.id).phases[0].id === "gather" && S.flowSpec(own.id).phases.length === 1, "an engine's own picture (run.flow) is drawn instead of the steps");
const broken = S.begin("Media", "x"); broken.step("tool", "Render");
broken.flow(function () { throw new Error("no"); });
ok(S.flowSpec(broken.id).phases[0].label === "Render", "an engine whose picture fails falls back to its steps");

/* how long it usually takes: only from runs that were measured, and only when there are three alike */
{ const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const real = Date.now; let at = real(); Date.now = () => at;
  const one = (ms) => { const q = S.begin("Weaver", "w"); const st = q.step("tool", "weave"); at += ms; q.done(st, true); q.end(true, "ok"); };
  one(10000); one(12000); const two = JSON.parse(store["mst.took"]); one(11000);
  ok(two["Weaver|tool"].length === 2 && JSON.parse(store["mst.took"])["Weaver|tool"].join() === "10000,12000,11000", "each good run leaves its time", store); Date.now = real; }

/* in Parallel's whole page: the shell's graph is reachable, and Code on request's stages become the chain */
const K = require("../../../tools/check/testkit.js");
const app = K.app("parallel");
ok(app.run("typeof MeridianPage.need('shell.deck').flow === 'function' && typeof MeridianSteps.flowSpec === 'function'"), "in the app the sheet reaches the shell's graph (shell.deck)");

console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
