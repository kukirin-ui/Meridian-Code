/* A rejected Chat turn always releases the composer, stops its guard and leaves a visible failure.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? " | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
const source = fs.readFileSync(path.join(__dirname, "..", "..", "..", "agent", "turn", "web", "chat-agent-turn.js"), "utf8");
ok(/finally\s*\{\s*if\s*\(turnStarted\)\s*\{\s*if\s*\(turnUserSaved\s*&&\s*stampMedia\(mediaRoom\)\)[\s\S]*else if\s*\(!turnUserSaved\)\s*turnMedia\s*=\s*null/.test(source), "media finalization is scoped to the turn that acquired the busy lock");
ok(/turnStarted\s*=\s*false/.test(source) && /busy\s*=\s*true;\s*turnStarted\s*=\s*true;/.test(source), "an early duplicate-send return cannot clear media owned by the active turn");
ok(/catch\s*\(error\)\s*\{\s*recoverTurnFailure\(error, mediaRoom, turnAttachments, turnUserSaved\);\s*\}\s*finally/.test(source),
  "sendMessage catches rejected async stages before its media-finally block");
a.run("window.__guardStops = 0; window.__cleared = []; window.__painted = 0;"
  + "MeridianPage.stub('chat.phonepage', { guardStop: function () { window.__guardStops++; } });"
  + "clearInterval = function (id) { window.__cleared.push(id); };"
  + "paint = function () { window.__painted++; };"
  + "window.__room = { id: 'failure-room', updated: 0, messages: [{ role: 'user', content: 'test' }] }; pendingAtt = []; draft = 'kept draft'; window.__toasts = []; toast = function (m) { window.__toasts.push(m); };"
  + "busy = true; live = { id: 'job-1', text: 'partial', status: 'answering' };"
  + "turnPayload = { text: 'private context', images: [] }; webBusy = true;"
  + "turnTimer = 71; turnStart = 100; meAuto = 'pending'; buildAsk = 'pending'; turnLine1 = {}; turnLine2 = {}; turnRoute = {}; turnSteps = [1]; meshTurnLevel = 3; pendingFacts = 'pending'; userStop = true;");
a.run("recoverTurnFailure(new Error('provider secret / raw bridge detail'), window.__room, [], true);");
ok(a.run("busy === false && live === null && turnPayload === null && webBusy === false"),
  "a rejected turn releases busy/live/payload/web state");
ok(a.run("turnTimer === 0 && turnStart === 0 && window.__cleared.indexOf(71) >= 0 && turnLine1 === null && turnLine2 === null && turnRoute === null && turnSteps.length === 0 && meshTurnLevel === 0 && pendingFacts === '' && userStop === false"),
  "the turn timer is stopped and reset");
ok(a.run("window.__guardStops === 1"), "the phone heat guard is stopped");
ok(a.run("window.__room.messages.length === 2 && window.__room.messages[1].role === 'assistant'"),
  "the failed user turn gets one visible assistant response");
ok(a.run("window.__room.messages[1].content === 'This turn could not finish. Please try again.'"),
  "the user sees a safe message, not provider or bridge internals");
ok(a.run("window.__room.messages[1].content.indexOf('provider secret') < 0 && window.__painted > 0"),
  "internal exception text stays out of the transcript and the page repaints");
a.run("window.__room.messages.push({ role: 'assistant', content: 'answer already saved' }); var __before = window.__room.messages.length;"
  + "recoverTurnFailure(new Error('late optional failure'), window.__room, [], true);");
ok(a.run("window.__room.messages.length === __before"),
  "a late failure does not append a duplicate error after an answer was saved");
a.run("window.__toolRoom = { id: 'tool-room', messages: [{ role: 'user', content: 'question' }, { role: 'assistant', content: 'command output', tool: true }] };"
  + "busy = true; recoverTurnFailure(new Error('late tool-stage failure'), window.__toolRoom, [], true);");
ok(a.run("window.__toolRoom.messages.length === 3 && window.__toolRoom.messages[2].content === 'This turn could not finish. Please try again.'"),
  "an intermediate tool message is not mistaken for a completed assistant answer");
a.run("pendingAtt = []; busy = true; turnPayload = { text: 'partial' }; turnTimer = 72; turnStart = 200;"
  + "window.__retryAtt = [{ id: 'att-1', name: 'notes.txt' }, { id: 'att-2', name: 'photo.jpg' }];"
  + "recoverTurnFailure(new Error('attachment read failed'), window.__room, window.__retryAtt, false);");
ok(a.run("pendingAtt.length === 2 && pendingAtt[0].id === 'att-1' && pendingAtt[1].id === 'att-2'"),
  "attachments are restored when setup fails before the user message is saved");
ok(a.run("draft === 'kept draft' && /ready to retry/.test(window.__toasts.join('|'))"),
  "the unsent draft is preserved and the owner is told it can be retried");
ok(a.run("window.__room.messages.length === 3 && window.__room.messages[2].content === 'answer already saved'"),
  "a pre-send setup failure does not append a misleading transcript turn");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
