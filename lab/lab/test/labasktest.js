/* Labs reaches Termux through MeridianJobs.run("termux", ...) even when MeridianRepro is absent,
   and sends episodes and outcomes via knowledge.keep and knowledge.outcome.   node lab/lab/test/labasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };

(async () => {
  const a = K.app("parallel");
  a.run([
    "delete window.MeridianRepro;",
    "delete window.MeridianMind;",
    "delete window.MeridianLibrary;",
    "var LAB_JOBS = [], LAB_KEEPS = [], LAB_OUTS = [];",
    "window.MeridianJobs = {",
    "  run: function (kind, req, o) {",
    "    LAB_JOBS.push({ kind: kind, script: req && req.script, timeoutMs: o && o.timeoutMs });",
    "    var sc = String(req && req.script || '');",
    "    if (sc.indexOf('search/repositories') >= 0) return Promise.resolve({ ok: true, text: '__VIA curl' + String.fromCharCode(10) + JSON.stringify({ items: [{ full_name: 'org/hal', html_url: 'https://github.com/org/hal', stargazers_count: 5, pushed_at: '2026-12-01' }] }) });",
    "    if (sc.indexOf('__RC=') >= 0) return Promise.resolve({ ok: true, text: 'ok-from-termux' + String.fromCharCode(10) + '__RC=0' });",
    "    return Promise.resolve({ ok: true, text: 'hello-labs' });",
    "  }",
    "};",
    "MeridianEngines.answer('knowledge', 'keep', function (i) { LAB_KEEPS.push(i); return { verdict: 'kept', id: 'ep-1', merged: false }; });",
    "MeridianEngines.answer('knowledge', 'outcome', function (o) { LAB_OUTS.push(o); return { verdict: 'kept' }; });"
  ].join("\n"));
  const J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");

  const out1 = await a.run("MeridianLabs.sh('echo hi')");
  ok(out1 === "hello-labs" && J("LAB_JOBS").length === 1 && J("LAB_JOBS")[0].kind === "termux", "MeridianLabs.sh reaches Termux via MeridianJobs.run without MeridianRepro", { out1, jobs: J("LAB_JOBS") });

  const outNull = await a.run("(function(){ var orig = MeridianJobs.run; MeridianJobs.run = function(){ return Promise.resolve({ ok: false, text: '', err: 'no core' }); }; return MeridianLabs.sh('echo hi').then(function(r){ MeridianJobs.run = orig; return r; }); })()");
  ok(outNull === null, "MeridianLabs.sh returns null when MeridianJobs does not answer", outNull);

  const bad = await a.run("(function(){ var orig = MeridianJobs.run; MeridianJobs.run = function(){ return Promise.resolve({ ok: false, text: 'fatal: no such branch', code: 128, err: 'exit 128' }); }; return MeridianLabs.sh('git clone x').then(function(r){ MeridianJobs.run = orig; return r; }); })()");
  ok(bad === "fatal: no such branch", "a command that failed has still answered: its words come back", bad);

  const own = await a.run("(function(){ var J = MeridianJobs; J.available = function(){ return false; }; MeridianPage.stub('parallel.jobOpen', function (sh) { return { sh: sh }; }); MeridianPage.stub('parallel.jobPoll', function (h) { return JSON.stringify({ done: true, out: 'own ' + h.sh }); });"
    + " return MeridianLabs.sh('echo hi').then(function(r){ delete J.available; MeridianPage.unstub('parallel.jobOpen'); MeridianPage.unstub('parallel.jobPoll'); return r; }); })()");
  ok(own === "own echo hi", "without Core, Parallel's own runner still runs the Labs' command", own);

  const items = await a.run("MeridianLabsLibrary.search('vibrator', 'hal')");
  ok(Array.isArray(items) && items.length === 1 && items[0].full === "org/hal", "MeridianLabsLibrary.search works via MeridianLabs.sh without MeridianRepro", items);

  await a.run("MeridianLabsEngine.discover('phone');");
  const r = await a.run("MeridianLabsEngine.run()");
  ok(r && Array.isArray(r.results) && r.results.length > 0, "MeridianLabsEngine.runAll completes without MeridianRepro or MeridianMind", r && r.results && r.results.length);
  const keeps = J("LAB_KEEPS");
  const outs = J("LAB_OUTS");
  const decided = (r && r.results || []).filter((x) => x.status === "PASS" || x.status === "FAIL").length;
  ok(keeps.length === 1 && keeps[0].episode && keeps[0].evidence, "labs-engine sends exactly one episode via knowledge.keep with evidence", keeps);
  ok(outs.length === decided, "labs-engine sends one knowledge.outcome per decided test", { outs: outs.length, decided });
  ok(J("LAB_JOBS").some((j) => j.script && j.script.indexOf("__RC=") >= 0), "labs-engine reached Termux through MeridianLabs.sh -> MeridianJobs.run", J("LAB_JOBS").length);

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
