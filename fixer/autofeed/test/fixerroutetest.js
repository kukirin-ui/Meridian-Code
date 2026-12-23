/* 3.0.20 one Fixer for every caller: MeridianAutoFeed.fixCase is the Fixer's own ladder (Core's cards and lessons, the
   templates, the debugger, Core's Reasoner, the model lines), and Code on request, Labs and the Forge reach it there.
   The Fixer's own tests stay as they are; this one checks the routing:
   - the same case and the same Core knowledge give the same route, whoever calls (code, labs, forge);
   - a template fixes a program with no model at all, and Code on request's repair says "the Fixer (template ...)";
   - a locked test is never changed by a template, however the error points at it;
   - with Parallel's helper off in Core the templates are skipped and the route says why;
   - every repair's route and verdict go to Core as an episode;
   - with no model, the engine works from the owner's spec: its examples become tests (each keeps its line), Core's
     proven program is reused only because it passes those tests, and one that fails them is not taken.
   node tests/fixerroutetest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
let fails = 0, n = 0;
const ok = (c, name, x) => { n++; console.log((c ? "ok   " : "FAIL ") + name + (!c && x !== undefined ? "  | " + String(x).slice(0, 500) : "")); if (!c) fails++; };
global.window = { addEventListener() { }, dispatchEvent() { }, setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id) };
require(__K.web("meridian-clock.js"));
const W = global.window;
const episodes = [], outcomes = [];
const beats = [], reasonLearns = [];
let helper = true, coreRows = [];
let careerCalls = 0;
W.MeridianMind = { helperOn: () => helper, mirror: () => ({ version: 7 }), outcome: o => { outcomes.push(o); return { ok: true }; },
  reason: () => ({ off: true }), reasonLearn: x => { reasonLearns.push(x); return { ok: true }; } };
global.MeridianMind = W.MeridianMind;
W.MeridianBus = global.MeridianBus = { beat: (...x) => { beats.push(x); return { ok: true }; }, read: () => null };
W.MeridianCareer = global.MeridianCareer = { context: () => { careerCalls++; return { ok: true, text: "CAREER_TEST_CONTEXT" }; } };
W.MeridianSandbox = require("./_localsandbox.js");
W.MeridianEngines = globalThis.MeridianEngines;
require(__K.web("meridian-repair.js"));
require(__K.web("meridian-autofeed.js"));
require(__K.web("meridian-code-engine.js"));
require(__K.web("meridian-slots.js")); require(__K.web("meridian-codegen.js"));
/* the Knowledge engine's asks, as Core would answer them; only what the rule lets in (library/search keep) counts as stored */
let shown = { text: "", cards: [] };
MeridianEngines.answer("knowledge", "find", i => Object.assign({ verdict: "found", used: [], fixes: [], lessons: [], work: i.work ? coreRows : [] }, i.examples || i.work ? { text: "", cards: [] } : shown));
MeridianEngines.answer("knowledge", "keep", i => { if (i.episode) episodes.push(i.episode); return { verdict: "kept", id: "k" + episodes.length }; });
const AF = W.MeridianAutoFeed, C = W.MeridianCodegen;

const TEST = "import main\nassert main.add(2, 3) == 5\nassert main.add(-1, 1) == 0\nprint('OK')\n";
const BUG = "def add(a, b):\n    return a + bb\n";   /* NameError: the template "unknown name -> nearest identifier" fixes it */
const mk = (from) => ({ lang: "python", from: from, pass: "exit", files: [{ path: "main.py", broken: BUG }, { path: "test_main.py", broken: TEST }],
  run: { build: "", cmd: "for t in test_*.py; do python3 \"$t\" || exit 1; done", timeoutS: 30 }, editable: ["main.py"], locked: ["test_main.py"],
  error: { tool: "test", exit: 1, text: "Traceback (most recent call last):\n  File \"test_main.py\", line 2, in <module>\n    assert main.add(2, 3) == 5\n  File \"main.py\", line 2, in add\n    return a + bb\nNameError: name 'bb' is not defined" } });
const route = r => r.trace.steps.filter(s => s.stage !== "verdict").map(s => s.stage + ":" + (s.pattern || "") + ":" + (s.pass === true ? "pass" : s.pass === false ? "fail" : "")).join(" > ");

