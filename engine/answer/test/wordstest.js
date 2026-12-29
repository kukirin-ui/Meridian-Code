/* An answer shows while the model writes it, and thinking does not.   node tools/check/test_stations.js engine/answer */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
(async () => {
  const a = K.app("chat"), J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
  a.run(`SEEN = []; X.mesh = X.mesh || {}; chatOn("words", function () { SEEN.push(live.text); });
    MeridianJobs.available = function () { return true; }; registeredChatPort = function () { return true; };
    MeridianJobs.http = function (spec, o) { if (/numbers\\.json$/.test(spec.url)) return Promise.resolve({ ok: false }); SPEC = spec; o.onStart("a1");
      ["", "<think>so", "<think>so</think>Zag", "<think>so</think>Zag", "<think>so</think>Zagreb."].forEach(function (t) { o.onProgress({ state: "running", text: t }); });
      return Promise.resolve({ ok: true, code: 200, ms: 5, text: JSON.stringify({ id: "x", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "Zagreb." } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } }) }); };`);
  a.run('R = null; Q = coreAnswerOnce({ baseUrl: "http://127.0.0.1:8080/v1", messages: [{ role: "user", content: "x" }], chat: "c" }, null, cfg, null).then(function (r) { R = r; })'); await a.run("Q");
  ok(a.run("SPEC.fold") === true && a.run("SPEC.body.stream") === false, "Core is asked for the words, and the request itself stays what an older Core knows");
  ok(J("SEEN").join("|") === "Zag|Zagreb.", "the words once each, without the thinking", J("SEEN"));
  ok(a.run("R.ok") === true && a.run("R.content") === "Zagreb.", "the whole answer is what counts", J("R"));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
