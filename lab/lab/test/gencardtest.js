/* Android practice case: "kept: a card" only after Core's library accepts it.
   node /tmp/run-cjs.cjs lab/lab/test/gencardtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };

(async function () {
  const a = K.app("parallel");
  const r = await a.run("(async function () {\n"
    + "MeridianAndroidGen.set({ files: 1, faults: 1 });\n"
    + "MeridianLabs.sh = function () { return Promise.resolve(null); };\n"
    + "var puts = 0;\n"
    + "MeridianEngines.answer('knowledge', 'keep', function () { puts++; throw new Error('Not kept: disk full.'); });\n"
    + "var fixed = null;\n"
    + "for (var seed = 1; seed <= 24 && !fixed; seed++) {\n"
    + "  var c = await MeridianAndroidGen.oneCase('hal:vibrator', seed);\n"
    + "  var notes = (c.notes || []).join('\\n');\n"
    + "  if (/kept: a card/.test(notes)) return { lie: true, seed: seed, stage: c.stage, notes: notes, puts: puts };\n"
    + "  if (c.verdict === 'fixed') fixed = { seed: seed, stage: c.stage, notes: notes, card: c.card || '', puts: puts };\n"
    + "}\n"
    + "if (!fixed) return { none: true, puts: puts };\n"
    + "var sent = null; MeridianEngines.answer('knowledge', 'keep', function (i) { sent = i; return { verdict: 'kept', id: 'card-9', merged: false }; });\n"
    + "var c2 = await MeridianAndroidGen.oneCase('hal:vibrator', fixed.seed);\n"
    + "return { refused: fixed, kept: { stage: c2.stage, notes: (c2.notes || []).join('\\n'), card: c2.card || '', sent: sent } };\n"
    + "})()");
  ok(r && !r.lie && !r.none && r.refused && r.refused.stage === 6 && /Core did not keep the card/.test(r.refused.notes) && !/kept: a card/.test(r.refused.notes) && !r.refused.card && r.refused.puts > 0,
    "a Sandbox pass whose card Core refuses is not kept", JSON.stringify(r && r.refused || r));
  ok(r && r.kept && r.kept.stage === 5 && r.kept.card === "card-9" && /kept: a card in Core's library/.test(r.kept.notes),
    "a card Core accepts is kept", JSON.stringify(r && r.kept));
  /* Core's own rule for a card (library/card CardRules): these sources and tiers, and error { signature, text } */
  const f = r && r.kept && r.kept.sent && r.kept.sent.fix || {}, rules = require("fs").readFileSync(require("path").join(__dirname, "../../../library/card/src/main/java/meridian/library/card/CardRules.java"), "utf8");
  const list = (n) => (rules.match(new RegExp(n + " = \\{([^}]*)\\}")) || [0, ""])[1];
  ok(f.tier === "verified" && !f.test && list("TIERS").includes('"verified"'), "static checks are said to be checks: verified, never proven", JSON.stringify(f).slice(0, 300));
  ok(list("SOURCES").includes('"' + f.source + '"') && f.error && f.error.text && r.kept.sent.evidence, "the card has a source and an error text that Core takes", JSON.stringify(f).slice(0, 300));
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
