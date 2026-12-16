/* Sending while an attachment is still being read must not silently omit that attachment.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? " | " + x : "")); if (!c) fails++; };
(async function () {
  const a = K.app("chat");
  a.run("window.__toasts = []; toast = function (m) { window.__toasts.push(m); }; attBusy = true; X.choice = ''; draft = 'send with attachment'; pendingAtt = []; chats.splice(0, chats.length); view = { name: 'room', id: '' }; busy = false;");
  await a.run("sendMessage()");
  ok(a.run("chats.length === 0"), "a send tap during attachment reading does not create or send a partial turn");
  ok(a.run("draft === 'send with attachment' && pendingAtt.length === 0"), "the draft remains intact while the attachment reader finishes");
  ok(a.run("busy === false && window.__toasts.some(function (m) { return /attachment is ready/.test(m); })"), "the composer stays usable and explains why Send is waiting");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
