/* Pages when Core answers badly — start with journal.find (MeridianDeck.journal).
   node tools/check/test/core_answers_badly_test.js
*/
"use strict";
const K = require("../testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };

function fakeCore(behavior) {
  return {
    available: () => "1",
    call: (m, j) => {
      if (m !== "journal.find") return "null";
      if (behavior === "throw") throw new Error("Core down");
      if (behavior === "empty") return "";
      if (behavior === "null") return "null";
      if (behavior === "invalid") return "{not json";
      if (behavior === "false") return JSON.stringify({ ok: false });
      if (behavior === "wrongtype") return JSON.stringify({ ok: true, lines: "not-a-list" });
      if (behavior === "big") return JSON.stringify({ ok: true, lines: Array(100000).fill({ id: 1, words: "x".repeat(50) }) });
      return JSON.stringify({ ok: true, lines: [] });
    }
  };
}

const behaviors = ["throw", "empty", "null", "invalid", "false", "wrongtype", "big"];
for (const b of behaviors) {
  try {
    const a = K.app("parallel", { window: { MeridianData: fakeCore(b) } });
    const result = a.run("MeridianDeck.journal()");
    ok(Array.isArray(result) || result == null || (typeof result === "object" && result.length === 0),
       "journal.find " + b + " does not throw and falls back", typeof result);
  } catch (e) {
    ok(false, "journal.find " + b + " threw", e.message);
  }
}

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
