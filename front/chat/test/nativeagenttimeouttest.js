/* Native Chat bridge waits must time out, cancel the job, and clear their timer on completion.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (condition, name, detail) => {
  console.log((condition ? "ok   " : "FAIL ") + name + (!condition && detail ? " | " + detail : ""));
  if (!condition) fails++;
};
(async function () {
  /* online models are off in the apps (cloud/platforms ONLINE_OFF); the native bridge is what is tested, so this page has them on */
  const a = K.app("chat", { window: { __mf: { onlineOn: true } } });
  a.run("window.__agentTimers = []; window.__clearedAgentTimers = []; window.__cancelledAgentJobs = []; window.__agentSeq = 0;"
    + "window.MeridianPhone = {};"
    + "MeridianPhone.agentStart = function () { return 'native-timeout-' + (++window.__agentSeq); };"
    + "MeridianPhone.agentCancel = function (id) { window.__cancelledAgentJobs.push(id); };"
    + "window.MeridianOffline = function () { return ''; };"
    + "globalThis.setTimeout = window.setTimeout = function (fn, ms) { var id = 700 + window.__agentTimers.length; window.__agentTimers.push({ fn: fn, ms: ms, id: id }); return id; };"
    + "globalThis.clearTimeout = window.clearTimeout = function (id) { window.__clearedAgentTimers.push(id); };");
  a.run("window.__nativeTimeoutPromise = startTurn([{ role: 'user', content: 'question' }],"
    + "{ id: 'online', name: 'Online', mode: 'online', provider: 'openrouter', model: 'test-model' });");
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));   /* the brief comes from the Knowledge engine first */
  ok(a.run("pending['native-timeout-1'] && window.__agentTimers.some(function (timer) { return timer.ms === 900000 && timer.id === pending['native-timeout-1'].timer; })"),
    "native bridge waits register a bounded timer alongside the resolver");
  a.run("window.__agentTimers.filter(function (timer) { return timer.ms === 900000; })[0].fn();");
  await a.run("window.__nativeTimeoutPromise.then(function (result) { window.__nativeTimeoutResult = result; });");
  ok(a.run("window.__nativeTimeoutResult && window.__nativeTimeoutResult.ok === false"
    + " && /timed out/.test(window.__nativeTimeoutResult.message)"),
    "a missing agent-done event resolves the turn as a timeout instead of leaving it busy");
  ok(a.run("window.__cancelledAgentJobs.join() === 'native-timeout-1'"
    + " && !Object.prototype.hasOwnProperty.call(pending, 'native-timeout-1')"),
    "the timed-out native job is cancelled and removed from pending");

  a.run("window.__nativeDonePromise = startTurn([{ role: 'user', content: 'second question' }],"
    + "{ id: 'online', name: 'Online', mode: 'online', provider: 'openrouter', model: 'test-model' });");
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));   /* the brief comes from the Knowledge engine first */
  a.run("__meridianEvent({ type: 'agent-done', id: 'native-timeout-2', result: { ok: true, content: 'done' } });");
  await a.run("window.__nativeDonePromise.then(function (result) { window.__nativeDoneResult = result; });");
  ok(a.run("window.__clearedAgentTimers.includes(window.__agentTimers.filter(function (timer) { return timer.ms === 900000; })[1].id)"
    + " && window.__nativeDoneResult.content === 'done'"),
    "a normal agent-done event clears its timeout and resolves normally");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (error) {
  console.error(error);
  process.exit(1);
});
