/* Context-budget banner: ribbon() shows the chip when the estimate is high.
   Calls the real ribbon with a stub chat. */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
a.run("window.curChat = function () { return window.__chat; }; window.proj = function () { return null; };");
a.run("window.__chat = { messages: [{ role: 'user', content: 'x'.repeat(100) }] };");
const low = a.run("ribbon()");
ok(!/Context ~/.test(low), "short chat has no banner", low.slice(0, 80));
a.run("window.__chat = { messages: [{ role: 'user', content: 'x'.repeat(30000) }] };");
const high = a.run("ribbon()");
ok(/Context ~/.test(high) && /consider a new chat/.test(high), "long chat shows the banner", high.slice(0, 120));
process.exit(fails ? 1 : 0);