(async () => {
  /* Career A/B (the owner's comparison): OFF asks the Knowledge engine for no competencies, ON for three, and what it answers
     is in the prompt; the Fixer reads the Career Library nowhere itself. In its own context, so the route below stays as before */
  const finds = [], PD = {}, PW = { MeridianDiag: PD, MeridianCareer: W.MeridianCareer, MeridianBus: W.MeridianBus, MeridianData: {}, setTimeout, clearTimeout, Date, Math, Promise, console,
    MeridianEngines: { ask: (e, a, i) => { finds.push(i); return Promise.resolve({ output: { text: i.career ? "CAREER_TEST_CONTEXT" : "", cards: [] } }); } }, MeridianPage: { need: () => null },
    localStorage: { getItem: () => null, setItem() { }, removeItem() { } } };
  PW.window = PW;
  require("vm").runInNewContext(require("fs").readFileSync(__K.web("meridian-slots.js"), "utf8") + "\n" + require("fs").readFileSync(__K.web("meridian-diag-fix.js"), "utf8"), PW, { filename: "meridian-diag-fix.js" });
  const promptCase = mk("bench");
  promptCase.careerContext = "off";
  const promptDisabled = (await PD.fix.prepare(promptCase, {})).p;
  ok(finds[0].career === 0 && !promptDisabled.user.includes("CAREER_TEST_CONTEXT"), "Autofeed OFF asks for no competencies");
  promptCase.careerContext = "on";
  const promptEnabled = (await PD.fix.prepare(promptCase, {})).p;
  ok(finds[1].career === 3 && promptEnabled.user.includes("CAREER_TEST_CONTEXT") && careerCalls === 0, "Autofeed ON puts the competencies the Knowledge engine found in the diagnostic prompt");

  /* a benchmark run keeps the real Sandbox verdict but teaches nothing and sends no pulses */
  const beforeEpisodes = episodes.length, beforeBeats = beats.length;
  const measured = await AF.fixCase(mk("benchmark"), { benchmark: true, careerContext: "off" });
  ok(measured.pass && episodes.length === beforeEpisodes && beats.length === beforeBeats, "benchmark mode keeps the real Sandbox verdict but does not write Mind episodes or Core pulses", measured.diff);
  ok(reasonLearns.length === 0, "benchmark mode does not train the Core Reasoner");

  /* the same case from every caller: the same route */
  const a = await AF.fixCase(mk("code")), b = await AF.fixCase(mk("labs")), c = await AF.fixCase(mk("forge"));
  ok(a.pass && b.pass && c.pass, "the Fixer's template fixes the NameError with no model, for every caller", a.diff);
  ok(route(a) === route(b) && route(b) === route(c) && route(a).length > 0, "same case, same Core knowledge: the same route from Code on request, Labs and the Forge", route(a) + " | " + route(b));
  ok(/^[0-9a-f]{6,8}$/.test(a.trace.input) && a.trace.input === b.trace.input && a.trace.mirror === "7" && a.trace.helper === true, "the route records the input, Core's mirror version and the helper switch");
  ok(a.fix.by === "template" && /return a \+ b\n/.test(a.fix.files.find(f => f.path === "main.py").text), "the fix is the template's (" + a.fix.pattern + ")");
  ok(episodes.length === 3 && episodes.every(e => /Repair \((code|labs|forge), python\)/.test(e.prompt) && e.reward === 1 && /"route"/.test(e.reply)), "each repair's route and verdict went to Core as an episode");

  /* a locked test is never changed */
  const lockCase = mk("code"); lockCase.files[0].broken = "def add(a, b):\n    return a - b\n";
  lockCase.error = { tool: "test", exit: 1, text: "Traceback (most recent call last):\n  File \"test_main.py\", line 2, in <module>\n    assert main.add(2, 3) == 5\nAssertionError" };
  const lk = await AF.fixCase(lockCase);
  ok(!lk.fix || lk.fix.files.find(f => f.path === "test_main.py").text === TEST, "a locked test is never changed, even when the error points into it" + (lk.pass ? " (fixed in main.py)" : ""), JSON.stringify(lk.fix && lk.fix.files));

  /* helper off: the templates are skipped, the route says so */
  helper = false;
  const off = await AF.fixCase(mk("labs"));
  ok(!off.pass && off.trace.helper === false && off.trace.steps[0].stage === "helper" && !off.trace.steps.some(s => s.pattern), "with Parallel's helper off in Core no template runs, and the route says why", route(off));
  helper = true;

  /* Code on request's repair goes through the Fixer: a draft with the NameError is fixed by the template */
  W.MeridianWork = global.MeridianWork = { available: () => "1" }; W.MeridianBus = global.MeridianBus = { read: () => null };
  W.FamilyCloud = { seat: () => ({ ok: true, name: "Scripted", model: "s-1" }), cancel() { },
    chat: (msgs) => { const u = msgs[msgs.length - 1].content; const F = (p, t) => "### FILE: " + p + "\n```\n" + t + "\n```\n";
      return Promise.resolve({ ok: true, text: /Write the specification/.test(u) ? "PURPOSE: add\nINTERFACE:\nadd(a, b) -> int\nEXAMPLES:\nadd(2, 3) -> 5\nadd(-1, 1) -> 0\nadd(0, 0) -> 0"
        : /Write the tests FIRST/.test(u) ? F("test_main.py", TEST.trim()) + F("main.py", "def add(a, b):\n    return 0") : /The tests are written and locked/.test(u) ? F("main.py", BUG.trim()) : "no" }); } };
  const r = await C.write("add two numbers", { lang: "python", maxLines: 10, via: "online", engine: true });
  const st = id => (r.report.stages || []).find(s => s.id === id) || {};
  const fixedBy = r.report.attempts.map(x => x.fixedBy).filter(Boolean);
  ok(st("write").status === "PASS" && fixedBy.some(f => /the Fixer \(template/.test(f)), "Code on request: the draft's NameError is fixed by the Fixer's template, not by a model", JSON.stringify(fixedBy) + " " + st("write").detail);
  ok(r.report.attempts.some(x => x.route && x.route.from === "code"), "Code on request keeps the Fixer's route in its report");

  /* the skill card in a part's prompt: the Sandbox's verdict on that part goes back to it, once; no run, no word */
  const told = []; globalThis.MeridianEngines.answer("knowledge", "outcome", (o) => { told.push(o); return { verdict: "kept" }; });
  shown = { text: "RULES", cards: [{ id: "L-11", version: "v1", from: "skill" }] };
  const oneGo = (text) => { W.FamilyCloud.chat = () => Promise.resolve({ ok: true, text: text }); return C.write("add two numbers", { lang: "python", maxLines: 10, via: "online" }); };
  const file = (p, t) => "### FILE: " + p + "\n```\n" + t + "\n```\n", cards = () => told.filter((o) => o.cards).map((o) => o.cards.join() + " " + o.ctx + " " + o.reward).join("|");
  const good = await oneGo(file("main.py", "def add(a, b):\n    return a + b") + file("test_main.py", TEST.trim()));
  ok(good.ok && cards() === "L-11 python 1", "Code on request: the tests passed, so the card in the prompt helped", cards());
  told.length = 0; const bad = await oneGo(file("main.py", "def add(a, b):\n    return None") + file("test_main.py", "import main\nassert main.add(2, 3) == 'never'\nprint('OK')"));
  ok(!bad.ok && cards() === "L-11 python 0", "Code on request: the tests never passed, so it did not", cards());
  told.length = 0; const nothing = await oneGo("I would rather not.");
  ok(!nothing.ok && cards() === "", "Code on request: nothing was run, so nothing is told", cards());
  shown = { text: "", cards: [] };

  /* no model at all: the owner's spec, its examples as tests, a proven program from Core reused only because it passes */
  W.FamilyCloud = null; W.MeridianBus = global.MeridianBus = { read: () => null };
  const SPEC = "PURPOSE: clamp\nINTERFACE:\nclamp(x, lo, hi) -> int\nEXAMPLES:\nclamp(5, 0, 10) -> 5\nclamp(-3, 0, 10) -> 0\nclamp(99, 0, 10) -> 10\nclamp(1, 'a', 3) -> TypeError\nreturns the value limited to the range -> it is limited";
  coreRows = [{ id: "ep-wrong", trust: "VERIFIED", reward: 1, reply: "main.py\n```python\ndef clamp(x, lo, hi):\n    return x\n```" },
              { id: "ep-right", trust: "VERIFIED", reward: 1, reply: "main.py\n```python\ndef clamp(x, lo, hi):\n    return max(lo, min(hi, x))\n```" }];
  const nm = await C.write("clamp a number into a range", { lang: "python", maxLines: 10, engine: true, spec: SPEC });
  const sn = id => (nm.report.stages || []).find(s => s.id === id) || {};
  ok(nm.report.model === "none (no model reachable)" && sn("spec").status === "PASS", "no model: the engine runs on the owner's specification", nm.report.note);
  ok(sn("tests").status === "PASS" && /4 spec examples became checks/.test(sn("tests").detail) && /1 stayed examples/.test(sn("tests").detail), "the examples that are complete calls became checks; the one in words stayed an example", sn("tests").detail);
  const tf = nm.files.find(f => f.path === "test_main.py") || {};
  ok(/# spec example: clamp\(99, 0, 10\) -> 10/.test(tf.text || "") && /except TypeError/.test(tf.text || ""), "each check keeps its example line, an error example checks the error");
  ok(sn("write").status === "PASS" && /ep-right/.test(sn("write").detail) && nm.report.reused.id === "ep-right", "Core's proven program is reused because it passes this spec's tests", sn("write").detail);
  ok(nm.report.drafts.some(d => d.from === "ep-wrong" && !d.ok), "the proven program that fails this spec's tests is not taken (proven elsewhere is not proven here)");
  const none = await C.write("x", { lang: "python", maxLines: 10, engine: true });
  ok(!none.ok && /Write the specification/.test(none.report.note), "no model and no spec: it says what it needs, nothing is invented", none.report.note);
})().then(() => { console.log(fails ? fails + " FAILED of " + n : "all ok (" + n + " checks)"); process.exit(fails ? 1 : 0); }, e => { console.error(e); process.exit(1); });
