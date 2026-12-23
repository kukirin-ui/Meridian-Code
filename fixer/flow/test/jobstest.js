/* The Fixer's model call goes through MeridianJobs. The repair step still sees the same errors: down, late, dropped,
   one retry when Core will not take the start, and a wake that still says READY or that the line was still starting.
   node tools/check/test_stations.js fixer/flow */
"use strict";
const path = require("path");
globalThis.window = globalThis;
const store = {};
globalThis.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); } };
globalThis.MeridianDiag = {};
globalThis.MeridianWork = { available: function () { return "1"; }, start: function () { return "ok"; }, cancel: function () {} };
globalThis.MeridianData = { available: function () { return "1"; } };
globalThis.MeridianPage = { need: function () { return null; }, provide: function () { } };
globalThis.MeridianBus = { read: function (k) { return k === "prm.engine" ? { data: {
  name: "llama", url: "http://127.0.0.1:8080", ctx: 8192,
  helper: { name: "help", url: "http://127.0.0.1:8081", ctx: 8192 },
  judge: { name: "judge", url: "http://127.0.0.1:8082", ctx: 8192 }
} } : null; } };
let mode = "ok";
const calls = [];
globalThis.MeridianJobs = { run: function (kind, req, o) {
  calls.push({ kind: kind, req: req, o: o });
  if (mode === "refuse") return Promise.resolve({ ok: false, text: "", code: 0, err: "Meridian Core did not take the request.", ms: 0 });
  if (mode === "retry" && calls.filter(function (c) { return c.kind === "http"; }).length === 1) return Promise.resolve({ ok: false, text: "", code: 0, err: "Meridian Core did not take the request.", ms: 0 });
  if (kind === "wake") {
    if (mode === "starting") return Promise.resolve({ ok: false, text: "", code: 0, err: "No answer in 240 s.", ms: 240000 });
    if (mode === "nomem") return Promise.resolve({ ok: true, text: "NOFIT 800 12", code: 0, err: "", ms: 10, route: { port: 8080, why: "Port 8080 was not started: its model needs about 800 MB and 12 MB are free." } });
    return Promise.resolve({ ok: true, text: "READY\nUP\n", code: 0, err: "", ms: 10 });
  }
  if (kind === "ports") return Promise.resolve({ ok: true, text: JSON.stringify({ ok: true, ports: [8080, 8081, 8082].map(function (p) { return { port: p, state: "loaded", running: "m" }; }) }), code: 0, err: "" });
  if (mode === "think") return Promise.resolve({ ok: true, text: JSON.stringify({ choices: [{ message: { content: "", reasoning_content: "hmm" } }] }), code: 200, err: "", ms: 4 });
  if (mode === "down") return Promise.resolve({ ok: false, text: "", code: 0, err: "no-model: seat down", ms: 3 });
  if (mode === "late") return Promise.resolve({ ok: false, text: "", code: 0, err: "No answer in 30 s.", ms: 30000 });
  if (mode === "drop") return Promise.resolve({ ok: false, text: "", code: 0, err: "Failed to connect to 127.0.0.1", ms: 2 });
  if (mode === "http") return Promise.resolve({ ok: false, text: "{\"error\":\"bad\"}", code: 400, err: "HTTP 400", ms: 2 });
  return Promise.resolve({ ok: true, text: JSON.stringify({ choices: [{ message: { content: "CAUSE: ok" } }] }), code: 200, err: "", ms: 5 });
} };
/* the real way in: models.serve (engine/router) over run.job */
const K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
require(K.web("meridian-page.js")); require(K.web("meridian-slots.js")); require(K.web("meridian-router.js"));
MeridianEngines.answer("run", "job", function (q) { return MeridianJobs.run(q.kind, q.req, {}); });
require(path.join(__dirname, "..", "web", "meridian-diag-fix.js"));
const D = globalThis.MeridianDiag;
let fails = 0;
const ok = function (c, n, x) { console.log((c ? "ok   " : "FAIL ") + n + (x ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
function ask(m) { mode = m; calls.length = 0; return D.fix.ask({ system: "sys", user: "hi", grammar: "root ::= \"CAUSE\"", maxTokens: 64 }, "fixer"); }

(async function () {
  let r = await ask("ok");
  const http = calls.filter(function (c) { return c.kind === "http"; });
  const body = JSON.parse(http[0].req.body);
  ok(r.text === "CAUSE: ok" && r.model.indexOf("chat:") === 0, "a normal answer is the message text", r.text);
  ok(http.length === 1 && http[0].req.job === "fix" && http[0].req.path === "/v1/chat/completions" && !http[0].req.url, "the request names the fix job, not a port");
  ok(body.grammar === "root ::= \"CAUSE\"" && body.messages[1].content === "hi" && typeof http[0].o.timeoutMs === "number" && http[0].o.timeoutMs > 1000 && http[0].o.timeoutMs <= 300000, "grammar, the question and the deadline go through MeridianJobs", http[0].o.timeoutMs);

  r = await ask("think");
  ok(r.text === "<think>hmm</think>", "thinking with no answer stays wrapped", r.text);

  r = await ask("retry");
  ok(r.text === "CAUSE: ok" && calls.filter(function (c) { return c.kind === "http"; }).length === 2, "a refused start is tried once more", calls.length);

  let err = null;
  try { await ask("refuse"); } catch (e) { err = e; }
  ok(err && /did not take the request twice/.test(err.message), "two refusals say so", err && err.message);

  err = null;
  try { await ask("late"); } catch (e) { err = e; }
  ok(err && err.late === true && /did not answer in time/.test(err.message) && calls.filter(function (c) { return c.kind === "http"; }).length === 1, "a shared-helper timeout is still late, and is not asked again", err && err.message);

  err = null;
  try { await ask("http"); } catch (e) { err = e; }
  ok(err && /answered HTTP 400/.test(err.message), "HTTP 400 is said", err && err.message);

  err = null;
  try { await ask("down"); } catch (e) { err = e; }
  ok(err && err.down === true && /not running/.test(err.message) && calls.some(function (c) { return c.kind === "wake"; }), "no-model is still down, so the line is loaded and the ask is not mistaken for an answer", err && err.message);

  err = null;
  try { await ask("drop"); } catch (e) { err = e; }
  ok(err && err.dropped === true, "a dropped connection is still dropped", err && err.message);

  mode = "ok"; calls.length = 0;
  let line = await D.fix.line("fixer");
  ok(line.ok === true && calls.some(function (c) { return c.kind === "wake" && c.req.job === "8080"; }), "READY wakes line 1 through a wake job", JSON.stringify(line));

  mode = "starting";
  line = await D.fix.line("helper");
  ok(line.ok === false && /still starting after 240 s/.test(line.why), "a wake that runs out of time still says the line was starting", line.why);

  mode = "nomem";
  line = await D.fix.line("judge");
  ok(line.ok === false && /needs about 800 MB and 12 MB are free/.test(line.why), "too little memory: Core's own sentence is the reason", line.why);

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
