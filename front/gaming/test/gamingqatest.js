/* Gaming's Self-Test check (front/gaming gaming-qa.js, CLAUDE2-TASKS-8): two readings Core makes one after the other must
   differ; stand-in readings.   node tools/check/test_stations.js front/gaming */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
(async () => {
  const a = K.app("gaming");
  const run = () => a.run("MeridianQA.run('gaming.telemetry').then(r => JSON.stringify(r))").then(JSON.parse);
  a.run(`window.__wants = [];
    window.MeridianTelemetry = { want: function (on, who) { __wants.push(on + ":" + who); }, next: function (fn) { fn(window.__reads.shift() || null); } };
    window.__reads = [{ at: 1000, cpuPct: 12, memAvail: 4000000, zones: [{ n: "cpu", t: 41 }] }, { at: 3000, cpuPct: 19, memAvail: 3990000, zones: [{ n: "cpu", t: 42 }] }];`);
  let r = await run();
  ok(r.ok && /two readings 2 s apart differ in cpuPct, memAvail, temperature \(CPU 19 %, hottest zone 42 °C, free RAM 3896 MB\)/.test(r.said), "gaming.telemetry: live readings that change", JSON.stringify(r));
  ok(a.run(`__wants.join()`) === "true:selftest,false:selftest", "it asks Core to read only for the check");
  a.run(`window.__reads = [{ at: 1000, cpuPct: 12, zones: [] }, { at: 1000, cpuPct: 12, zones: [] }]`);
  r = await run();
  ok(!r.ok && /did not change/.test(r.said), "readings that do not change are a FAIL", JSON.stringify(r));
  a.run(`window.__reads = []`);
  r = await run();
  ok(r.blocked && /Core made no reading/.test(r.said), "no reading from Core is BLOCKED", JSON.stringify(r));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
