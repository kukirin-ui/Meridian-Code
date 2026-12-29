/* M3 the speed under each answer (llama.cpp's own timings, never estimated) and M4 the "works without internet" mark.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
ok(a.run("speedLine({ tps: 18.04, net: 'offline' })") === '<div class="x-speed">18 t/s · offline</div>', "the phone answered: its speed and offline", a.run("speedLine({ tps: 18.04, net: 'offline' })"));
ok(a.run("speedLine({ tps: 18.46, net: 'offline' })").indexOf("18.5 t/s") >= 0, "one decimal");
ok(a.run("speedLine({ net: 'online' })") === '<div class="x-speed">online</div>', "a cloud model's answer: only online, no speed it did not measure");
ok(a.run("speedLine({})") === "" && a.run("speedLine({ role: 'assistant', content: 'x' })") === "", "an older answer without either shows nothing");
const t = ["agent/turn/web/chat-agent-turn.js", "engine/answer/web/chat-engine-answer.js"].map((f) => fs.readFileSync(path.join(__dirname, "../../..", f), "utf8")).join("\n");
ok(/const tm = j\.timings \|\| \{\}, tps = Number\(tm\.predicted_per_second\) \|\| 0;/.test(t) && /lm\.net = window\.__turnLocal \? "offline" : "online"; if \(window\.__turnLocal && lres && Number\(lres\.tps\) > 0\) lm\.tps =/.test(t),
  "the speed is llama-server's own timings.predicted_per_second, kept only for the phone's own answers");
a.run("MeridianPage.stub('chat.portwin', { modelOf: function () { return { name: 'Qwen' }; }, state: function () { return { k: window.__up ? 'up' : 'down' }; } }); window.MeridianNetState = function () { return { online: window.__net }; }; window.__net = true; window.__up = true;");
ok(a.run("offlineReady()") === false, "with internet: no mark");
a.run("window.__net = false;");
ok(a.run("offlineReady()") === true, "no internet and the phone's model is up: works without internet");
a.run("window.__up = false;");
ok(a.run("offlineReady()") === false, "no internet and no model: no promise");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
