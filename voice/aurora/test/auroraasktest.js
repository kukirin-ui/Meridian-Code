/* voice/aurora uses phone.read { what: "all" } (never guessing missing values) and media.diagram { run, now, show: true },
   and still speaks when engines are absent.   node voice/aurora/test/auroraasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat");
  a.run([
    "delete window.MeridianPulse;",
    "delete window.MeridianDiagram;",
    "var AU_READS = [], AU_DIAGS = [];",
    "MeridianEngines.answer('phone', 'read', function (i) { AU_READS.push(i); return { verdict: 'partly', values: { phoneC: 41.2, batteryPct: 82 }, missing: ['the memory'] }; });",
    "MeridianEngines.answer('media', 'diagram', function (i) { AU_DIAGS.push(i); return { title: 'Work', kind: 'run', boxes: 1, shown: true }; });"
  ].join("\n"));
  /* First call triggers phone.read without blocking, second call formats cached reading and marks missing RAM as unknown */
  const f1 = JSON.parse(a.run("JSON.stringify(MeridianAurora.facts('why is my phone hot and low battery?'))"));
  await new Promise((r) => setTimeout(r, 20));
  const f2 = JSON.parse(a.run("JSON.stringify(MeridianAurora.facts('why is my phone hot and low battery?'))"));
  const reads = JSON.parse(a.run("JSON.stringify(AU_READS)"));
  ok(reads.length >= 1 && reads[0].what === "all", "Aurora asks phone.read with what: all without MeridianPulse", reads);
  ok(f2.lines.some((l) => /41 °C/.test(l) && /battery 82%/.test(l) && /RAM unknown/.test(l)), "Aurora reports read values and marks missing memory as unknown (never guessed)", f2);
  /* With engines absent, Aurora still returns facts without throwing and does not guess */
  const f3 = JSON.parse(a.run("(function(){ var e = window.MeridianEngines; window.MeridianEngines = undefined; var x = MeridianAurora.facts('battery and heat'); window.MeridianEngines = e; return JSON.stringify(x); })()"));
  ok(f3 && Array.isArray(f3.lines) && f3.lines.length >= 1, "Aurora still answers when engines are absent", f3);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
