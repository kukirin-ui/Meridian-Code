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

/* a server that is off is started by the turn itself (engine/answer): nothing is held back while a model is on the phone */
const models = (l) => a.run("X.mesh.on = true; X.mesh.models = " + JSON.stringify(l) + ";");
models([{ id: "a", name: "A", file: "/m/a.gguf", on: true, params: 1 }]);
ok(run("local", "off", true) === null, "a port that is off holds nothing back: the turn starts it", run("local", "off", true));
ok(run("local", "none", false) === null, "a port without a model neither, when the list has one", run("local", "none", false));
models([{ id: "a", name: "A", file: "/m/a.gguf", on: true, params: 1, missing: true }]);
ok(/Find models/.test(run("local", "none", false) || ""), "with no model on the phone it says where to find one", run("local", "none", false));
const rBusy = run("local", "busy", true);
ok(rBusy && rBusy.indexOf("loading") >= 0, "loading explains", rBusy);
ok(run("local", "up", true) === null, "ready returns null");
ok(run("online", "off", false) === null, "online not blocked by port");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
