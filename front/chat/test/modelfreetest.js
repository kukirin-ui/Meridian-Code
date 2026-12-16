/* A chat without a selected model still has the model-free Concierge/card path.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? " | " + x : "")); if (!c) fails++; };
(async function () {
  const a = K.app("chat");
  const turnSource = fs.readFileSync(path.join(__dirname, "..", "..", "..", "agent/turn/web/chat-agent-turn.js"), "utf8");
  const frontSource = fs.readFileSync(path.join(__dirname, "..", "..", "..", "front/chat/web/chat-front-chat.js"), "utf8");
  ok(!turnSource.includes("pickSend") && !frontSource.includes("pickSend"), "the obsolete pick-a-model-then-send state has been removed");
  a.run("window.ChatMind = null; X.choice = ''; X.activeProject = ''; draft = 'Explain a simple concept without a model'; pendingAtt = []; chats.splice(0, chats.length); view = { name: 'room', id: '' }; busy = false; xShown = null; xForceModel = false;");
  await a.run("sendMessage()");
  ok(a.run("chats.length === 1 && chats[0].messages.length === 2"), "the first model-free message creates and persists a normal two-message chat");
  ok(a.run("chats[0].messages[0].role === 'user' && chats[0].messages[1].role === 'assistant'"), "the user's message and model-free answer are both rendered into the transcript");
  ok(a.run("chats[0].messages[1].seat === 'Knowledge · model-free' && /No model is selected/.test(chats[0].messages[1].content)"), "the answer is clearly labelled as model-free and does not imply a model ran");
  ok(a.run("busy === false && turnPayload === null && draft === ''"), "the composer is released after the model-free response");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
