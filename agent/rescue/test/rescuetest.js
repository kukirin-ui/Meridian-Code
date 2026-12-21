/* The last step when no local model can answer (chat-agent-rescue.js) in Chat's real page: the closest library card or what
   is missing, the rescue log kept for learning, which online seats may teach (a key on this phone, never a local or custom
   one), the internet switch obeyed, the teacher's verdict read, and nothing tried without a seat.
   node agent/rescue/test/rescuetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const a = K.app("chat");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));

/* the rescue log: the last 200 */
a.run(`localStorage.removeItem("meridian-chat-rescues"); for (var i = 0; i < 205; i++) rescueLog("m", "why " + i + "\\nmore", "card");`);
const log = J(`JSON.parse(localStorage.getItem("meridian-chat-rescues"))`);
ok(log.length === 200 && log[199].why === "why 204" && log[0].why === "why 5", "the log keeps the last 200, first line of the reason only");
/* which seats may teach */
a.run(`window.MeridianPhone = { hasProviderKey: function (p) { return p === "groq" || p === "openai"; } };   /* the native bridge: not in the stand-in browser */
       cfg.seats = [{ id: "s1", name: "Groq", provider: "groq", mode: "online" }, { id: "s2", name: "Local", provider: "groq", mode: "local" },
                    { id: "s3", name: "Mine", provider: "custom", mode: "online" }, { id: "s4", name: "NoKey", provider: "mistral", mode: "online" },
                    { id: "s5", name: "OpenAI", provider: "openai", mode: "online" }];`);
ok(J("teacherSeats().map(function (s) { return s.id; })").join() === "s1,s5", "only online seats with a key on this phone teach; never a local or custom one");
a.run(`X.teacherSeat = "s5";`);
ok(J("teacherSeat().id") === "s5", "the owner's picked teacher comes first");
a.run(`X.teacherSeat = "s4";`);
ok(J("teacherSeat().id") === "s1", "a picked seat without a key falls back to the first that has one");
/* the internet switch: nothing goes out */
(async () => {
  /* the closest card, or exactly what is missing */
  a.run(`MeridianEngines.answer("knowledge", "find", function (q) { ASKED = q; return { text: "INDEX SEARCH x\\n\\n--- CARD c1 [VERIFIED] via vector #1 ---\\nRestart adbd: adb kill-server; adb start-server", used: ["c1"], cards: [] }; });`);
  let t = await a.run(`rescueCard("adb is offline", "The local model did not answer.")`);
  ok(/^The local model did not answer\./.test(t) && /closest card/.test(t) && /\(verified, card c1\)\nRestart adbd: adb kill-server/.test(t) && !/INDEX SEARCH|---/.test(t), "the reason first, then the closest card without the search header", t.slice(0, 200));
  ok(J("ASKED").q === "adb is offline" && J("ASKED").learned === false, "it asks the Knowledge engine, for library cards only", JSON.stringify(J("ASKED")));
  a.run(`MeridianEngines.answer("knowledge", "find", function () { return { text: "", used: [], cards: [] }; });`);
  t = await a.run(`rescueCard("q", "No model.")`);
  ok(/No card in Meridian's library covers this/.test(t), "no card: it says so and what would help");
  /* online models are off in this build (cloud/platforms ONLINE_OFF): the teacher is never asked, and says why */
  await a.run(`teacherAsk({ provider: "groq" }, "sys", "hi").then(function (r) { TA = r; })`);
  ok(J("TA").ok === false && J("TA").msg === J("ONLINE_OFF") && J("ONLINE_OFF") !== "", "online models off: the teacher is not asked, and the answer says why", JSON.stringify(J("TA")));
  /* nothing tried without a seat or a turn */
  a.run(`cfg.seats = [];`);
  await a.run(`teacherRescue({ prompt: "x" }, "ls", "err", 1).then(function (r) { TR = r; })`);
  ok(J("TR") === false, "no teacher seat: the rescue is not tried");
  ok(a.run(`typeof chatSlots.rescue`) === "function" && a.run(`chatSlots.rescue === teacherRescue`), "the rescue fills the page's slot for agent/actions");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
