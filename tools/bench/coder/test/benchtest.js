/* The Coder bench proves itself, no model needed:   node tools/bench/coder/test/benchtest.js
   1 every case: case.json is whole, the project is small, the project's check is in the state case.json says, the
     hidden verify.sh fails on the untouched project, fix.patch applies with patch -p1, then verify.sh passes and the
     check (when there is one) passes too
   2 the mix the task asks for: Python 10, JavaScript 8, shell 4, Java 4, C 4; 8 checks that pass but miss the bug,
     6 with no check, the rest failing; every kind present
   3 run.js with a scripted model (canned replies, as in agent/coder/test/codertest.js) on 2 cases gives the expected
     summary line: one resolved by a learned fix that a reproduction proved, one that finishes without a change and is
     not resolved (4 has a model edit)
   Both stand-ins answer step 1d's patch prompt ("You fix code. ...") with "no patch", so the canned replies stay for
   the agent loop they were written for.
   4 run.js as a command against a stand-in llama-server: it reads the context from /props, talks /v1/chat/completions,
     prints the summary line and writes the JSON where --out says
   5 the reverse-engineering cases (re01-re06) build their compiled files from hidden/ before anything else, keep nothing
     compiled in the repository, and a tool they need that is missing makes them "skipped: needs <tool>"
   Whole test at most 30 s (the owner's rule); a case whose tool is missing (javac, cc) is skipped and said. */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process"), http = require("http");
const BENCH = path.join(__dirname, ".."), CASES = path.join(BENCH, "cases"), RUN = path.join(BENCH, "run.js");
const B = require(RUN);
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 600) : "")); if (!c) fails++; };
const deadline = setTimeout(() => { console.log("FAIL the bench test took more than 30 s"); process.exit(1); }, 30000);

function sh(cmd, cwd) {
  return new Promise((res) => cp.exec(cmd, { shell: "/bin/sh", cwd: cwd, timeout: 25000, encoding: "utf8" }, (e, o, er) => res({ code: e ? (typeof e.code === "number" ? e.code : 124) : 0, out: String(o) + String(er) })));
}
const have = (t) => cp.spawnSync("sh", ["-c", "command -v " + t], { stdio: "ignore" }).status === 0;
const NEEDS = { python: ["python3"], javascript: ["node"], shell: ["sh"], java: ["javac", "java"], c: ["cc"] };

async function proveCase(id) {
  const d = path.join(CASES, id), meta = JSON.parse(fs.readFileSync(path.join(d, "case.json"), "utf8"));
  const missing = NEEDS[meta.lang].concat(meta.needs || []).filter((t) => !have(t));
  if (missing.length) return { id: id, meta: meta, skipped: missing.join(" ") };
  const t = fs.mkdtempSync(path.join(os.tmpdir(), "benchtest-"));
  fs.cpSync(path.join(d, "project"), t, { recursive: true });
  /* a reverse-engineering case builds its compiled evidence first, from hidden/ (never in project/) */
  const built = meta.setup ? await sh("sh " + JSON.stringify(path.join(d, meta.setup)) + " " + JSON.stringify(path.join(d, "hidden")), t) : { code: 0, out: "" };
  const notes = path.join(t, "MERIDIAN.md"), m = fs.existsSync(notes) && /^Check: (.+)$/m.exec(fs.readFileSync(notes, "utf8"));
  const verify = path.join(d, "verify.sh");
  const r = { id: id, meta: meta, built: built };
  r.checkBefore = m ? ((await sh(m[1], t)).code === 0 ? "passes" : "fails") : "none";
  r.verifyBefore = (await sh("sh " + JSON.stringify(verify), t)).code;
  r.patch = await sh("patch -s -p1 < " + JSON.stringify(path.join(d, "fix.patch")), t);
  r.verifyAfter = await sh("sh " + JSON.stringify(verify), t);
  r.checkAfter = m ? (await sh(m[1], t)).code : 0;
  r.lines = cp.execSync("find . -type f -exec cat {} + | wc -l", { cwd: path.join(d, "project"), encoding: "utf8" }).trim() | 0;
  r.task = fs.readFileSync(path.join(d, "task.txt"), "utf8").trim();
  fs.rmSync(t, { recursive: true, force: true });
  return r;
}

