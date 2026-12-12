/* meridian-ask.js: an app asks Core by job name and gets the model's words; Core's errors, an empty answer, a model's
   thinking and a stop are said plainly.   node tools/test_stations.js bus/ports */
"use strict";
const path = require("path");
globalThis.window = globalThis;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const started = [], answers = {};
globalThis.MERIDIAN_APP = "parallel";
globalThis.MeridianWork = { available: () => "1", start: (kind, id, spec) => { started.push({ kind, id, spec: JSON.parse(spec) }); return "ok"; }, cancel: () => "ok" };
globalThis.MeridianBus = { read: (port, id) => (port === "tlm.work.parallel" && answers[id] ? { data: answers[id] } : null) };
require(path.join(__dirname, "..", "web", "meridian-ask.js"));
const A = globalThis.MeridianAsk;
function answerNext(rec) { setTimeout(() => { answers[started[started.length - 1].id] = rec; }, 50); }
(async function () {
  answerNext({ state: "done", code: 200, text: JSON.stringify({ choices: [{ message: { content: "<think>let me see</think>\nTOOL: map" } }] }), route: { job: "agent", port: 8080 } });
  let r = await A.job("agent", { messages: [{ role: "user", content: "hi" }], max_tokens: 10 });
  const sp = started[0].spec, body = JSON.parse(sp.body);
  ok(started[0].kind === "http" && sp.job === "agent" && sp.path === "/v1/chat/completions" && !sp.url && !("port" in sp), "the job is named, never a port", sp);
  ok(body.model === "local" && body.stream === false && body.max_tokens === 10, "the body goes as given, not streamed", body);
  ok(r.ok && r.text === "TOOL: map" && r.route.port === 8080, "the model's words come back without its thinking", r);
  answerNext({ state: "error", code: 503, err: "no server of the agent job answers" });
  r = await A.job("agent", { messages: [] });
  ok(!r.ok && /no server/.test(r.why), "Core's error is said", r);
  answerNext({ state: "done", code: 200, text: "{\"choices\":[{\"message\":{\"content\":\"\"}}]}" });
  r = await A.job("judge", { messages: [] });
  ok(!r.ok && /empty answer/.test(r.why), "an empty answer is not a success", r);
  let stop = false; setTimeout(() => { stop = true; }, 600);
  r = await A.job("agent", { messages: [] }, { cancel: { now: () => stop } });
  ok(!r.ok && r.cancelled, "a stop ends the wait", r);
  r = await A.job("agent", { messages: [] }, { timeoutMs: 700 });
  ok(!r.ok && /did not answer in 1 s/.test(r.why), "no answer in time is said", r);
  globalThis.MeridianWork.available = () => "0";
  r = await A.job("agent", { messages: [] });
  ok(!r.ok && /not installed/.test(r.why), "without Core it says so, it starts nothing", r);
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
