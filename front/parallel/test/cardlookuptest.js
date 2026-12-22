/* Where Parallel shows what the library knows (the Console's card button, the fix sheet, the plan): it asks the Knowledge
   engine (knowledge.find), and the answer comes later than the drawing. In the real page, with Core stood in at the bridge
   and the search by meaning held back by hand: what is asked, what is drawn, and that a late answer never lands on a newer
   request.   node tools/check/test_stations.js front/parallel */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
/* the stand-in browser's document, which takes any call, with the few answers this test draws on (DOC, filled below) */
const any = (() => { const p = new Proxy(function () { return p; }, { get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : k === "length" ? 0 : k === Symbol.iterator ? function* () { } : p, set: () => true, apply: () => p, construct: () => p, has: () => true }); return p; })();
const DOC = {};
const a = K.app("parallel", { window: { DOC, document: new Proxy(any, { get: (t, k) => (k in DOC && typeof k === "string" ? DOC[k] : any[k]) }) } });
a.run(`
  /* elements that remember what is drawn in them; what was inside one is off the page once it is drawn over */
  function el(id, up) {
    var html = "", kids = {}, list = [], me = { id: id, up: up || null, gone: false, hidden: false, value: "", textContent: "", title: "", className: "", parentElement: null, classList: { add: function () { }, remove: function () { } },
      get isConnected() { for (var x = me; x; x = x.up) if (x.gone) return false; return true; },
      get innerHTML() { return html; }, set innerHTML(v) { html = v; Object.keys(kids).forEach(function (k) { kids[k].gone = true; }); list.forEach(function (c) { c.gone = true; }); kids = {}; list = []; },
      querySelector: function (s) { if (s[0] === "#" && html.indexOf('id="' + s.slice(1) + '"') < 0) return null; return kids[s] = kids[s] || el(s.slice(1), me); },
      querySelectorAll: function () { return []; }, closest: function () { return null; }, focus: function () { }, setAttribute: function () { }, getBoundingClientRect: function () { return { top: 0, bottom: 0 }; },
      appendChild: function (c) { c.up = me; list.push(c); return c; }, get children() { return list; } };
    return me;
  }
  var SHEET = el("sheet"), GOAL = el("goal"), STEPS = el("steps");
  DOC.getElementById = function (id) { return id === "sheet" ? SHEET : id === "goal" ? GOAL : id === "steps" ? STEPS : STEPS.querySelector("#" + id); };
  DOC.createElement = function () { return el("new"); };
  /* Core: a card for each word it knows, and how often it was asked */
  var CARDS = [["adb-1", "adb"], ["git-2", "git"], ["pip-3", "pip"]].map(function (x) { return { id: x[0], kind: "fix", area: "termux", status: "proven", title: "The " + x[1] + " card", problem: "p", body: "- **Steps:**\\n  1. Run \`" + x[1] + " --version\`\\n- **Verify:** ok" }; });
  var FINDS = [], HOLD = {}, KEY = false, PROMPTS = [], RAN = [];
  window.MeridianData = { mirrorIndex: function () { return JSON.stringify({ sections: { pack: 1 } }); }, mirrorSection: function (n) { return n === "pack" ? JSON.stringify({ version: "t", cards: CARDS }) : ""; },
    call: function (m, js) { var b = JSON.parse(js); if (m !== "engine.pack") return ""; if (b.op === "also") return JSON.stringify({ ids: [] }); if (b.op !== "formodel" && b.op !== "fused") return "{}";
      FINDS.push(b); var c = CARDS.filter(function (x) { return b.q.indexOf(x.id.split("-")[0]) >= 0; })[0];
      return JSON.stringify(c ? { used: [c.id], statuses: ["proven"], noCard: false, text: "--- CARD " + c.id + " [PROVEN] ---" } : { used: [], statuses: [], noCard: true, text: "NO CARD" }); } };
  /* the search by meaning answers when the test lets it: free(q) */
  MeridianPage.stub("search.embedding", { state: function () { return { ready: true }; }, refresh: function () { return Promise.resolve(); }, search: function (q) { return new Promise(function (r) { (HOLD[q] = HOLD[q] || []).push(function () { r([]); }); }); } });
  function free(word) { Object.keys(HOLD).forEach(function (q) { if (q.indexOf(word) >= 0) { HOLD[q].forEach(function (f) { f(); }); delete HOLD[q]; } }); }
  MeridianLearn.forModel = function (q) { return /zork/.test(q) ? { text: "L-9 Method: zork --fix", used: ["L-9"], titles: { "L-9": "zork" } } : { text: "", used: [] }; };
  FamilyCloud.seat = function () { return { ok: KEY, name: "n", model: "m", why: "none" }; };
  quietRetry = function (script, done) { PROMPTS.push(script); done("MODEL m.gguf\\nadb-1: adb --version\\nexit 0"); };
  askRun = function (t, cmd) { RAN.push(t + ": " + cmd); };
  toast = function () { };`);
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const soon = () => new Promise((r) => setTimeout(r, 5));
const fail = (cmd) => ({ cmd, out: cmd.split(" ")[0] + ": it failed\nexit 1" });
(async () => {
  /* the Console's card button */
  a.run(`var B = ${JSON.stringify(fail("adb devices"))}, R1 = el("row"), R2 = el("row"), R3 = el("row"); R1.appendChild(el("run")); pmCardChip(R1, B);`); await soon();
  ok(J("R1.children.length") === 1, "the row stands at once; the card is still being looked for");
  a.run("R1.gone = true; R2.appendChild(el('run')); R2.appendChild(el('copy')); pmCardChip(R2, B); free('adb');"); await soon();
  ok(J("R1.children.length") === 1 && J("R2.children.length") === 3, "the row drawn again since gets the card, the old one nothing", [J("R1.children.length"), J("R2.children.length")]);
  ok(a.run("R2.children[2].textContent") === "Card ADB" && /pmcardchip proven/.test(a.run("R2.children[2].className")), "at the end of the row, so no button moves under the thumb");
  a.run("pmCardChip(R3, B);");
  ok(J("R3.children.length") === 1 && J("FINDS.length") === 1, "a repaint draws the same card at once and does not search again", J("FINDS"));
  ok(/adb: it failed/.test(J("FINDS")[0].q) && J("FINDS")[0].methods === false, "the engine is asked with the command and its error", J("FINDS")[0]);

  /* the fix sheet */
  a.run(`pmOpenFix(${JSON.stringify(fail("git pull"))}, { label: "x", why: "", script: "" });`);
  ok(/id="pmfixask"/.test(a.run("SHEET.innerHTML")) && /Looking in your library/.test(a.run("SHEET.querySelector('#pmfixlib').innerHTML")), "the sheet opens at once and says that it is looking");
  a.run(`var OLD = SHEET.querySelector('#pmfixlib'); pmOpenFix(${JSON.stringify(fail("pip install x"))}, { label: "x", why: "", script: "" });`); await soon();
  a.run("free('pip');"); await soon(); a.run("free('git');"); await soon();
  const lib = a.run("SHEET.querySelector('#pmfixlib').innerHTML");
  ok(/The pip card/.test(lib) && !/git card/.test(lib) && !/git card/.test(a.run("OLD.innerHTML")), "a late answer for the sheet before does not land in this one", lib.slice(0, 300));
  ok(/pip-3/.test(a.run("SHEET.querySelector('#pmfixgets').textContent")), "and it says which card the model gets");
  a.run("SHEET.querySelector('#pmfixask').onclick();"); await soon(); a.run("free('pip');"); await soon();
  ok(J("PROMPTS").length === 1 && /CARD pip-3 \[PROVEN\]/.test(J("PROMPTS")[0]) && /Start your reply with the card id/.test(J("PROMPTS")[0]) && J("FINDS").slice(-1)[0].chars === 1800, "the offline model gets the card the engine sized for a small model", J("PROMPTS"));
  a.run(`PROMPTS = []; pmOpenFix(${JSON.stringify(fail("zork run"))}, { label: "x", why: "", script: "" });`); await soon(); a.run("free('zork');"); await soon();
  ok(/Learned card L-9 matched/.test(a.run("SHEET.querySelector('#pmfixlib').innerHTML")), "no library card, but a learned one: the sheet says so");
  a.run("SHEET.querySelector('#pmfixask').onclick();"); await soon(); a.run("free('zork');"); await soon();
  ok(/zork --fix/.test(J("PROMPTS")[0]) && /Start your reply with its id \(L-9\)/.test(J("PROMPTS")[0]), "and the model gets its method", J("PROMPTS"));

  /* the plan: the page's own planGoal (the router in front of it answers with nothing) */
  a.run("MeridianRouter.route = function () { return Promise.resolve(null); }; localPlan = function () { return null; };");
  const plan = async (goal) => { a.run(`GOAL.value = ${JSON.stringify(goal)}; planGoal();`); await soon(); };
  await plan("reach the phone with adb");
  ok(/Looking in your library/.test(a.run("STEPS.innerHTML")), "the plan says that it is looking");
  await plan("clone a repository with git"); a.run("free('git');"); await soon(); a.run("free('adb');"); await soon();
  ok(/The git card/.test(a.run("STEPS.innerHTML")) && !/adb card/.test(a.run("STEPS.innerHTML")), "the newer job's cards stay when the older answer comes in after them", a.run("STEPS.innerHTML").slice(0, 200));
  await plan("reach the phone with adb"); a.run("STEPS = el('steps'); free('adb');"); await soon();
  ok(/The adb card/.test(a.run("STEPS.innerHTML")), "a page drawn again meanwhile still gets its answer");
  await plan("reach the phone with adb"); await plan("reach the phone with adb"); a.run("Object.keys(HOLD).filter(function (q) { return /adb/.test(q); }).forEach(function (q) { HOLD[q].shift()(); });"); await soon();
  ok(/Looking in your library/.test(a.run("STEPS.innerHTML")), "the same job asked twice is drawn once, by the second answer"); a.run("free('adb');"); await soon();
  await plan("clone a repository with git"); a.run("showSteps(['ls']); var DRAWN = STEPS.innerHTML; free('git');"); await soon();
  ok(a.run("STEPS.innerHTML === DRAWN") && !/git card/.test(a.run("STEPS.innerHTML")), "steps put on the page since are not drawn over");
  a.run("KEY = true; var ONLINE = 0; planOnline = function () { ONLINE++; };"); await plan("knit a scarf"); a.run("free('scarf');"); await soon();
  ok(J("ONLINE") === 1, "nothing in the library and an online model is set: it writes the plan, as before");
  a.run("ONLINE = 0; localPlan = function () { return ['ls']; };"); await plan("list files, then adb"); a.run("free('adb');"); await soon();
  ok(J("ONLINE") === 1 && J("STEPS.children.length") === 1 && /Also in your library/.test(a.run("STEPS.children[0].innerHTML")) && /The adb card/.test(a.run("STEPS.children[0].innerHTML")), "a built-in plan shows at once; the best card goes under it");
  const page = require("fs").readFileSync(K.web("parallel-qa.js").replace("parallel-qa.js", "index.html"), "utf8");
  ok(!/MeridianLearn\.forModel|K0\.search|MeridianKnowledge\.search/.test(page), "the page searches nothing by itself");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
