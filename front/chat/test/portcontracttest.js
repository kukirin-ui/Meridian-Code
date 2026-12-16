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
  "classifier and formatter consume the shared kit's helper/judge role-port values");
ok(!/roleCompletion\(808[12]/.test(turn), "the turn engine has no hardcoded classifier/formatter port numbers");
ok(!/\b808[0-9]\b/.test(turn), "the Chat turn owner contains no stale numeric port references in its implementation or documentation");
ok(turn.includes('"http://127.0.0.1:" + MAIN_PORT + "/v1"'),
  "the local model fallback URL uses the shared main-port constant");
ok(main.includes('"http://127.0.0.1:" + MAIN_PORT + "/v1"') && !main.includes("http://127.0.0.1:8080/v1"),
  "Chat startup defaults use the shared main-port constant");
ok(kit.includes("MeridianBus.models()") && kit.includes('rolePort("helper")') && kit.includes('rolePort("judge")') && kit.includes('const MAIN_PORT = rolePort("main")'),
  "Chat resolves main and helper from server names and judge from the shared model topology");
ok(turn.includes("Chat's main model seat is missing from the shared port registry") && main.includes("MAIN_PORT >= 1024 && MAIN_PORT <= 65535"),
  "missing main-seat registry data fails closed instead of creating an invalid localhost URL");
ok(/const routeName = name === "judge" \? "format" : name/.test(kit) && /job\.kind === "seat"/.test(kit),
  "Chat's judge role resolves through the router's Chat formatter seat rather than a hardcoded 8082 fallback");
ok(/function registeredChatPort\(port\)[\s\S]*?port < 1024[\s\S]*?port > 65535/.test(turn) && /!registeredChatPort\(port\)/.test(turn),
  "role completion refuses ports that are not registered Chat server seats");
ok(!turn.includes("http://127.0.0.1:8080/v1"),
  "the turn engine contains no duplicate primary-seat URL literal");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
