/* meridian-jobs.js: a model job by name through Core, its answer, the answer ceiling and an answer's words.
   node tools/test_stations.js phone/termux-jobs */
"use strict";
const path = require("path");
globalThis.window = globalThis;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const started = [], recs = {};
globalThis.MeridianWork = { available: () => "1", app: () => "parallel", start: (k, id, req) => { started.push({ k, id, req: JSON.parse(req) }); return "ok"; }, cancel: () => "ok" };
globalThis.MeridianBus = { read: (port, id) => (recs[id] ? { data: recs[id] } : null), subscribe: () => () => {} };
require(path.join(__dirname, "..", "web", "meridian-jobs.js"));
const J = globalThis.MeridianJobs;
ok(J.ANSWER === 65536 && J.cap(0) === 65536 && J.cap(500) === 500 && J.cap(100000) === 65536 && J.cap("x") === 65536, "the answer ceiling is 65536; a smaller ask stays smaller");
ok(J.words(JSON.stringify({ choices: [{ message: { content: "<think>hm</think>\nTOOL: map" } }] })) === "TOOL: map" && J.words("plain") === "plain" && J.words("a</think> b") === "b", "an answer's words, without the thinking");
(async function () {
  const p = J.model("agent", "/v1/chat/completions", { messages: [], max_tokens: J.cap() }, { prefix: "cd" });
  setTimeout(() => { recs[started[0].id] = { state: "done", code: 200, text: "{\"choices\":[{\"message\":{\"content\":\"hi\"}}]}", route: { job: "agent", port: 8080 } }; }, 30);
  const r = await p;
  ok(started[0].k === "http" && started[0].req.job === "agent" && !started[0].req.url && JSON.parse(started[0].req.body).max_tokens === 65536, "a model job names the job, never a port, with the ceiling as its answer size", started[0]);
  ok(r.ok && J.words(r.text) === "hi" && r.route.port === 8080, "the answer and Core's route come back", r);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
