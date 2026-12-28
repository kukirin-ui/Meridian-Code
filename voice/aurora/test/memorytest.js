/* Aurora remembers, and answers about a port or a Health finding from Core's record: no model is asked. In Parallel's real
   page.   node voice/aurora/test/memorytest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 500) : "")); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async function () {
  const a = K.app("parallel");
  const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
  a.run("window.__kv = { 'auralis/enabled': '1', 'aurora/intro': 'off', 'health/maint': JSON.stringify({ needYou: 1, items: [{ id: 'board:care/supervisor:port-8086', level: 2, title: 'Port 8086 did not stay up', why: 'Seen: no answer for a minute.', fix: 'Start port 8086 again' }] }) };"
    + "window.MeridianData = { available: function () { return '1'; }, get: function (n, k) { var v = __kv[n + '/' + k]; return v === undefined ? null : v; }, put: function (n, k, v) { __kv[n + '/' + k] = v; return '{\"ok\":true}'; } };");
  a.run("function DOMMatrixReadOnly(){ this.e = 0; this.f = 0; } window.DOMMatrixReadOnly = DOMMatrixReadOnly; window.__asked = 0; window.MeridianVoice = { ready: function () { return true; }, say: function () {}, stop: function () {} };"
    + "window.MeridianJobs = { available: function () { return true; }, cap: function (n) { return n; }, words: function (t) { return t; }, run: function () { return Promise.resolve({ ok: true, text: '8080' }); }, model: function () { __asked++; return Promise.resolve({ ok: true, text: 'x' }); } };");
  a.run("MeridianAurora.hear('8086', true)"); await wait(40);
  let c = J("MeridianAurora._chips()"), talk = JSON.parse(J("__kv['aurora/talk']"));
  ok(/8086 did not stay up/.test(JSON.stringify(talk)), "\"8086\" is answered with what Health says about it", talk);
  ok(c.indexOf("Open it in Core") >= 0 && J("__asked") === 0, "with the way to Core, and no model was asked", c);
  a.run("MeridianAurora.hear('open the fixer', true)"); await wait(20);
  a.run("MeridianAurora.hear('8086', true)"); await wait(20);
  ok(JSON.stringify(J("MeridianAurora.asked()")) === JSON.stringify(["8086", "open the fixer"]), "what you asked is kept, newest first, nothing twice", J("MeridianAurora.asked()"));
  a.run("MeridianAurora.close(); MeridianAurora.open()");
  ok(J("MeridianAurora._chips()").indexOf("Earlier…") >= 0, "her greeting offers Earlier");
  a.run("MeridianAurora._tap('Earlier…')");
  c = J("MeridianAurora._chips()");
  ok(c[0] === "8086" && c[1] === "open the fixer", "Earlier lists them, one tap each", c);
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
