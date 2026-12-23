/* Android Lab repairs a generated program for real: the owner's yes, the Fixer's ask, a real run of the program. The page is
   Parallel's own; the Sandbox behind run.code runs on this machine (fixer/autofeed's local one).
   node lab/android/test/labrepairtest.js */
"use strict";
const path = require("path"), K = require("../../../tools/check/testkit.js"), local = require(path.join(K.root, "fixer/autofeed/test/_localsandbox.js"));
const a = K.app("parallel"), w = a.ctx.window || a.ctx; let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
for (const [n, v] of [["setTimeout", setTimeout], ["clearTimeout", clearTimeout], ["AbortController", AbortController]]) { a.ctx[n] = v; w[n] = v; }
const runs = []; w.MeridianEngines.answer("run", "code", (q) => { runs.push(q); return local.verify({ files: q.files.map((f) => ({ path: f.path, broken: f.text })), run: { cmd: q.cmd, build: q.build, timeoutS: q.limit }, expect: q.expect }, null).then((v) => ({ verdict: v.pass ? "pass" : "fail", why: v.diff, exit: v.exit, out: v.out, err: v.err, ms: v.ms, timedOut: v.timedOut, phase: v.phase, error: "" })); });
w.MeridianEngines.answer("knowledge", "keep", () => ({ verdict: "kept", id: "k1" }));
const until = async (f) => { for (let i = 0; i < 1000 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); return f(); };
(async () => {
  const L = w.MeridianAndroidLab, G = L.generator, prep = G.prepareRepair, CS = Object.values(L).filter((x) => x && x.ops && x.export)[0], O = CS.ops;
  const p = prep({ seed: 4, strategy: "PROPERTY" }); ok(p.ok && O.run(p.caseId, p.op.id).ok === false && !runs.length, "nothing runs before the owner's yes", p);
  O.approve(p.caseId, p.op.id); const r = O.run(p.caseId, p.op.id), op = () => JSON.parse(JSON.stringify(CS.get(p.caseId))).ops.filter((o) => o.id === p.op.id)[0];
  ok(r.ok && r.pending, "after it the repair is under way", r); await until(() => op().status !== "RUNNING"); const o = op();
  ok(o.status === "RESULT_CAPTURED" && o.output.label === "SANDBOX_PASS" && o.output.class === "REPAIRED" && o.output.verified === false, "it is repaired by a template, and the pass is a real run's", o);
  ok(runs.length >= 2 && runs.length <= 6 && runs.every((q) => /^python3 main.py$/.test(q.cmd)), "with the command that runs it, within the approved number of tries", runs.map((q) => q.cmd));
  const s = await G.shrink({ lang: "python", path: "main.py", broken: "# one\n\n# two\nprint(1 - 1)\n", expect: "2\n" }); ok(s.ok && s.shrunk && s.minimized.trim() === "print(1 - 1)", "a failing program is made smaller by real runs", s);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
