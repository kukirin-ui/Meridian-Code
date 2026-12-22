/* knowledge.outcome and knowledge.choose (library/mind): a finished job tells once how it ended, under the app's own name; what Core cannot take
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
  /* whether the cards of one prompt helped: one word for each, a pass with its evidence, a fail as weak evidence */
  a.run("TOLD = []"); r = await tell({ cards: ["c1", "L-11"], ctx: "python", reward: 1, evidence: "the Sandbox passed" });
  ok(r.verdict === "kept" && r.output.told === 2 && J("TOLD").map((o) => o.action + " " + o.card + " " + o.reward + " " + o.scope + " " + o.evidence).join("|") === "card-proven:c1 c1 1 sandbox the Sandbox passed|card-proven:L-11 L-11 1 sandbox the Sandbox passed", "a pass counts for exactly the cards named, as the Sandbox's word", J("TOLD"));
  a.run("TOLD = []"); r = await tell({ cards: ["c1"], ctx: "python", reward: 0, evidence: "refused" });
  ok(J("TOLD").length === 1 && J("TOLD")[0].action === "card-tried:c1" && J("TOLD")[0].reward > 0.35 && J("TOLD")[0].reward < 0.5 && J("TOLD")[0].evidence === undefined, "a fail ranks a card lower, without the evidence that takes its trust, and never under the bar that holds a card back", J("TOLD"));
  r = await tell({ cards: ["c1"], ctx: "python" });
  ok(r.state === "failed" && /reward/.test(r.why), "without a verdict nothing is told", r);
  /* knowledge.choose: the defaults until 6 results are in, then Core's order; an option Core does not name stays at the end */
  const choose = async (o) => { await a.run(`MeridianEngines.ask("knowledge", "choose", ${JSON.stringify(o)}).then(function (r) { R = r; })`); return J("R"); };
  a.run('RANK = []; ASKED = null; var old = MeridianData.mind; MeridianData.mind = function (op, js) { if (op !== "rank") return old(op, js); ASKED = JSON.parse(js); return JSON.stringify({ ok: true, ranked: RANK }); };');
  const q = { what: "patch", options: ["0.2", "0.7", "1"], ctx: "coder|m" };
  a.run('RANK = [{ action: "patch:1", n: 3, mean: 0.6 }, { action: "patch:0.2", n: 2, mean: 0.2 }, { action: "patch:0.7", n: 0, mean: 0.5 }];');
  r = await choose(q);
  ok(r.verdict === "defaults" && r.output.order.join() === "0.2,0.7,1" && /5 of 6 results/.test(r.evidence), "5 results: still the given order, and it says why", r);
  ok(J("ASKED").actions.join() === "patch:0.2,patch:0.7,patch:1" && J("ASKED").ctx === "coder|m", "Core is asked for this model's results only", J("ASKED"));
  a.run('RANK[0].n = 4; RANK.pop();'); r = await choose(q);
  ok(r.verdict === "learned" && r.output.order.join() === "1,0.2,0.7", "6 results: Core's order, and nothing is lost", r);
  a.run("MeridianData.mind = function () { return ''; };"); r = await choose(q);
  ok(r.verdict === "defaults" && r.output.order.join() === "0.2,0.7,1", "without Core: the given order", r);
  /* nobody names a learner or goes to Core's outcome by itself; what waits for Core's answer (repro, recipes) is listed in engines-baseline.txt */
  const fs = require("fs"), direct = ["meridian-coder.js", "meridian-media.js", "meridian-codegen.js", "meridian-labs-knowledge.js", "model-lab.js", "cognitive.js", "meridian-library.js"].filter((f) => /MeridianMind\.outcome\(|learner:/.test(fs.readFileSync(K.web(f), "utf8")));
  ok(!direct.length, "the parts that report a job ask knowledge.outcome", direct);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
