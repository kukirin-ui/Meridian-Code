/* research.web and research.keep on Chat's page: who may search, and a web answer kept with web trust.   node fetch/fetch-page/test/fetchasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat", { window: { AbortController } });
  const ask = async (name, q) => JSON.parse(await a.run("MeridianEngines.ask('research', '" + name + "', " + JSON.stringify(q) + ").then(function (r) { return JSON.stringify(r); })"));
  a.run("vpnOk = function () { return true; }; X.web = 'auto'; X.online = false;");
  const may = async (q) => (await ask("web", Object.assign({ decide: true }, q))).verdict;
  ok(await may({ text: "latest llama.cpp news", local: false }) === "wanted", "something current is looked up");
  ok(await may({ text: "latest llama.cpp news", local: true }) === "no", "a local model sends nothing out by itself");
  ok(await may({ text: "search the web for llama.cpp news", local: true }) === "wanted", "the owner's own words do, also with a local model");
  ok(await may({ text: "my notes", local: true, once: true }) === "wanted", "search with the next message");
  ok(await may({ text: "how does a heat pipe work?", noCard: true }) === "wanted" && await may({ text: "how does a heat pipe work?", noCard: false }) === "allowed", "a question no card covers is looked up; one a card covers only when the model asks");
  ok(await may({ text: "how does a heat pipe work?", noCard: true, quiet: true }) === "allowed", "a message with files is not searched for by itself");
  a.run("X.web = 'off';"); ok(await may({ text: "latest news", local: false }) === "no" && await may({ text: "compare engines", plan: true }) === "no", "Web search off is off");
  a.run("X.web = 'auto'; vpnOk = function () { return false; };"); ok(await may({ text: "latest news", local: false }) === "no", "no VPN, no search, when the owner wants one");
  a.run("vpnOk = function () { return true; }; webSearch = function (q) { return Promise.resolve({ engine: 'T', items: [{ title: 'One', url: 'https://a.b', snip: 'copper is 9' }] }); }; readPage = function () { return Promise.resolve('PAGE TEXT'); };");
  let r = await ask("web", { text: "search the web for the copper price", local: true, brief: true });
  ok(r.verdict === "found" && r.output.q === "copper price" && /copper is 9/.test(r.output.text) && !/PAGE TEXT/.test(r.output.text) && !r.output.sources[0].read, "brief: the results only", r);
  r = await ask("web", { q: "copper price" }); ok(/PAGE TEXT/.test(r.output.text) && r.output.sources[0].read === true, "otherwise the pages are read, and the source says so", r);
  a.run("delete window.MeridianLearn; var F_FINDS = [], F_KEEPS = [];"
    + "MeridianEngines.answer('knowledge', 'find', function (q) { F_FINDS.push(q); return { verdict: 'found', text: '', cards: [{ id: 'm1', category: 'general', status: 'method', from: 'library' }, { id: 'c1', category: 'android', status: 'proven', from: 'library' }] }; });"
    + "MeridianEngines.answer('knowledge', 'keep', function (i) { F_KEEPS.push(i); return { verdict: 'kept', id: 'L-web-1', merged: false }; });");
  const card = { question: "How to check battery", answer: "Use dumpsys battery [1]", engine: "ddg", q: "battery", sources: [{ u: "https://example.com/batt", t: "Batt" }], model: "m1" };
  r = await ask("keep", card);
  const keeps = JSON.parse(a.run("JSON.stringify(F_KEEPS)"));
  ok(r.verdict === "kept" && r.output.id === "L-web-1" && keeps.length === 1 && keeps[0].card.from === "web" && !keeps[0].card.confirm && keeps[0].card.category === "android", "a web answer is kept with unconfirmed web trust, in the category of the nearest proven card", keeps);
  r = await ask("keep", Object.assign({}, card, { answer: "Use dumpsys battery" })); ok(r.state === "failed" && /cites none/.test(r.why) && a.run("F_KEEPS.length") === 1, "an answer that cites none of its sources is not kept", r);
  /* the real engines: a kept card is written beside the others on the phone */
  const b = K.app("chat", { window: { AbortController } });
  b.run("var WROTE = []; window.MeridianPhone = window.MeridianPhone || {}; MeridianPhone.makeDir = function (d) { WROTE.push(d); }; MeridianPhone.writeFile = function (f, t) { WROTE.push(f); };");
  const real = JSON.parse(await b.run("MeridianEngines.ask('research', 'keep', " + JSON.stringify(card) + ").then(function (r) { return JSON.stringify(r); })")), wrote = JSON.parse(b.run("JSON.stringify(WROTE)"));
  ok(real.output && wrote.some((f) => f.indexOf(real.output.id) >= 0) && wrote.some((f) => /INDEX\.md$/.test(f)), "the kept card gets its own file and the index, as before", { real, wrote });
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
