/* Tweaks › llama.cpp › Build › Every engine (engines-known-page.js) in Chat's real page: each engine has its page and its reason, and one
   tap sets Mine to switches the build accepts, and Undo gives back what was there.   node engine/build-manager/test/enginesknowntest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), a = K.app("chat"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")") || "null"), D = J("ENGINES_KNOWN").list;
ok(D.length >= 60 && new Set(D.map((r) => r.id)).size === D.length, D.length + " engines, each once");
ok(D.every((r) => /^https:\/\//.test(r.link) && r.best && r.licence && (r.set || r.why)), "each with its page, its licence, and one tap or the reason why not");
ok(D.filter((r) => r.claim).every((r) => /^https:\/\//.test(r.claimLink)), "a speed its makers name has its link");
for (const r of D.filter((x) => x.set)) {
  const was = J("TweaksPro.cfg()"); a.run("MeridianEnginesKnown.use(" + JSON.stringify(r.id) + ")");
  const now = J("TweaksPro.cfg()"), pr = J("TweaksPro.problems(TweaksPro.cfg())"), sh = a.run("TweaksPro.script(TweaksPro.cfg())");
  ok(Object.keys(r.set).every((k) => now[k] === r.set[k]) && !pr.length && sh.includes(r.set.repo) && sh.includes(r.set.ref), r.name + ": Mine builds it", pr);
  a.run("MeridianEnginesKnown.undo()"); ok(JSON.stringify(J("TweaksPro.cfg()")) === JSON.stringify(was), "  and Undo gives back what was there");
}
ok(a.run("MeridianEnginesKnown.use('mnn-llm')") === false, "one that a port cannot have is not set");
ok(J("MeridianEnginesKnown.find('here', 'whisper')").some((r) => r.id === "whisper-cpp"), "a word finds it in every group");
a.run("MeridianLlama.open(8080, 'build'); MeridianLlama.fastPick('engines')"); const h = a.run("MeridianLlama.page()");
ok(/Every engine/.test(h) && (h.match(/ph-m/g) || []).length === 4 && /Use in Mine|Details/.test(h), "the panel shows four at a time", h.slice(-400));
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
