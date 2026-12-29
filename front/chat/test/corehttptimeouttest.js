/* A rejected Core HTTP wait must settle the Chat turn and release its Core wait registration.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (condition, name, detail) => {
  console.log((condition ? "ok   " : "FAIL ") + name + (!condition && detail ? " | " + detail : ""));
  if (!condition) fails++;
};
(async function () {
  const a = K.app("chat");
  a.run("window.__cancelledCoreJobs = []; window.__coreTimeoutResult = null;"
    + "window.MeridianWork = {};"
    + "MeridianWork.cancel = function (id) { window.__cancelledCoreJobs.push(id); };"
    + "window.loraFor = function () { return null; };"
    + "window.MeridianJobs = { available: function () { return true; }, http: function (request, options) { if (/numbers\\.json$/.test(request.url)) return Promise.resolve({ ok: false }); options.onStart('chat-timeout-job'); return Promise.reject(new Error('simulated timeout')); } };"
    + "corePending([]);");
  await a.run("coreAnswerOnce({ baseUrl: 'http://127.0.0.1:8080/v1', model: 'local', messages: [] },"
    + "{ name: 'Primary' }, cfg, null).then(function (result) { window.__coreTimeoutResult = result; });");
  ok(a.run("window.__coreTimeoutResult && window.__coreTimeoutResult.ok === false"
    + " && /failed or timed out/.test(window.__coreTimeoutResult.message)"),
    "a rejected Core HTTP wait resolves the turn with a bounded failure result");
  ok(a.run("window.__cancelledCoreJobs.join() === 'chat-timeout-job'"),
    "a timed-out Core job is cancelled rather than left running");
  ok(a.run("!Object.prototype.hasOwnProperty.call(coreWaits, 'chat-timeout-job')"
    + " && corePending().every(function (job) { return job.id !== 'chat-timeout-job'; })"),
    "the rejected wait removes its Core wait and pending-job registrations");

  a.run("window.__coreNoStartResult = null;"
    + "MeridianJobs.http = function () { return Promise.reject(new Error('failed before job start')); };");
  await a.run("coreAnswerOnce({ baseUrl: 'http://127.0.0.1:8080/v1', model: 'local', messages: [] },"
    + "{ name: 'Primary' }, cfg, null).then(function (result) { window.__coreNoStartResult = result; });");
  ok(a.run("window.__coreNoStartResult && window.__coreNoStartResult.ok === false"
    + " && /failed or timed out/.test(window.__coreNoStartResult.message)"),
    "a rejection before Core returns a job id also settles instead of hanging");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (error) {
  console.error(error);
  process.exit(1);
});