/* the scripted model: what the Coder's prompts ask for, answered from canned replies per case */
function scripted(replies, repro) {
  return function (job, body) {
    if (job === "judge") return Promise.resolve({ ok: true, text: "OK" });
    const sys = body.messages[0].content;
    if (/^You fix code\. Reply with the change as one or more edit blocks/.test(sys)) return Promise.resolve({ ok: true, text: "no patch" });   /* step 1d's sampled patches: none */
    if (/You plan coding work/.test(sys)) return Promise.resolve({ ok: true, text: "1. Read the code\n2. Fix it\n3. Finish" });
    if (/You write ONE small program that reproduces/.test(sys)) return Promise.resolve({ ok: true, text: repro.shift() || "NONE: nothing to run" });
    return Promise.resolve({ ok: true, text: replies.shift() || "TOOL: finish\nSUMMARY: out of script" });
  };
}
const RANGE_REPRO = "PATH: meridian_repro.js\n<<<<<<< CONTENT\nconst { range } = require('./range.js');\nconst got = JSON.stringify(range(1, 3));\nconsole.log('range(1, 3) = ' + got);\nif (got !== '[1,2,3]') process.exit(1);\n>>>>>>> END";
const RANGE_FIX = ["TOOL: read\nPATH: range.js", "TOOL: edit\nPATH: range.js\n<<<<<<< SEARCH\n  for (let i = a; i < b; i++) out.push(i);\n=======\n  for (let i = a; i <= b; i++) out.push(i);\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: range includes its end"];
const MEAN_FIX = ["TOOL: read\nPATH: stats.py", "TOOL: edit\nPATH: stats.py\n<<<<<<< SEARCH\n    return sum(xs) // len(xs)\n=======\n    return sum(xs) / len(xs)\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: mean divides"];

