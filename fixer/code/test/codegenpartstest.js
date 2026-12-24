/* The audit of 24.12.: a program in parts whose tests share one file name, a part that writes over a proven one, a run after a Stop, tests that
   can never run, no model for a program too big for one go. A stand-in model answers; the stand-in Sandbox judges by the files it is given. */
"use strict";
const K = require("../../../tools/check/testkit.js");
global.window = global;
const store = {}; global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
let hasModel = true;
global.MeridianBus = { read: (p) => (p === "prm.engine" && hasModel ? { data: { url: "http://127.0.0.1:8080", name: "m", ctx: 8192 } } : null), beat() { } };
global.MeridianWork = { available: () => "1", cancel() { } };
let answer = () => "", run = () => ({ ok: true, exit: 0, out: "OK", err: "" }), fixes = [];
global.MeridianJobs = { available: () => true, model: (job, path, body) => Promise.resolve({ ok: true, code: 200, ms: 5, text: JSON.stringify({ choices: [{ message: { content: answer((body.messages || []).map((m) => m.content).join("\n")) } }] }) }) };
global.MeridianSandbox = { run: (q) => Promise.resolve(Object.assign({ ms: 1, phase: "run" }, run(q))) };
if (K.runStandIn) K.runStandIn();
global.MeridianSlots = { code: () => "" };
require(K.web("meridian-code-engine.js")); require(K.web("meridian-codegen.js"));
MeridianEngines.answer("repair", "fix", (q) => { fixes.push(q.editable || []); return { verdict: "fail", files: [], why: "nothing" }; });
MeridianEngines.answer("models", "adapter", () => ({ lora: null }));
const C = global.MeridianCodegen;
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + (typeof x === "string" ? x : JSON.stringify(x)).slice(0, 900) : "")); if (!c) fails++; };
const file = (p, t) => "### FILE: " + p + "\n```js\n" + t + "\n```\n", text = (q, p) => (q.files.filter((f) => f.path === p)[0] || {}).text || "";

(async () => {
  answer = (p) => /too big to write in one go/.test(p) ? "PART a.js | 1000 | first\nPART main.js | 1000 | the program"
    : /Now write part 1/.test(p) ? file("a.js", "exports.a = 1; // proven") + file("test.js", "// tests of a")
    : /Now write part 2/.test(p) ? file("main.js", "exports.m = 2;") + file("a.js", "exports.a = 'written over';") + file("test.js", "BROKEN tests of main") : "";
  run = (q) => /BROKEN/.test(text(q, "test.js")) ? { ok: false, exit: 1, out: "", err: "/x/test.js:1\nBROKEN tests of main\n       ^^^^^\nSyntaxError: Unexpected identifier 'tests'\n    at test.js:1" } : { ok: true, exit: 0, out: "OK", err: "" };
  let r = await C.write("a big program", { lang: "javascript", maxLines: 2000, engine: false });
  ok(r.report.parts.length === 2 && r.report.parts[0].ok === true, "the first part is proven", r.report.note);
  ok(fixes.length > 0 && fixes[0].length === 1 && fixes[0][0] === "test.js", "a new part's broken test is repaired itself, although an earlier part had a test of that name", fixes);
  ok(/proven/.test((r.files.filter((f) => f.path === "a.js")[0] || {}).text), "a part does not write over a file an earlier part proved", r.files);

  /* a run after a Stop, and two at once */
  run = () => ({ ok: true, exit: 0, out: "OK", err: "" }); C.cancel();
  const files = [{ path: "main.js", text: "1" }, { path: "test.js", text: "2" }], one = C.runCode("javascript", files, "x"), two = await C.runCode("javascript", files, "x");
  ok(!two.ok && /Another program/.test(two.why), "a second run does not begin beside the first", two);
  ok((await one).ok === true, "an earlier Stop does not stop the next run", await one);
  ok((await C.runCode("javascript", files, "x")).ok === true, "and the place is free again");
  await C.write("", { lang: "python" });   /* free */

  /* tests of the engine's path that can never check anything */
  answer = (p) => /specification/i.test(p) && !/test_main\.py/.test(p) ? "1. add(a, b) gives the sum.\nExamples:\nadd(1, 2) -> 3\nadd(0, 0) -> 0\nadd(5, 5) -> 10\n" : file("main.py", "def add(a, b):\n    return None") + file("test_main.py", "import nothere\nassert nothere.add(1, 2) == 3");
  run = () => ({ ok: false, exit: 1, out: "", err: "Traceback (most recent call last):\n  File \"/x/test_main.py\", line 1, in <module>\n    import nothere\nModuleNotFoundError: No module named 'nothere'" });
  r = await C.write("add two numbers", { lang: "python", maxLines: 60, engine: true, spec: "add(a, b) gives the sum.\nadd(1, 2) -> 3\nadd(0, 0) -> 0\nadd(5, 5) -> 10" });
  const st = (r.report.stages || []).map((s) => s.name + "=" + s.status).join(" ");
  ok(!r.ok && !/Tests first=PASS/i.test(st) && /could not be made to run|still stop/i.test(r.report.note + JSON.stringify(r.report.stages || [])), "tests that import what is not there are not locked as good ones", st + " " + r.report.note);

  /* no model, and a program too big for one go: an answer in words, no question to a model that is not there */
  hasModel = false; let asked = 0; answer = () => { asked++; return ""; };
  r = await C.write("a big one", { lang: "python", maxLines: 3000, engine: true, spec: "add(a, b) gives the sum.\nadd(1, 2) -> 3\nadd(0, 0) -> 0\nadd(5, 5) -> 10" });
  ok(!r.ok && !asked && !/did not list the parts/.test(r.report.note) && r.report.note.length > 10, "without a model a big program goes the engine's own way, with a clear answer", r.report.note);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
