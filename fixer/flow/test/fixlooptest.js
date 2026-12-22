/* Parallel's fix ladder without a phone (2.6.31): real runs through tests/localsandbox.js, a scripted model.
   Templates (the args pattern, no false progress), the block reply form, seat 1 (model + templates together), repeats and
   Core lessons, the debugger skipped for a program that does not build, "Not fixed" when every seat fails, and the
   generator's kind weights.   node tests/fixlooptest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
const path = require("path");   /* the audit chain (fixer/audit) is loaded first, as Parallel does: no repair is sent without it */
globalThis.window = globalThis;
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const SB = require("./_localsandbox.js"); globalThis.MeridianSandbox = SB;
["meridian-fix-audit.js", "meridian-diag.js", "meridian-struct.js", "meridian-repair.js", "meridian-diag-fix.js", "meridian-gen.js", "meridian-autofeed.js"].forEach(f => require(__K.web(f)));
const M = globalThis.MeridianRepair, D = globalThis.MeridianDiag, A = globalThis.MeridianAutoFeed;
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x ? "  | " + x : "")); if (!c) fails++; };
const GCD = "def gcd(a, b):\n    if b == 0:\n        return a\n    else:\n        return gcd(a % b, b)\n\nprint(gcd(35, 21))\n";
const caseOf = (code, expect) => SB.run({ files: [{ path: "main.py", text: code }], cmd: "python3 main.py" }).then(r => ({ id: "gen-python-t" + Math.random().toString(36).slice(2, 6), lang: "python", size: 10,
  files: [{ path: "main.py", broken: code }], run: { cmd: "python3 main.py" }, expect, faults: [{ kind: "wrong_operator" }],
  error: r.exit === 0 ? { tool: "diff", exit: 0, text: "exit 0, but stdout differs\nexpected: " + expect.trim() + "\ngot:      " + r.out.trim() } : { tool: "python3", exit: r.exit, text: r.err.slice(-2000) } }));

