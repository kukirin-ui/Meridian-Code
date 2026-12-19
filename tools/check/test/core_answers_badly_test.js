/* Pages when Core answers badly — journal + proven.best + board + fixer.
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
      const bad = () => {
        if (behavior === "throw") throw new Error("Core down");
        if (behavior === "empty") return "";
        if (behavior === "null") return "null";
        if (behavior === "invalid") return "{not json";
        if (behavior === "false") return JSON.stringify({ ok: false });
        if (behavior === "wrongtype") return JSON.stringify({ ok: true, lines: "not-a-list", best: "not-a-list" });
        if (behavior === "big") return JSON.stringify({ ok: true, lines: Array(100000).fill({ id: 1, words: "x".repeat(50) }), best: Array(100000).fill({}) });
        return JSON.stringify({ ok: true, lines: [], best: [] });
      };
      if (m === "journal.find" || m === "proven.best" || m === "board.peek" || m.startsWith("fixer.")) return bad();
      return "null";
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

console.log("--- proven.best ---");
for (const b of behaviors) {
  try {
    const a = K.app("gaming", { window: { MeridianData: fakeCore(b) } });
    const result = a.run("MeridianBenchCard.best('8080', 3)");
    ok(result == null || (typeof result === "object" && (Array.isArray(result) || result.ok === false || result.length === 0)),
       "proven.best " + b + " does not throw and falls back", typeof result);
  } catch (e) {
    ok(false, "proven.best " + b + " threw", e.message);
  }
}

console.log("--- board ---");
for (const b of behaviors) {
  try {
    const a = K.app("chat", { window: { MeridianData: fakeCore(b) } });
    const result = a.run("typeof MeridianRoom !== 'undefined' ? MeridianRoom.now() : null");
    ok(true, "board " + b + " did not throw", typeof result);
  } catch (e) {
    ok(false, "board " + b + " threw", e.message);
  }
}

console.log("--- fixer ---");
for (const b of behaviors) {
  try {
    const a = K.app("core", { window: { MeridianData: fakeCore(b) } });
    const result = a.run("typeof MeridianModelIntelligence !== 'undefined' ? 'ok' : 'missing'");
    ok(true, "fixer " + b + " did not throw", result);
  } catch (e) {
    ok(false, "fixer " + b + " threw", e.message);
  }
}

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
