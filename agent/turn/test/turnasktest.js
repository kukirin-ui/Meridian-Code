/* agent/turn uses media.diagram { run, now, show: true } and still answers when engines are absent.   node agent/turn/test/turnasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat");
  a.run([
    "delete window.MeridianDiagram;",
    "var T_DIAGS = [];",
    "MeridianPage.stub('steps.sheet', { runs: function () { return [{ id: 'r1', title: 'Work', steps: [] }]; } });",
    "MeridianEngines.answer('media', 'diagram', function (i) { T_DIAGS.push(i); return { title: 'Work', kind: 'run', boxes: 1, shown: true }; });"
  ].join("\n"));
  a.run("pendingFacts = ''; openAskedDiagram('show me the diagram');");
  const ds = JSON.parse(a.run("JSON.stringify(T_DIAGS)"));
  ok(ds.length === 1 && ds[0].show === true && ds[0].run && ds[0].run.id === "r1", "openAskedDiagram calls media.diagram with run and show: true without MeridianDiagram", ds);
  ok(/work-steps sheet was drawn/.test(a.run("pendingFacts")), "openAskedDiagram records honest fact line");
  /* With engines absent, Chat still answers without throwing */
  a.run("pendingFacts = ''; var origE = window.MeridianEngines; window.MeridianEngines = undefined; openAskedDiagram('diagram'); window.MeridianEngines = origE;");
  ok(/not on this page/.test(a.run("pendingFacts")), "with engines absent Chat reports diagram unavailable and does not throw");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
