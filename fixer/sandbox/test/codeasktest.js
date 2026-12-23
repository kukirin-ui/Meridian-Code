/* run.code: files and a command go through the one Sandbox (its run.sh run here for real, by a stand-in for Parallel's job
   runner), and the verdict is only what the run showed.   node tools/check/test_stations.js fixer/sandbox */
"use strict";
const path = require("path"), fs = require("fs"), vm = require("vm"), os = require("os"), crypto = require("crypto"), cp = require("child_process");
const K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
function page(runner) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "codeask-")), live = [], cancelled = [], audit = [];
  const w = { crypto: crypto.webcrypto, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, console, Date, Promise, Uint8Array, localStorage: { getItem: () => null, setItem() {} },
    btoa: (s) => Buffer.from(s, "binary").toString("base64"), atob: (s) => Buffer.from(s, "base64").toString("binary") };
  w.window = w; w.globalThis = w;
  w.MeridianClock = { every: (s, fn) => { const t = setInterval(fn, 40); return { stop() { clearInterval(t); } }; } };
  w.MeridianFixAudit = { record: async (e) => { audit.push(e); return { ok: true }; }, archiveWith() {} };
  vm.runInNewContext(K.page + "\n" + ["meridian-jobs.js", "meridian-sandbox-run.js", "meridian-sandbox.js"].map((f) => fs.readFileSync(K.web(f), "utf8")).join("\n"), w);
  if (runner) {
    w.MeridianPage.provide("parallel.jobOpen", () => (cmd) => {
      const j = { done: false, out: "", code: 0 }; live.push(j);
      j.p = cp.spawn("sh", ["-c", cmd], { env: Object.assign({}, process.env, { HOME: home }), detached: true });
      j.p.stdout.on("data", (b) => { j.out += b; }); j.p.stderr.on("data", (b) => { j.out += b; }); j.p.on("close", (c) => { j.done = true; j.code = c; }); return j; });
    w.MeridianPage.provide("parallel.jobPoll", () => (j) => JSON.stringify({ done: j.done, out: j.out, code: j.code }));
    w.MeridianPage.provide("parallel.jobCancel", () => (j) => { cancelled.push(1); try { process.kill(-j.p.pid, "SIGKILL"); } catch (e) { } });
  }
  return { ask: (q, o) => w.MeridianEngines.ask("run", "code", q, o), E: w.MeridianEngines, S: w.MeridianSandbox, live, cancelled, audit, end: () => fs.rmSync(home, { recursive: true, force: true }) };
}
const py = (text, more) => Object.assign({ lang: "python", files: [{ path: "main.py", text }], cmd: "python3 main.py", limit: 5 }, more);
(async () => {
  const P = page(true);
  let r = await P.ask(py("print('hi')", { expect: "hi\n" }), { from: "test" });
  ok(r.state === "done" && r.verdict === "pass" && r.output.exit === 0 && r.output.out === "hi\n" && r.evidence.checked === "the exact output", "the exact output: pass", r);
  ok(P.audit.map((e) => e.kind).join() === "sandbox-start,sandbox-finish", "the Sandbox's audit has the run", P.audit);
  r = await P.ask(py("print('ho')", { expect: "hi\n" }));
  ok(r.verdict === "fail" && /expected "hi"/.test(r.output.why), "another output: fail, and where it differs", r);
  r = await P.ask(py("import sys; print('x', file=sys.stderr); sys.exit(3)"));
  ok(r.verdict === "fail" && r.output.exit === 3 && r.output.err === "x\n", "no expected output: the exit code decides", r);
  r = await P.ask(py("while True: pass", { limit: 1 }));
  ok(r.verdict === "fail" && r.output.timedOut && /Timed out/.test(r.output.why), "past its limit it is stopped: fail", r);
  r = await P.ask(py("", { cmd: "nosuchlang main.py" }));
  ok(r.state === "done" && r.verdict === "" && /nosuchlang is not installed/.test(r.output.why) && r.evidence === null, "a language that is not there says nothing about the code", r);
  r = await P.ask(py("print('a' * 40000)", { expect: "b" }));
  ok(r.verdict === "" && /cannot be compared/.test(r.output.why), "an output the Sandbox cut is no verdict", r);
  /* Stop: the run and one that still waits in line */
  P.S.setLimit(1);
  const a = P.ask(py("import time; time.sleep(20)", { limit: 20 }), { run: "r1" }), b = P.ask(py("print(1)"), { run: "r1" });
  for (let i = 0; i < 100 && P.live.length < 2; i++) await new Promise((x) => setTimeout(x, 50));
  await new Promise((x) => setTimeout(x, 400)); const jobs = P.live.length; P.E.stop("r1");
  ok((await a).state === "stopped" && (await b).state === "stopped", "Stop answers at once");
  for (let i = 0; i < 60 && P.S.sessions().running + P.S.sessions().queued; i++) await new Promise((x) => setTimeout(x, 50));
  ok(P.cancelled.length === 1 && P.S.sessions().running === 0 && P.S.sessions().queued === 0, "the running program is cancelled in Termux and the waiting one leaves the line", [P.cancelled.length, P.S.sessions()]);
  await new Promise((x) => setTimeout(x, 500)); ok(P.live.length <= jobs + 1, "after that only its folder is wiped", [jobs, P.live.length]);
  P.end();
  const N = page(false); r = await N.ask(py("print(1)"));
  ok(r.state === "done" && r.verdict === "" && /Core is needed to reach Termux/.test(r.output.why), "without Termux: no verdict, and why", r); N.end();
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
