/* Stop remains effective while Chat prepares a turn before a cancellable job id exists.
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? " | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
const root = path.join(__dirname, "..", "..", "..");
const turn = fs.readFileSync(path.join(root, "agent/turn/web/chat-agent-turn.js"), "utf8");
const front = fs.readFileSync(path.join(root, "front/chat/web/chat-front-chat.js"), "utf8");
const start = turn.indexOf("async function sendMessage()");
const end = turn.indexOf("/* a Run button under a reply", start);
const body = turn.slice(start, end);
const busyAt = body.indexOf("busy = true; turnStarted = true; userStop = false; live = null; paint();");
const readAt = body.indexOf("await fget(a.id)");
ok(busyAt >= 0 && readAt > busyAt, "busy locks Send before the first asynchronous attachment read");
ok(/if\(stop\) stop\.onclick=\(\)=>\{ if\(!busy\) return; userStop = true;/.test(front),
  "Stop sets userStop even when no live job id exists yet");
ok(front.includes('if(live && live.id) cancelTurn(live.id)') && front.includes('Stopping after the current preparation step'),
  "Stop cancels a real job id or reports cooperative stopping during preparation");
ok(body.includes("if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;"),
  "preparation awaits check for Stop before advancing the turn");
ok(fs.readFileSync(path.join(root, "engine/answer/web/chat-engine-answer.js"), "utf8").includes("if (userStop || req.signal && req.signal.aborted) coreCancel(id);"), "a Core job is cancelled if Stop was tapped before Core returned its job id");
ok(body.includes("const fo = await tr({ text: shownReply, to: \"owner\", lang: langFrom });\n      if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;"), "Stop during answer translation cannot append a stale translated answer");
ok(body.includes("await formatSmallRole(text, reply); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;"),
  "Stop during optional formatting cannot fall through to a final response");
a.run("window.__guardStops = 0; window.__painted = 0; window.__toasts = []; paint = function () { window.__painted++; }; toast = function (m) { window.__toasts.push(m); };"
  + "MeridianPage.stub('chat.phonepage', { guardStop: function () { window.__guardStops++; } });"
  + "pendingAtt = []; draft = 'retry this'; busy = true; userStop = true; turnPayload = { text: 'partial' }; turnTimer = 71; turnStart = 100;"
  + "window.__stopRoom = { id: 'stop-room', messages: [] }; window.__stopAtt = [{ id: 'one', name: 'one.txt' }];"
  + "finishStoppedTurn(window.__stopRoom, window.__stopAtt, false);");
a.run("pendingAtt = [{ id: 'newer', name: 'newer.txt' }]; busy = true; userStop = true; finishStoppedTurn({ id: 'order-room', messages: [] }, [{ id: 'older', name: 'older.txt' }], false);");
ok(a.run("pendingAtt.map(function (x) { return x.id; }).join() === 'older,newer'"),
  "attachments already in the stopped message are restored before files added during preparation");
a.run("pendingAtt = [{ id: 'one', name: 'one.txt' }]; busy = true; userStop = true; finishStoppedTurn({ id: 'first-stop', messages: [] }, [{ id: 'one', name: 'one.txt' }], false);");
ok(a.run("busy === false && userStop === false && pendingAtt.length === 1 && pendingAtt[0].id === 'one'"),
  "Stop before the user message is saved restores attachments and releases the composer");
ok(a.run("draft === 'retry this' && window.__toasts.some(function (x) { return /ready to retry/.test(x); }) && window.__stopRoom.messages.length === 0"),
  "the unsent draft stays in the composer and no fake transcript turn is created");
a.run("busy = true; userStop = true; window.__savedStopRoom = { id: 'saved-stop', messages: [{ role: 'user', content: 'question' }] }; finishStoppedTurn(window.__savedStopRoom, [], true);");
ok(a.run("window.__savedStopRoom.messages.length === 2 && window.__savedStopRoom.messages[1].content === 'Stopped by you.'"),
  "Stop after saving the user message leaves an explicit stopped response");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
