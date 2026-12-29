/* agent/turn uses media.diagram { run, now, show: true } and still answers when engines are absent.   node agent/turn/test/turnasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat");
  a.run([
    "delete window.MeridianDiagram;",
    "var T_DIAGS = [];",
    "MeridianPage.stub('steps.sheet', { runs: function () { return [{ id: 'r1', title: 'Work', steps: [] }]; } });",
    "MeridianEngines.answer('media', 'diagram', function (i) { T_DIAGS.push(i); return { title: 'Work', kind: 'run', boxes: 1, shown: true }; });"
  ].join("\n"));
  a.run("pendingFacts = ''; openAskedDiagram('show me the diagram');");
  const ds = JSON.parse(a.run("JSON.stringify(T_DIAGS)"));
  ok(ds.length === 1 && ds[0].show === true && ds[0].run && ds[0].run.id === "r1", "openAskedDiagram calls media.diagram with run and show: true without MeridianDiagram", ds);
  ok(/work-steps sheet was drawn/.test(a.run("pendingFacts")), "openAskedDiagram records honest fact line");
  ok(a.run("diagramAsk('nacrtaj mi dijagram projekta') && diagramAsk('Draw a diagram of my project.') && !diagramAsk('how do I start a new project') && !diagramAsk('what is a class of project')") !== undefined && a.run("diagramProjectAsk('nacrtaj mi dijagram projekta') && diagramProjectAsk('Draw a diagram of my project.') && !diagramProjectAsk('how do I start a new project')"), "a diagram of the project is known by its words");
  a.run("T_DIAGS = []; pendingFacts = ''; MeridianEngines.ask = (function (o) { return function (e, n, q, x) { return n === 'diagram' && q.project === '' ? (T_DIAGS.push(q), Promise.resolve({ state: 'done', output: { text: 'app leans on core' } })) : o(e, n, q, x); }; })(MeridianEngines.ask);".replace("MeridianEngines.ask = ", "window.MeridianEngines = Object.assign({}, MeridianEngines); window.MeridianEngines.ask = "));
  await a.run("openAskedDiagram('dijagram mog projekta')");
  ok(a.run("T_DIAGS.length") === 1 && /app leans on core/.test(a.run("pendingFacts")), "it is drawn on the page, and the model gets what it shows", a.run("pendingFacts"));
  /* the model that answers is not asked first what kind of message it is: the owner would only wait for it */
  a.run("var T_SIDE = 0, T_KEEP = MeridianEngines.ask; MeridianEngines.ask = function (e, n, q) { if (n === 'answer' && q.seat === 'helper') { T_SIDE++; return Promise.resolve({ output: { ok: true, content: JSON.stringify({ intent: 'question', needs_card: false, needs_web: false, format: 'none' }) } }); } return T_KEEP.apply(MeridianEngines, arguments); }; pipeState().up.helper = 'm-same'; turnModel = { id: 'm-same', name: 'Same' };");
  ok((await a.run("classifySmallRole('What is the capital of Croatia?')")) === null && a.run("T_SIDE") === 0, "one server for both: no question before the question", a.run("T_SIDE"));
  a.run("turnModel = { id: 'm-other', name: 'Other' };");
  const kind = await a.run("classifySmallRole('What is the capital of Croatia?')");
  ok(kind && kind.intent === "question" && a.run("T_SIDE") === 1, "another server beside it is still asked", kind);
  a.run("MeridianEngines.ask = T_KEEP; turnModel = null; pipeState().up.helper = '';");
  /* read ahead while the owner types: exactly what the question will begin with, once, and never while a turn runs */
  a.run(`var T_SENT = [], T_K2 = MeridianEngines.ask, T_X = { on: X.mesh.on, choice: X.choice };
    X.mesh.on = true; X.choice = "8081"; busy = false; aheadAt = 0; cfg.baseUrl = "http://127.0.0.1:8080/v1";
    var T_M = { id: "m4", name: "Qwen 4B", billions: 4, small: false, line: 2, port: 8081, level: 2 };
    MeridianEngines.ask = function (e, n, q, x) {
      if (n === "ready") { T_SENT.push({ n: n, look: q.look }); return Promise.resolve({ verdict: "ready", output: { slot: "chat", model: T_M } }); }
      if (n === "answer") { T_SENT.push({ n: n, ahead: !!q.ahead, messages: q.messages, model: q.model && q.model.id }); return Promise.resolve({ verdict: q.ahead ? "read" : "answered", output: { ok: true, content: "Zagreb" } }); }
      return T_K2(e, n, q, x); };`);
  await a.run("turnAhead()");
  await a.run("turnAhead()");
  const past = [{ role: "user", content: "Hello" }, { role: "assistant", content: "Hi there.", seat: "Qwen 4B" }, { role: "user", content: "What is the capital of Croatia?" }];
  const first = JSON.parse(a.run("JSON.stringify(T_SENT)"));
  ok(first.length === 2 && first[0].look === "soon" && first[1].ahead && first[1].model === "m4", "the rules are read once, for the port the owner picked", first.map((x) => [x.n, x.look, x.ahead]));
  await a.run("turnModel = T_M; startTurn(" + JSON.stringify([past[2]]) + ", { id: 'localqwen', name: 'Qwen 4B', mode: 'online', provider: 'custom', model: 'local' })");
  const sent = JSON.parse(a.run("JSON.stringify(T_SENT)")).pop();
  ok(sent.messages[0].role === "system" && sent.messages[0].content.length > 300 && sent.messages[0].content === first[1].messages[0].content, "the question begins with the very same words", [sent.messages[0].content.slice(0, 200), first[1].messages[0].content.slice(0, 200)]);
  a.run("aheadAt = 0; busy = true; T_SENT = [];"); await a.run("turnAhead()");
  ok(a.run("T_SENT.length") === 0, "nothing is read ahead while an answer comes");
  a.run("busy = false; X.choice = ''; aheadAt = 0;"); await a.run("turnAhead()");
  ok(a.run("T_SENT.length") === 0, "without a chosen model nothing starts");
  a.run("MeridianEngines.ask = T_K2; X.mesh.on = T_X.on; X.choice = T_X.choice; turnModel = null; stopTurnTimer();");
  /* With engines absent, Chat still answers without throwing */
  a.run("pendingFacts = ''; var origE = window.MeridianEngines; window.MeridianEngines = undefined; openAskedDiagram('diagram'); window.MeridianEngines = origE;");
  ok(/not on this page/.test(a.run("pendingFacts")), "with engines absent Chat reports diagram unavailable and does not throw");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
