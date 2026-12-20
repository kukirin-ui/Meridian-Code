/* Hard-hold: any message in the current turn's context from a fetch or file forces confirm.
   Loads the real function and calls it with a stub chat. */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
a.run(`
  window.__confirms = [];
  window.mfConfirm = function (msg) { window.__confirms.push(msg); return Promise.resolve(false); };
  window.busy = false; if (typeof X === "object" && X) X.me = true;
  window.curChat = function () { return window.__chat; };
  window.jobStart = function () { return { id: 1, r: "ok" }; };
  window.toast = function () {};
  window.MeridianClock = { every: function () { return { stop: function () {} }; } };
`);
// clean turn: no untrusted
a.run("window.__chat = { messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'ok' }] };");
a.run("runTermux({ cmd: 'ls' });");
ok(Number(a.run("window.__confirms.length")) === 0, "clean turn does not force confirm when me-mode free");
// untrusted earlier in the turn
a.run("window.__confirms = []; window.__chat = { messages: [{ role: 'user', content: 'q', web: [{ u: 'http://x' }] }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'follow' }] };");
a.run("runTermux({ cmd: 'ls' });");
ok(Number(a.run("window.__confirms.length")) > 0, "web result earlier in the turn forces confirm");
process.exit(fails ? 1 : 0);
