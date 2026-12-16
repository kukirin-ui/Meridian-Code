/* Chat publishes engine state on change; a four-second hidden-view poll is unnecessary.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
const main = read("front/chat/web/chat-main.js");
const bus = read("bus/link/web/chat-bus-link.js");
const kit = read("front/chat-kit/web/chat-kit.js");
const router = read("engine/router/web/chat-engine-router.js");
ok(!/setInterval\\([^;]*brainSync/.test(main), "Chat no longer wakes every four seconds to poll unchanged engine state");
ok(main.includes("setTimeout(brainSync, 300)"), "the initial engine snapshot is still published once at startup");
ok(bus.includes('chatOn("engine", brainSync);'), "engine state changes still publish through the shared event hook");
ok(/chatFire\\("engine"\\)/.test(kit) && /chatFire\\("engine"\\)/.test(router),
  "model/port state owners notify Chat when engine state actually changes");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
