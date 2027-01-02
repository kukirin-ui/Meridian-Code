/* The Fixer's Own apps tab on the assembled Parallel page: it shows the record and nothing else. node tools/check/test_stations.js fixer/app-repair */
"use strict";
const K = require("../../../tools/check/testkit.js"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("parallel"), J = JSON.stringify;
const at = (n, s) => ({ at: 1798893733 + n, seconds: s, said: "x" });
const rec = (steps) => ({ app: "glegoo", crash: "c.txt", what: "fell", places: [{ file: "front/glegoo/src/main/java/meridian/glegoo/Gemini.java", line: 130, where: "Gemini.read" }], steps });
const tell = (r) => a.run("MeridianPage.need('fixer.apps').tell(" + J(r) + ")");
let h = a.run("localStorage.setItem('pm-fix-tab', 'apps'); diagnosePage()");
ok(/aria-selected="true"[^>]*>Own apps/.test(h) && /id="fxapps"/.test(h) && !/class="ok"/.test(h), "the tab opens, and no step stands as done before the record was read");
ok(tell(null) === "" && tell(rec({})) === "", "without a step Aurora says nothing");
ok(/Gemini\.java, line 130/.test(tell(rec({ found: at(0, 0.3) }))), "she names the file and the line", tell(rec({ found: at(0, 0.3) })));
ok(/Nothing is repaired yet/.test(tell(rec({ found: at(0, 1), proved: at(9, 2) }))), "a proof is not a repair");
ok(/only you can sign/.test(tell(rec({ found: at(0, 1), proved: at(9, 2), repaired: Object.assign(at(20, 5), { files: ["a"] }), built: at(200, 140) }))) && /2 minutes/.test(tell(rec({ found: at(0, 1), proved: at(9, 2), repaired: Object.assign(at(20, 5), { files: ["a"] }), built: at(200, 140) }))), "after the build it is the owner's turn, with the measured time");
ok(/From the fall to here it took 5 minutes/.test(tell(rec({ found: at(0, 1), closed: at(300, 0) }))), "the whole time is the record's");
const noPlace = rec({ found: at(0, 1) }); noPlace.places = []; ok(/no line of ours/.test(tell(noPlace)), "a trace without a line of ours is said to have none");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
