/* Chat's Self-Test checks (front/chat chat-qa.js, CLAUDE2-TASKS-8) on the assembled page: the Library's real search over
   the real built-in cards; Chat's local answer path with a stand-in Core answer.   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat");
  const run = (name, arg) => a.run("MeridianQA.run(" + JSON.stringify(name) + ", " + JSON.stringify(arg || "") + ").then(r => JSON.stringify(r))").then(JSON.parse);
  let r = await run("library.find", "Exact reading of code and files|L-01|točno čitanje, exact reading of code and files");
  ok(r.ok && /both find L-01 \(Exact reading of code and files\)/.test(r.said), "library.find: a built-in card by its words and with Croatian letters", JSON.stringify(r));
  r = await run("library.find", "zzzz qqqq|L-01|zzzz");
  ok(!r.ok && /did not find L-01/.test(r.said), "words that are not the card's do not find it", JSON.stringify(r));
  /* the local answer path: 8080 only, no online seat, nothing in the owner's chats */
  a.run(`window.__req = null; window.__chats0 = JSON.stringify(chats);
    window.coreAnswerOnce = function (req) { window.__req = req; return Promise.resolve(window.__ans); };
    window.__ans = { ok: true, content: "<think>adding</think>2 + 2 = 4" };`);
  r = await run("chat.ask", "2+2|(^|[^0-9])4([^0-9]|$)");
  ok(r.ok && /"2\+2" answered "2 \+ 2 = 4"/.test(r.said), "chat.ask: 2+2 is answered with 4", JSON.stringify(r));
  ok(a.run(`__req.baseUrl + " " + __req.noBackup + " " + __req.messages[1].content`) === "http://127.0.0.1:8080/v1 true 2+2", "it asks 8080 through Chat's local path, never an online seat");
  ok(a.run(`JSON.stringify(chats) === __chats0`), "nothing is written into the owner's chats");
  a.run(`window.__ans = { ok: true, content: "Lyon" }`);
  r = await run("chat.ask", "What is the capital of France? One word.|paris");
  ok(!r.ok && /does not match paris/.test(r.said), "a wrong answer is a FAIL", JSON.stringify(r));
  a.run(`window.__ans = { ok: false, message: "Chat's main model seat is missing from the shared port registry." }`);
  r = await run("chat.ask", "2+2|4");
  ok(r.blocked && /add a chat model for 8080/.test(r.said), "no model is BLOCKED with its action", JSON.stringify(r));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
