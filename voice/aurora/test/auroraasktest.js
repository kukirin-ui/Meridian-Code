/* what Aurora says about the phone in an answer is Core's last reading, at once; while she watches the heat she asks the Phone
   engine for the temperature alone; a value nobody gave is unknown.   node voice/aurora/test/auroraasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat");
  a.run([
    "window.MeridianPulse = Object.assign({}, window.MeridianPulse, { phone: function () { return PH; } }); var PH = { temp: 41.2, ram: 0.63, battery: 82, hot: false };"
  ].join("\n"));
  const facts = () => JSON.parse(a.run("JSON.stringify(MeridianAurora.facts('why is my phone hot and low battery?'))"));
  ok(facts().lines.some((l) => /41 °C, RAM 63% used, battery 82%/.test(l)), "the first question already gets the phone's numbers", facts());
  a.run("PH = { temp: null, ram: null, battery: null };");
  ok(facts().lines.some((l) => /temperature unknown/.test(l) && !/RAM|battery \d/.test(l)), "a value nobody gave is not made up", facts());
  a.run("PH = null;");
  ok(!facts().lines.some((l) => /Phone now/.test(l)), "no reading, no line about the phone", facts());
  const src = require("fs").readFileSync(require("path").join(__dirname, "../web/meridian-aurora.js"), "utf8"), heat = src.slice(src.indexOf("function phoneHeat()"), src.indexOf("function stopHeat()"));
  ok(/ask\("phone", "read", \{ what: "temperature" \}/.test(heat), "watching the heat beside a benchmark reads the temperature alone");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
