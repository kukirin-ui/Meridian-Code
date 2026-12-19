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
    const a = K.app("chat", { window: { MeridianData: fakeCore(b) } });   /* Model Lab's bench card is Chat's (Claude: was gaming) */
    const result = a.run("MeridianBenchCard.best('8080', 3)");
    ok(result == null || (typeof result === "object" && (Array.isArray(result) || result.ok === false || result.length === 0)),
       "proven.best " + b + " does not throw and falls back", typeof result);
  } catch (e) {
    ok(false, "proven.best " + b + " threw", e.message);
  }
}

console.log("--- board (Aurora) ---");
/* Claude: the first version called MeridianRoom.now() with no station and never gave the page a Board; now the Board
   comes the way apps read it (MeridianData.get("board","state")) and the way Core's page reads it (board.peek), bad in
   every way, and a fact's detail must never reach an answer. */
const BAD_BOARD = { throw: null, empty: "", null: "null", invalid: "{not json", false: JSON.stringify({ ok: false }),
  wrongtype: JSON.stringify({ facts: "not-a-list" }), big: JSON.stringify({ facts: Array(20000).fill({ owner: "core/fixer", state: "failed", words: "w".repeat(40), detail: "SECRET-DETAIL" }) }) };
for (const b of behaviors) {
  for (const via of ["get", "peek"]) {
    try {
      const v = BAD_BOARD[b];
      const win = via === "get"
        ? { MeridianData: { available: () => "1", get: () => { if (b === "throw") throw new Error("Core down"); return v; } } }
        : { MeridianCore: { call: (m) => { if (b === "throw") throw new Error("Core down"); return m === "board.peek" ? v : "{}"; } } };
      const a = K.app("chat", { window: win });
      const now = a.run("MeridianRoom.now('core/fixer', false)");
      const about = a.run("JSON.stringify(MeridianRoom.about('what is Core\\'s Fixer?'))") || "";
      const model = a.run("MeridianRoom.forModel('how is Core\\'s Fixer doing')") || "";
      ok(typeof now === "string", "board " + b + " via " + via + " gives a string", typeof now);
      ok(!/SECRET-DETAIL/.test(now + about + model), "board " + b + " via " + via + " never says a fact's detail");
    } catch (e) { ok(false, "board " + b + " via " + via + " threw", e.message); }
  }
}

console.log("--- fixer (model record) ---");
/* Claude: the first version only checked that MeridianModelIntelligence exists (and in Core, where it is not loaded).
   Now Parallel records and reads calibration with Core answering badly: nothing throws, the page records on its own,
   and the "sent" mark is set only when Core really took the rows. */
for (const b of behaviors) {
  try {
    const a = K.app("parallel", { window: { MeridianData: fakeCore(b) } });
    a.run("localStorage.setItem('md-model-calibration-v1', JSON.stringify({ 'fixer|old': { role: 'fixer', model: 'old', attempts: 2, passed: 1, failed: 1, changed: 2 } }))");
    const row = JSON.parse(a.run("JSON.stringify(MeridianDiag.fix.modelIntelligence.recordOutcome({ role: 'fixer', model: 'm1', passed: true, changed: true }))") || "null");
    const cal = JSON.parse(a.run("JSON.stringify(MeridianDiag.fix.modelIntelligence.calibration())") || "null");
    const sent = a.run("localStorage.getItem('md-model-calibration-v1-sent')");
    ok(row && row.model === "m1", "fixer " + b + ": the outcome is recorded on the page", JSON.stringify(row));
    ok(Array.isArray(cal) && cal.length >= 1, "fixer " + b + ": calibration falls back to the page's record", JSON.stringify(cal).slice(0, 120));
    ok(sent !== "1", "fixer " + b + ": not marked sent when Core did not take the rows", sent);
  } catch (e) { ok(false, "fixer " + b + " threw", e.message); }
}
{
  const a = K.app("parallel", { window: { MeridianData: { available: () => "1", call: (m) => m === "fixer.importCalibration" ? JSON.stringify({ ok: true, added: 1 }) : "null" } } });
  a.run("localStorage.setItem('md-model-calibration-v1', JSON.stringify({ 'fixer|old': { role: 'fixer', model: 'old', attempts: 2, passed: 1, failed: 1, changed: 2 } }))");
  a.run("MeridianDiag.fix.modelIntelligence.calibration()");
  ok(a.run("localStorage.getItem('md-model-calibration-v1-sent')") === "1", "fixer: marked sent once Core took the rows");
}

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
