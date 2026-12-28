/* engine/answer on Chat's page: the right model for a message at once, a stronger one when it fails, never past the owner's lock.
   Core's scale (engine.weigh) and its judge (engine.judge) are stood in for here; AskTest and native/learning try the real one.   node engine/answer/test/answertest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat", { window: { AbortController } });
  a.run(`
    var NEED = 2, PAST = [], WEIGHED = [], JUDGED = [], LOADS = [], KEPT = [], BAD = {};
    window.MeridianData = Object.assign(window.MeridianData || {}, { call: function (m, js) { var q = JSON.parse(js); if (m === "engine.judge") { JUDGED.push(q); var no = !q.reply || /do not know/.test(q.reply); return JSON.stringify({ ok: true, weak: no, why: no ? "said it does not know" : "" }); } if (m !== "engine.weigh") return ""; WEIGHED.push(q); return JSON.stringify({ ok: true, need: NEED, why: [], past: PAST }); } });
    MeridianEngines.answer("knowledge", "find", function (q) { return { verdict: "nothing", text: "", used: [], cards: [], judged: [{ text: "earlier", model: "Small", pass: false }] }; });
    MeridianEngines.answer("knowledge", "keep", function (i) { KEPT.push(i.episode); return { verdict: "kept", id: "e1" }; });
    X.mesh.on = true; X.mesh.lock = ""; X.mesh.loaded = "s"; X.mesh.phase = "running";
    X.mesh.models = [{ id: "s", name: "Small", file: "s.gguf", on: true, params: 1, jobs: [1, 2] }, { id: "m", name: "Middle", file: "m.gguf", on: true, params: 4, jobs: [2, 3] }, { id: "b", name: "Big", file: "b.gguf", on: true, params: 9, jobs: [3, 4] }];
    var P0 = pipeState(); P0.fixer = P0.helper = P0.judge = ""; P0.up.helper = P0.up.judge = "";
    meshLoad = function (m) { LOADS.push(m.id); if (BAD[m.id]) return Promise.resolve(BAD[m.id]); X.mesh.loaded = m.id; m.dirty = false; return Promise.resolve({ ok: true }); };
  `);
  const ask = async (name, q) => JSON.parse(await a.run("MeridianEngines.ask('models', '" + name + "', " + JSON.stringify(q) + ").then(function (r) { return JSON.stringify(r); })"));
  const J = (x) => JSON.parse(a.run("JSON.stringify(" + x + ")"));
  const fresh = (js) => a.run("NEED = 2; PAST = []; WEIGHED = []; LOADS = []; KEPT = []; BAD = {}; X.mesh.loaded = 's'; X.mesh.lock = ''; X.mesh.models.forEach(function (m) { m.missing = false; m.dirty = false; m.sysInUser = false; m.tune = {}; }); " + (js || ""));

  let r = await ask("ready", { text: "what is a kernel module?" });
  ok(r.verdict === "ready" && r.output.model.name === "Small" && !J("LOADS").length, "a quick question: the small model, and nothing is loaded", r);
  fresh("NEED = 4;"); r = await ask("ready", { text: "design a scheduler and prove it" });
  ok(r.output.model.name === "Big" && J("LOADS").join() === "b" && r.output.model.why === "hard thinking", "a hard message goes to the big one at once, not through the small one", [r, J("LOADS")]);
  ok(J("WEIGHED")[0].judged[0].model === "Small", "the scale also gets how earlier answers ended", J("WEIGHED"));
  fresh("PAST = [{ model: 'Small', seen: 2, passed: 0 }];"); r = await ask("ready", { text: "why does this module fail to load?" });
  ok(r.output.model.name === "Middle" && /past answers/.test(r.output.model.why), "a model that gave way on messages like this one is not asked first", r);
  fresh("PAST = [{ model: 'Small', seen: 1, passed: 0 }];"); r = await ask("ready", { text: "why does this module fail to load?" }); ok(r.output.model.name === "Small", "one bad answer is not a record", r);
  fresh("NEED = 4; X.mesh.lock = 's';"); r = await ask("ready", { text: "design a scheduler" }); ok(r.output.model.name === "Small" && !r.output.model.canStep, "the owner's own choice stands", r);
  fresh("NEED = 3; BAD = { m: { ok: false, msg: 'Middle did not start.' } };"); r = await ask("ready", { text: "write a parser in rust" });
  ok(r.verdict === "ready" && r.output.model.name === "Big" && r.output.failed.join() === "Middle", "one that does not start hands over to the next, and that is said", r);
  fresh("NEED = 4; BAD = { b: { ok: false, msg: 'Big did not start.' } };"); r = await ask("ready", { text: "design a scheduler" }); ok(r.verdict === "ready" && r.output.model.name === "Middle" && r.output.failed.join() === "Big", "the biggest does not start: the next smaller one answers, and that is said", r);
  fresh("NEED = 4; ['b', 'm', 's'].forEach(function (i) { BAD[i] = { ok: false, msg: 'Big did not start.' }; }); X.mesh.loaded = '';"); r = await ask("ready", { text: "design a scheduler" }); ok(r.verdict === "failed" && /did not start/.test(r.output.why), "nothing left: failed, with the reason", r);
  fresh("NEED = 4; X.mesh.loaded = ''; X.mesh.models[0].bytes = 5e8; X.mesh.models[1].bytes = 4e9; X.mesh.models[2].bytes = 8e9; BAD = { b: { ok: false, nofit: true, msg: 'Big needs about 8.0 GB and 3.0 GB is free.' } };"); r = await ask("ready", { text: "design a scheduler" });
  ok(r.verdict === "ready" && r.output.model.name === "Middle" && J("LOADS").join() === "b,m" && r.output.failed.join() === "Big", "one that does not fit into the free memory: the next smaller one answers", [r, J("LOADS")]);
  fresh("X.mesh.loaded = ''; X.mesh.lock = 'b'; BAD = { b: { ok: false, nofit: true, msg: 'no room' }, m: { ok: false, nofit: true, msg: 'no room' } };"); r = await ask("ready", { text: "hi" }); ok(r.output.model.name === "Small" && J("LOADS").join() === "b,m,s", "down to the one that fits, also from the owner's own choice", [r, J("LOADS")]);
  fresh("X.mesh.models.forEach(function (m) { delete m.bytes; });");
  fresh(); r = await ask("ready", { look: true }); ok(r.output.model.name === "Small" && !J("WEIGHED").length, "look only says what is loaded", r);

  /* S26, 28 December: 8081 stood in the corner and ran, yet 8080's 15B model was loaded beside it and answered */
  const seats = "pipeState().fixer = 'b'; pipeState().helper = 'm'; X.mesh.lock = 'b'; X.mesh.loaded = ''; var ROLED = []; roleStart = function (r) { ROLED.push(r); if (BAD.role) return Promise.resolve(BAD.role); pipeState().up[r] = pipeState()[r]; return Promise.resolve({ ok: true }); }; pipeState().up.helper = '';";
  fresh(seats + "X.workPort = ROLES.helper.port;"); r = await ask("ready", { text: "why is the sky blue?" });
  ok(r.verdict === "ready" && r.output.model.name === "Middle" && r.output.model.port === a.run("ROLES.helper.port") && !J("LOADS").length && J("ROLED").join() === "helper", "the picked port's model answers, it is started if it has to be, and nothing else is", [r, J("LOADS")]);
  const own = r.output.model; r = await ask("better", { model: own, reply: "I do not know.", question: "why?" }); ok(r.verdict === "enough" && !J("LOADS").length, "and no other model takes over from the one that was picked", r);
  fresh(seats + "X.workPort = ROLES.helper.port; BAD.role = { ok: false, msg: 'Middle needs 5.4 GB and 3.9 GB is free.' };"); r = await ask("ready", { text: "why?" });
  ok(r.verdict === "failed" && /5\.4 GB/.test(r.output.why) && !J("LOADS").length, "it does not start: that is said, no other model is loaded instead", r);
  fresh(seats + "X.workPort = MAIN_PORT; pipeState().up.helper = 'm';"); r = await ask("ready", { text: "why?" }); ok(r.output.model.name === "Big" && J("LOADS").join() === "b", "the main port picked: its model", r);
  fresh(seats + "X.workPort = 0; pipeState().up.helper = 'm';"); r = await ask("ready", { text: "why is the sky blue?" });
  ok(r.output.model.name === "Middle" && r.output.model.why === "already running" && !J("LOADS").length, "nothing picked: the model that runs answers, no second one is loaded beside it", r);
  fresh("X.workPort = 0; pipeState().fixer = pipeState().helper = ''; pipeState().up.helper = '';");

  fresh(); const M = (await ask("ready", { text: "what is a kernel module?" })).output.model;
  r = await ask("better", { model: M, reply: "A kernel module is a piece of code that is loaded into the kernel.", question: "what is a kernel module?" });
  ok(r.verdict === "enough" && !J("LOADS").length && !J("KEPT").length, "a good answer stays", r);
  r = await ask("better", { model: M, reply: "I do not know.", question: "what is a kernel module?" });
  ok(r.verdict === "next" && r.output.model.name === "Middle" && J("LOADS").join() === "m" && /Small → Middle/.test(r.output.model.why), "it does not know: the next stronger one", r);
  const k = J("KEPT"); ok(k.length === 1 && k[0].model === "Small" && k[0].reward === 0 && k[0].prompt === "what is a kernel module?", "and that is remembered for the next message like it", k);
  fresh(); r = await ask("better", { model: M, reply: "S: HTTP 400: roles must alternate", error: true }); ok(r.verdict === "same" && J("X.mesh.models[0].sysInUser") === true, "a template that refuses the rules: the same model once more", r);
  r = await ask("better", { model: M, reply: "S: Failed to connect to 127.0.0.1", error: true }); ok(r.verdict === "same" && J("LOADS").join() === "s", "a server that went away is started again", r);
  const big = '{"error":{"type":"exceed_context_size_error","n_ctx":4096,"n_prompt_tokens":9000}}';
  fresh(); r = await ask("better", { model: M, reply: big, error: true }); ok(r.verdict === "next" && r.output.model.name === "Middle" && /context was too small \(4096 tokens\)/.test(r.output.note), "too long for its context: a bigger model", r);
  fresh("X.mesh.lock = 's';"); r = await ask("better", { model: M, reply: big, error: true }); ok(r.verdict === "same" && J("X.mesh.models[0].tune.ctx") === 14336 && r.output.model.grown, "a locked model gets a larger context instead", [r, J("X.mesh.models[0].tune")]);
  r = await ask("better", { model: r.output.model, reply: big, error: true }); ok(r.verdict === "failed" && /Chat stays on the model you chose/.test(r.output.why), "but only once, and no other model is taken", r);
  fresh("X.mesh.models.forEach(function (m) { if (m.id !== 's') BAD[m.id] = { ok: false, msg: 'no room' }; });"); r = await ask("better", { model: M, reply: "I do not know.", question: "q" }); ok(r.verdict === "enough" && /did not start/.test(r.output.note), "a stronger one that does not start leaves the answer as it is", r);
  /* the request itself */
  fresh("window.MeridianWork = { available: function () { return '0'; } };"); r = await ask("answer", { model: M, messages: [{ role: "system", content: "RULES" }, { role: "user", content: "hi" }] });
  ok(r.verdict === "not-here" && r.output.messages.length === 2 && /127\.0\.0\.1/.test(r.output.base), "without Core the asker sends it itself", r);
  a.run("X.mesh.models[0].sysInUser = true;"); r = await ask("answer", { model: M, messages: [{ role: "system", content: "RULES" }, { role: "user", content: "hi" }] }); ok(r.output.messages.length === 1 && r.output.messages[0].content === "RULES\n\nhi", "the rules move into the message for a template that needs it", r);
  r = await ask("answer", { seat: "helper", messages: [] }); ok(r.verdict === "not-here", "a side job starts no model", r);
  a.run("X.mesh.models[0].sysInUser = false; MeridianWork.available = function () { return '1'; }; var REQ = null; coreAnswerNow = function (req) { REQ = { base: req.baseUrl, route: req.route, slot: req.slot, n: req.messages.length }; return Promise.resolve({ ok: true, content: 'hello', promptTokens: 12 }); };");
  r = await ask("answer", { model: Object.assign({}, M, { line: 2 }), route: { intent: "code" }, slot: "code-py", chat: "c1", messages: [{ role: "user", content: "hi" }] });
  const q = J("REQ"); ok(r.verdict === "answered" && r.output.content === "hello" && q.slot === "code-py" && q.route.intent === "code" && q.base === a.run("'http://127.0.0.1:' + ROLES.helper.port + '/v1'"), "line 2 is asked on its own port, with this message's adapter and kind", [r, q]);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
