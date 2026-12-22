/* Android Lab asks the Knowledge engine (knowledge.find) what the family knows, and searches nothing by itself: the case's
   analysis, the Knowledge pane and an engineering task. In Parallel's real page, with Core stood in at the bridge and the
   search by meaning held back by hand.   node lab/android/test/labknowledgetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const a = K.app("parallel");
a.run(`
  var FINDS = [], TOLD = [], HOLD = [];
  window.MeridianData = { mind: function (op, js) { if (op === "outcome") TOLD.push(JSON.parse(js)); return JSON.stringify({ ok: true, trust: "OBSERVED" }); },
    lib: function (op) { return JSON.stringify(op === "search" ? { ok: true, cards: [{ id: "f-1", lang: "java", error: { signature: "error: ';' expected" }, fixed: "int x = 1;" }, { id: "f-other", lang: "java", error: { signature: "error: incompatible types: String cannot be converted to int" }, fixed: "int y = 2;" }] } : { ok: true, id: "f" }); },
    call: function (m, js) { var b = JSON.parse(js); if (m !== "engine.pack") return ""; if (b.op === "also") return JSON.stringify({ ids: [] }); if (b.op !== "formodel" && b.op !== "fused") return "{}";
      FINDS.push(b); return JSON.stringify(/audio/.test(b.q) ? { used: ["k-hal", "k-old"], statuses: ["proven", "inbox"], noCard: false, text: "CARD k-hal: restart audioserver" } : { used: [], statuses: [], noCard: true, text: "NO CARD" }); } };
  MeridianPage.stub("search.embedding", { state: function () { return { ready: true }; }, refresh: function () { return Promise.resolve(); }, search: function (q) { return new Promise(function (r) { HOLD.push(function () { r([]); }); }); } });
  MeridianLearn.forModel = function () { return { text: "", used: [] }; };
  window.MeridianAurora = null;
  var L = MeridianAndroidLab, X = L.engine;
  function free() { HOLD.splice(0).forEach(function (f) { f(); }); }`);
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const soon = () => new Promise((r) => setTimeout(r, 5));
(async () => {
  /* a case */
  a.run(`var ID = X.open({ title: "Audio" }).case.sessionId; X.intake(ID, "audio hal missing after the update"); var W1 = X.work(ID);`);
  ok(J("W1").ok && J("W1").knowledge.status === "PENDING" && J("X.get(ID)").analysis.knowledge.status === "PENDING", "the analysis stands at once and says that the library is being asked", J("W1").knowledge);
  await soon(); a.run("free();"); await soon();
  let k = J("X.get(ID)").analysis.knowledge;
  ok(k.status === "PASS" && k.used.join() === "k-hal,k-old" && k.sources[0].established === true && k.sources[1].established === false, "then the library's cards are in it, each with its status", k);
  ok(J("FINDS").length === 1 && /audio hal missing/.test(J("FINDS")[0].q), "one question, about the case", J("FINDS"));
  a.run(`X.work(ID);`); await soon(); a.run(`var LATE = HOLD.splice(0); X.observe(ID, { key: "wifi", value: "ok", text: "t", provenance: "INFERRED" }); X.work(ID);`); await soon();
  const mark = J("X.get(ID)").analysis.knowledge.ask; a.run("LATE.forEach(function (f) { f(); });"); await soon();
  ok(J("X.get(ID)").analysis.knowledge.ask === mark, "a late answer for an older analysis does not land in the newer one", J("X.get(ID)").analysis.knowledge);
  a.run("free();"); await soon();
  ok(J("X.get(ID)").analysis.knowledge.status === "PASS", "which gets its own");
  const before = J("FINDS").length; a.run(`L.generator.run({ mode: "TRAIN", cases: 2, seed: 1, target: "fixture" });`); await soon(); a.run("free();"); await soon();
  ok(J("FINDS").length === before, "synthetic training cases do not ask the library");

  /* the Knowledge pane's Retrieve */
  let r = J("L.agent.retrieve('audio')");
  ok(r.ok === false && /OFF/.test(r.why) && J("FINDS").length === before, "with AI off nothing is asked", r);
  a.run(`L.controls.set("ai", "MANUAL"); L.agent.retrieve("audio is gone").then(function (x) { GOT = x; });`); await soon(); a.run("free();"); await soon();
  ok(J("GOT").ok && J("GOT").cards.length === 2 && /restart audioserver/.test(J("GOT").text) && J("FINDS").length === before + 1, "with AI on: the engine's cards and text, from one search", J("GOT"));

  /* an engineering task: the Fixer gets what the library said, and the build that passed twice credits those cards */
  a.run(`var T = MeridianAndroidEng.tasks, TID = T.create({ title: "audio policy", goal: "it compiles", files: [{ path: "src/A.java", text: "class A { int x = 1 }\\n" }] }).task.id, GOAL = "", KN = null, RUNS = 0;
    var RP = { cardId: function (b) { return "repro-" + b.id; }, stateOf: function (v) { return v === "passes" ? "PASS" : "FAIL"; }, replay: function () { return Promise.resolve({ verdict: "passes" }); },
      capture: function (o) { RUNS++; return Promise.resolve({ ok: true, bundle: { id: "p" + RUNS, status: o.expect === "fail" ? "failing" : "passing", observed: { code: o.expect === "fail" ? 1 : 0, out: o.expect === "fail" ? "src/A.java:1: error: ';' expected\\n1 error" : "ok" } } }); } };
    T.build(TID, { baseline: true, repro: RP }).then(function (x) { BASE = x; });`); await soon();
  a.run(`T.knowledge(TID, "audio").then(function (x) { KN = x; });`); await soon(); a.run("free();"); await soon();
  ok(J("KN").ok && J("KN").cards.map((c) => c.id).join() === "f-1,k-hal,k-old" && J("KN").cards[0].trust === "proven", "Ask the library: its cards and the proven fix for this very error (not the one for another), strongest first", J("KN"));
  a.run(`T.fix(TID, { fixer: function (c, o) { GOAL = o.goal; return { files: [{ path: "src/A.java", text: "class A { int x = 1; }\\n" }], model: "stand-in" }; } }).then(function (x) { FX = x; T.approve(TID, x.diff.id, { broad: true }); AP = T.apply(TID, x.diff.id); });`); await soon();
  ok(/restart audioserver/.test(a.run("GOAL")) && /int x = 1;/.test(a.run("GOAL")), "the Fixer gets the cards' text, not only their ids", a.run("GOAL"));
  ok(J("TOLD").length === 0, "a change nobody tried yet credits no card", J("TOLD"));
  a.run(`T.check(TID); T.build(TID, { repro: RP }).then(function () { return T.verify(TID, { repro: RP }); }).then(function (v) { V1 = v; return T.verify(TID, { repro: RP }); }).then(function (v) { V2 = v; });`); await soon();
  const told = J("TOLD");
  ok(J("V1").ok && told.length === 3 && told.map((o) => o.card).sort().join() === "f-1,k-hal,k-old" && told.every((o) => o.action === "card-proven:" + o.card && o.scope === "measured" && o.reward === 1 && o.learner === undefined), "the build passed twice: each card the change was made with is told once, as measured", [J("V1"), told]);
  const src = ["meridian-android-lab.js", "meridian-android-eng.js"].map((f) => require("fs").readFileSync(K.web(f), "utf8")).join("\n");
  ok(!/MeridianKnowledge|MeridianRouter|MeridianMind\.(search|query|examples)|M\.query|MeridianLibrary\.search/.test(src), "neither file searches the library, the Mind or the pack by itself");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
