/* A live speed test tells the Governor that it runs: the job that starts it stays, as kind "test", until it ends.
   node front/chat/test/testholdtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat");
  a.ctx.setTimeout = (f, ms) => (ms > 20000 ? 0 : setTimeout(f, ms / 5));   /* the page's clock, five times as fast */
  a.run(`var HELD = [], END = null, SAYS = null, POLLS = 0, R = null;
    window.MeridianJobs = Object.assign({}, window.MeridianJobs, { available: function () { return true; } });
    MeridianEngines.answer("run", "script", function (q) { HELD.push({ kind: q.kind, quiet: q.quiet, sc: q.script }); return new Promise(function (ok) { END = ok; if (SAYS) ok({ state: "ran", code: 1, out: SAYS }); }); });
    window.termuxRun = function () { POLLS++; return Promise.resolve({ ok: true, out: POLLS < 2 ? "RUNNING\\n---OUT\\n---END" : "EXIT 0\\n---OUT\\ndone\\n---END" }); };`);
  a.run("MeridianLive.run('echo hi', { max: 30 }).then(function (r) { R = r; })");
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  await later(100);
  const h = JSON.parse(a.run("JSON.stringify(HELD)"));
  ok(h.length === 1 && h[0].kind === "test" && h[0].quiet === true && /setsid/.test(h[0].sc) && /while .*kill -0/.test(h[0].sc), "one job starts the test, says it is a test, and stays while it runs", h);
  for (let i = 0; i < 60 && a.run("POLLS") < 2; i++) await later(200);
  await later(300); ok(a.run("R") === null, "the test is over, but the caller waits until its share of the phone is free");
  a.run("END({ state: 'ran', code: 0, out: 'STARTED' })");
  for (let i = 0; i < 50 && a.run("R") === null; i++) await later(100);
  ok(a.run("R && R.ok") === true, "then it gets the result", a.run("JSON.stringify(R)"));
  a.run("R = null; SAYS = 'Governor held back Termux job: a build or a test is running'; MeridianLive.run('echo hi', { max: 30 }).then(function (r) { R = r; })"); await later(300);
  ok(a.run("R && !R.ok && /held back/.test(R.out)") === true, "held back: said at once, with why", a.run("JSON.stringify(R)"));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
