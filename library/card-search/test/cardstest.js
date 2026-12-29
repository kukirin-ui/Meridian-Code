/* An owner's edit of a card: a few words, a web link, the old answer kept, hide, and a proof.
   The search rules themselves are native/retrieval card_search.   node tools/check/test_stations.js library/card-search */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 240) : "")); if (!c) fails++; };
const store = {};
const w = {
  console,
  Date,
  setTimeout: () => 0,
  clearTimeout() {},
  localStorage: { getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  document: { readyState: "complete", addEventListener() {} },
  addEventListener() {},
  MeridianClock: { every() { return { stop() {} }; } },
  MERIDIAN_KNOWLEDGE_DATA: { cards: [
    { id: "t16-wifi", title: "Wi-Fi drops", status: "inbox", problem: "", asked: "", qa: [], body: "- **Question:** Why does the Wi-Fi drop\n- **Answer:** The radio sleeps\n- **Branch:** 1.2 Radio" },
    { id: "m07-heat", title: "The bench runs hot", status: "method", problem: "", asked: "", qa: [], body: "- **Question:** Why is it hot\n- **Answer:** Stop the bench\n- **Branch:** 2.1 Heat" }
  ] }
};
w.window = w;
vm.createContext(w);
vm.runInContext(K.page, w);
vm.runInContext(fs.readFileSync(K.web("meridian-learn.js"), "utf8"), w);
vm.runInContext(fs.readFileSync(K.web("meridian-cards.js"), "utf8"), w);
const C = w.MeridianCards;
const card = (id) => w.MERIDIAN_KNOWLEDGE_DATA.cards.filter((c) => c.id === id)[0];
const TEXT = "The radio stays awake and keeps the link up";
const LINK = "https://example.com/radio";

let r = C.correct("t16-wifi", "no", "");
ok(r.ok === false && r.why === "Write a few words", "one word is refused", JSON.stringify(r));
r = C.correct("t16-wifi", TEXT, "not a link");
ok(r.ok === false && r.why === "The link must be a web address (https://…)", "a link that is not a web address is refused", JSON.stringify(r));
r = C.correct("t16-wifi", "token: abcd12 stays here", "");
ok(r.ok === false && /key, a token or a personal path/.test(r.why), "a token is not saved", JSON.stringify(r));
r = C.correct("t16-wifi", TEXT, LINK);
ok(r.ok === true && r.merged === false, "a correction with a web link is saved", JSON.stringify(r));
const body = card("t16-wifi").body;
ok(/- \*\*Was:\*\* The radio sleeps/.test(body) && /The radio stays awake/.test(body), "the old answer is kept as Was", body);
const trust = C.trustOf("t16-wifi");
ok(trust.level !== "PROVEN" && trust.why.some((x) => /source not checked/.test(x)), "a link alone is not PROVEN", JSON.stringify(trust));
r = C.correct("t16-wifi", TEXT, LINK);
ok(r.merged === true && C.edits("t16-wifi").length === 1, "the same correction twice is one edit", JSON.stringify(r) + " n=" + C.edits("t16-wifi").length);

const page = "<p>The radio stays awake and keeps the link up for the owner tonight</p>";
r = C.checkSource("t16-wifi", () => page);
ok(r.ok === true && r.verified === true && /radio stays awake/.test(r.quote), "a page that says the correction is verified", JSON.stringify(r));
r = C.checkSource("m07-heat", () => page);
ok(r.ok === false && /no correction with a source/.test(r.why), "a card with no source is not verified", JSON.stringify(r));
C.correct("m07-heat", "Stop the bench and let the motor cool down fully", "https://example.com/heat");
r = C.checkSource("m07-heat", () => "<p>This page is about cooking pasta on Sunday afternoon only</p>");
ok(r.verified === false && r.ok === false, "a page that does not say it is not verified", JSON.stringify(r));

ok(C.hide("t16-wifi").ok === true && !C.cards().some((c) => c.id === "t16-wifi") && C.hidden().some((c) => c.id === "t16-wifi"), "hide takes the card out");
ok(C.unhide("t16-wifi").ok === true && C.cards().some((c) => c.id === "t16-wifi"), "unhide puts the card back");
r = C.tested("m07-heat");
ok(r.ok === true && card("m07-heat").status === "proven" && C.trustOf("m07-heat").why.some((x) => x === "tested by you"), "the owner's own test is PROVEN", JSON.stringify(C.trustOf("m07-heat")));
const found = C.find("drops", 5).map((c) => c.id);
ok(found[0] === "t16-wifi" && C.find("a to", 5).length === 0, "a title word finds the card and a two-letter word does not", found.join());
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
