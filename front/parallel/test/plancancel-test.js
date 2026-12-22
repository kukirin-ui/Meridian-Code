/* Regression coverage for stopping a sequential Parallel Plan run (real K.app("parallel") execution). */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? " | " + JSON.stringify(d) : "")); if (!c) fails++; };

const a = K.app("parallel");
ok(a.run("typeof planExec === 'function' && typeof runStep === 'function' && typeof stopPlan === 'function'"),
  "plan execution and cancellation functions exist on Parallel page");

const r1 = JSON.parse(a.run(
  "var __cancelled = [], __execCalls = [], __states = [], __toasts = [];" +
  "toast = function (m) { __toasts.push(m); };" +
  "render = function () {};" +
  "jobCancel = function (h) { __cancelled.push(h); };" +
  "stepState = function (i, st, txt, tail) { __states.push({ i: i, st: st, txt: txt, tail: tail }); };" +
  "var __pendingCb = null, __pendingOpt = null;" +
  "exec = function (title, cmd, cb, opt) { __execCalls.push({ title: title, cmd: cmd, hasOnStarted: !!(opt && opt.onStarted) }); __pendingCb = cb; __pendingOpt = opt; };" +
  "planSteps = [{ cmd: 'echo step1' }, { cmd: 'echo step2' }, { cmd: 'echo step3' }];" +
  "planRun = { left: [1, 2], cancelled: false, job: null, failed: 0 };" +
  "var runRef = planRun;" +
  "var doneRes = null;" +
  "planExec('Plan', 'echo step1', function (c) { doneRes = c; });" +
  "__pendingOpt.onStarted('job-42');" +
  "var jobCaptured = runRef.job;" +
  "stopPlan();" +
  "var afterStop = { cancelledFlag: runRef.cancelled, planRunNull: planRun === null, cancelledJobs: __cancelled.slice(), queuedStates: __states.slice(), toastSeen: __toasts.length > 0 };" +
  "/* A late onStarted arriving after stopPlan must immediately cancel the new handle */" +
  "__pendingOpt.onStarted('job-late-99');" +
  "/* Completing the cancelled exec clears run.job if it matched */" +
  "__pendingCb(1);" +
  "JSON.stringify({ execCalls: __execCalls, jobCaptured: jobCaptured, afterStop: afterStop, lateCancelled: __cancelled.indexOf('job-late-99') >= 0, doneRes: doneRes });"
));

ok(r1.execCalls.length === 1 && r1.execCalls[0].hasOnStarted, "planExec passes onStarted hook to exec bridge", r1.execCalls);
ok(r1.jobCaptured === "job-42", "active job handle is captured on run.job from onStarted", r1.jobCaptured);
ok(r1.afterStop.cancelledFlag === true && r1.afterStop.planRunNull === true, "stopPlan marks run.cancelled and clears planRun", r1.afterStop);
ok(r1.afterStop.cancelledJobs.indexOf("job-42") >= 0, "stopPlan cancels the active Termux job through jobCancel", r1.afterStop);
ok(r1.afterStop.queuedStates.length === 2 && r1.afterStop.queuedStates.every(s => s.st === "wait" && s.txt === "Not run"),
  "stopPlan marks all remaining queued steps as wait / Not run", r1.afterStop.queuedStates);
ok(r1.afterStop.toastSeen, "stopPlan notifies the owner via toast");
ok(r1.lateCancelled === true, "a job started after cancellation is immediately cancelled via jobCancel", r1);

/* runStep refuses to execute after cancellation */
const r2 = JSON.parse(a.run(
  "var __ran2 = 0, __stepDone = null;" +
  "exec = function () { __ran2++; };" +
  "planSteps = [{ cmd: 'echo one' }, { cmd: 'echo two' }];" +
  "planRun = { left: [1], cancelled: true, job: null, failed: 0 };" +
  "runStep(0, function (res) { __stepDone = res; });" +
  "JSON.stringify({ ran: __ran2, done: __stepDone });"
));
ok(r2.ran === 0 && r2.done === "cancelled", "runStep refuses to start a step when run.cancelled is true", r2);

/* runStep checks cancellation after command callback completes */
const r3 = JSON.parse(a.run(
  "var __cb3 = null, __done3 = null, __st3 = [];" +
  "stepState = function (i, st, txt) { __st3.push({ i: i, st: st, txt: txt }); };" +
  "exec = function (t, c, cb, opt) { __cb3 = cb; if (opt && opt.onStarted) opt.onStarted('j3'); };" +
  "planSteps = [{ cmd: 'echo hi' }];" +
  "planRun = { left: [], cancelled: false, job: null, failed: 0 };" +
  "runStep(0, function (res) { __done3 = res; });" +
  "stopPlan();" +
  "__cb3(0);" +
  "JSON.stringify({ done: __done3, states: __st3 });"
));
ok(r3.done === "cancelled" && r3.states.some(s => s.st === "bad" && s.txt === "Stopped"),
  "runStep reports Stopped/cancelled when cancelled before command callback settles", r3);

/* stepsHtml disables Run buttons while planRun is active, enables when idle */
const r4 = JSON.parse(a.run(
  "planSteps = [{ cmd: 'echo a', st: '', txt: '' }];" +
  "planRun = { left: [], cancelled: false }; var busyHtml = stepsHtml();" +
  "planRun = null; var idleHtml = stepsHtml();" +
  "JSON.stringify({ busyDis: /data-runstep=\"0\" disabled/.test(busyHtml), idleEn: /data-runstep=\"0\">Run/.test(idleHtml) });"
));
ok(r4.busyDis === true, "stepsHtml disables Run buttons while a Plan is running", r4);
ok(r4.idleEn === true, "stepsHtml enables Run buttons once Plan is stopped", r4);

/* startAgent cancels no active plan if already stopped and starts cleanly */
const r5 = a.run("typeof startAgent === 'function'");
ok(r5 === true, "startAgent is wired on Parallel page");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
