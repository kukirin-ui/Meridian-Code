/* A Plan step that only opens Termux is not finished, and the next step does not start.
   node /tmp/run-cjs.cjs front/parallel/test/plansteptest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("parallel");
a.run("bond = 'termux'; localStorage.setItem('m-plan-autofix', '1');"
  + "window.__jobs = []; window.MeridianPhone = window.MeridianPhone || {};"
  + "MeridianPhone.openInTermux = function (c) { __jobs.push('open'); return 'ok'; };"
  + "MeridianPhone.startJob = function (c) { __jobs.push(String(c)); return 'ok'; };"
  + "MeridianPhone.hideKeyboard = function () {};"
  + "if (window.MeridianWork) MeridianWork.available = function () { return '0'; };"
  + "planSteps = [{ cmd: 'proot-distro login debian', st: '', txt: '', tail: '' }, { cmd: 'echo after-the-login', st: '', txt: '', tail: '' }];"
  + "planRun = null; startAgent(0);");
const steps = JSON.parse(a.run("JSON.stringify(planSteps.map(function (s) { return { st: s.st, txt: s.txt }; }))"));
const jobs = JSON.parse(a.run("JSON.stringify(__jobs)"));
ok(jobs.length === 1 && jobs[0] === "open", "the login is handed to Termux and the next step is not started", JSON.stringify(jobs));
ok(steps[0] && steps[0].st === "bad" && /Not finished/.test(steps[0].txt), "the handed step is not marked done", JSON.stringify(steps[0]));
ok(steps[1] && steps[1].txt === "Not run", "later steps stay waiting", JSON.stringify(steps[1]));
ok(a.run("planRun") == null, "the plan stops after the handoff");
a.run("bond = 'termux'; __jobs = []; planSteps = [{ cmd: 'echo hello', st: '', txt: '', tail: '' }]; planRun = null;"
  + "MeridianPhone.openInTermux = function () { __jobs.push('open'); return 'ok'; }; startAgent(0);");
ok(JSON.parse(a.run("JSON.stringify(__jobs)")).indexOf("open") < 0 && a.run("planSteps[0].st") !== "bad",
  "a normal command is not treated as a Termux handoff", a.run("planSteps[0].st") + " " + a.run("JSON.stringify(__jobs)"));
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
