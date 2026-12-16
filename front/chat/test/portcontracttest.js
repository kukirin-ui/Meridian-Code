/* Chat resolves its model-seat endpoints from the shared Chat/ports contract, not duplicate numeric literals.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
const turn = read("agent/turn/web/chat-agent-turn.js");
const main = read("front/chat/web/chat-main.js");
const kit = read("front/chat-kit/web/chat-kit.js");
ok(turn.includes("roleCompletion(ROLES.helper.port") && turn.includes("roleCompletion(ROLES.judge.port"),
  "classifier and formatter use the helper/judge ports resolved by Chat's shared port contract");
ok(!/roleCompletion\(808[12]/.test(turn), "the turn engine has no hardcoded classifier/formatter port numbers");
ok(!/\b808[0-9]\b/.test(turn), "the Chat turn owner contains no stale numeric port references in its implementation or documentation");
ok(turn.includes('"http://127.0.0.1:" + MAIN_PORT + "/v1"'),
  "the local model fallback URL uses the shared main-port constant");
ok(main.includes('"http://127.0.0.1:" + MAIN_PORT + "/v1"') && !main.includes("http://127.0.0.1:8080/v1"),
  "Chat startup defaults use the shared main-port constant");
ok(kit.includes("MeridianBus.models()") && kit.includes('rolePort("helper"') && kit.includes('rolePort("judge"'),
  "Chat consumes the shared kit role-port values for helper and judge; registry name alignment remains Agent 11 debt");
ok(!turn.includes("http://127.0.0.1:8080/v1"),
  "the turn engine contains no duplicate primary-seat URL literal");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
