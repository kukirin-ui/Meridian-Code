/* Chat resolves its model-seat endpoints at runtime from the shared Chat/ports contract, not duplicate numeric literals.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? " | " + JSON.stringify(d) : "")); if (!c) fails++; };

const a = K.app("chat");
const rt = JSON.parse(a.run(
  "JSON.stringify({" +
  "  mainPort: MAIN_PORT," +
  "  helperPort: ROLES && ROLES.helper && ROLES.helper.port," +
  "  judgePort: ROLES && ROLES.judge && ROLES.judge.port," +
  "  regMain: registeredChatPort(MAIN_PORT)," +
  "  regHelper: registeredChatPort(ROLES.helper.port)," +
  "  regLow: registeredChatPort(80)," +
  "  regHigh: registeredChatPort(70000)," +
  "  regUnreg: registeredChatPort(49999)," +
  "  regNaN: registeredChatPort('abc')" +
  "})"
));

ok(Number.isInteger(rt.mainPort) && rt.mainPort >= 1024 && rt.mainPort <= 65535, "runtime MAIN_PORT resolves to a valid port from the shared topology", rt);
ok(Number.isInteger(rt.helperPort) && rt.helperPort >= 1024 && rt.helperPort <= 65535, "runtime ROLES.helper.port resolves from the shared topology", rt);
ok(Number.isInteger(rt.judgePort) && rt.judgePort >= 1024 && rt.judgePort <= 65535, "runtime ROLES.judge.port resolves from the shared topology", rt);
ok(rt.regMain === true && rt.regHelper === true, "registeredChatPort accepts registered Chat server seats", rt);
ok(rt.regLow === false && rt.regHigh === false && rt.regUnreg === false && rt.regNaN === false,
  "registeredChatPort rejects out-of-range, non-numeric, and unregistered ports", rt);

const turn = read("agent/turn/web/chat-agent-turn.js"), answer = read("engine/answer/web/chat-engine-answer.js");
const main = read("front/chat/web/chat-main.js");
const kit = read("front/chat-kit/web/chat-kit.js");
ok(turn.includes('sideAsk("helper"') && turn.includes('sideAsk("judge"') && answer.includes("ROLES[i.seat].port"),
  "classifier and formatter name a seat; the Models engine takes its port from the shared kit");
ok(!/\b808[0-9]\b/.test(turn) && !/\b808[0-9]\b/.test(answer),
  "the turn engine has no hardcoded or stale numeric 808x port references");
ok(turn.includes('"http://127.0.0.1:" + MAIN_PORT + "/v1"') && !turn.includes("http://127.0.0.1:8080/v1"),
  "the local model fallback URL uses MAIN_PORT with no duplicate 8080 literal");
ok(main.includes('"http://127.0.0.1:" + MAIN_PORT + "/v1"') && !main.includes("http://127.0.0.1:8080/v1"),
  "Chat startup defaults use the shared main-port constant");
ok(kit.includes("MeridianBus.models()") && /const routeName = name === "judge" \? "format" : name/.test(kit) && /job\.kind === "seat"/.test(kit),
  "Chat resolves main/helper/judge from the shared model topology and router formatter seat");
ok(answer.includes("Chat's main model seat is missing from the shared port registry") && main.includes("MAIN_PORT >= 1024 && MAIN_PORT <= 65535"),
  "missing main-seat registry data fails closed instead of creating an invalid localhost URL");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
