/* Chat message rendering must preserve Markdown while escaping user/model HTML.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? " | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
a.run("window.ChatMind = null; window.SKILL_CARDS = {}; X.activeProject = ''; X.choice = ''; X.web = 'off'; webBusy = false; webOnce = false; busy = false; live = null;"
  + "chats.splice(0, chats.length, { id: 'render-test', title: 'Render test', messages: ["
  + "{ role: 'user', content: '<script>alert(1)</script>', ts: 1 },"
  + "{ role: 'assistant', seat: 'Test seat', content: '**Bold answer** <img src=x onerror=alert(1)>', ts: 2 }"
  + "] }); view = { name: 'room', id: 'render-test' };");
const html = a.run("renderRoom()");
ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !html.includes("<script>alert(1)</script>"),
  "user message HTML is escaped rather than injected into the conversation");
ok(html.includes("<b>Bold answer</b>") && html.includes("&lt;img src=x onerror=alert(1)&gt;") && !html.includes("<img src=x onerror=alert(1)>"),
  "assistant Markdown is rendered while raw HTML remains escaped");
ok(html.indexOf("&lt;script&gt;") < html.indexOf("<b>Bold answer</b>"),
  "conversation rendering preserves message order");
a.run("busy = true; live = null;");
const preparing = a.run("renderRoom()");
ok(preparing.includes('id="stop"') && !preparing.includes('id="send"'), "the composer exposes Stop while busy before a live job id exists");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
