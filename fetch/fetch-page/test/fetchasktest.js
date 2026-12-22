/* fetch/fetch-page saveWebCard uses knowledge.find and knowledge.keep, preserving web trust, and handles missing engines.   node fetch/fetch-page/test/fetchasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat");
  a.run([
    "delete window.MeridianLearn;",
    "var F_FINDS = [], F_KEEPS = [];",
    "MeridianEngines.answer('knowledge', 'find', function (q) { F_FINDS.push(q); return { verdict: 'found', text: '', cards: [{ id: 'm1', category: 'general', status: 'method', from: 'library' }, { id: 'c1', category: 'android', status: 'proven', from: 'library' }] }; });",
    "MeridianEngines.answer('knowledge', 'keep', function (i) { F_KEEPS.push(i); return { verdict: 'kept', id: 'L-web-1', merged: false }; });"
  ].join("\n"));
  const r = await a.run("saveWebCard('How to check battery', 'Use dumpsys battery [1]', { engine: 'ddg', query: 'battery', sources: [{ u: 'https://example.com/batt', t: 'Batt' }] }, 'm1')");
  const finds = JSON.parse(a.run("JSON.stringify(F_FINDS)"));
  const keeps = JSON.parse(a.run("JSON.stringify(F_KEEPS)"));
  ok(finds.length === 1 && finds[0].q === "How to check battery", "saveWebCard searches proven cards via knowledge.find", finds);
  ok(keeps.length === 1 && keeps[0].card && keeps[0].card.from === "web" && !keeps[0].card.confirm && keeps[0].card.category === "android", "saveWebCard stores web card via knowledge.keep with unconfirmed web trust", keeps);
  ok(r && r.card && r.card.id === "L-web-1", "saveWebCard returns saved id", r);
  /* the real engines: a kept card is written beside the others on the phone */
  const b = K.app("chat");
  b.run("var WROTE = []; window.MeridianPhone = window.MeridianPhone || {}; MeridianPhone.makeDir = function (d) { WROTE.push(d); }; MeridianPhone.writeFile = function (f, t) { WROTE.push(f); };");
  const real = await b.run("saveWebCard('How to list wakelocks', 'Use dumpsys power [1]', { engine: 'ddg', query: 'wakelocks', sources: [{ u: 'https://example.com/w', t: 'W' }] }, 'm1')");
  const wrote = JSON.parse(b.run("JSON.stringify(WROTE)"));
  ok(real && real.card && wrote.some((f) => f.indexOf(real.card.id) >= 0) && wrote.some((f) => /INDEX\.md$/.test(f)), "the kept card gets its own file and the index, as before", { real, wrote });

  /* With engines absent, returns null cleanly */
  const r2 = await a.run("(function(){ var e = window.MeridianEngines; window.MeridianEngines = undefined; return saveWebCard('q', 'a [1]', { sources: [{ u: 'https://x' }] }, 'm').then(function(x){ window.MeridianEngines = e; return x; }); })()");
  ok(r2 === null, "saveWebCard handles absent engines cleanly", r2);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
