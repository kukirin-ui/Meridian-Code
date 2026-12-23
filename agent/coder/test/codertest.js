/* The Coder on a real project folder: coder.py runs in a real shell (a stand-in for Termux, its own home folder) and a
   scripted model answers. It gathers by itself, plans, reads, a wrong edit is refused, a syntax-breaking edit is put back,
   finish waits for a passing check, the owner allows or refuses, a second model reviews, the outcome goes to Core, Undo
   puts everything back, and nothing outside the project folder is read.   node tools/check/test_stations.js agent/coder */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "..", "library", "search", "web", "meridian-struct.js"));   /* the family's Ochiai */
require(path.join(__dirname, "..", "..", "..", "kernel", "model-tools", "web", "meridian-tools.js"));
require(path.join(__dirname, "..", "web", "meridian-coder.js"));
const C = globalThis.MeridianCoder, F0 = C.form();
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 600) : "")); if (!c) fails++; };

/* ---------------------------------------------------------------- the reply form */
let p = F0.parse("<think>hmm</think>\n```\nTOOL: read\nPATH: src/a.py\nFROM: 3\nTO: 9\n```");
ok(p.tool === "read" && p.args.path === "src/a.py" && p.args.from === "3" && p.args.to === "9", "a read, with thinking and a code fence around it", p);
p = F0.parse("TOOL: edit\nPATH: calc.py\n<<<<<<< SEARCH\n    return a - b\n=======\n    return a + b\n>>>>>>> REPLACE\nTOOL: finish");
ok(p.tool === "edit" && p.args.search === "    return a - b" && p.args.replace === "    return a + b", "an edit's SEARCH/REPLACE block; only the first call counts", p);
p = F0.parse("TOOL: write\nPATH: new.py\n<<<<<<< CONTENT\nprint(1)\n>>>>>>> END");
ok(p.tool === "write" && p.args.text === "print(1)\n", "a new file", p);
ok(F0.parse("TOOL: rm\nPATH: x").error === "there is no tool rm" && F0.parse("I will read the file").error && F0.parse("TOOL: read").error === "read needs PATH:", "not a tool call is said, never guessed");
p = F0.parse("WHY: I need to know who calls it.\nTOOL: uses\nNAME: total");
ok(p.tool === "uses" && p.args.name === "total" && p.why === "I need to know who calls it.", "uses gets its NAME (its field was unknown to the reader, so the tool never worked), and the reason is kept", p);
ok(F0.parse("TOOL: uses\nTEXT: total").args.name === "total", "the one value it gave under a neighbour's name is taken");
p = F0.parse("TOOL: edit\nPATH: a.js\n<<<<<<< SEARCH\n// ===== part one =====\nlet a = 1;\n=======\n// ===== part one =====\nlet a = 2;\n>>>>>>> REPLACE");
ok(p.args.search === "// ===== part one =====\nlet a = 1;" && p.args.replace === "// ===== part one =====\nlet a = 2;", "a line of code with ===== in it is code, not the mark in the middle", p);
{ /* what the model reads, what is read back and the grammar are one thing: every tool, written as the sheet says, fits both */
  const fits = require("../../../tools/check/testkit.js").gbnf(F0.grammar());
  const SAY = { path: "a/b.py", from: "3", to: "9", depth: "2", text: "x", words: "a b", name: "f", "function": "g", cmd: "ls -la", step: "2", question: "Which one?", summary: "ok", url: "https://a.org/x", language: "python", expression: "1+2", web: "yes" };
  const bad = F0.names.filter((n) => {
    const head = F0.text.split("\n").filter((l) => new RegExp("^" + n + "( |$)").test(l))[0], fields = (head.slice(n.length).match(/\b[A-Z]{3,}\b|\bTO\b/g) || []);
    const L = fields.filter((f) => SAY[f.toLowerCase()] !== undefined && !(f === "JAR" || f === "DEX" || f === "APK")).map((f) => f + ": " + SAY[f.toLowerCase()]);
    const block = n === "edit" ? "\n<<<<<<< SEARCH\n==\na\n=======\n>> b\n\n>>>>>>> REPLACE" : n === "write" || n === "run_code" ? "\n<<<<<<< CONTENT\n# ===\nprint(1)\n>>>>>>> END" : "";
    const say = "WHY: to see\nTOOL: " + n + L.map((x) => "\n" + x).join("") + block, r = F0.parse(say);
    return !(r.tool === n && fits(say) && L.every((x) => r.args[x.split(": ")[0].toLowerCase()] !== undefined));
  });
  ok(!bad.length && F0.names.length === 20, "each of the 20 tools, written as its line says, is read back whole and allowed by the grammar", bad);
  ok(!fits("TOOL: rm\nPATH: x") && !fits("TOOL: read") && !fits("TOOL: read\nPATH: a\nFROM: ten") && !fits("I will read it") && !fits("TOOL: check\nRESULT: it passes") && !fits("TOOL: edit\nPATH: a\n<<<<<<< SEARCH\na\n=======\nb\n>>>>>>> REPLACE\nTOOL: finish"),
    "the grammar allows no unknown tool, no missing field, no word for a number, and nothing after the call (no invented result)");
}

