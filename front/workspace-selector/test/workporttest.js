/* The port the owner works in (workPort, chat-workspace-selector.js) in Chat's real page: the port he picked while it is one
   of the ports, else the main model's port from the bus's table. It changes what he edits, never where requests go.
   node front/workspace-selector/test/workporttest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const a = K.app("chat");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const ports = JSON.parse(a.run("JSON.stringify(((MeridianPorts.syncExtra && MeridianPorts.syncExtra()) || MeridianPorts.PORTS || []).map(function (x) { return x.port; }))"));
const main = a.run("MeridianBus.named ? MeridianBus.named('main') : 0");
ok(ports.length > 1, "the port list comes from the ports' table", ports.join(","));
a.run("X.workPort = 0;");
ok(a.run("workPort()") === (main || ports[0]), "nothing picked: the main model's port", a.run("workPort()") + " vs " + main);
const other = ports.find((p) => p !== main);
a.run("X.workPort = " + other + ";");
ok(a.run("workPort()") === other, "a picked port that exists is the one worked in", other);
a.run("X.workPort = 65000;");
ok(a.run("workPort()") === (main || ports[0]), "a picked port that is not one of the ports falls back to the main one");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
