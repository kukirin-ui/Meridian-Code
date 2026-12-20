/* Port readiness explanations and blocked send. Deterministic; no live server.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs");
const path = require("path");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };

// Extract the function from source so the test exercises the real implementation.
const src = fs.readFileSync(path.join(__dirname, "../web/chat-front-chat.js"), "utf8");
const m = src.match(/function portBlockReason\(\) \{[\s\S]*?\n\}/);
ok(!!m, "portBlockReason found in source");
const body = m ? m[0] : "function portBlockReason(){return null;}";

function run(choice, stateK, hasModel) {
  const X = { choice };
  const MAIN_PORT = 8080;
  const PW = {
    state: () => ({ k: stateK }),
    modelOf: () => hasModel ? { name: "test" } : null
  };
  const MeridianPage = { need: () => PW };
  const window = { MeridianPage, MeridianPortWin: PW };
  // eslint-disable-next-line no-new-func
  const fn = new Function("X", "MAIN_PORT", "window", "MeridianPage", body + "; return portBlockReason();");
  return fn(X, MAIN_PORT, window, MeridianPage);
}

ok(run("local", "off", true) && run("local", "off", true).indexOf("not running") >= 0, "port down explains");
ok(run("local", "none", false) && run("local", "none", false).indexOf("No model") >= 0, "no model explains");
ok(run("local", "busy", true) && run("local", "busy", true).indexOf("loading") >= 0, "loading explains");
ok(run("local", "up", true) === null, "ready returns null");
ok(run("online", "off", false) === null, "online not blocked by port");

process.exit(fails ? 1 : 0);