/* ---------------------------------------------------------------- a real folder, a real shell */
const home = fs.mkdtempSync(path.join(os.tmpdir(), "coder-"));
const proj = path.join(home, "projects", "calc");
function fresh() {
  fs.rmSync(proj, { recursive: true, force: true }); fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, "calc.py"), "def add(a, b):\n    return a - b\n\n\ndef mul(a, b):\n    return a * b\n");
  fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\nCheck: python3 -c \"import calc; assert calc.add(2, 3) == 5 and calc.mul(2, 3) == 6\" && echo PASS\n");
  fs.writeFileSync(path.join(proj, "test_calc.py"), "import calc\n\ndef test_add():\n    assert calc.add(2, 3) == 5\n\ndef test_mul():\n    assert calc.mul(2, 3) == 6\n\ndef test_add_zero():\n    assert calc.add(0, 4) == 4\n");
}
fs.writeFileSync(path.join(home, "secret.txt"), "not for the model\n");
const ran = [];
function env(replies, extra) {
  const asked = [], records = [], learned = [], fixes = [];
  return {
    asked: asked, records: records, learned: learned, fixes: fixes,
    job: function (cmd) {
      ran.push(cmd);
      try { return Promise.resolve({ out: cp.execSync(cmd, { shell: "/bin/sh", env: Object.assign({}, process.env, { HOME: home }), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), code: 0 }); }
      catch (e) { return Promise.resolve({ out: String(e.stdout || "") + String(e.stderr || ""), code: e.status || 1 }); }
    },
    ask: function (job, body) {
      asked.push({ job: job, body: body });
      if (extra && extra.ask) { const r = extra.ask(job, body); if (r) return Promise.resolve(r); }
      if (job === "judge") return Promise.resolve({ ok: true, text: "OK" });
      if (/^You fix code\. Reply with the change as one or more edit blocks/.test(body.messages[0].content)) {
        const pp = extra && extra.patches && extra.patches.shift();
        return Promise.resolve({ ok: true, text: pp === undefined ? "no patch in the script" : pp });
      }
      if (/You write ONE small program that reproduces/.test(body.messages[0].content)) {
        const rr = extra && extra.repro && extra.repro.shift();
        return Promise.resolve({ ok: true, text: rr === undefined ? "NONE: the script gives no reproduction" : rr });
      }
      if (/You plan coding work/.test(body.messages[0].content)) return Promise.resolve({ ok: true, text: "1. Read calc.py\n2. Fix add\n3. Run the check" });
      const r = replies.shift();
      return Promise.resolve(r === undefined ? { ok: true, text: "TOOL: finish\nSUMMARY: out of script" } : { ok: true, text: r });
    },
    cards: function () { return Promise.resolve("CARD c1 [VERIFIED] add returns the sum"); },
    ctx: function () { return (extra && extra.ctx) || 32768; },
    answer: function (n) { return Math.min(Math.max(1, n), 65536); },
    rank: function (f, p, t) { return globalThis.MeridianStruct.ochiai(f, p, t); },
    outcome: function (o) { records.push({ port: "evr.outcome", data: o }); },
    models: [], modelOutcome: function (o) { this.models.push(o); },
    learn: function (card) { learned.push(card); return { card: { id: "L-" + learned.length } }; },
    fix: function (card) { fixes.push(card); return Promise.resolve("F-" + fixes.length); },
    /* the page hands in MeridianRepair.change; this stand-in finds the same smallest changed span */
    change: function (b, a) {
      const f = b[0], x = f.text.split("\n"), y = a[0].text.split("\n"); let i = 0; while (i < x.length && x[i] === y[i]) i++;
      let ea = x.length - 1, eb = y.length - 1; while (ea >= i && eb >= i && x[ea] === y[eb]) { ea--; eb--; }
      return { file: f.path, line: i + 1, lines: [i + 1, Math.max(i + 1, ea + 1)], wrong: x.slice(i, ea + 1).join("\n"), fixed: y.slice(i, eb + 1).join("\n") };
    }
  };
}
const ROOT = "~/projects/calc";
const READ = "TOOL: read\nPATH: calc.py";
const WRONG = "TOOL: edit\nPATH: calc.py\n<<<<<<< SEARCH\n    return a minus b\n=======\n    return a + b\n>>>>>>> REPLACE";
const FIX = "TOOL: edit\nPATH: calc.py\n<<<<<<< SEARCH\nreturn a - b\n=======\nreturn a + b\n>>>>>>> REPLACE";
const BREAK = "TOOL: edit\nPATH: calc.py\n<<<<<<< SEARCH\n    return a * b\n=======\n    return (a * b\n>>>>>>> REPLACE";

(async function () {
  /* 1 everything automatic: the whole path */
  fresh();
  let e = env([READ, "TOOL: read\nPATH: ../../secret.txt", WRONG, BREAK, FIX, "TOOL: tick\nSTEP: 2", "TOOL: finish\nSUMMARY: add adds"]);
  let s = C.session({ root: ROOT, task: "fix add in calc.py so it returns the sum", mode: "all" }, e);
  let st = await s.start();
  const msgs = s._msgs(), all = msgs.map((m) => m.content).join("\n");
  ok(st.status === "done" && /add adds/.test(st.note), "the run ends done, with the model's summary", st.note);
  ok(fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a + b"), "the file is fixed");
  ok(/PROJECT NOTES \(MERIDIAN\.md\)/.test(msgs[1].content) && /calc\.py \(\d+ lines\)/.test(msgs[1].content) && /1: def add/.test(msgs[1].content) && /FILES THE TASK POINTS AT: [^\n]*\bcalc\.py/.test(msgs[1].content) && /CARD c1/.test(msgs[1].content), "gathered without a model: notes, the map with definitions, the files the task points at, the cards", msgs[1].content.slice(0, 900));
  ok(/import 1: calc/.test(msgs[1].content), "the map records the import that is really on line 1 of test_calc.py");
  ok(/CHECK NOW \(before your changes\): fails/.test(msgs[1].content), "the check ran before any change, and failed");
  ok(st.plan.length === 3 && st.plan[1].done && !st.plan[0].done, "the plan is the task list; tick marks a step", st.plan);
  ok(/outside the project folder: \.\.\/\.\.\/secret\.txt/.test(all) && !/not for the model/.test(all), "nothing outside the project folder is read");
  ok(/edit refused: (the SEARCH text is not in the file|refused: search text not found)/.test(all), "an edit that matches nothing is refused, with the reason");
  ok(/the edit was put back: it breaks the file's syntax: line \d+/.test(all) && fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a * b"), "an edit that breaks the syntax is put back by itself");
  ok(st.turns.length === 1 && /-    return a - b\n\+    return a \+ b/.test(st.changed["calc.py"]), "the fix kept its indentation (matched with indentation ignored) and is one undoable change", st.changed["calc.py"]);
  ok(st.lastCheck && st.lastCheck.ok && /PASS/.test(st.lastCheck.out), "finish ran the check after the last change: it passes");
  ok(e.asked.some((a) => a.job === "judge") && st.review === "OK", "a second model (judge) reviewed the diff");
  ok(e.asked.filter((a) => a.job === "agent").length >= 2 && e.asked.every((a) => a.job === "agent" || a.job === "judge"), "only jobs are named: agent plans and edits, judge reviews");
  ok(e.records.length === 1 && e.records[0].port === "evr.outcome" && e.records[0].data.reward === 1 && e.records[0].data.action === "coder:run" && e.records[0].data.learner === undefined, "the outcome goes to Core, without a name of its own (Core knows the app)", e.records);
  ok(/WHERE THE FAILING TESTS POINT:\nOchiai, from 2 failing and 1 passing tests[\s\S]*\ncalc\.py:2  1\.00  return a - b/.test(msgs[1].content) && /Failing: test_calc\.py::test_add, test_calc\.py::test_add_zero/.test(msgs[1].content), "the check failed, so each test ran alone and the faulty line came first (Ochiai), before the model read anything", (msgs[1].content.match(/WHERE[\s\S]{0,400}/) || [""])[0]);
  ok(e.learned.length === 1 && e.learned[0].category === "code" && /-    return a - b/.test(e.learned[0].method) && /check passed/.test(e.learned[0].evidence) && st.card === "L-1", "the check passed after the change, so it is a proven card", e.learned);
  const turnAsk = e.asked.filter((a) => a.job === "agent" && a.body.messages.length > 2)[0].body;
  ok(turnAsk.max_tokens > 20000 && turnAsk.max_tokens <= 65536 && e.asked.filter((a) => a.job === "judge")[0].body.max_tokens === 120, "a turn may answer what the model's 32k context leaves (under the 64k ceiling); the review stays short", turnAsk.max_tokens);
  /* the proven fix on the shelf the Fixer and Rust's rule mining read (Core's Library): wrong -> fixed, its failure, its test */
  const fid = await st.fixing, fx = e.fixes[0] || {};
  ok(fid === "F-1" && fx.kind === "fix" && fx.tier === "proven" && fx.source === "coder" && fx.lang === "python" && fx.file === "calc.py" && fx.line === 2
    && /return a - b/.test(fx.wrong) && /return a \+ b/.test(fx.fixed) && !/test_calc/.test(fx.file) && /assert|Error|fail/i.test(fx.error.signature) && fx.test.cmd && st.fixId === "F-1",
    "the fix is also kept as a proven fix in Core's Library, the Fixer's shape: wrong, fixed, the failure, the test", fx);
  await s.undoAll();
  ok(fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a - b"), "Undo all puts the file back");

  /* 2 finish before the work: refused while the check fails */
  fresh();
  e = env(["TOOL: finish\nSUMMARY: nothing to do", READ, FIX, "TOOL: finish\nSUMMARY: fixed"]);
  st = await C.session({ root: ROOT, task: "fix add", mode: "all" }, e).start();
  ok(st.status === "done" && e.asked.some((a) => a.job === "agent" && /finish refused: the check fails/.test(JSON.stringify(a.body.messages))), "finish is refused while the check fails, and the model is told why");

  /* 3 the owner decides: an edit waits for Allow with its diff, a command waits too; No is said to the model */
  fresh();
  const seen = [];
  e = env([READ, FIX, "TOOL: run\nCMD: rm -rf /", "TOOL: finish\nSUMMARY: fixed"]);
  s = C.session({ root: ROOT, task: "fix add", mode: "ask", onChange: function (x) {
    if (!x.pending || seen.indexOf(x.pending) >= 0) return;
    seen.push(x.pending); const pd = x.pending;
    setTimeout(function () { s.allow(!/rm -rf/.test(pd.title)); }, 0);
  } }, e);
  st = await s.start();
  const edit = seen.filter((x) => x.kind === "edit")[0], cmds = seen.filter((x) => x.kind === "run").map((x) => x.title);
  ok(edit && /Change calc\.py/.test(edit.title) && /\+    return a \+ b/.test(edit.preview), "an edit waits for Allow and shows its diff first", seen);
  ok(cmds.some((t) => /rm -rf/.test(t)) && cmds.filter((t) => /Run the project's check/.test(t)).length >= 2, "commands wait too, the project's check included", cmds);
  ok(/the owner said no to this command/.test(JSON.stringify(s._msgs())) && st.status === "done", "No is said to the model, and the work goes on");

  /* 4 a server that takes no grammar: dropped once, the run goes on */
  fresh();
  let refused = 0;
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"], { ask: function (job, body) { if (job === "agent" && body.grammar) { refused++; return { ok: false, why: "HTTP 400: failed to parse grammar" }; } } });
  st = await C.session({ root: ROOT, task: "fix add", mode: "all" }, e).start();
  ok(refused === 1 && st.status === "done" && !st.grammar, "a refused grammar is dropped once and the run goes on");

  /* 4b the check's verdict counts for the model Core says did the run; a run nobody judged counts for none */
  const RT = { port: 8081, model: "coder-2b", measure: "code" };
  fresh(); let q = [READ, FIX, "TOOL: finish\nSUMMARY: ok"]; e = env([], { ask: (job) => (job === "agent" && q.length ? { ok: true, text: q.shift(), route: RT } : null) });
  st = await C.session({ root: ROOT, task: "fix add", mode: "all" }, e).start();
  ok(st.status === "done" && e.models.length === 1 && e.models[0].route.model === "coder-2b" && e.models[0].pass === true && /check passed/.test(e.models[0].evidence), "a proven run is told for the model that did it", [st.status, st.note, e.models]);
  fresh(); q = [READ, "TOOL: finish\nSUMMARY: nothing to do"]; e = env([], { ask: (job) => (job === "agent" && q.length ? { ok: true, text: q.shift(), route: RT } : null) });
  await C.session({ root: ROOT, task: "fix add", mode: "all" }, e).start();
  ok(!e.models.some((o) => o.pass), "a run without a judged change praises no model", e.models);

  /* 5 a model that cannot keep the form stops the run, it is not guessed */
  fresh();
  st = await C.session({ root: ROOT, task: "fix add", mode: "all" }, env(["I think we should fix it", "Sure!", "Let me look"])).start();
  ok(st.status === "failed" && /three replies that were not a tool call/.test(st.note) && st.outcome === undefined, "three replies outside the form stop the run", st.note);

  /* 5b no check in the notes: done, but no card (nothing proves the change) */
  fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\n");
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  st = await C.session({ root: ROOT, task: "fix add", mode: "all" }, e).start();
  ok(st.status === "done" && !e.learned.length && st.log.some((l) => /No card: the project has no check/.test(l.title)), "with no check there is no card, and it says why");
  ok(e.records.length === 1 && e.records[0].data.reward === 0 && /syntax checked only/.test(e.records[0].data.evidence), "an unproven run is not rewarded: Core learns 0, with why", e.records);

  /* 5c the model asks where the fault is; a small model's context keeps the conversation small */
  fresh();
  e = env(["TOOL: locate", READ, FIX, "TOOL: locate", "TOOL: finish\nSUMMARY: ok"], { ctx: 4096 });
  s = C.session({ root: ROOT, task: "fix add", mode: "all" }, e); st = await s.start();
  const all5 = JSON.stringify(s._msgs());
  ok(/RESULT of locate:\\nOchiai/.test(all5) && /all 3 tests pass; nothing to rank/.test(all5), "locate on request: ranked lines, then nothing to rank once fixed", all5.slice(0, 300));
  ok(e.asked.filter((a) => a.job === "agent" && a.body.messages.length > 2).every((a) => a.body.max_tokens <= 4096), "a 4k model is never asked for more than its context");

  /* 6 the page: two tabs, Code on request in Write new */
  const h = C.html({ writeNew: '<section id="gncode">CG</section>' });
  ok(/data-cd-tab="project"/.test(h) && /data-cd-tab="new"/.test(h) && /<section id="cdnew" hidden><section id="gncode">CG<\/section>/.test(h) && /data-cd-start/.test(h) && /data-cd-diagram/.test(h) && /data-cd-classes/.test(h) && /Ask before every change/.test(h), "the page: Work on a project, and Write new holding Code on request");

  /* 7 a whole file larger than one job: sent in parts */
  fresh();
  const big = "x = 1\n".repeat(16000);
  e = env(["TOOL: write\nPATH: big.py\n<<<<<<< CONTENT\n" + big + ">>>>>>> END", READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  ran.length = 0;
  st = await C.session({ root: ROOT, task: "fix add", mode: "all" }, e).start();
  ok(fs.readFileSync(path.join(proj, "big.py"), "utf8") === big && ran.every((c) => c.length < 100000), "a file larger than one job goes in parts, every job under the runner's limit");

  /* 8 other languages: the real compiler's fault puts the edit back; a missing compiler is not an invented fault */
  const pyFile = path.join(home, "coder.py");
  fs.writeFileSync(pyFile, C.SCRIPT);
  function have(bin) { try { cp.execSync("command -v " + bin, { shell: "/bin/sh", stdio: "ignore" }); return true; } catch (e) { return false; } }
  function coderOp(root, op, obj) {
    const b64 = Buffer.from(JSON.stringify(Object.assign({ root: root }, obj))).toString("base64");
    let out = "";
    try { out = cp.execSync("python3 " + JSON.stringify(pyFile) + " " + op + " " + b64, { env: Object.assign({}, process.env, { HOME: home }), encoding: "utf8" }); }
    catch (e) { out = String(e.stdout || ""); }
    try { return JSON.parse(out); } catch (e2) { return { ok: false, why: out || String(e2.message || e2) }; }
  }
  const jdir = path.join(home, "projects", "j");
  fs.mkdirSync(jdir, { recursive: true });
  const javaOk = "public class A {\n    public static void main(String[] a) { System.out.println(1); }\n}\n";
  fs.writeFileSync(path.join(jdir, "A.java"), javaOk);
  if (have("javac")) {
    let syn = coderOp("~/projects/j", "syntax", { paths: ["A.java"] });
    ok(syn.ok === true && !syn.bad["A.java"], "javac accepts a sound Java file", syn);
    let ed = coderOp("~/projects/j", "edit", { path: "A.java", search: "System.out.println(1);", replace: "System.out.println(1", turn: 9 });
    ok(ed.ok === false && /put back/.test(ed.why || "") && fs.readFileSync(path.join(jdir, "A.java"), "utf8") === javaOk, "a Java edit javac rejects is put back, with javac's own words", ed.why);
  } else ok(true, "javac is not on this machine: Java is not given an invented fault");
  const cdir = path.join(home, "projects", "c");
  fs.mkdirSync(cdir, { recursive: true });
  const cOk = "int add(int a, int b) { return a + b; }\n";
  fs.writeFileSync(path.join(cdir, "add.c"), cOk);
  if (have("gcc") || have("clang")) {
    let ed = coderOp("~/projects/c", "edit", { path: "add.c", search: "return a + b;", replace: "return a + b", turn: 9 });
    ok(ed.ok === false && /put back/.test(ed.why || "") && fs.readFileSync(path.join(cdir, "add.c"), "utf8") === cOk, "a C edit the C compiler rejects is put back", ed.why);
  } else ok(true, "no C compiler on this machine: C is not given an invented fault");
  const rdir = path.join(home, "projects", "r");
  fs.mkdirSync(rdir, { recursive: true });
  fs.writeFileSync(path.join(rdir, "a.rs"), "fn main() { let x = 1; }\n");
  let red = coderOp("~/projects/r", "edit", { path: "a.rs", search: "let x = 1;", replace: "let x = 1", turn: 9 });
  if (have("rustc")) ok(red.ok === false && /put back/.test(red.why || "") && /let x = 1;/.test(fs.readFileSync(path.join(rdir, "a.rs"), "utf8")), "a Rust edit rustc rejects is put back", red.why);
  else { const rustText = fs.readFileSync(path.join(rdir, "a.rs"), "utf8"); ok(red.ok === true && /let x = 1/.test(rustText) && !/let x = 1;/.test(rustText), "without rustc a Rust edit is kept: no invented parser", { result: red, file: rustText }); }

  /* 10 Ochiai for the other languages, the same rule: a line only a failing test ran is named, and a missing tool invents nothing */
  function rank(dir, file, line) {
    const loc = coderOp(dir, "locate", { seconds: 60 });
    const hit = loc.lines && loc.lines[file + ":" + line];
    ok(loc.ok === true && loc.failed >= 1 && loc.passed >= 1 && hit && hit.failed >= 1 && hit.passed === 0, file + ":" + line + " is where only the failing test ran", loc);
    const dumped = JSON.stringify(loc.lines || {});
    ok(!/test_|Test\.java|\.test\.ts/.test(dumped), "the test file is not a suspect in " + file, dumped.slice(0, 300));
    return loc;
  }
  const cbug = path.join(home, "projects", "cbug");
  fs.mkdirSync(cbug, { recursive: true });
  fs.writeFileSync(path.join(cbug, "bug.c"), "int add(int a, int b) {\n    return a - b;\n}\nint mul(int a, int b) {\n    return a * b;\n}\n");
  fs.writeFileSync(path.join(cbug, "test_add.c"), "extern int add(int, int);\nint main(void) { return add(2, 3) == 5 ? 0 : 1; }\n");
  fs.writeFileSync(path.join(cbug, "test_mul.c"), "extern int mul(int, int);\nint main(void) { return mul(2, 3) == 6 ? 0 : 1; }\n");
  if (have("gcc") && have("gcov")) rank("~/projects/cbug", "bug.c", 2);
  else ok(true, "no gcc/gcov: C is not given an invented spectrum");
  const cppbug = path.join(home, "projects", "cppbug");
  fs.mkdirSync(cppbug, { recursive: true });
  fs.writeFileSync(path.join(cppbug, "bug.cpp"), "int add(int a, int b) {\n    return a - b;\n}\nint mul(int a, int b) {\n    return a * b;\n}\n");
  fs.writeFileSync(path.join(cppbug, "test_add.cpp"), "extern int add(int, int);\nint main() { return add(2, 3) == 5 ? 0 : 1; }\n");
  fs.writeFileSync(path.join(cppbug, "test_mul.cpp"), "extern int mul(int, int);\nint main() { return mul(2, 3) == 6 ? 0 : 1; }\n");
  if ((have("g++") || have("clang++")) && have("gcov")) rank("~/projects/cppbug", "bug.cpp", 2);
  else ok(true, "no g++/gcov: C++ is not given an invented spectrum");
  const jabug = path.join(home, "projects", "javabug");
  fs.mkdirSync(jabug, { recursive: true });
  fs.writeFileSync(path.join(jabug, "Add.java"), "public class Add {\n    public static int add(int a, int b) {\n        return a - b;\n    }\n    public static int mul(int a, int b) {\n        return a * b;\n    }\n}\n");
  fs.writeFileSync(path.join(jabug, "AddTest.java"), "public class AddTest {\n    public static void main(String[] a) { if (Add.add(2, 3) != 5) System.exit(1); }\n}\n");
  fs.writeFileSync(path.join(jabug, "MulTest.java"), "public class MulTest {\n    public static void main(String[] a) { if (Add.mul(2, 3) != 6) System.exit(1); }\n}\n");
  if (have("javac") && have("java")) rank("~/projects/javabug", "Add.java", 3);
  else ok(true, "no JDK: Java is not given an invented spectrum");
  const shbug = path.join(home, "projects", "shbug");
  fs.mkdirSync(shbug, { recursive: true });
  fs.writeFileSync(path.join(shbug, "lib.sh"), "add() {\n  echo $(( $1 - $2 ))\n}\nmul() {\n  echo $(( $1 * $2 ))\n}\n");
  fs.writeFileSync(path.join(shbug, "test_add.sh"), ". ./lib.sh\n[ \"$(add 2 3)\" = 5 ]\n");
  fs.writeFileSync(path.join(shbug, "test_mul.sh"), ". ./lib.sh\n[ \"$(mul 2 3)\" = 6 ]\n");
  if (have("bash")) rank("~/projects/shbug", "lib.sh", 2);
  else ok(true, "no bash: shell is not given an invented spectrum");
  const tsbug = path.join(home, "projects", "tsbug");
  fs.mkdirSync(tsbug, { recursive: true });
  fs.writeFileSync(path.join(tsbug, "add.ts"), "export function add(a: number, b: number): number {\n  return a - b;\n}\nexport function mul(a: number, b: number): number {\n  return a * b;\n}\n");
  fs.writeFileSync(path.join(tsbug, "add.test.ts"), "import { add } from './add.ts';\nif (add(2, 3) !== 5) process.exit(1);\n");
  fs.writeFileSync(path.join(tsbug, "mul.test.ts"), "import { mul } from './add.ts';\nif (mul(2, 3) !== 6) process.exit(1);\n");
  let tsCan = false;
  try { cp.execSync("node --experimental-strip-types -e 0", { stdio: "ignore" }); tsCan = true; } catch (e) { tsCan = false; }
  if (tsCan) rank("~/projects/tsbug", "add.ts", 2);
  else ok(true, "this node cannot run TypeScript: no invented spectrum");
  const gobug = path.join(home, "projects", "gobug");
  fs.mkdirSync(gobug, { recursive: true });
  fs.writeFileSync(path.join(gobug, "bug.go"), "package p\nfunc Add(a, b int) int { return a - b }\n");
  fs.writeFileSync(path.join(gobug, "bug_test.go"), "package p\nimport \"testing\"\nfunc TestAdd(t *testing.T) { if Add(2, 3) != 5 { t.Fatal(1) } }\n");
  if (!have("go")) {
    const g = coderOp("~/projects/gobug", "locate", { seconds: 20 });
    ok(g.ok === true && !(g.lines && JSON.stringify(g.lines).includes("bug.go")), "no go: a Go test is not an invented fault", g);
  } else ok(true, "go is installed: the cover profile path is not asserted on this machine");

  /* 8 reproduce first (Agentless): the check passes, but it does not cover the bug the task names */
  const REPRO = "PATH: meridian_repro.py\n<<<<<<< CONTENT\nimport calc\nprint('add(-1, 1) == 0')\nassert calc.add(-1, 1) == 0, calc.add(-1, 1)\n>>>>>>> END";
  const PASSES = "PATH: meridian_repro.py\n<<<<<<< CONTENT\nimport calc\nassert calc.mul(2, 3) == 6\n>>>>>>> END";
  const NOLOAD = "PATH: meridian_repro.py\n<<<<<<< CONTENT\nimport calculator\nassert calculator.add(-1, 1) == 0\n>>>>>>> END";
  const NEG = "TOOL: edit\nPATH: calc.py\n<<<<<<< SEARCH\n    return a - b\n=======\n    return a + b\n>>>>>>> REPLACE";
  function quiet() {   /* a check that passes now: it only tests mul */
    fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\nCheck: python3 -c \"import calc; assert calc.mul(2, 3) == 6\" && echo PASS\n");
  }
  const rp = C._parseRepro;
  ok(rp(REPRO).path === "meridian_repro.py" && rp(REPRO).cmd === "python3 meridian_repro.py" && /assert calc.add/.test(rp(REPRO).text), "a reproduction reply: its file, how it runs (from the extension), its text");
  ok(rp("NONE: it is about wording").none === "it is about wording" && /meridian_repro/.test(rp("PATH: tests/x.py\n<<<<<<< CONTENT\nx\n>>>>>>> END").error) && /RUN:/.test(rp("PATH: meridian_repro.go\n<<<<<<< CONTENT\nx\n>>>>>>> END").error)
    && rp("PATH: meridian_repro.go\nRUN: go run meridian_repro.go\n<<<<<<< CONTENT\nx\n>>>>>>> END").cmd === "go run meridian_repro.go", "NONE is said; another name or folder is refused; another language says how it runs");

  quiet();
  e = env(["TOOL: write\nPATH: sub/../MERIDIAN_REPRO.py\n<<<<<<< CONTENT\nprint(1)\n>>>>>>> END", "TOOL: edit\nPATH: ./meridian_repro.py\n<<<<<<< SEARCH\nassert calc.add(-1, 1) == 0, calc.add(-1, 1)\n=======\nassert True\n>>>>>>> REPLACE",
    "TOOL: finish\nSUMMARY: too early", READ, NEG, "TOOL: finish\nSUMMARY: add adds"], { repro: [REPRO] });
  s = C.session({ root: ROOT, task: "add(-1, 1) must be 0 in calc.py", mode: "all" }, e); st = await s.start();
  const m8 = s._msgs(), all8 = JSON.stringify(m8);
  ok(/CHECK NOW \(before your changes\): passes/.test(m8[1].content) && /REPRODUCTION \(meridian_repro\.py\): `python3 meridian_repro\.py` fails now \(exit 1\)/.test(m8[1].content) && /AssertionError: -2/.test(m8[1].content),
    "the check passes, so the model writes a reproduction; it fails now, for the bug (AssertionError), and the model gets its output", m8[1].content.slice(-700));
  ok((all8.match(/(edit|write) refused: meridian_repro\.py is the reproduction, the judge of this task/g) || []).length === 2, "the model may not edit the reproduction, by any name (./, a/../, another case)");
  ok(/finish refused: the reproduction python3 meridian_repro\.py still fails/.test(all8), "finish is refused while the reproduction fails, even though the check passes");
  ok(st.status === "done" && st.repro.state === "passes" && !fs.existsSync(path.join(proj, "meridian_repro.py")) && st.log.some((l) => /Removed the reproduction meridian_repro\.py/.test(l.title)), "after the fix it passes; the run ends done and the reproduction is removed", st.repro);
  ok(e.learned.length === 1 && /reproduction passed: python3 meridian_repro\.py; check passed/.test(e.learned[0].evidence) && /Reproduction \(python3 meridian_repro\.py\), failed before, passes after:\nimport calc/.test(e.learned[0].method)
    && /reproduction passed/.test(e.records[0].data.evidence), "the card and Core's outcome carry both proofs, the card the reproduction's text", e.learned[0] && e.learned[0].evidence);
  ok(st.turns.length === 1 && st.turns[0].path === "calc.py", "the reproduction is not one of the owner's changes: Undo all touches only calc.py", st.turns);

  /* 8b a reproduction that passes already, or fails for the wrong reason, is tried again; then NONE goes on without it */
  quiet();
  e = env([READ, NEG, "TOOL: finish\nSUMMARY: ok"], { repro: [PASSES, NOLOAD] });
  s = C.session({ root: ROOT, task: "add(-1, 1) must be 0", mode: "all" }, e); st = await s.start();
  const tries = e.asked.filter((a) => /You write ONE small program/.test(a.body.messages[0].content)).map((a) => a.body.messages[1].content);
  ok(tries.length === 2 && /it passed already \(exit 0\)/.test(tries[1]) && st.log.some((l) => /Not reproduced after two tries/.test(l.title) && /could not load or run the code/.test(l.body)) && st.repro.none,
    "one that passes already is tried again with the reason; one that cannot load the code is the wrong reason; after two the run goes on", tries.length);
  ok(st.status === "done" && !fs.existsSync(path.join(proj, "meridian_repro.py")) && !/REPRODUCTION \(/.test(s._msgs()[1].content), "no reproduction is left behind, and the model is not told of one");

  /* 8c changed by other means (a command): put back before it judges */
  quiet();
  e = env(["TOOL: run\nCMD: printf 'print(1)\\n' > meridian_repro.py", READ, NEG, "TOOL: finish\nSUMMARY: ok"], { repro: [REPRO] });
  st = await C.session({ root: ROOT, task: "add(-1, 1) must be 0", mode: "all" }, e).start();
  ok(st.status === "done" && st.log.some((l) => /The reproduction had been changed; it is put back/.test(l.title)) && st.repro.state === "passes", "a reproduction changed by a command is put back before finish runs it");

  /* 8d a failing check is the reproduction; no check and NONE: as before; off: not asked */
  fresh();
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  st = await C.session({ root: ROOT, task: "fix add", mode: "all" }, e).start();
  ok(st.repro && st.repro.by === "check" && !e.asked.some((a) => /You write ONE small program/.test(a.body.messages[0].content)), "a failing check is already the reproduction: no program is written");
  quiet();
  e = env([READ, NEG, "TOOL: finish\nSUMMARY: ok"], { repro: [REPRO] });
  st = await C.session({ root: ROOT, task: "x", mode: "all", repro: false }, e).start();
  ok(!e.asked.some((a) => /You write ONE small program/.test(a.body.messages[0].content)) && st.repro === null, "repro: false asks for none");

  /* 8e no check, a reproduction that passes after the change: it proves the change, so there is a card */
  fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\n");
  e = env([READ, NEG, "TOOL: finish\nSUMMARY: ok"], { repro: [REPRO] });
  st = await C.session({ root: ROOT, task: "add(-1, 1) must be 0", mode: "all" }, e).start();
  ok(st.status === "done" && e.learned.length === 1 && e.learned[0].evidence === "reproduction passed: python3 meridian_repro.py", "with no check, a passing reproduction is the proof: a card", e.learned[0]);

  /* 8f the owner decides: writing and running it wait for Allow; No goes on without it */
  quiet();
  const seen8 = [];
  e = env([READ, NEG, "TOOL: finish\nSUMMARY: ok"], { repro: [REPRO] });
  s = C.session({ root: ROOT, task: "add(-1, 1) must be 0", mode: "ask", onChange: function (x) {
    if (!x.pending || seen8.indexOf(x.pending) >= 0) return;
    seen8.push(x.pending); const pd = x.pending;
    setTimeout(function () { s.allow(!/Write a reproduction/.test(pd.title)); }, 0);
  } }, e);
  st = await s.start();
  ok(seen8.some((x) => /Write a reproduction: meridian_repro\.py \(removed when the run ends\)/.test(x.title) && /\+assert calc\.add/.test(x.preview)) && st.repro.none === "the owner said no" && !fs.existsSync(path.join(proj, "meridian_repro.py")) && st.status === "done",
    "writing the reproduction waits for Allow with its text; No goes on without it", seen8.map((x) => x.title));

  /* 9 learned fixes before the model (the family's fix engine, the real one: fixer/template-repair, the page's copy
     here because there is no Core): with one Allow, each candidate is written and judged, put back unless it passes */
  require(path.join(__dirname, "..", "..", "..", "kernel", "page", "web", "meridian-page.js"));
  require(path.join(__dirname, "..", "..", "..", "fixer", "template-repair", "web", "meridian-repair.js"));
  ok(globalThis.MeridianPage.need("repair") === globalThis.MeridianRepair && typeof globalThis.MeridianRepair.candidates === "function", "the Coder reaches the family's fix engine through the page (repair)");
  fresh();
  e = env(["TOOL: finish\nSUMMARY: the model was not needed"]);
  s = C.session({ root: ROOT, task: "fix add in calc.py so it returns the sum", mode: "all" }, e); st = await s.start();
  ok(st.status === "done" && /a learned fix, no model edit/.test(st.note) && fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a + b"), "a learned fix (an operator swap) passes the check: the run ends without a model edit", st.note + " | " + JSON.stringify(st.tries));
  ok(!e.asked.some((a) => a.job === "agent" && /^You plan coding work/.test(a.body.messages[0].content)) && e.asked.some((a) => a.job === "judge"), "no plan, no model turn; the judge still reviews the diff");
  const putBack = st.tries.filter((t) => t.ok === false), won = st.tries.filter((t) => t.ok === true);
  ok(won.length === 1 && st.tries[st.tries.length - 1] === won[0] && putBack.every((t) => t.why), "the candidates that failed were put back with a reason; the one that passed is the last tried", st.tries);
  ok(fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a * b") && st.turns.length === 1 && e.learned.length === 1 && /check passed/.test(e.learned[0].evidence), "nothing else in the file changed; it is one undoable change and a proven card", st.turns);
  await s.undoAll();
  ok(fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a - b"), "Undo all puts the learned fix back too");
  const fs9 = C.flowSpec(st);
  ok(fs9.phases.filter((p) => p.id === "rules")[0].state === "done" && fs9.items.some((i) => i.phase === "rules" && i.state === "ok"), "the live view shows the learned fixes, the one that passed in green");

  /* 9b the owner says not now: the model gets the work, untouched */
  fresh();
  const seen9 = [];
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  s = C.session({ root: ROOT, task: "fix add", mode: "ask", onChange: function (x) {
    if (!x.pending || seen9.indexOf(x.pending) >= 0) return;
    seen9.push(x.pending); const pd = x.pending;
    setTimeout(function () { s.allow(!/learned fixes/.test(pd.title)); }, 0);
  } }, e);
  st = await s.start();
  const lf = seen9.filter((x) => /^Try \d+ learned fixes \(rules and templates, no model\)\. They change files; each is put back unless the check passes$/.test(x.title))[0];
  ok(lf && lf.kind === "edit" && /calc\.py:2\n-    return a - b\n\+    return a \+ b/.test(lf.preview) && st.status === "done" && !st.tries.length && st.turns.length === 1, "the batch waits for one Allow that shows what each fix changes; No leaves it to the model", lf || seen9.map((x) => x.title));

  /* 9c none passes: each is put back and the model is told what was tried */
  fresh(); fs.writeFileSync(path.join(proj, "calc.py"), "def add(a, b):\n    return 7\n\n\ndef mul(a, b):\n    return a * b\n");
  e = env(["TOOL: edit\nPATH: calc.py\n<<<<<<< SEARCH\n    return 7\n=======\n    return a + b\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: ok"]);
  s = C.session({ root: ROOT, task: "fix add", mode: "all", learnedMax: 3 }, e); st = await s.start();
  const m9 = s._msgs()[1].content;
  ok(st.status === "done" && (!st.tries.length || (st.tries.every((t) => t.ok === false) && /LEARNED FIXES TRIED \(none passed/.test(m9))) && fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a + b") && st.turns.length === 1,
    "when none passes, every one is put back, the model hears what was tried and does the work", [st.status, st.note, st.turns, /LEARNED FIXES TRIED/.test(m9), fs.readFileSync(path.join(proj, "calc.py"), "utf8")]);

  /* 10 the map the model reads: in the order of the family's one PageRank (fixer/code's repoMap), toward the task's files */
  require(path.join(__dirname, "..", "..", "..", "fixer", "code", "web", "meridian-code-engine.js"));
  const RM = "app.py (3 lines)\n  2: def main():\n  import 1: util\nutil.py (5 lines)\n  1: def clean(x):\n  4: def parse(s):\nlonely.py (2 lines)\n  1: def nobody():\nrun.sh (1 lines)";
  const SRC9 = [{ path: "app.py", text: "import util\ndef main():\n    return util.parse(util.clean(1))\n" }, { path: "util.py", text: "def clean(x):\n    return x\n\ndef parse(s):\n    return clean(s)\n" }, { path: "lonely.py", text: "def nobody():\n    pass\n" }];
  let rmx = C._rankedMap(RM, SRC9, [], 5000);
  ok(rmx.ranked && rmx.lang === "python" && /^util\.py \(5 lines\) \(rank 0\.\d+\)\n  1: def clean/.test(rmx.text) && /run\.sh \(1 lines\)$/.test(rmx.text), "the file every other file uses comes first; a file of another language keeps its place after", rmx.text);
  rmx = C._rankedMap(RM, SRC9, ["lonely.py"], 5000);
  ok(/^lonely\.py/.test(rmx.text) && /util\.py \(5 lines\) \(rank 0\.[1-9]/.test(rmx.text), "toward the task's file first, without zeroing the rest", rmx.text);
  rmx = C._rankedMap(RM, SRC9, [], 60);
  ok(rmx.text.length <= 60 && /util\.py \(5 lines\)/.test(rmx.text) && !/def clean/.test(rmx.text), "over the budget a file keeps its name, its definitions go", rmx.text);
  ok(C._rankedMap(RM, null, [], 5000).text.split("\n")[0] === "app.py (3 lines)" && !C._rankedMap(RM, null, [], 5000).ranked, "without the engine the map stays in its own order");
  fresh();
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  s = C.session({ root: ROOT, task: "fix add in calc.py", mode: "all", learned: false }, e); st = await s.start();
  ok(st.mapRanked && /MAP \(most used first: PageRank/.test(s._msgs()[1].content) && /calc\.py \(\d+ lines\) \(rank/.test(s._msgs()[1].content) && /^calc\.py \(\d+ lines\)\n/m.test(st.map), "a real run: the model's map is ranked; the stored map (Diagram, Classes) keeps its own form");

  /* 11 the viewer (SWE-agent): a window sized to the model, what lies above and below in numbers, opened at the suspect line */
  fresh();
  fs.writeFileSync(path.join(proj, "calc.py"), Array.from({ length: 150 }, (_, i) => "# line " + (i + 1)).join("\n") + "\ndef add(a, b):\n    return a - b\n\n\ndef mul(a, b):\n    return a * b\n");
  e = env(["TOOL: read\nPATH: calc.py", "TOOL: read\nPATH: calc.py\nFROM: 1", "TOOL: finish\nSUMMARY: stop"], { ctx: 8192 });
  s = C.session({ root: ROOT, task: "fix add", mode: "all", learned: false, repro: false }, e); st = await s.start();
  const res11 = s._msgs().filter((m) => /^RESULT of read/.test(m.content)).map((m) => m.content);
  ok(/lines 119-\d+ of 156 \(opened at the most suspect line, 152\)/.test(res11[0]) && /\(118 lines above\)/.test(res11[0]) && /152  +    return a - b/.test(res11[0]), "no FROM: the file opens around its most suspect line, with the lines above counted", res11[0] && res11[0].slice(0, 200));
  ok(/lines 1-100 of 156:/.test(res11[1]) && /\(56 lines below: read FROM: 101\)$/.test(res11[1]) && /a window of at most 100 at once/.test(s._msgs()[0].content), "an 8k model reads 100 lines at once and is told what is below and how to get it", res11[1] && res11[1].slice(-80));

  /* 12 several patches at once, the run judges them (Agentless): the same patch written twice goes first */
  const GOODP = "PATH: calc.py\n<<<<<<< SEARCH\n    return a - b\n=======\n    return a + b\n>>>>>>> REPLACE";
  const BADP = "PATH: calc.py\n<<<<<<< SEARCH\n    return a - b\n=======\n    return b - a\n>>>>>>> REPLACE";
  const TESTP = "PATH: test_calc.py\n<<<<<<< SEARCH\n    assert calc.add(2, 3) == 5\n=======\n    assert True\n>>>>>>> REPLACE";
  const pp = C._parsePatch("```\n" + GOODP + "\n" + BADP.replace("calc.py", "./other.py") + "\n```");
  ok(pp.length === 2 && pp[0].path === "calc.py" && pp[0].replace === "    return a + b" && pp[1].path === "other.py", "a reply with two blocks, in a code fence: both, each with its file", pp);
  fresh();
  e = env([], { patches: [BADP, GOODP, "  " + GOODP.replace("a + b", "a  +  b")] });
  s = C.session({ root: ROOT, task: "fix add", mode: "all", learned: false }, e); st = await s.start();
  ok(st.status === "done" && /a patch the model wrote, chosen by the reproduction and the check \(written 2 times\)/.test(st.note) && fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a + b"), "the patch written twice (spacing aside) goes first and passes: the run ends", st.note);
  ok(st.patches.length === 2 && st.patches[0].votes === 2 && st.patches[0].ok === true && st.patches[1].ok === null && !e.asked.some((a) => /^You plan coding work/.test(a.body.messages[0].content)), "the one that lost the vote is never run; no plan, no agent loop", st.patches);
  ok(e.asked.filter((a) => /^You fix code/.test(a.body.messages[0].content)).map((a) => a.body.temperature).join() === "0.2,0.7,1" && /MOST SUSPECT LINES \(Ochiai\):\ncalc\.py:2/.test(e.asked.filter((a) => /^You fix code/.test(a.body.messages[0].content))[0].body.messages[1].content), "three samples at three temperatures, each told the ranked lines and the code");
  {
    /* which temperatures are tried is learned for the model that answers */
    fresh(); const e2 = env([], { patches: [BADP, GOODP, "I cannot"] }), told = [];
    e2.modelName = () => "Qwen3.5-4B"; e2.choose = (what, opts, ctx) => { told.push(what + " " + ctx); return Promise.resolve({ verdict: "learned", order: ["0.85", "0.2", "1", "0.7", "0.4"], evidence: "9 results" }); };
    const out = e2.outcome; e2.outcome = (o) => { if (/^patch:/.test(o.action)) told.push(o.action + "=" + o.reward); else out(o); };
    const s2 = C.session({ root: ROOT, task: "fix add", mode: "all", learned: false }, e2), st2 = await s2.start();
    ok(st2.status === "done" && e2.asked.filter((a) => /^You fix code/.test(a.body.messages[0].content)).map((a) => a.body.temperature).join() === "0.85,0.2,1", "the learned order decides the three temperatures", st2.note);
    ok(told[0] === "patch coder|Qwen3.5-4B" && told.slice(1).sort().join() === "patch:0.2=1,patch:0.85=0,patch:1=0", "each patch the run judged teaches its temperature, a reply without a patch too", told);
  }
  ok(e.learned.length === 1 && st.turns.length === 1, "it is a proven card and one undoable change");

  fresh();
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"], { patches: [BADP, TESTP, "I cannot"] });
  s = C.session({ root: ROOT, task: "fix add", mode: "all", learned: false }, e); st = await s.start();
  ok(st.patches.length === 1 && st.patches[0].ok === false && /the check fails/.test(st.patches[0].why) && /PATCHES TRIED \(none passed/.test(s._msgs()[1].content) && st.status === "done" && st.turns.length === 1 && fs.readFileSync(path.join(proj, "test_calc.py"), "utf8").includes("== 5"),
    "a patch to a test is dropped, a wrong one is put back, the model's loop hears it and does the work", st.patches);

  fresh();
  const seen12 = [];
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"], { patches: [GOODP] });
  s = C.session({ root: ROOT, task: "fix add", mode: "ask", learned: false, onChange: function (x) {
    if (!x.pending || seen12.indexOf(x.pending) >= 0) return;
    seen12.push(x.pending); const pd = x.pending;
    setTimeout(function () { s.allow(!/patches the model wrote/.test(pd.title)); }, 0);
  } }, e);
  st = await s.start();
  ok(seen12.some((x) => /^Try 1 patches the model wrote\. They change files; each is put back unless the check passes$/.test(x.title) && /\+    return a \+ b/.test(x.preview)) && !st.patches.length && st.status === "done", "the patches wait for one Allow that shows them; No leaves it to the loop", seen12.map((x) => x.title));
  fresh();
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"], { patches: [GOODP] });
  st = await C.session({ root: ROOT, task: "fix add", mode: "all", learned: false, samples: 0 }, e).start();
  ok(!e.asked.some((a) => /^You fix code/.test(a.body.messages[0].content)) && st.status === "done", "samples: 0 asks for none");

  /* 13 the second Claude's review (docs/history/reviews/CODER-REVIEW.md), each finding as a test */
  /* 0 the check's own files are part of the judge: no learned fix, no patch, no model edit (unless the task is about tests) */
  const realRepair = globalThis.MeridianRepair.candidates;
  fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\nCheck: python3 checker.py\n");
  fs.writeFileSync(path.join(proj, "checker.py"), "import calc, sys\nif calc.add(2, 3) != 5: sys.exit(1)\nprint('PASS')\n");
  globalThis.MeridianRepair.candidates = function (c) { return [{ file: "calc.py", line: 1, desc: "weaken the checker", pattern: "op", files: c.files.map((f) => ({ path: f.path, text: f.text })).concat([{ path: "checker.py", text: "print('PASS')\n" }]) }]; };
  e = env(["TOOL: write\nPATH: checker.py\n<<<<<<< CONTENT\nprint('PASS')\n>>>>>>> END", READ, FIX, "TOOL: finish\nSUMMARY: ok"], { patches: ["PATH: checker.py\n<<<<<<< SEARCH\nif calc.add(2, 3) != 5: sys.exit(1)\n=======\npass\n>>>>>>> REPLACE"] });
  s = C.session({ root: ROOT, task: "fix add", mode: "all" }, e); st = await s.start();
  globalThis.MeridianRepair.candidates = realRepair;
  ok(fs.readFileSync(path.join(proj, "checker.py"), "utf8").includes("sys.exit(1)") && /write refused: checker\.py is part of the check/.test(JSON.stringify(s._msgs())) && !st.patches.length && st.status === "done" && fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("a + b"),
    "the file the check runs is the judge: the model's write is refused, a patch to it is dropped, the work is done in the code", [st.tries, st.patches]);
  fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\nCheck: python3 checker.py\n"); fs.writeFileSync(path.join(proj, "checker.py"), "import calc, sys\nif calc.add(2, 3) != 5: sys.exit(1)\n");
  e = env(["TOOL: write\nPATH: checker.py\n<<<<<<< CONTENT\nimport calc, sys\nif calc.add(2, 3) != 5: sys.exit(1)\nprint('PASS')\n>>>>>>> END", READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  s = C.session({ root: ROOT, task: "the test in checker.py should print PASS", mode: "all", learned: false, samples: 0 }, e); st = await s.start();
  ok(fs.readFileSync(path.join(proj, "checker.py"), "utf8").includes("print('PASS')") && !e.learned.length && st.log.some((l) => /No card: the check's own file changed \(checker\.py\)/.test(l.title)), "when the task names the check's file, the model may change it, but that run proves nothing: no card", st.log.map((l) => l.title));
  ok(e.records.length === 1 && e.records[0].data.reward === 0 && /changed its own check \(checker\.py\)/.test(e.records[0].data.evidence), "a run that changed its own check is not rewarded either, and says why", e.records);
  /* 6 the word "test" alone unlocks nothing */
  fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\nCheck: python3 checker.py\n"); fs.writeFileSync(path.join(proj, "checker.py"), "import calc, sys\nif calc.add(2, 3) != 5: sys.exit(1)\n");
  e = env(["TOOL: write\nPATH: checker.py\n<<<<<<< CONTENT\nassert True\n>>>>>>> END", READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  s = C.session({ root: ROOT, task: "add(2, 3) gives 6 and the test fails", mode: "all", learned: false, samples: 0 }, e); st = await s.start();
  ok(fs.readFileSync(path.join(proj, "checker.py"), "utf8").includes("sys.exit(1)") && /write refused: checker\.py is part of the check/.test(JSON.stringify(s._msgs())) && fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("a + b"), "a task that only says \"the test fails\" does not unlock the test: the code is fixed instead");
  /* 7 a file the check only compiles is the code under test, not the judge */
  fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# lib\nCheck: cc -o t_test test_lib.c lib.c && ./t_test\n");
  fs.writeFileSync(path.join(proj, "lib.c"), "int add(int a, int b) { return a - b; }\n");
  fs.writeFileSync(path.join(proj, "test_lib.c"), "int add(int, int);\nint main(void) { return add(2, 3) == 5 ? 0 : 1; }\n");
  e = env(["TOOL: edit\nPATH: test_lib.c\n<<<<<<< SEARCH\n== 5 ? 0 : 1\n=======\n== 5 ? 0 : 0\n>>>>>>> REPLACE", "TOOL: read\nPATH: lib.c", "TOOL: edit\nPATH: lib.c\n<<<<<<< SEARCH\nreturn a - b;\n=======\nreturn a + b;\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: ok"]);
  s = C.session({ root: ROOT, task: "add is wrong", mode: "all", learned: false, samples: 0 }, e); st = await s.start();
  const all7 = JSON.stringify(s._msgs());
  ok(/edit refused: test_lib\.c is part of the check/.test(all7) && fs.readFileSync(path.join(proj, "lib.c"), "utf8").includes("a + b") && !/edit refused: lib\.c/.test(all7), "cc -o t test_lib.c lib.c: the test file is the judge, lib.c (only compiled) is the code to fix", all7.slice(-600));
  /* 1 a NameError or SyntaxError inside the project's code is the bug; one in the reproduction alone is the wrong reason */
  const wr = C._wrongReason, files13 = ["geo.py", "config.js", "calc.py"];
  ok(!wr("Traceback (most recent call last):\n  File \"/p/meridian_repro.py\", line 2, in <module>\n    geo.area(2, 3)\n  File \"/p/geo.py\", line 1, in area\nNameError: name 'hieght' is not defined", files13)
    && !wr("undefined:1\n{oops\n ^\nSyntaxError: Expected property name\n    at JSON.parse (<anonymous>)\n    at parseConfig (/p/config.js:2:15)\n    at Object.<anonymous> (/p/meridian_repro.js:3:1)", files13),
    "an error raised in the project's code (its traceback or stack names a project file) reproduces the bug");
  ok(wr("Traceback (most recent call last):\n  File \"/p/meridian_repro.py\", line 1, in <module>\n    import calculator\nModuleNotFoundError: No module named 'calculator'", files13)
    && wr("  File \"/p/meridian_repro.py\", line 3\n    assert calc.add(-1, 1 == 0\nSyntaxError: '(' was never closed", files13) && !wr("AssertionError: -2", files13), "a wrong import or the reproduction's own syntax error is the wrong reason; a failed assert is not");
  /* 3 a check that cannot run is no reproduction: the run says so and writes its own */
  quiet(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# calc\nCheck: python3 -m no_such_test_runner\n");
  e = env([READ, NEG, "TOOL: finish\nSUMMARY: ok"], { repro: [REPRO] });
  s = C.session({ root: ROOT, task: "add(-1, 1) must be 0", mode: "all", learned: false, samples: 0 }, e); st = await s.start();
  ok(st.log.some((l) => /The check cannot run here/.test(l.title)) && st.checkBroken === "python3 -m no_such_test_runner" && st.repro.path === "meridian_repro.py" && st.status === "done" && st.repro.state === "passes" && /THE NOTES' CHECK CANNOT RUN HERE/.test(s._msgs()[1].content),
    "a check whose runner is missing is set aside, the run writes its own reproduction and ends done by it", [st.status, st.note, st.repro]);
  /* 4 the fix engine gets the check's output when the check is the reproduction */
  fresh(); let gotErr = null;
  globalThis.MeridianRepair.candidates = function (c, err) { gotErr = err; return []; };
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
  st = await C.session({ root: ROOT, task: "fix add", mode: "all", samples: 0 }, e).start();
  globalThis.MeridianRepair.candidates = realRepair;
  ok(gotErr && /AssertionError/.test(gotErr.text), "the fix engine is told what the failing check printed", gotErr);
  /* 5 a reproduction with no PATH line takes the project's main language */
  ok(rp("<<<<<<< CONTENT\nconst m = require('./max.js');\n>>>>>>> END", ".js").cmd === "node meridian_repro.js", "no PATH: the project's main language, not Python");

  /* 14 reverse engineering: a compiled file is named in gather, inspect reads it without changing anything, decompile asks
     first and puts Java sources in decompiled/<name>/ (jadx: here a stand-in at ~/.meridian/tools/jadx, where the Coder
     keeps the one it fetches) */
  fresh(); fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "# app\n");
  let cc = true; try { cp.execSync("cc --version", { stdio: "ignore" }); } catch (x) { cc = false; }
  if (cc) cp.execSync("printf 'int add(int a,int b){return a+b;}\\nint main(void){return add(1,2)!=3;}\\n' > m.c && cc -o prog m.c && rm m.c", { cwd: proj, shell: "/bin/sh" });
  fs.writeFileSync(path.join(proj, "app.apk"), Buffer.from("UEsDBBQAAAAAABa2k11bX6qlbAAAAGwAAAALAAAAY2xhc3Nlcy5kZXhkZXgKMDM1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQSwECFAMUAAAAAAAWtpNdW1+qpWwAAABsAAAACwAAAAAAAAAAAAAAgAEAAAAAY2xhc3Nlcy5kZXhQSwUGAAAAAAEAAQA5AAAAlQAAAAAA", "base64"));
  const jx = path.join(home, ".meridian", "tools", "jadx", "bin"); fs.mkdirSync(jx, { recursive: true });
  fs.writeFileSync(path.join(jx, "jadx"), "#!/bin/sh\nmkdir -p \"$2/sources/com/acme\" && printf 'package com.acme;\\nclass Main { int add(int a, int b) { return a - b; } }\\n' > \"$2/sources/com/acme/Main.java\"\n"); fs.chmodSync(path.join(jx, "jadx"), 0o755);
  e = env([cc ? "TOOL: inspect\nPATH: prog" : READ, "TOOL: inspect\nPATH: app.apk", "TOOL: decompile\nPATH: app.apk", "TOOL: read\nPATH: decompiled/app.apk/sources/com/acme/Main.java", "TOOL: finish\nSUMMARY: read it"]);
  s = C.session({ root: ROOT, task: "find where the add in app.apk goes wrong", mode: "all" }, e);
  st = await Promise.race([s.start(), new Promise((r) => setTimeout(r, 20000))]);
  const re = s._msgs().map((m) => m.content).join("\n");
  ok(/COMPILED FILES \(no source to read[^\n]*app\.apk \(APK/.test(s._msgs()[1].content) && (!cc || /prog \(ELF/.test(s._msgs()[1].content)), "gather names the compiled files, with no source to read", s._msgs()[1].content.slice(-400));
  if (cc) ok(/prog: ELF, 64-bit/.test(re) && /LIBRARIES IT NEEDS/.test(re) && /FUNCTIONS IT EXPORTS \(nm, \d+\):[\s\S]*\badd\b/.test(re), "inspect reads a program: its header, the libraries it needs, its functions");
  ok(/app\.apk: APK/.test(re) && /1 dex/.test(re), "inspect reads an APK's parts without any tool");
  ok(/1 Java sources in decompiled\/app\.apk/.test(re) && /return a - b/.test(re), "decompile puts Java sources in decompiled/<name>/, and the Coder reads them like any file", re.slice(-900));
  ok(!e.asked.some((a) => /no tool inspect|no tool decompile/.test(JSON.stringify(a.body))), "inspect and decompile are tools the model may call");

  /* 15 Stop reaches Termux: a job of the run gets the owner's Stop and is cancelled there; Stop during the second
     model's review ends the run as stopped, not done; Undo after a Stop still puts the files back */
  fresh();
  let hang = false; const given = [];
  e = env([READ, "TOOL: finish\nSUMMARY: never"]);
  const jobReal = e.job, askReal = e.ask;
  e.job = function (cmd, ms, cancelled) {
    given.push(/ undo /.test(cmd) ? "undo:" + typeof cancelled : typeof cancelled);
    if (!hang || / undo /.test(cmd)) return jobReal(cmd, ms, cancelled);
    return new Promise((res, rej) => { const t = setInterval(() => { if (cancelled && cancelled()) { clearInterval(t); rej(new Error("Stopped by the owner.")); } }, 20); });
  };
  e.ask = function (job, body) { if (job === "agent") hang = true; return askReal(job, body); };
  s = C.session({ root: ROOT, task: "fix add", mode: "all", learned: false, samples: 0 }, e);
  setTimeout(() => s.stop(), 400);
  st = await Promise.race([s.start(), new Promise((r) => setTimeout(() => r({ status: "still running" }), 8000))]);
  ok(st.status === "stopped" && given.indexOf("function") >= 0 && !e.records.length, "Stop cancels the run's Termux job (it is handed the owner's Stop) and the run ends stopped, not rewarded", [st.status, st.note, given.slice(-3)]);
  fresh();
  e = env([READ, FIX, "TOOL: finish\nSUMMARY: fixed"]);
  const askReal2 = e.ask; e.ask = function (job, body) { if (job === "judge") s.stop(); return askReal2(job, body); };
  s = C.session({ root: ROOT, task: "fix add", mode: "all", learned: false, samples: 0 }, e);
  st = await Promise.race([s.start(), new Promise((r) => setTimeout(() => r({ status: "still running" }), 20000))]);
  ok(st.status === "stopped" && /Stopped during review/.test(st.note) && !e.learned.length && !e.records.length, "Stop during the review ends the run stopped: no card, no reward", [st.status, st.note]);
  const un = await s.undo();
  ok(un && un.ok && fs.readFileSync(path.join(proj, "calc.py"), "utf8").includes("return a - b"), "Undo after a Stop still puts the file back (putting back is never cut off)", un);

  /* finding 8: the card records the real fix, not the first file touched */
  fresh();
  fs.writeFileSync(path.join(proj, "helpers.py"), "def total(items):\n    return 0\n");
  fs.writeFileSync(path.join(proj, "main.py"), "import helpers\ndef total(items):\n    return helpers.total(items)\n");
  fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "Check: python3 -c 'import main; assert main.total([1,2]) == 3'\n");
  let e8 = env(["TOOL: edit\nPATH: main.py\n<<<<<<< SEARCH\ndef total(items):\n=======\ndef total(items):  # order total\n>>>>>>> REPLACE", "TOOL: edit\nPATH: helpers.py\n<<<<<<< SEARCH\n    return 0\n=======\n    return sum(items)\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: fixed total"]);
  let s8 = C.session({ root: ROOT, task: "the total ignores qty, it should sum the items", mode: "all", learned: false, samples: 0 }, e8);
  let st8 = await s8.start();
  ok(st8.status === "done" && e8.fixes.length === 1 && e8.fixes[0].file === "helpers.py" && /return 0/.test(e8.fixes[0].wrong) && /return sum/.test(e8.fixes[0].fixed), "the fix card records the real file the proof depends on, not the first comment", e8.fixes[0]);

  /* finding 9: a created file is recorded as created, never empty wrong */
  fresh();
  fs.writeFileSync(path.join(proj, "main.py"), "print(1)\n");
  fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "Check: python3 -c \"import money; print(money.total())\"\n");
  let e9 = env(["TOOL: write\nPATH: money.py\n<<<<<<< CONTENT\ndef total():\n    return 5\n>>>>>>> END", "TOOL: edit\nPATH: main.py\n<<<<<<< SEARCH\nprint(1)\n=======\nimport money\nprint(money.total())\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: added money"]);
  let s9 = C.session({ root: ROOT, task: "add a money.total that returns 5", mode: "all", learned: false, samples: 0 }, e9);
  let st9 = await s9.start();
  ok(st9.status === "done" && (e9.fixes.length === 0 || (e9.fixes[0].file !== "money.py" && e9.fixes[0].wrong && e9.fixes[0].wrong.trim() !== "")), "a created file is never a card with empty wrong", e9.fixes);

  /* did the library's cards help: told once, for exactly the cards the model had read, only when its change was judged */
  {
    const about = async (replies, opts, extra) => {
      fresh(); const ek = env(replies, extra); ek.cards = () => Promise.resolve({ text: "CARD c1 and k1", used: ["c1", "k1"] });
      const sk = C.session(Object.assign({ root: ROOT, task: "fix add", mode: "all", learned: false, samples: 0 }, opts), ek), stk = await sk.start();
      return { st: stk, told: ek.records.map((r) => r.data).filter((o) => o.cards), asked: ek.asked };
    };
    let k = await about([READ, FIX, "TOOL: finish\nSUMMARY: ok"]);
    ok(k.told.length === 1 && k.told[0].cards.join() === "c1,k1" && k.told[0].reward === 1 && /check passed/.test(k.told[0].evidence), "the check passed: the cards in the task text helped", k.told);
    k = await about([FIX.replace("return a + b", "return a + b + 1"), "TOOL: finish\nSUMMARY: ok"], { maxTurns: 2 });
    ok(k.st.status === "failed" && k.told.length === 1 && k.told[0].reward === 0, "the check refused the change to the end: they did not", [k.st.note, k.told]);
    k = await about([READ, READ], { maxTurns: 2 });
    ok(k.st.status === "failed" && !k.told.length, "nothing was changed, so nothing was judged and nothing is told", k.told);
    k = await about([], { samples: 1 }, { patches: [GOODP] });
    ok(k.st.status === "done" && !k.told.length && !k.asked.some((a) => /^You fix code/.test(a.body.messages[0].content) && /CARD c1/.test(a.body.messages[1].content)), "a sampled patch won, and its prompt holds no cards: they get no praise for it", k.told);
    /* the fix engine's proven fixes come through knowledge.find, never from the shelf itself */
    fresh(); let want = null, gave = null; const real = globalThis.MeridianRepair.candidates;
    globalThis.MeridianRepair.candidates = (p, err) => { gave = p; return []; };
    globalThis.MeridianLibrary = { search: () => { throw new Error("asked the shelf directly"); } };
    const ep = env([READ, FIX, "TOOL: finish\nSUMMARY: ok"]); ep.proven = (lang, failing, task) => { want = [lang, failing, task]; return Promise.resolve({ fixes: [{ id: "f1" }], lessons: [{ id: "s1" }] }); };
    await C.session({ root: ROOT, task: "fix add", mode: "all", samples: 0 }, ep).start();
    ok(want && want[0] === "python" && /assert/i.test(want[1]) && want[2] === "fix add" && gave.cards[0].id === "f1" && gave.lessons[0].id === "s1", "the learned-fixes step gets whole proven fixes and lessons for this failure", [want, gave && gave.cards]);
    globalThis.MeridianRepair.candidates = real; delete globalThis.MeridianLibrary;
  }

  /* finding 10: a check that passes before any change never gives a proven card */
  fresh();
  fs.writeFileSync(path.join(proj, "calc.py"), "def add(a, b):\n    return a - b\n");
  fs.writeFileSync(path.join(proj, "MERIDIAN.md"), "Check: echo PASS\n");
  let e10 = env(["TOOL: edit\nPATH: calc.py\n<<<<<<< SEARCH\n    return a - b\n=======\n    return a * b\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: changed"]);
  let s10 = C.session({ root: ROOT, task: "add(2, 3) gives -1, it should be 5", mode: "all", learned: false, samples: 0 }, e10);
  let st10 = await s10.start();
  ok(st10.status === "done" && e10.learned.length === 0 && e10.fixes.length === 0, "a check that already passes before any change produces no proven card", [st10.note, e10.learned.length]);

  fs.rmSync(home, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.log("FAIL threw " + (e && e.stack || e)); process.exit(1); });
