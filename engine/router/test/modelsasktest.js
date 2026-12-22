/* models.choose and models.outcome (engine/router meridian-router.js) on the assembled pages, with a stand-in for Core's work
   service: the page asks Core for the decision and sends it back with the job; a verdict is kept for the model that answered,
   and what nobody checked is not kept.   node engine/router/test/modelsasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
/* Core as the page sees it: STARTED is every job it was given, ROUTE what the router decided, ANSWER the model's text */
const core = `var STARTED = [], TOLD = [], RECS = {}, ROUTE = null, WHYNOT = "", ANSWER = "hello";
  window.MeridianWork = { available: function () { return "1"; }, app: function () { return window.MERIDIAN_APP; }, cancel: function () {},
    start: function (kind, id, js) { var q = JSON.parse(js); STARTED.push({ kind: kind, q: q });
      RECS[id] = kind === "route" && !ROUTE ? { state: "error", text: "0", err: "no-model: " + WHYNOT, ms: 1, route: { job: q.job, port: 0, why: WHYNOT, tried: [] } }
        : { state: "done", code: kind === "route" ? 0 : 200, ms: 1, route: ROUTE, text: kind === "route" ? String(ROUTE.port) : JSON.stringify({ choices: [{ message: { content: ANSWER } }] }) };
      return "ok"; } };
  var read0 = MeridianBus.read; MeridianBus.read = function (p, id) { return /^tlm\\.work\\./.test(p) ? (RECS[id] ? { data: RECS[id] } : null) : read0.call(MeridianBus, p, id); };
  MeridianEngines.answer("knowledge", "outcome", function (o) { TOLD.push(o); return { verdict: "kept" }; });`;
