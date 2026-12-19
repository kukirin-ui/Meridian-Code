/* The Flight recorder shows Core's Journal (core/ledger through Core: journal.find): each line with what moved and how
   many times, a failure line as failed, the detail kept for "Why did it fail?" only. node tools/check/test_stations.js front/shell */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const asked = [];
const lines = [
  { id: 2, at: 1000, last: 5000, count: 3, kind: "failure", subject: "port:8082", from: "RUNNING", to: "STOPPED", words: "Port 8082 stopped", detail: "exit 137", build: "1 test" },
  { id: 1, at: 900, last: 900, count: 1, kind: "change", subject: "voice/aurora:model", words: "Aurora model installed", build: "1 test" }];
const a = K.app("parallel", { window: { MeridianData: { available: () => "1", call: (m, j) => { asked.push([m, j]); return m === "journal.find" ? JSON.stringify({ ok: true, build: "1 test", lines }) : "null"; } } } });
const ev = JSON.parse(a.run("JSON.stringify(MeridianDeck.journal())"));
const jq = asked.filter(x => x[0] === "journal.find");
ok(jq.length === 1 && JSON.parse(jq[0][1]).limit === 200, "the recorder asks Core for the Journal", JSON.stringify(asked));
ok(ev.length === 2 && ev[0].what === "Port 8082 stopped (RUNNING → STOPPED) · 3 times" && ev[0].at === 5000, "a line says what moved, how many times, and when it last happened", JSON.stringify(ev[0]));
ok(ev[0].failed === true && ev[1].failed === false && ev[1].what === "Aurora model installed", "a failure line counts as failed; a change does not");
ok(ev[0].app === "core" && ev[0].kind === "journal" && /exit 137/.test(ev[0].text) && !/exit 137/.test(ev[0].what), "the detail goes only to Why did it fail?, not on the line");
const b = K.app("parallel", { window: { MeridianData: { available: () => "1", call: () => { throw new Error("no Core"); } } } });
ok(b.run("MeridianDeck.journal().length") === 0, "without Core the recorder has no Journal lines and still opens");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
