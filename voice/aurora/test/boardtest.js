/* Aurora says what the Board says about a station now (care/pulse, as Core last published it): its problems in their
   own words, else how many of its facts are fine; nothing when there is no Board. Apps read it through MeridianData,
   Core's own page through its bridge (board.peek).   node tools/check/test_stations.js voice/aurora */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };
const board = JSON.stringify({ facts: [
  { id: "core/fixer:engine", owner: "core/fixer", state: "ok", words: "Core's Fixer engine answers every app." },
  { id: "core/fixer:rust", owner: "core/fixer", state: "degraded", words: "Meridian's Rust core does not answer." },
  { id: "care/survival:state", owner: "care/survival", state: "ok", words: "Core is ONLINE." },
  { id: "care/survival:storage", owner: "care/survival", state: "ok", words: "40 GB free." },
  { id: "core/work:port-8081", owner: "core/work", state: "off", words: "Port 8081 sleeps." }] });
const a = K.app("parallel", { window: { MeridianData: { available: () => "1", get: (ns, k) => ns === "board" && k === "state" ? board : null } } });
const fx = JSON.parse(a.run("JSON.stringify(MeridianRoom.about('what is Core\\'s Fixer?'))") || "null");
ok(fx && /Now: Meridian's Rust core does not answer\./.test(fx.text) && !/engine answers every app/.test(fx.text.split("Now:")[1] || ""), "a station with a problem: the problem, in its own words", fx && fx.text);
const sv = JSON.parse(a.run("JSON.stringify(MeridianRoom.about('what is Survival Mode?'))") || "null");
ok(sv && /Now: fine \(2 of 2 facts\)\./.test(sv.text), "a station whose facts are fine says so", sv && sv.text);
ok(a.run("MeridianRoom.now('core/work', false)") === "", "a station that is only off or sleeping adds nothing");
ok(a.run("MeridianRoom.now('kernel/json', false)") === "", "a station with nothing on the Board adds nothing");
ok(/Sada: u redu \(2\/2\)/.test(a.run("MeridianRoom.now('care/survival', true)")), "in Croatian too");
ok(/Core's Fixer \(core\/fixer\): .* Now: Meridian's Rust core does not answer\./.test(a.run("MeridianRoom.forModel('how is Core\\'s Fixer doing')")), "her model gets the Board's words for the station asked about");
const b = K.app("parallel", { window: { MeridianCore: { call: (m) => m === "board.peek" ? board : "{}" } } });
ok(/Now: Meridian's Rust core/.test(b.run("MeridianRoom.now('core/fixer', false)")), "on Core's page the Board comes through Core's bridge (board.peek)");
const c = K.app("parallel");
ok(c.run("MeridianRoom.now('core/fixer', false)") === "", "without a Board she says only the manual");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
