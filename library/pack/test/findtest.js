/* knowledge.find (library/pack): the one way a question gets the library's knowledge. In Chat's real page, with Core and
   the search server stood in: what is asked of whom, in how much time, and what comes back.   node library/pack/test/findtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const a = K.app("chat");
a.run("(function (f, c) { setTimeout = f; clearTimeout = c; })")(setTimeout, clearTimeout);   /* the stand-in page has no clock of its own */
a.run(`
  var CALLS = [], TASK = true, HIT = true, ST = { ready: false, reason: "Search services offline" }, REFRESH = 0, SEARCHED = [], DELAY = 0;
  window.MeridianData = { call: function (m, js) { var b = JSON.parse(js); CALLS.push(b);
    if (b.op === "task") return JSON.stringify({ task: TASK });
    if (b.op === "also") return JSON.stringify({ ids: ["w1", "w2"] });
    if (b.op === "formodel" || b.op === "fused") return JSON.stringify(HIT ? { used: ["c1"], statuses: ["proven"], noCard: false, text: "CARD c1 " + b.op } : { used: [], statuses: [], noCard: true, text: "INDEX SEARCH: NO CARD" });
    return "{}"; } };
  MeridianPage.stub("search.embedding", { state: function () { return ST; }, refresh: function () { REFRESH++; return Promise.resolve(ST); },
    search: function (q, o) { SEARCHED.push(o); return new Promise(function (r) { setTimeout(function () { r([{ id: "c1", cosine: 0.7, rerank: 0.9 }]); }, DELAY); }); } });
  window.MeridianLearn = { forModel: function (q, n) { return { text: "LEARNED l1 " + n, used: ["l1"], titles: { l1: "My fix" } }; } };
  window.MeridianCareer = { context: function (q, n) { return { ok: true, text: "COMP " + n, hits: [{ id: "k1", title: "Testing", trust: "SOURCE" }] }; } };`);
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const find = async (input, o) => { a.run("CALLS = []; SEARCHED = []; R = null;"); await a.run(`MeridianEngines.ask("knowledge", "find", ${JSON.stringify(input)}, ${JSON.stringify(o || {})}).then(function (r) { R = r; })`); return J("R"); };
const op = (name) => J("CALLS").filter((c) => c.op === name)[0];
(async () => {
  let r = await find({ q: "adb is offline", modelB: 4 });
  ok(r.verdict === "found" && r.output.text === "CARD c1 formodel\n\nLEARNED l1 1200" && r.used.join() === "c1,l1", "the library's card, then the learned one, as one text", r);
  ok(r.output.cards[1].title === "My fix" && r.output.cards[1].from === "learned" && r.output.cards[0].status === "proven", "each card with its title, status and where it is from", r.output.cards);
  ok(op("formodel").k === 1 && op("formodel").chars === 1800 && op("formodel").methods === false, "a model of up to 8B gets one short card", op("formodel"));
  ok(a.run("REFRESH") === 1 && r.evidence.cards === "words" && /offline/.test(r.evidence.why), "the servers are looked for once; not there: words only, and it says why", r.evidence);
  r = await find({ q: "adb is offline", modelB: 4 });
  ok(a.run("REFRESH") === 1, "not looked for again within a minute");
  a.run("ST = { ready: true };");
  r = await find({ q: "adb je offline", modelB: 14, career: 3 });
  ok(r.output.text.indexOf("CARD c1 fused") === 0 && r.evidence.cards === "words, meaning and a second reading" && op("fused").vector[0].rerank === 0.9, "with the servers: both searches and the reranker, fused in Core", r);
  ok(J("SEARCHED")[0].also.join() === "w1,w2" && J("SEARCHED")[0].budgetMs > 800 && J("SEARCHED")[0].budgetMs <= 1400, "the reranker gets the words' cards too, and the time there is", J("SEARCHED"));
  ok(op("fused").q === "adb je offline", "Croatian goes as it is written, no translation is waited for");
  ok(/COMP 3/.test(r.output.text) && r.used.indexOf("k1") > 0 && op("fused").k === undefined, "the Career Library's competencies when asked for; a big model gets the full room", r.used);
  /* the fix library and the verified tasks, only for a caller that asks for them */
  a.run('FIXQ = []; MeridianPage.stub("knowledge.fixes", function (q, o) { FIXQ.push([q, o]); return Promise.resolve([{ id: "f1", lang: "python", error: { signature: "NameError: x" }, fixed: "x = 1" }, { id: "f2", lang: "python" }]); }); EX = []; MeridianMind.examples = function (q, o) { EX.push(o); return { text: "EXAMPLE e1", used: ["e1"] }; };');
  r = await find({ q: "NameError: x", modelB: 4 });
  ok(J("FIXQ").length === 0 && J("EX").length === 0 && !/Proven fix/.test(r.output.text), "no fixes and no examples for a caller that did not ask for them", r.used);
  r = await find({ q: "NameError: x", modelB: 4, fixes: 3, lang: "python", examples: 1, slot: "fixer-python" });
  ok(/Proven fix f1 \[python, passed in the Sandbox\] for NameError: x:\nx = 1/.test(r.output.text) && /EXAMPLE e1/.test(r.output.text) && r.used.join() === "c1,l1,f1,e1", "asked for: the proven fix with its code, then the verified task", r);
  ok(r.output.cards[2].from === "fixes" && r.output.cards[3].from === "examples" && J("FIXQ")[0][1].lang === "python" && J("FIXQ")[0][1].limit === 3 && J("EX")[0].slot === "fixer-python" && J("EX")[0].n === 1, "each says where it is from; the language and the slot go along", J("FIXQ"));
  a.run('MeridianPage.stub("knowledge.fixes", function () { throw new Error("down"); });');
  r = await find({ q: "NameError: x", modelB: 4, fixes: 3 });
  ok(r.state === "done" && r.used.join() === "c1,l1", "a fix library that fails costs no answer", r);
  a.run('MeridianPage.unstub("knowledge.fixes");');
  ok(a.run('MeridianPage.need("knowledge.fixes") === MeridianLibrary.search') === true, "in the real page the fix library hands its search in");
  a.run("DELAY = 5000;"); const t0 = Date.now(); r = await find({ q: "adb is offline" }, { seconds: 0.7 });
  ok(Date.now() - t0 < 1200 && r.state === "done" && op("formodel") && /took over/.test(r.evidence.why), "a slow server: the words' answer still comes in time", r);
  a.run("DELAY = 0; TASK = false;"); r = await find({ q: "what a day" });
  ok(J("SEARCHED").length === 0 && op("formodel"), "a message that asks for no work is searched by its words only");
  a.run("HIT = false; window.MeridianLearn = null;"); r = await find({ q: "what a day" });
  ok(r.verdict === "nothing" && r.output.text === "" && r.output.note === "", "and when nothing fits it stays silent", r);
  a.run("TASK = true;"); r = await find({ q: "fix my flux capacitor", learned: false });
  ok(r.verdict === "nothing" && /NO CARD/.test(r.output.note) && r.output.text === "", "a question about work with no card: the note says so, apart from the text", r);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
