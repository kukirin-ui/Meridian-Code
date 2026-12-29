/* What one answer cost the phone: the difference of the server's numbers before and after it, and nothing that was not measured.
     node engine/answer/test/costtest.js */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "../web/chat-engine-answer.js"), "utf8"), page = fs.readFileSync(path.join(__dirname, "../../../front/chat/web/chat-front-chat.js"), "utf8");
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error("not found: " + a); return s.slice(i, j); };
const box = { esc: (t) => String(t).replace(/[&<>"]/g, "") }; vm.runInNewContext(cut(src, "function answerCost(", "function batteryNow(") + cut(page, "function speedLine(", "function starterList("), box);
const T = { wrote: 300, tps: 14.1629, read: 100, pps: 60.04, firstMs: 1666.7 };
const a = { work: 10, read: 1000000000, own: 17408, held: 5242880, mhz: 20000, allowed: 20000, most: 3398 }, b = { work: 30, read: 1000000000 + 400 * 11 * 1048576, own: 17408, held: 5242880, mhz: 20000 + 20 * 1776, allowed: 20000 + 20 * 1776, most: 3398 };
const n = box.answerCost(T, a, b, 38.4);
ok(n.tps === 14.2 && n.mbToken === 11 && n.mhz === 1776 && n.allowed === 1776 && n.most === 3398 && n.ownMb === 17 && n.heldMb === 5120 && n.battery === 38.4, "this answer's own numbers", n);
const few = box.answerCost(T, null, null, 0); ok(few.tps === 14.2 && few.mbToken === undefined && few.mhz === undefined && few.heldMb === undefined && few.battery === undefined, "without the port's numbers only llama.cpp's timings are told", few);
const again = box.answerCost(T, Object.assign({}, b, { work: 500 }), a, 0); ok(again.mbToken === undefined && again.mhz === undefined && again.heldMb === 5120, "a server that started again in between: nothing is subtracted", again);
ok(box.answerCost(null, a, b, 38) === null, "an answer without timings has no numbers");
const h = box.speedLine({ net: "offline", tps: 14.2, cost: n }); ok(/<details/.test(h) && /11 MB/.test(h) && /1\.8 GHz/.test(h) && /allowed 1\.8 of 3\.4/.test(h) && /5\.0 GB/.test(h) && /17 MB its own/.test(h) && /38\.4 °C/.test(h), "the page shows them on a tap", h);
const h2 = box.speedLine({ net: "offline", tps: 14.2, cost: few }); ok(!/GHz|MB|°C/.test(h2), "what was not measured has no tile", h2);
ok(box.speedLine({ net: "online" }) === '<div class="x-speed">online</div>', "a cloud model's answer has only its line");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
