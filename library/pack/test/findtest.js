/* knowledge.find (library/pack): the one way a question gets the library's knowledge. In Chat's real page, with Core and
   the search server stood in: what is asked of whom, in how much time, and what comes back.   node library/pack/test/findtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const a = K.app("chat");
a.run("(function (f, c) { setTimeout = f; clearTimeout = c; })")(setTimeout, clearTimeout);   /* the stand-in page has no clock of its own */
a.run("var REAL = window.MeridianLearn; MERIDIAN_KNOWLEDGE_DATA.cards.push({ id: 'c1', title: 'A server that is killed', cat: 'localai', status: 'proven' }, { id: 'k1', title: 'Testing', cat: 'career', area: 'career', status: 'verified', body: 'COMP k1' }, { id: 'c1b', title: 'x', cat: 'career', area: 'career', status: 'inbox', body: 'x' });");
a.run(`
  var CALLS = [], TASK = true, HIT = true, ST = { ready: false, reason: "Search services offline" }, REFRESH = 0, SEARCHED = [], DELAY = 0;
  window.MeridianData = { call: function (m, js) { var b = JSON.parse(js); CALLS.push(b);
    if (b.op === "task") return JSON.stringify({ task: TASK });
    if (b.op === "also") return JSON.stringify({ ids: ["w1", "w2"] });
    if (b.op === "formodel" || b.op === "fused") return JSON.stringify(HIT ? { used: ["c1"], statuses: ["proven"], noCard: false, text: "CARD c1 " + b.op } : { used: [], statuses: [], noCard: true, text: "INDEX SEARCH: NO CARD" });
    if (b.op === "search") return JSON.stringify({ hits: b.area === "career" ? [{ id: "c1", score: 9, cover: 1, rank: 1 }, { id: "k1", score: 5, cover: 1, rank: 2 }] : [] });
    return "{}"; } };
  MeridianPage.stub("search.embedding", { state: function () { return ST; }, refresh: function () { REFRESH++; return Promise.resolve(ST); },
    search: function (q, o) { SEARCHED.push(o); return new Promise(function (r) { setTimeout(function () { r([{ id: "c1", cosine: 0.7, rerank: 0.9 }]); }, DELAY); }); } });
  window.MeridianLearn = { forModel: function (q, n) { return { text: "LEARNED l1 " + n, used: ["l1"], titles: { l1: "My fix" } }; } };`);
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const find = async (input, o) => { a.run("CALLS = []; SEARCHED = []; R = null;"); await a.run(`MeridianEngines.ask("knowledge", "find", ${JSON.stringify(input)}, ${JSON.stringify(o || {})}).then(function (r) { R = r; })`); return J("R"); };
const op = (name) => J("CALLS").filter((c) => c.op === name)[0];
(async () => {
  let r = await find({ q: "adb is offline", modelB: 4 });
  ok(r.verdict === "found" && r.output.text === "CARD c1 formodel\n\nLEARNED l1 1200" && r.used.join() === "c1,l1", "the library's card, then the learned one, as one text", r);
  ok(r.output.cards[1].title === "My fix" && r.output.cards[1].from === "learned" && r.output.cards[0].status === "proven", "each card with its title, status and where it is from", r.output.cards);
  r = await find({ q: "llama-server memory", modelB: 4 }); ok(r.output.cards[0].category === "localai", "a library card says its branch", r.output.cards[0]);
  ok(op("formodel").k === 1 && op("formodel").chars === 1800 && op("formodel").methods === false, "a model of up to 8B gets one short card", op("formodel"));
  ok(a.run("REFRESH") === 1 && r.evidence.cards === "words" && /offline/.test(r.evidence.why), "the servers are looked for once; not there: words only, and it says why", r.evidence);
  r = await find({ q: "adb is offline", modelB: 4 });
  ok(a.run("REFRESH") === 1, "not looked for again within a minute");
  a.run("ST = { ready: true };");
  r = await find({ q: "adb je offline", modelB: 14, career: 3 });
  ok(r.output.text.indexOf("CARD c1 fused") === 0 && r.evidence.cards === "words, meaning and a second reading" && op("fused").vector[0].rerank === 0.9, "with the servers: both searches and the reranker, fused in Core", r);
  ok(J("SEARCHED")[0].also.join() === "w1,w2" && J("SEARCHED")[0].budgetMs > 800 && J("SEARCHED")[0].budgetMs <= 1400, "the reranker gets the words' cards too, and the time there is", J("SEARCHED"));
  ok(op("fused").q === "adb je offline", "Croatian goes as it is written, no translation is waited for");
  ok(/COMPETENCY k1 \[verified\] ---\nCOMP k1/.test(r.output.text) && r.used.indexOf("k1") > 0 && op("search").k === 3 && op("fused").k === undefined, "the Career Library's competencies when asked for; a big model gets the full room", r.used);
  /* the verified tasks, only for a caller that asks for them */
  a.run('EX = []; MeridianMind.examples = function (q, o) { EX.push(o); return { text: "EXAMPLE e1", used: ["e1"] }; };');
  r = await find({ q: "NameError: x", modelB: 4 });
  ok(J("EX").length === 0 && !/Proven fix|EXAMPLE/.test(r.output.text), "no fixes and no examples for a caller that did not ask for them", r.used);
  r = await find({ q: "NameError: x", modelB: 4, examples: 1, slot: "fixer-python" });
  ok(/EXAMPLE e1/.test(r.output.text) && r.used.join() === "c1,l1,e1" && r.output.cards[2].from === "examples" && J("EX")[0].slot === "fixer-python" && J("EX")[0].n === 1, "asked for: the verified task, and the slot goes along", r);
  a.run("DELAY = 5000;");
  const tShort0 = Date.now(); r = await find({ q: "adb is offline" }, { seconds: 0.7 }); const dtShort = Date.now() - tShort0;
  const tLong0 = Date.now(); const rLong = await find({ q: "adb is offline" }, { seconds: 1.5 }); const dtLong = Date.now() - tLong0;
  ok(dtShort < dtLong && r.state === "done" && rLong.state === "done" && op("formodel") && /took over/.test(r.evidence.why), "a slow server: the words' answer still comes in time", { r, dtShort, dtLong });
  a.run("DELAY = 0; TASK = false;"); r = await find({ q: "what a day" });
  ok(J("SEARCHED").length === 0 && op("formodel"), "a message that asks for no work is searched by its words only");
  a.run("HIT = false; window.MeridianLearn = null;"); r = await find({ q: "what a day" });
  ok(r.verdict === "nothing" && r.output.text === "" && r.output.note === "", "and when nothing fits it stays silent", r);
  a.run("TASK = true;"); r = await find({ q: "fix my flux capacitor", learned: false });
  ok(r.verdict === "nothing" && /NO CARD/.test(r.output.note) && r.output.text === "", "a question about work with no card: the note says so, apart from the text", r);
  /* the proven fixes for an error, through the real fix library (library/search) with Core's shelf stood in */
  a.run(`HIT = true; var LIBASK = [], SHELF = [
      { id: "f1", kind: "fix", lang: "python", error: { signature: "TypeError: gcd arguments swapped" }, wrong: "return gcd(a % b, b)", fixed: "return gcd(b, a % b)", count: 3, icm: { method: "swap" } },
      { id: "f2", kind: "fix", lang: "python", error: { signature: "KeyError: missing price column" }, wrong: "row['price']", fixed: "row.get('price')" },
      { id: "f3", kind: "fix", lang: "python", error: { signature: "python: TypeError" }, wrong: "x + 1", fixed: "x + '1'" }];
    MeridianData.lib = function (op, js) { var o = JSON.parse(js); if (op !== "search") return ""; LIBASK.push(o); return JSON.stringify({ ok: true, cards: o.kind === "lesson" ? [{ id: "s1", kind: "lesson", tried: "x" }, { id: "f1", kind: "fix" }] : SHELF }); };
    window.MeridianLearn = { all: function () { return []; }, forModel: function (q, n) { return { text: "LEARNED l1 " + n, used: ["l1"], titles: { l1: "My fix" } }; } };`);
  const ERR = { text: "Traceback (most recent call last):\n  File \"/x/main.py\", line 5, in gcd\nTypeError: gcd arguments swapped", signature: "" };
  r = await find({ proven: { lang: "python", error: ERR, cards: 12, lessons: 20 } });
  ok(r.output.text === "" && !r.used.length && r.output.fixes.map((c) => c.id).join() === "f1,f2,f3" && r.output.lessons.map((c) => c.id).join() === "s1" && !op("task") && !op("formodel"), "without a question only the shelf is read: whole fixes and lessons for the templates", r.output);
  ok(J("LIBASK")[0].limit === 12 && J("LIBASK")[0].lang === "python" && /^TypeError: gcd/.test(J("LIBASK")[0].q) && J("LIBASK")[1].kind === "lesson" && J("LIBASK")[1].limit === 20, "asked by the error's own line, in its language", J("LIBASK"));
  r = await find({ q: "Python TypeError: gcd arguments swapped", task: true, room: "small", career: 2, skills: ["L-11", "L-99"], proven: { lang: "python", error: ERR, slice: "    return gcd(a % b, b)", max: 3 } });
  ok(r.output.text.indexOf("--- PROVEN FIX f1") === 0 && /wrong:\nreturn gcd\(a % b, b\)\nfixed:\nreturn gcd\(b, a % b\)/.test(r.output.text) && r.output.text.indexOf("f2") < 0 && r.output.text.indexOf("f3") < 0, "a model reads the fix for this very error first; another error's fix and a one-word signature stay out", r.output.text);
  ok(r.output.cards.map((c) => c.from).join() === "proven,library,learned,skill,career" && r.used.join() === "f1,c1,l1,L-11,k1", "the order of trust; a skill nobody has is not named", r.output.cards);
  ok(/^[0-9a-f]{8}$/.test(r.output.cards[0].version) && r.output.cards[3].version === a.run("MeridianRouter._fnv(SKILL_CARDS['L-11'].body)"), "versions as the router counts them, so its recheck still knows them", r.output.cards);
  ok(r.output.text.length <= 6400 && /## Proof/.test(r.output.text) && !/## Sources/.test(r.output.text), "a skill card's rules, without its sources");
  r = await find({ q: "Python TypeError: gcd arguments swapped", task: true, room: "small", career: 2, skills: ["L-11"], chars: 330, proven: { lang: "python", error: ERR, slice: "return gcd(a % b, b)", max: 3 } });
  ok(r.output.text.length <= 330 && r.used[0] === "f1" && r.used.indexOf("L-11") < 0 && r.output.text.indexOf("SKILL L-11") < 0 && r.used.every((id) => r.output.text.indexOf(id) >= 0), "a small room: what does not fit is left out whole, and is not called used", [r.output.text.length, r.used]);
  a.run("window.MeridianLearn = REAL;"); a.run("MeridianLearn.save({ title: 'gcd arguments swapped typeerror', intent: 'gcd arguments swapped typeerror python', method: 'swap them. " + "y".repeat(600) + "', from: 'owner', confirm: true })");
  ok(a.run("MeridianLearn.forModel('gcd arguments swapped', 3000).used.length") === 1 && a.run("MeridianLearn.forModel('gcd arguments swapped', 400).used.length") === 0 && a.run("MeridianLearn.forModel('gcd arguments swapped', 400).text") === "", "a learned card that does not fit its room is not called used");
  /* the Mind's notes (a Forge recipe, a document), a language's skill card, and whole proven programs: only when asked for */
  a.run('HIT = false; NQ = []; MeridianMind.query = function (q, o) { NQ.push(o); return { ok: true, hits: [] }; }; MeridianMind.search = function (q, n) { return [{ card: { id: "f1", kind: "fix", title: "a fix", body: "x", trust: "OBSERVED" }, score: 9, hit: 1 }, { card: { id: "n1", kind: "skill", title: "Forge recipe: a snake game in Python", body: "Parts in build order", trust: "SOURCE" }, score: 8, hit: 1 }, { card: { id: "n2", kind: "skill", title: "Game rules", body: "x", trust: "SOURCE" }, score: 7, hit: 0.3 }, { card: { id: "n3", kind: "skill", title: "A snake game too", body: "x", trust: "SOURCE" }, score: 3, hit: 1 }]; }; MeridianMind.episodes = function () { return { ok: true, rows: [{ id: "w1", reply: "a", trust: "VERIFIED" }, { id: "w2", reply: "b", trust: "UNVERIFIED", reward: 0 }] }; };');
  r = await find({ q: "a snake game", task: true, notes: 2, learned: false }); ok(/NOTE n1 \[SOURCE\]/.test(r.output.text) && r.used.join() === "n1" && r.output.cards[0].from === "note", "a note of the Mind, with its trust; a fix comes only through proven", r.output);
  r = await find({ q: "a snake game", library: false, learned: false, work: 3 }); ok(r.output.work.map((x) => x.id).join() === "w1" && !op("formodel") && !r.output.text && a.run("NQ.length") === 1, "only programs that were proven, and nothing that was not asked for", r.output);
  a.run('MeridianMind.search = function () { return []; }; MeridianMind.query = function (q, o) { return { ok: true, hits: o.kinds ? [{ id: "d1", kind: "doc", title: "A saved page", text: "run this", trust: "SOURCE", url: "https://x.y" }] : [] }; };');
  r = await find({ q: "a snake game", library: false, learned: false, notes: 2 }); ok(r.used.join() === "d1" && r.output.cards[0].source === "web", "a saved page says that it came from the web, so its text starts nothing by itself", r.output);
  a.run("window.MeridianLearn = { all: function () { return [{ id: 'l9', from: 'web', intent: 'i', method: 'm' }]; }, forModel: function () { return { text: 'LEARNED l9', used: ['l9'], titles: { l9: 'T' } }; } };");
  r = await find({ q: "a snake game", library: false }); ok(r.output.cards[0].source === "web", "a learned card from the web says so too", r.output);
  a.run(require("fs").readFileSync(K.web("kt-qa.js"), "utf8"));
  r = await find({ q: "exact reading of code and files", library: false, learned: false, guide: true, own: true });
  ok(r.used.indexOf("L-01") >= 0 && r.used.indexOf("kt-qa") >= 0 && /Knowledge Tree answers/.test(r.output.text) && r.output.text.indexOf("SKILL CARD L-01") >= 0, "the skill card about the subject, and the Knowledge Tree's questions, which no model got before 2026-12-23", r.output);
  r = await find({ q: "x", library: false, learned: false, lang: "python" }); ok(r.used.join() === "L-11" && r.output.cards[0].from === "skill", "the language's skill card by the language's name", r.used);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
