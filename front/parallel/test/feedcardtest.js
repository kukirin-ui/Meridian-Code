/* Auto feed step 4: a Sandbox pass is not "Stored as a proven card" unless Core took the card.
   node /tmp/run-cjs.cjs front/parallel/test/feedcardtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 500) : "")); if (!c) fails++; };

const a = K.app("parallel");
function see(v) {
  return JSON.parse(a.run("JSON.stringify(window._feedVerdict(" + JSON.stringify(v) + "))"));
}

const refused = see({ pass: true, kept: true, stored: false, card: "card-disk-full", ms: 1200 });
ok(refused && refused.line === "Passed in the Sandbox. Core did not take the card." && refused.added === false
  && refused.stage.indexOf("Stored as a proven card") < 0 && refused.stage.indexOf("Kept as a card") < 0
  && refused.stage.indexOf("Not kept") >= 0 && /now no/.test(refused.stage)
  && refused.live.indexOf("Fixed, proven in the Sandbox") >= 0,
  "a Sandbox pass whose put Core refused is not a stored card", JSON.stringify(refused && { line: refused.line, added: refused.added, stage: refused.stage }));

const unkept = see({ pass: true, kept: false, ms: 800 });
ok(unkept && unkept.line === "Passed in the Sandbox. Not kept." && unkept.added === false
  && unkept.stage.indexOf("Stored as a proven card") < 0
  && unkept.live.indexOf("Fixed, proven in the Sandbox") >= 0,
  "a Sandbox pass that was not kept says so", JSON.stringify(unkept && unkept.line));

const failed = see({ pass: false, diff: "line 1 differs", ms: 400 });
ok(failed && failed.line === "Nothing stored" && failed.live.indexOf("Not fixed") >= 0
  && failed.live.indexOf("Fixed, proven in the Sandbox") < 0,
  "a failed Sandbox run stores nothing and is not fixed", JSON.stringify(failed && failed.line));

const kept = see({ pass: true, kept: true, stored: true, card: { id: "fx1" }, ms: 900 });
ok(kept && kept.line === "Stored as a proven card" && kept.stored === true && kept.added === true
  && kept.stage.indexOf("Kept as a card") >= 0 && !/now no/.test(kept.stage)
  && kept.live.indexOf("Fixed, proven in the Sandbox") >= 0,
  "a card Core took is stored, and the Sandbox line stays", JSON.stringify(kept && { line: kept.line, added: kept.added }));

const noId = see({ pass: true, kept: false, stored: true, ms: 100 });
ok(noId && noId.line === "Passed in the Sandbox. Not kept." && noId.added === false && noId.stored === false,
  "stored without a card id is not a kept card", JSON.stringify(noId && noId.line));

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