const QWEN = { job: "agent", port: 8081, why: "Qwen3.5-4B-Q4_K_M: 14 of 18 code jobs passed", tried: ["8081 up"], model: "Qwen3.5-4B-Q4_K_M", measure: "code", order: [8081, 8080] };
const page = (app) => { const a = K.app(app, { window: { AbortController, DOMMatrixReadOnly: function () { this.e = this.f = 0; } } }); a.run(core);   /* the real one: a request passes its stop on */ a.J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null"); a.set = (r) => a.run("ROUTE = " + JSON.stringify(r)); a.ask = async (n, q) => { a.run("R = null"); await a.run(`MeridianEngines.ask("models", "${n}", ${JSON.stringify(q)}).then(function (r) { R = r; })`); return a.J("R"); }; return a; };
(async () => {
  const a = page("parallel");
  a.set(QWEN);
  let r = await a.ask("choose", { job: "agent", pick: 8080, chars: 40000 });
  ok(r.state === "done" && r.output.port === 8081 && r.output.order.join() === "8081,8080" && r.verdict === "learned", "Core's decision comes back: the port, the order", r);
  ok(r.evidence === QWEN.why && r.used.join() === QWEN.model, "and why, in one sentence", r);
  const s = a.J("STARTED");
  ok(s.length === 1 && s[0].kind === "route" && s[0].q.job === "agent" && s[0].q.pick === "8080" && s[0].q.chars === "40000", "one route question, with the owner's pick; nothing is started, stopped or sent", s);
  a.set(Object.assign({}, QWEN, { why: "" })); r = await a.ask("choose", { job: "agent" });
  ok(r.verdict === "defaults" && !r.evidence, "no judged results: the table's order, no reason made up", r);
  a.set(null); a.run('WHYNOT = "no running model can do \\"media\\" (8080 cannot see pictures); no other one is loaded for it"'); r = await a.ask("choose", { job: "media", image: true });
  ok(r.state === "failed" && /cannot see pictures/.test(r.why) && a.J("STARTED").every((x) => x.kind === "route"), "no model that can: it says so, and none is woken", r);
  /* the pick goes back with the job */
  a.set(QWEN); await a.run('MeridianJobs.model("agent", "/v1/chat/completions", {}, { pick: 8081 }).then(function (r) { R = r; })');
  ok(a.J("STARTED").pop().q.pick === "8081" && a.J("R").route.model === QWEN.model, "the decided port goes with the job, and the answer says which model gave it");

  /* outcomes */
  r = await a.ask("outcome", { route: QWEN, pass: true, evidence: "the Sandbox ran it" });
  const t = a.J("TOLD");
  ok(r.verdict === "kept" && t.length === 1 && t[0].action === "model:code" && t[0].ctx === QWEN.model && t[0].reward === 1, "a verdict is kept for the model that answered, as its kind of job", t);
  for (const [q, n] of [[{ route: QWEN, evidence: "x" }, "no verdict"], [{ route: QWEN, pass: true }, "nothing checked it"], [{ route: { job: "agent", port: 8081 }, pass: true, evidence: "x" }, "nobody said which model"]]) {
    r = await a.ask("outcome", q); ok(r.state === "failed" && a.J("TOLD").length === 1, n + ": not kept", r);
  }

  /* Media: the check's verdict goes to the model that answered; a plain answer has none */
  const MEDIA = Object.assign({}, QWEN, { job: "media", measure: "media", why: "Qwen3.5-4B-Q4_K_M: 8 of 9 media jobs passed" });
  const media = async (answer, sandbox) => {
    a.set(MEDIA); a.run("TOLD = []; ANSWER = " + JSON.stringify(answer) + "; R = null; MeridianEngines.answer('run', 'code', function () { var r = " + JSON.stringify(sandbox || {}) + "; if (r.error) throw new Error(r.error); return Object.assign({ verdict: r.ok ? 'pass' : 'fail' }, r); });");
    await a.run('MeridianMedia.solve("image", "a red circle", {}).then(function (x) { R = x; })');
    return a.J("TOLD").filter((o) => /^model:/.test(o.action));
  };
  let m = await media("CODE:\n<svg xmlns='http://www.w3.org/2000/svg'></svg>", { ok: true, exit: 0 });
  ok(m.length === 1 && m[0].action === "model:media" && m[0].reward === 1 && m[0].ctx === QWEN.model, "Media: a checked picture is a pass for the model that drew it", m);
  ok(a.J("R").steps.some((x) => x.name === "Model" && x.note.includes(MEDIA.why)), "Media's Model step says why that model answered", a.J("R").steps);
  m = await media("CODE:\n<svg xmlns='http://www.w3.org/2000/svg'></svg>", { ok: false, exit: 1, phase: "run", timedOut: false, err: "FAIL" });
  ok(m.length === 1 && m[0].reward === 0, "a failed check is a failure", m);
  m = await media("CODE:\n<svg xmlns='http://www.w3.org/2000/svg'></svg>", { ok: false, exit: null, error: "Termux did not answer" });
  ok(m.length === 0, "a check that could not run is no verdict", m);
  m = await media("I would paint a circle.", {});
  ok(m.length === 0, "an answer nothing checked is not recorded", m);

  /* Chat: the owner's locked model is the pick; an unlocked turn carries none */
  const c = page("chat");
  c.set(Object.assign({}, QWEN, { job: "chat", port: 8080, measure: "chat", why: "" }));
  c.run('X.mesh = Object.assign(X.mesh || {}, { on: true, lock: "m1", loaded: "m1" })');
  await c.run("chatRoute({ messages: [] })");
  c.run('X.mesh.lock = ""'); await c.run("chatRoute({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: {} }] }] })");
  const cs = c.J("STARTED").filter((x) => x.kind === "route");
  ok(cs.length === 2 && cs[0].q.pick === String(c.run("MAIN_PORT")) && cs[1].q.pick === undefined && cs[1].q.image === "1", "Chat sends the owner's lock as the pick, and says when there is a picture", cs);
  ok(/14 of 18/.test(c.run("speedLine({ tps: 18, net: 'offline', chosen: 'Qwen: 14 of 18 chat jobs passed' })")), "the line under Chat's answer has room for the reason");

  /* Aurora sizes her cards by the model that will answer and sends the question to it, also on a page without the Models engine */
  for (const app of ["parallel", "core"]) {
    const p = app === "parallel" ? a : page("core");
    p.set(Object.assign({}, QWEN, { job: "aurora", port: 8081, measure: "aurora", why: "" }));
    p.run("STARTED = []; ASKED = null; MeridianEngines.answer('knowledge', 'find', function (q) { ASKED = q; return { text: '', used: [], cards: [] }; }); MeridianAurora.hear('why do cats purr at night')");
    for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r));
    const st = p.J("STARTED"), sent = st.filter((x) => x.kind === "http")[0];
    ok(p.J("ASKED") && p.J("ASKED").modelB === 4 && sent && sent.q.job === "aurora" && sent.q.pick === "8081", app + ": Aurora's cards are sized for the model that runs on the decided port, and the question goes there", [p.J("ASKED"), st.map((x) => [x.kind, x.q.job, x.q.pick])]);
  }
  ok(!/port === 808\d/.test(require("fs").readFileSync(K.web("meridian-aurora.js"), "utf8")), "Aurora keeps no list of which port has which model");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
