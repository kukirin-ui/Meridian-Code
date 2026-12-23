/* The Fixer and the Knowledge engine: everything it knows about an error comes from knowledge.find, the Sandbox's verdict
   goes back to exactly the cards a seat had read, and the seats' order is learned (knowledge.choose). Real programs through
   _localsandbox.js, three scripted seats behind a stand-in Core; the asks are recorded, nothing else of the library is there.
   node tools/check/test_stations.js fixer/autofeed */
"use strict";
const K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
globalThis.window = globalThis;
const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const engine = (n, ctx) => ({ name: n, url: "http://127.0.0.1:808" + n.length % 10, ctx: ctx });
let ENG = Object.assign(engine("qwen-4b", 4096), { helper: engine("moe-15b", 16384), judge: engine("judge-4b", 8192) });
globalThis.MeridianBus = { read: (k) => (k === "prm.engine" ? { data: ENG } : null) };
globalThis.MeridianWork = { available: () => "1" }; globalThis.MeridianData = { available: () => "1" };
const say = {}, asked = [], ROUTE = {};   /* ROUTE: the port and the model Core says answered a job */
globalThis.MeridianJobs = { run: (kind, req) => {
  if (kind === "wake") return Promise.resolve({ ok: true, text: "READY\nUP\n", code: 0, err: "" });
  const user = JSON.parse(req.body).messages[1].content; asked.push({ job: req.job, user: user });
  return Promise.resolve({ ok: true, text: JSON.stringify({ choices: [{ message: { content: say[req.job](user) } }] }), code: 200, err: "", route: ROUTE[req.job] || null });
} };
const SB = require("./_localsandbox.js"); globalThis.MeridianSandbox = SB;
["meridian-clock.js", "meridian-slots.js", "meridian-fix-audit.js", "meridian-diag.js", "meridian-struct.js", "meridian-repair.js", "meridian-diag-fix.js", "meridian-gen.js", "meridian-autofeed.js"].forEach((f) => require(K.web(f)));
const D = globalThis.MeridianDiag, A = globalThis.MeridianAutoFeed, E = globalThis.MeridianEngines;
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };

const finds = [], told = [], chosen = [], models = []; let KNOWN = {}, ORDER = null;
E.answer("knowledge", "find", (i) => { finds.push(i); return Object.assign({ verdict: "found", text: "", used: [], cards: [], fixes: [], lessons: [] }, KNOWN); });
E.answer("knowledge", "outcome", (o) => { told.push(o); return { verdict: "kept" }; });
E.answer("models", "serve", (q) => ({ verdict: "pass", port: q.port, said: "READY\nUP\n" }));
E.answer("models", "outcome", (o) => { models.push(o); return { verdict: "kept" }; });
E.answer("knowledge", "choose", (o) => { chosen.push(o); return o.what === "seat" && ORDER ? ORDER : { verdict: "defaults", order: o.options, rows: {} }; });
const clear = () => [finds, told, chosen, asked].forEach((l) => { l.length = 0; });
const reply = (code) => "CAUSE: x\nFILE main.py\n```python\n" + code + "```";
const BAD = "print(1 +)\n", caseOf = (code, expect) => SB.run({ files: [{ path: "main.py", text: code }], cmd: "python3 main.py" }).then((r) => ({ id: "t" + Math.random().toString(36).slice(2, 8), lang: "python", files: [{ path: "main.py", broken: code }],
  run: { cmd: "python3 main.py" }, expect: expect, error: { tool: "python3", exit: r.exit, text: r.exit === 0 ? "stdout differs\nexpected: " + expect + "\ngot: " + r.out : r.err.slice(-2000) } }));
const cardsTold = () => told.filter((o) => o.cards), seatsTold = () => told.filter((o) => /^seat:/.test(o.action || "")).map((o) => o.action + "=" + o.reward).join();

