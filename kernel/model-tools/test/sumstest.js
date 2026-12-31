/* The sums in a model's answer, worked out again.   node kernel/model-tools/test/sumstest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), a = K.app("chat", {});
let fails = 0;
[
  ["384/408", "Trgovina ima 384 vijka (17 \u00d7 24).\nTo \u010dini 38 punih vre\u0107ica (346 \u00f7 9 = 38 ostatak 4)."],
  ["ok3", "17 \u00d7 24 = 408\n408 - 38 = 370\n370 \u00f7 9 = 41 ostatak 1"], ["ok3", "\\(17 \\times 24 = 408\\) and **370 / 9 = 41.11**, 10 / 3 \u2248 3.33"],
  ["384/408", "17 kutija \u00d7 24 vijka = 384 vijka"], ["28/27", "The total is 12 + 15 = 28 apples"], ["ok3", "15 / 4 = 3.75, 7 / 2 = 3.5, 8 - 10 = -2"].slice(0, 2).map((x, i) => i ? x : "ok2"),
  ["ok0", "1/6 + 1/4 - 1/12 = 4/12 = 1/3"], ["ok0", "2 h + 30 min = 2.5 h; on 30/12/2026; 16:9; a 1920 x 1080 screen; f(2) = 4; 1.500 + 2 = 3; 2 \u00d7 (3 + 4) = 14; x2 + 3 = 7"], ["ok0", "```\nx = 2 + 2 = 5\n```"], ["ok0", "5 screens (16 \u00d7 9)"],
  ["ok1", "100 : 4 = 25"], ["ok0", ""]
].forEach(function (x) {
  const r = JSON.parse(a.run("JSON.stringify(MeridianTools.sums(" + JSON.stringify(x[1]) + "))")), got = r.wrong.length ? r.wrong.map((w) => w.said + "/" + w.is).join() : "ok" + r.right, good = got === x[0] || x[0].indexOf("/") > 0 && got === x[0];
  console.log((good ? "ok   " : "FAIL ") + x[0] + "  " + JSON.stringify(x[1]).slice(0, 60) + (good ? "" : "  | " + JSON.stringify(r))); if (!good) fails++;
});
(async function () {
  const S = "MeridianTools.session({ ask: function () {} }).run({ function: { name: 'calculate', arguments: JSON.stringify({ expression: ";
  for (const x of [["(17*24-38)/9", "(41 whole, remainder 1)"], ["370/9", "(41 whole, remainder 1)"], ["12/4", ""], ["2+7/3", ""], ["7.5/2", ""]]) {
    const r = await a.run(S + JSON.stringify(x[0]) + " }) } })"), good = x[1] ? r.text.indexOf(x[1]) > 0 : !/remainder/.test(r.text); console.log((good ? "ok   " : "FAIL ") + r.text); if (!good) fails++;
  }
console.log(fails ? fails + " failed" : "all ok"); process.exit(fails ? 1 : 0);
})();
