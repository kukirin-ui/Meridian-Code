/* knowledge.outcome (library/mind): a finished job tells once how it ended, under the app's own name; what Core cannot take
   now waits and goes later; what Core refuses is an error.   node library/mind/test/outcometest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const a = K.app("parallel");
a.run(`var TOLD = [], MODE = "ok"; localStorage.removeItem("meridian-outcomes-waiting-v1");
  window.MeridianData = { mind: function (op, js) { if (op !== "outcome") return "{}"; var o = JSON.parse(js);
    if (MODE === "down") return ""; if (MODE === "survival") return JSON.stringify({ ok: false, why: "Survival Mode: read only" });
    if (o.learner && o.learner !== "parallel") return JSON.stringify({ ok: false, why: "a learner reports only its own outcomes" });
    if (!(o.reward >= 0)) return JSON.stringify({ ok: false, why: "reward 0..1 is required" });
    TOLD.push(o); return JSON.stringify({ ok: true, mean: 0.7, trust: "OBSERVED" }); } };`);
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const tell = async (o) => { await a.run(`MeridianEngines.ask("knowledge", "outcome", ${JSON.stringify(o)}).then(function (r) { R = r; })`); return J("R"); };
(async () => {
  let r = await tell({ action: "coder:run", reward: 1, evidence: "check passed", learner: "labs-tree", extra: "x" });
  ok(r.state === "done" && r.verdict === "kept" && r.output.trust === "OBSERVED" && J("TOLD").length === 1, "Core keeps it", r);
  ok(J("TOLD")[0].learner === undefined && J("TOLD")[0].extra === undefined, "no name but the app's own goes along (Core knows which app calls)", J("TOLD"));
  a.run('MODE = "down"'); r = await tell({ action: "a", reward: 1 });
  ok(r.state === "done" && r.verdict === "waiting" && r.output.waiting === 1, "Core does not answer: it waits on the phone", r);
  a.run('MODE = "survival"'); r = await tell({ action: "b", reward: 0 });
  ok(r.verdict === "waiting" && r.output.waiting === 2, "Survival Mode: it waits too", r);
  a.run('MODE = "ok"'); r = await tell({ action: "c", reward: 1 });
  ok(r.verdict === "kept" && r.output.waiting === 0 && J("TOLD").map((o) => o.action).join() === "coder:run,c,a,b", "the next one takes the waiting ones along, each once", J("TOLD"));
  r = await tell({ action: "d" });
  ok(r.state === "failed" && /reward/.test(r.why), "what Core refuses is an error, not a queue", r);
  /* nobody names a learner or goes to Core's outcome by itself; what waits for Core's answer (repro, recipes) is listed in engines-baseline.txt */
  const fs = require("fs"), direct = ["meridian-coder.js", "meridian-media.js", "meridian-codegen.js", "meridian-labs-knowledge.js", "model-lab.js", "cognitive.js", "meridian-library.js"].filter((f) => /MeridianMind\.outcome\(|learner:/.test(fs.readFileSync(K.web(f), "utf8")));
  ok(!direct.length, "the parts that report a job ask knowledge.outcome", direct);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