(async () => {
  /* 1. templates: swapped arguments fixed; a crash that turns into a wrong output is not progress */
  let c = await caseOf(GCD, "7\n"), prog = 0;
  let res = await M.repair(c, { onTry: t => { if (t.progress) prog++; } });
  ok(res.ok && /args/.test(res.pattern), "templates fix gcd's swapped arguments", res.pattern + ", " + res.tries + " runs");
  ok(prog === 0 && !res.best, "no crash -> wrong output counted as progress", prog + " progress runs");
  ok(M.changeKey("x = n - 1", "x = n - 2") !== M.changeKey("x = n - 1", "x = n"), "numbers count in a change key");
  ok(M.changeKey("  a  =  1", "  a = 1") === "", "spacing inside a line is not a change");

  /* 2. the block reply form */
  c = await caseOf(GCD, "7\n");
  const ctx = await D.fix.prepare(c, {});
  const fixed = GCD.replace("gcd(a % b, b)", "gcd(b, a % b)");
  let p = D.fix.parse("CAUSE: swapped\nFILE main.py\n```python\n" + fixed + "```", ctx);
  ok(ctx.mode === "whole" && p.edits.length === 1 && p.cause === "swapped", "FILE block read whole");
  p = D.fix.parse("```python\n" + fixed.split("\n").map((l, i) => (i + 1) + "| " + l).join("\n") + "\n```", ctx);
  ok(p.edits.length === 1 && p.edits[0].lines[0] === "def gcd(a, b):", "a lone block is the one file; copied line numbers come off");
  ok(D.fix.parse("CAUSE: x\nFILE main.py\n```json\n{\"a\":1}\n```", ctx).edits.length === 0, "a block in another language is refused");
  ok(!/"regions"|json/i.test(ctx.p.user.slice(-400)) && /FILE <file name>/.test(ctx.p.user), "the reply form holds no JSON and no code");
  ok(/^root ::= "CAUSE: "/.test(ctx.p.grammar) && /"FILE main.py"/.test(ctx.p.grammar), "a grammar for llama-server");

  /* 3. seat 1: a model patch that fixes the call but leaves an off-by-one is finished by the templates */
  const TWO = "def total(xs):\n    s = 0\n    for i in range(len(xs) - 1):\n        s = s + xs[i]\n    return s\n\nprint(totl([1, 2, 3]))\n";
  c = await caseOf(TWO, "6\n");
  const half = TWO.replace("totl(", "total(");
  const asked = [];
  D.fix.setModel(q => { asked.push(q); return "CAUSE: typo\nFILE main.py\n```python\n" + half + "```"; });
  const steps = []; const off = A.on("try", t => steps.push(t.note));
  const r1 = await A._ladder(c, []);
  ok(r1.v.pass && /templates finished it/.test(r1.fix.note), "seat 1: the templates finish the model's patch", r1.fix.steps);

  /* 4. every seat fails: Not fixed, repeats are not run, lessons and attempts reach the next seat */
  const BAD = "print(1 +)\n";
  c = await caseOf(BAD, "hello world\n");
  asked.length = 0;
  let k = 0;
  D.fix.setModel(q => { asked.push(q); return "CAUSE: x\nFILE main.py\n```python\nprint(1 + " + (k++ % 2 ? 5 : 0) + ")\n```"; });
  const lessons = [{ kind: "lesson", lang: "python", wrong: "print(1 +)", tried: "print(1 + 5)", outcome: "output" }];
  const r2 = await A._ladder(c, lessons);
  ok(!r2.v.pass, "nothing passes: the case stays not fixed", r2.fix.steps);
  ok(/repeat/.test(r2.fix.steps || ""), "a repeated change is not run again", r2.fix.steps);
  ok(/print\(1 \+ 5\)/.test(asked[0].user), "Core's lessons go into the prompt");
  ok(steps.some(s => /does not build/.test(s || "")), "a program that does not parse skips the debugger");
  ok(/^templates ✗ · debugger [^·]+ · 1 /.test(r2.fix.steps || ""), "only seat 1 is set: templates, debugger, then seat 1 and nothing for 2 or 3", r2.fix.steps);
  /* 5. how to ask is learned per model: with the failed attempts in the request or without them, at which temperature */
  const told = [], chosen = [], E = globalThis.MeridianEngines;
  E.answer("knowledge", "outcome", o => { told.push(o); return { verdict: "kept" }; });
  E.answer("knowledge", "choose", o => { chosen.push(o); return { verdict: "learned", order: ["0.9 fresh", "0.2 again"].concat(o.options.filter(x => x !== "0.9 fresh" && x !== "0.2 again")) }; });
  c = await caseOf("print(1 +)\n", "2\n"); asked.length = 0;
  D.fix.setModel(q => { asked.push(q); return "CAUSE: x\nFILE main.py\n```python\nprint(1 + 7)\n```"; });
  const hist = [{ by: "line 1", files: [{ path: "main.py", text: "print(1 + 5)\n" }], error: "expected 2, got 6" }];
  const l5 = await D.fixCandidates(c, 2, { history: hist });
  ok(chosen[0].what === "patch" && chosen[0].options.join() === "0.2 again,0.6 again,0.9 again,0.2 fresh,0.6 fresh,0.9 fresh" && !!chosen[0].ctx, "the ways and this model's name go to knowledge.choose", chosen[0]);
  ok(asked[0].temperature === 0.9 && !/print\(1 \+ 5\)/.test(asked[0].user) && asked[1].temperature === 0.2 && /print\(1 \+ 5\)/.test(asked[1].user), "the first way asks afresh, the second with what failed", asked.map(x => x.temperature));
  D.fix.modelIntelligence.wayOutcome(l5[0], { pass: true }); D.fix.modelIntelligence.wayOutcome(l5[0], { error: "no Sandbox" });
  ok(told.length === 1 && told[0].action === "patch:0.9 fresh" && told[0].reward === 1 && told[0].ctx === chosen[0].ctx, "the Sandbox's verdict teaches that way; an error teaches nothing", told);
  chosen.length = 0; c.benchmark = true; await D.fixCandidates(c, 1, { history: hist });
  ok(!chosen.length && asked[asked.length - 1].temperature === 0.2, "a benchmark always asks the same way");
  D.fix.setModel(null);

  /* 5. no model at all: the templates and the debugger still run, and the case is honestly not fixed */
  const LOOP = "def last(xs):\n    i = 0\n    while i < len(xs):\n        i = i + 1\n    return xs[i]\n\nprint(last([4, 5, 6]))\n";
  c = await caseOf(LOOP, "6\n"); steps.length = 0;
  ok(!D.fix.roles().fixer && !D.fix.roles().helper && !D.fix.roles().judge, "no model seat is set up");
  const r3 = await A._ladder(c, []);
  ok(!r3.v.pass && /Not fixed/.test(r3.v.diff) && /no model \(.{10,}\)/.test(r3.fix.steps) && /No model could try it: [a-z]/.test(r3.v.diff), "no models: Not fixed, with the exact cause", r3.fix.steps);
  ok(steps.some(s => /debugger runs the program/.test(s || "")), "no models: the debugger still runs on its own");
  off();

  await globalThis.MeridianFixAudit.record({ kind: "sandbox-start", runId: "sandbox-test-1", language: "python", fileCount: 1, lines: 3, commandHash: "test-hash" });
  await globalThis.MeridianFixAudit.record({ kind: "sandbox-finish", runId: "sandbox-test-1", language: "python", ok: true, phase: "run", exit: 0, durationMs: 12 });
  ok(globalThis.MeridianFixAudit.read().some(x => x.kind === "sandbox-start") && globalThis.MeridianFixAudit.read().some(x => x.kind === "sandbox-finish"), "audit ledger accepts Sandbox lifecycle events");

  const auditRows = globalThis.MeridianFixAudit.read();
  ok(auditRows.some(x => x.kind === "attempt-start") && auditRows.some(x => x.kind === "attempt-finish"), "audit records every model repair attempt lifecycle", auditRows.length + " events");
  const auditCheck = await globalThis.MeridianFixAudit.verify();
  ok(auditCheck.ok && auditCheck.count === auditRows.length, "audit hash chain verifies end-to-end", JSON.stringify(auditCheck));
  const tampered = auditRows.slice(); tampered[0] = Object.assign({}, tampered[0], { role: "tampered" });
  localStorage.setItem("md-audit-v2", JSON.stringify(tampered));
  const tamperCheck = await globalThis.MeridianFixAudit.verify();
  ok(!tamperCheck.ok && tamperCheck.reason === "hash-mismatch", "audit detects modified historical records", JSON.stringify(tamperCheck));

  /* 6. the generator's kind weights: drawn with the case's own rng */
  ok(typeof A.steer === "function" && typeof A.steer().langs === "object", "Auto feed steers the generator");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });


/* 2.6.34 full checks */
ok(typeof M.similarity === "function", "similarity");
ok(M.similarity("x = foo(1)", "y = bar(2)") > 0.4, "structural match across names");
ok(typeof M.mineTemplates === "function", "mineTemplates");
var proven = [
  {id:"c1", proven:true, wrong:"x = 1", fixed:"x = 2"},
  {id:"c2", proven:true, wrong:"y = 1", fixed:"y = 2"},
  {id:"c3", proven:true, wrong:"print(a)", fixed:"print(b)"}
];
var mined = M.mineTemplates(proven);
ok(mined.length === 1 && mined[0].covered.length === 2, "mines only matching proven shapes");
ok(typeof M.ochiai === "function", "ochiai");
ok(M.ochiai(3, 1, 4) > 0.7, "ochiai score");
ok(typeof M.rankCards === "function" && typeof M.topSimilar === "function", "rank + topSimilar");
var top = M.topSimilar("x = 1", proven, 2);
ok(top.length >= 1 && top[0].score >= top[top.length-1].score, "topSimilar ordered");

ok(typeof M.top3ForSeat === "function", "top3ForSeat");
ok(typeof M.proposeMined === "function", "proposeMined");
ok(typeof M.seatContext === "function", "seatContext");
