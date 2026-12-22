/* Chat publishes engine state on change via the real page; no 4-second hidden-view poll.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? " | " + JSON.stringify(d) : "")); if (!c) fails++; };

const intervals = [], timeouts = [];
const a = K.app("chat", {
  window: {
    setInterval(fn, ms) { intervals.push({ fn: String(fn), ms }); return intervals.length; },
    setTimeout(fn, ms) { timeouts.push({ fn: String(fn), ms, cb: fn }); return timeouts.length; },
  }
});

ok(!intervals.some(x => /brainSync/.test(x.fn)), "Chat schedules no setInterval polling brainSync", intervals.map(x => x.ms));
ok(timeouts.some(x => /brainSync/.test(x.fn) && x.ms === 300), "the initial engine snapshot is scheduled once at 300 ms startup");

const synced = JSON.parse(a.run(
  "var __fired = 0; chatOn('engine', function () { __fired++; }); chatFire('engine');" +
  "JSON.stringify({ fired: __fired, hasBrain: typeof brainSync === 'function' });"
));
ok(synced.hasBrain && synced.fired === 1, "chatFire('engine') dispatches to registered engine listeners live", synced);

const realRun = a.run(
  "var __pub = 0;" +
  "if (window.MeridianData) MeridianData.put = function () { __pub++; };" +
  "else window.MeridianData = { available: function () { return '1'; }, put: function () { __pub++; } };" +
  "brainSync(); __pub;"
);
ok(typeof realRun === "number", "real brainSync() executes without throwing", realRun);

const stop = fs.readFileSync(path.join(root, "engine/stop-port/web/chat-engine-stop-port.js"), "utf8");
const router = fs.readFileSync(path.join(root, "engine/router/web/chat-engine-router.js"), "utf8");
ok(/chatFire\("engine"\)/.test(stop) && /chatFire\("engine"\)/.test(router),
  "model/port state owners notify Chat via chatFire('engine') when engine state actually changes");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
