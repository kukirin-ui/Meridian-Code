/* A live benchmark that Termux did not start, or that ended with a non-zero exit, is not a success and is not watched.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
a.ctx.btoa = (s) => Buffer.from(s, "binary").toString("base64");
a.ctx.setTimeout = (fn) => { fn(); return 1; };
a.ctx.setInterval = (fn) => { fn(); return 1; };

function arm(answer) {
  a.run("window.__n = 0; window.termuxRun = function (sc) { __n++; return Promise.resolve(" + answer + "); }; MeridianLive.POLL = 0; window.__res = null;");
}
(async function () {
  arm("null");
  a.run("MeridianLive.run('echo hi', {}).then(function (r) { __res = r; });");
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 20));
  ok(a.run("__res && __res.ok") === false && Number(a.run("__n")) === 1 && a.run("MeridianLive.polling()") === false, "Termux not answering does not start a watched job", a.run("JSON.stringify(__res)"));

  a.run("window.__n = 0; window.__res = null; window.termuxRun = function (sc) { __n++; if (String(sc).indexOf('setsid') >= 0) return Promise.resolve({ ok: true, out: 'STARTED' }); return Promise.resolve({ ok: true, out: 'EXIT 1\\n---OUT\\nboom\\n---END' }); }; MeridianLive.POLL = 0; MeridianLive.run('echo hi', {}).then(function (r) { __res = r; });");
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 30));
  ok(a.run("__res && __res.ok") === false && /exit 1/.test(String(a.run("__res && __res.out"))), "a non-zero exit is not a successful benchmark", a.run("JSON.stringify(__res)"));

  a.run("window.__res = null; window.termuxRun = function (sc) { __n++; if (String(sc).indexOf('setsid') >= 0) return Promise.resolve({ ok: true, out: 'STARTED' }); return Promise.resolve({ ok: true, out: 'EXIT 0\\n---OUT\\nok\\n---END' }); }; MeridianLive.run('echo hi', {}).then(function (r) { __res = r; });");
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 30));
  ok(a.run("__res && __res.ok") === true, "exit 0 is still a success", a.run("JSON.stringify(__res)"));

  a.run("window.termuxFree = function () { return true; }; window.waitPoll = function () { return Promise.resolve(); }; window.termuxRun = function () { return Promise.resolve(null); }; X.portUp = { 19999: 'm1' }; MeridianPortWin.stop(19999);");
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 20));
  ok(a.run("X.portUp[19999]") === "m1", "a port stays up when Termux does not answer the stop", a.run("JSON.stringify(X.portUp)"));
  a.run("window.termuxRun = function () { return Promise.resolve({ out: 'STOPPED' }); }; X.portUp = { 19999: 'm1' }; MeridianPortWin.stop(19999);");
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 20));
  ok(a.run("X.portUp[19999]") == null, "a port is cleared only after STOPPED", a.run("JSON.stringify(X.portUp)"));

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
