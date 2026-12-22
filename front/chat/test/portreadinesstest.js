/* Port readiness explanations and blocked send via the real Chat page. Deterministic; no live server.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? " | " + JSON.stringify(d) : "")); if (!c) fails++; };

const a = K.app("chat");
ok(a.run("typeof portBlockReason === 'function' && typeof MeridianPage.need('chat.portblock') === 'function'"),
  "real portBlockReason is loaded and provided by Chat");

function run(choice, stateK, hasModel) {
  return a.run(
    "X.choice = " + JSON.stringify(choice) + ";" +
    "MeridianPage.stub('chat.portwin', { state: function () { return { k: " + JSON.stringify(stateK) + " }; }, modelOf: function () { return " + (hasModel ? "{ name: 'test' }" : "null") + "; } });" +
    "portBlockReason();"
  );
}

const rOff = run("local", "off", true);
ok(rOff && rOff.indexOf("not running") >= 0, "port down explains", rOff);
const rNone = run("local", "none", false);
ok(rNone && rNone.indexOf("No model") >= 0, "no model explains", rNone);
const rBusy = run("local", "busy", true);
ok(rBusy && rBusy.indexOf("loading") >= 0, "loading explains", rBusy);
ok(run("local", "up", true) === null, "ready returns null");
ok(run("online", "off", false) === null, "online not blocked by port");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