(async function () {
  /* 1 + 2 every case, four at a time */
  const ids = B.listCases(null), proofs = [];
  for (let i = 0; i < ids.length; i += 4) proofs.push.apply(proofs, await Promise.all(ids.slice(i, i + 4).map(proveCase)));
  const skipped = proofs.filter((p) => p.skipped);
  skipped.forEach((p) => console.log("skip " + p.id + ": no " + p.skipped));
  proofs.filter((p) => !p.skipped).forEach(function (p) {
    const good = p.built.code === 0 && p.checkBefore === p.meta.check && p.verifyBefore !== 0 && p.patch.code === 0 && p.verifyAfter.code === 0 && p.checkAfter === 0 && p.lines < 200 && p.meta.files > 0 && p.task.length > 10;
    ok(good, p.id + ": check " + p.checkBefore + ", the judge fails before and passes after fix.patch, " + p.lines + " lines",
      { built: p.built.out.slice(-300), check: p.checkBefore + "/" + p.meta.check, verifyBefore: p.verifyBefore, patch: p.patch.out, verifyAfter: p.verifyAfter.out.slice(-300), checkAfter: p.checkAfter });
  });
  const re = proofs.filter((p) => /^re\d\d-/.test(p.id)), base = proofs.filter((p) => !/^re\d\d-/.test(p.id));
  ok(ids.length === 36 && re.length === 6 && re.every((p) => p.meta.kind === "reverse" && p.meta.setup === "build.sh" && Array.isArray(p.meta.needs) && fs.existsSync(path.join(CASES, p.id, "hidden"))),
    "36 cases: the 30 below and 6 reverse-engineering ones (re01-re06) with a setup, needs and a hidden/ folder kept out of the project");
  const binary = ids.filter((id) => cp.execSync("find . -type f", { cwd: path.join(CASES, id), encoding: "utf8" }).split("\n").filter(Boolean).some((f) => /\.(so|jar|class|pyc|o|a|dex|apk)$/.test(f) || /\/bin\//.test(f)));
  ok(binary.length === 0, "nothing compiled is kept in the repository: every binary is built by its case's setup", binary);
  const count = (f) => base.filter(f).length, lang = (l) => count((p) => p.meta.lang === l);
  ok(base.length === 30 && lang("python") === 10 && lang("javascript") === 8 && lang("shell") === 4 && lang("java") === 4 && lang("c") === 4, "30 cases: Python 10, JavaScript 8, shell 4, Java 4, C 4");
  ok(count((p) => p.meta.check === "passes") >= 8 && count((p) => p.meta.check === "none") >= 6 && count((p) => p.meta.check === "fails") === 30 - count((p) => p.meta.check !== "fails"),
    "checks: " + count((p) => p.meta.check === "passes") + " pass but miss the bug, " + count((p) => p.meta.check === "none") + " none, " + count((p) => p.meta.check === "fails") + " fail");
  const kinds = new Set(proofs.map((p) => p.meta.kind));
  ok(["wrong-operator", "off-by-one", "edge-case", "wrong-default", "exception", "formatting", "multi-file", "feature", "reverse"].every((k) => kinds.has(k)), "every kind is there", [...kinds]);
  ok(proofs.every((p) => !fs.existsSync(path.join(CASES, p.id, "project", "verify.sh")) && !fs.existsSync(path.join(CASES, p.id, "project", "fix.patch"))), "the judge and the fix are never inside the project the Coder sees");

  /* 3 the runner, scripted model, 2 cases */
  const replies = { "js02-range": RANGE_FIX.slice(), "sh04-greet": ["TOOL: finish\nSUMMARY: looks fine to me"] };
  const repro = { "js02-range": [RANGE_REPRO], "sh04-greet": ["NONE: it is a greeting"] };
  const res = [];
  for (const id of ["js02-range", "sh04-greet"]) res.push.apply(res, await B.run({ cases: [id], ask: scripted(replies[id], repro[id]), minutes: 0.4 }));
  const line = B.summary(res);
  ok(/^resolved 1\/2 \(js 1\/1, shell 0\/1\) · reproduced 1 · median turns 0\.5 · median \d+ s$/.test(line), "the summary line: " + line, res);
  ok(res[0].resolved && res[0].reproduced && res[0].repro === "passes" && res[0].status === "done" && res[0].turns === 0 && res[0].learned === "`<` changed to `<=`" && res[0].mapRanked && res[0].changed.join() === "range.js",
    "js02-range: the check passed already, so the Coder wrote a reproduction (failed first, passes after); a learned fix from fixer/template-repair resolved it before any model edit, as on the phone; the judge agrees", res[0]);
  ok(!res[1].resolved && !res[1].reproduced && /^none: /.test(res[1].repro) && res[1].changed.length === 0 && /^Done/.test(res[1].note),
    "sh04-greet: a run that says Done without changing anything is not resolved: the hidden judge decides, not the Coder", res[1]);
  ok(res.every((r) => r.calls >= r.turns + 2 && r.seconds >= 0), "calls count the plan, the reproduction and the review too");

  /* the Career A/B: deltas, and a refusal when the runs differ in anything but Career */
  const abOff = { careerContext: "off", url: "local", judge: "local", model: "test", context: 4096, caseMinutes: 1, caseIds: ["x"], results: [{ id: "x", resolved: false, calls: 5, seconds: 3 }] };
  const abOn = { careerContext: "on", url: "local", judge: "local", model: "test", context: 4096, caseMinutes: 1, caseIds: ["x"], results: [{ id: "x", resolved: true, calls: 4, seconds: 2 }] };
  const ab = B.compare(abOff, abOn);
  ok(ab.delta.resolved === 1 && ab.delta.modelCalls === -1 && ab.delta.seconds === -1, "Career A/B comparison reports resolved, model-call and elapsed-time deltas", JSON.stringify(ab));
  let mismatch = false; try { B.compare(abOff, Object.assign({}, abOn, { model: "other" })); } catch (e) { mismatch = /conditions differ: model/.test(e.message); }
  ok(mismatch, "Career A/B refuses results produced with different models");
  const parsed = B.args(["--career-context", "on", "--career-context-file", "career.txt", "--out", "on.json"]);
  ok(parsed.careerContext === "on" && parsed.careerContextFile === "career.txt" && parsed.out === "on.json", "the CLI accepts the explicit Career mode and snapshot file");

  /* a tool the case needs is missing: skipped and said, never failed */
  const sk = await B.run({ cases: ["re03-jar-api", "re04-pyc"], ask: scripted([], []), minutes: 0.4, have: (t) => t !== "javac" });
  ok(sk[0].skipped && sk[0].missing === "javac" && !("resolved" in sk[0]) && / · skipped 1 \(re03-jar-api: needs javac\)$/.test(B.summary(sk)) && /^resolved 0\/1 \(python 0\/1\)/.test(B.summary(sk)),
    "a missing tool (javac here) makes its case 'skipped: needs javac', not a failure: " + B.summary(sk), sk);

  /* 4 the command, against a stand-in llama-server */
  const answers = MEAN_FIX.slice(), seen = [];
  const srv = http.createServer(function (q, s) {
    let b = ""; q.on("data", (c) => b += c).on("end", function () {
      if (q.url === "/props") { s.end(JSON.stringify({ default_generation_settings: { n_ctx: 4096 } })); return; }
      const body = JSON.parse(b); seen.push(body);
      const sys = body.messages[0].content;
      const text = /^You fix code\. Reply with the change as one or more edit blocks/.test(sys) ? "no patch" : /You plan coding work/.test(sys) ? "1. Fix mean" : body.max_tokens === 120 ? "OK" : (answers.shift() || "TOOL: finish\nSUMMARY: out");
      s.setHeader("content-type", "application/json");
      s.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: text } }] }));
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port, out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "benchout-")), "r.json");
  const cli = await new Promise((r) => cp.execFile(process.execPath, [RUN, "--case", "py01-mean", "--url", "http://127.0.0.1:" + port, "--model", "test-model", "--career-context", "off", "--out", out, "--case-minutes", "0.4"], { encoding: "utf8", timeout: 20000 }, (e, o, er) => r({ code: e ? e.code : 0, out: o + er })));
  srv.close();
  const j = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : {};
  ok(cli.code === 0 && /context 4096/.test(cli.out) && /resolved 1\/1 \(python 1\/1\) · reproduced 1 · median turns \d+(\.\d+)? · median \d+ s/.test(cli.out), "the command: context from /props, the summary line printed (its shape: how many turns depends on what the Coder solves before its agent loop)", cli.out);
  ok(j.results && j.results.length === 1 && j.results[0].resolved && j.context === 4096 && j.careerContext === "off" && j.careerContextBytes === 0 && /^resolved 1\/1/.test(j.summary), "the full results and the Career mode are written where --out says, outside the repository", j);
  ok(seen.length >= 4 && seen.every((x) => x.model === "test-model" && Array.isArray(x.messages)), "every request is /v1/chat/completions with the --model name", seen.length);

  clearTimeout(deadline);
  console.log(fails ? fails + " FAILED" : "all passed (" + (proofs.length - skipped.length) + " cases proved" + (skipped.length ? ", " + skipped.length + " skipped" : "") + ")");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
