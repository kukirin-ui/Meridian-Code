/* Forge learn: a stage outcome Core refuses is not "for the Learning Kernel".
   node /tmp/run-cjs.cjs fixer/code/test/forgelearntest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };

function report(extra) {
  return {
    kind: "program", lang: "python", kindLabel: "program", prompt: "add",
    stages: [
      { id: "build", name: "Write", status: "ok", detail: "tests pass", evidence: [] },
      { id: "clean", name: "Clean", status: "fail", detail: "one warning left", evidence: [] },
      { id: "learn", name: "Teach the suite", status: "pending", detail: "", evidence: [] }
    ].concat(extra || [])
  };
}

(async function () {
  const a = K.app("parallel");
  const refused = await a.run("(function () {\n"
    + "var n = 0;\n"
    + "MeridianEngines.answer('knowledge', 'outcome', function () { n++; throw new Error('disk full'); }); MeridianEngines.answer('knowledge', 'keep', function () { throw new Error('disk full'); });\n"
    + "return MeridianForge._learn(" + JSON.stringify(report()) + ", { features: ['add'] }, true).then(function (st) { return { status: st.status, detail: st.detail, n: n, evidence: st.evidence }; });\n"
    + "})()");
  ok(refused && refused.status === "warn" && refused.n === 2 && /did not take the 2 stage outcomes/.test(refused.detail) && !/Learning Kernel/.test(refused.detail),
    "a refused reward is not recorded as taught", JSON.stringify(refused));

  const kept = await a.run("(function () {\n"
    + "MeridianEngines.answer('knowledge', 'outcome', function () { return { verdict: 'kept' }; }); MeridianEngines.answer('knowledge', 'keep', function (i) { return { verdict: 'kept', id: i.doc ? 'doc1' : 'sk1' }; });\n"
    + "var rep = " + JSON.stringify(report()) + ";\n"
    + "rep.architecture = { parts: [{ path: 'main.py', what: 'the program' }] };\n"
    + "return MeridianForge._learn(rep, { name: 'Add', features: ['add'] }, true).then(function (st) { return { status: st.status, detail: st.detail, evidence: st.evidence }; });\n"
    + "})()");
  ok(kept && kept.status === "ok" && /2 stage outcomes for the Learning Kernel/.test(kept.detail) && kept.evidence.some(function (x) { return /recipe card sk1/.test(x); }) && kept.evidence.some(function (x) { return /doc1/.test(x); }),
    "accepted outcomes stay taught, and a taken card is named", JSON.stringify(kept));

  const part = await a.run("(function () {\n"
    + "var i = 0;\n"
    + "MeridianEngines.answer('knowledge', 'outcome', function () { i++; if (i > 1) throw new Error('refused'); return { verdict: 'kept' }; });\n"
    + "return MeridianForge._learn(" + JSON.stringify(report()) + ", {}, true).then(function (st) { return { status: st.status, detail: st.detail }; });\n"
    + "})()");
  ok(part && part.status === "warn" && /1 of 2 stage outcomes kept/.test(part.detail),
    "one accepted outcome does not hide the one Core refused", JSON.stringify(part));

  const none = await a.run("(function () {\n"
    + "window.MeridianMind = null;\n"
    + "return MeridianForge._learn(" + JSON.stringify(report()) + ", {}, true).then(function (st) { return { status: st.status, detail: st.detail }; });\n"
    + "})()");
  ok(none && none.status === "skipped" && /Core is away/.test(none.detail),
    "without Core the stage says there is nothing to learn into", JSON.stringify(none));

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