(async () => {
  /* 1. what the seats read is the ask's answer; the verdict goes back to those cards, once per seat */
  KNOWN = { text: "THE LIBRARY SAYS", used: ["f1", "L-11"], cards: [{ id: "f1", version: "aa", from: "proven" }, { id: "L-11", version: "bb", from: "skill" }] };
  let n = 0; say.fix = () => reply("print(" + (100 + n++) + ")\n"); say.helper = () => reply("print('hello')\n"); say.judge = () => reply("print(9)\n");
  let r = await A._ladder(await caseOf(BAD, "hello\n"), []);
  ok(r.v.pass && r.fix.by === "helper", "the helper fixes what the fixer did not", r.fix.steps);
  const fixer = finds[0], helper = finds[1];
  ok(finds.length === 2 && fixer.proven.lang === "python" && /SyntaxError/.test(fixer.proven.error.text) && /print\(1 \+\)/.test(fixer.proven.slice) && fixer.task === true && /^Python .*SyntaxError/.test(fixer.q), "each seat asks once: the error, the code it is shown", fixer);
  ok(fixer.career === 3 && fixer.skills[0] === "L-11" && fixer.proven.max === 3 && helper.proven.max === 5, "competencies, the language's skill card, up to 3 proven fixes (5 for the helper)", [fixer.skills, fixer.career]);
  ok(fixer.chars === 3072 && helper.chars === 12000, "the room follows the model's own context: 3072 characters at 4k, 12000 at 16k", [fixer.chars, helper.chars]);
  ok(asked.every((a) => /THE LIBRARY SAYS/.test(a.user) && a.user.indexOf("THE LIBRARY SAYS") < a.user.indexOf("Reply in this form")), "the answer stands before the reply form in every prompt");
  ok(cardsTold().length === 2 && cardsTold().every((o) => o.cards.join() === "f1,L-11" && o.ctx === "python") && cardsTold().map((o) => o.reward).join() === "0,1", "the Sandbox's verdict per seat, not per patch: the fixer's cards did not help, the helper's did", cardsTold());
  ok(r.fix.cards.map((c) => c.id + c.version + c.src).join() === "f1aaproven,L-11bbskill", "the fix names the cards of the seat that made it", r.fix.cards);

  /* 2. nothing ran in the Sandbox: nothing is known about the cards, nor about the seat */
  clear(); say.fix = say.helper = say.judge = () => "I am not sure.";
  r = await A._ladder(await caseOf(BAD, "hello\n"), []);
  ok(!r.v.pass && !cardsTold().length && !seatsTold(), "no patch was run: no word about the cards or the seats", told);

  /* 3. a benchmark reads as it always did and teaches nothing */
  clear(); say.fix = () => reply("print('hello')\n");
  let c = await caseOf(BAD, "hello\n"); c.benchmark = true; c.careerContext = "off"; r = await A._ladder(c, []);
  ok(r.v.pass && finds[0].career === 0 && !told.length && !chosen.length, "a benchmark: no competencies when they are switched off, nothing learned, the order as given", { told, chosen });

  /* 4. the seats' order: the given one first, then what knowledge.choose learned for this failure and these models */
  clear(); r = await A._ladder(await caseOf(BAD, "hello\n"), []);
  const ask = chosen.filter((o) => o.what === "seat")[0];
  ok(ask.options.join() === "fixer,helper,judge" && /^python:syntaxerror\|/.test(ask.ctx) && ask.ctx.length <= 64 && seatsTold() === "seat:fixer=1", "asked for this kind of failure; the verdict teaches the seat that tried", [ask, seatsTold()]);
  ok(chosen.filter((o) => o.what === "patch")[0].ctx === "fixer|qwen-4b", "how to ask is learned for the model by its name, not for the seat", chosen);
  const key = ask.ctx; ENG = Object.assign({}, ENG, { helper: engine("other-9b", 8192) }); clear();
  ORDER = { verdict: "learned", order: ["helper", "fixer", "judge"], rows: { fixer: { n: 9, mean: 0.05 }, helper: { n: 9, mean: 0.8 }, judge: { n: 2, mean: 0.05 } } };
  say.fix = say.helper = () => reply("print(3)\n"); say.judge = () => reply("print('hello')\n");
  r = await A._ladder(await caseOf(BAD, "hello\n"), []);
  ok(asked.map((a) => a.job).join() === "helper,judge" && /^templates .* 2 ✗.* · 1 skipped \(it rarely fixes python:syntaxerror on this phone \(5%\).*\) · 3 ✓/.test(r.fix.steps), "learned: the helper first; the seat that fixes 5 % of it is left out; 2 results are too few to leave the judge out", r.fix.steps);
  ok(chosen.filter((o) => o.what === "seat")[0].ctx !== key && seatsTold() === "seat:helper=0,seat:judge=1", "another model in a seat starts its own count", seatsTold());
  clear(); ORDER = { verdict: "learned", order: ["fixer", "helper", "judge"], rows: { fixer: { n: 9, mean: 0.05 }, helper: { n: 9, mean: 0.05 }, judge: { n: 9, mean: 0.05 } } };
  say.fix = () => reply("print('hello')\n"); r = await A._ladder(await caseOf(BAD, "hello\n"), []);
  ok(r.v.pass && r.fix.by === "fixer", "the seat drawn first always tries, however weak: nothing is given up without a try", r.fix.steps);
  ENG = engine("qwen-4b", 8192); clear(); r = await A._ladder(await caseOf(BAD, "hello\n"), []);
  ok(r.v.pass && !chosen.some((o) => o.what === "seat"), "a lone seat has no order to learn");
  ORDER = null;

  /* 4b. the verdict counts for the model that wrote the patch: the one Core names, not the one this page picked for the line */
  ENG = Object.assign(engine("qwen-4b", 4096), { helper: engine("moe-15b", 16384), judge: engine("judge-4b", 8192) }); clear(); models.length = 0;
  ROUTE.fix = { port: 8081, model: "coder-2b", measure: "fix" }; ROUTE.helper = { port: 8080, model: "moe-15b", measure: "helper" };
  let w = 0; say.fix = () => reply("print(" + (200 + w++) + ")\n"); say.helper = () => reply("print('hello')\n");
  r = await A._ladder(await caseOf(BAD, "hello\n"), []);
  ok(r.v.pass && r.fix.model === "helper:moe-15b" && models.length > 1 && models.slice(0, -1).every((o) => o.route.model === "coder-2b" && o.pass === false) && models[models.length - 1].route.model === "moe-15b" && models[models.length - 1].pass === true && models.every((o) => /Sandbox/.test(o.evidence)),
    "every patch the Sandbox ran counts for the model that answered (coder-2b on 8081), not for the line's own (qwen-4b)", models);
  models.length = 0; c = await caseOf(BAD, "hello\n"); c.benchmark = true; await A._ladder(c, []); ok(!models.length, "a benchmark teaches the model record nothing", models);
  delete ROUTE.fix; delete ROUTE.helper;

  /* 4c. what the diagram of the run draws: each patch is a step that runs until the Sandbox judged it, with its change, its
     cards and the model that wrote it; what did not pass is put back; the debugger's view is a stage of its own */
  {
    const rows = [], run = { note: (t, d, ok, k, m) => { rows.push(Object.assign({ t, ok }, m)); }, step: (k, t, d, m) => { rows.push(Object.assign({ t, open: true }, m)); return rows.length; }, done: (id, ok, d, m) => { Object.assign(rows[id - 1], { ok, open: false }, m); } };
    const into = A.stepsInto(run), off = ["try", "fix", "judged", "trace"].map((e) => A.on(e, (d) => into(e, d)));
    KNOWN = { text: "THE LIBRARY SAYS", used: ["f1"], cards: [{ id: "f1", version: "aa", from: "proven" }] }; ORDER = null; ENG = engine("qwen-4b", 8192); ENG.helper = engine("moe-15b", 16384);
    ROUTE.fix = { port: 8081, model: "coder-2b", measure: "fix" }; say.fix = () => reply("print('no')\n"); say.helper = () => reply("print('hello')\n");
    r = await A._ladder(await caseOf(BAD, "hello\n"), []); off.forEach((f) => f && f()); delete ROUTE.fix;
    const p = rows.filter((x) => /^Patch by/.test(x.t)), last = p[p.length - 1];
    ok(r.v.pass && p.length > 1 && p.every((x) => !x.open && typeof x.judged === "boolean" && /^--- a\/main\.py/.test(x.diff)) && p[0].lane === "Fixer" && /coder-2b/.test(p[0].by) && p[0].judged === false && p[0].undone === true && /differs/.test(p[0].out)
      && last.lane === "Helper" && last.judged === true && !last.undone && last.cards[0].id === "f1", "the diagram gets every patch: its stage, model, change, cards and the Sandbox's word", rows);
  }

  /* 5. the fix templates get their proven fixes and lessons the same way */
  clear(); KNOWN = { fixes: [{ id: "f9", kind: "fix", lang: "python", error: { signature: "NameError: name X is not defined" }, wrong: "print(zzz_total)", fixed: "print(6 * 7)" }], lessons: [] };
  say.fix = () => "no";
  r = await A.fixCase(await caseOf("print(zzz_total)\n", "42\n"), {});
  ok(r.pass && r.fix.by === "template" && /replay/.test(r.fix.pattern) && finds[0].q === undefined && finds[0].proven.cards === 12 && finds[0].proven.lessons === 20 && /NameError/.test(finds[0].proven.error.signature), "Core's proven fix is replayed; the shelf was asked for whole cards, without a search for text", [r.fix, finds[0]]);
  ok(!told.some((o) => o.cards), "a template read no cards, so none is praised");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
