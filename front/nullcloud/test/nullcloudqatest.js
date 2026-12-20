/* NullCloud's Self-Test check (front/nullcloud nullcloud-qa.js, CLAUDE2-TASKS-8): its own model path with a stand-in answer;
   a web request during the check fails it.   node tools/check/test_stations.js front/nullcloud */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
(async () => {
  const a = K.app("nullcloud");
  const run = (arg) => a.run("MeridianQA.run('nullcloud.read', " + JSON.stringify(arg) + ").then(r => JSON.stringify(r))").then(JSON.parse);
  const TEXT = "The lighthouse on Palagruza island was built in 1875.";
  a.run(`window.fetch = function () { return Promise.resolve({ ok: true }); };
    window.llmStream = function (m) { window.__msg = m[1].content; if (window.__web) fetch(window.__web); return Promise.resolve(window.__ans); };
    window.__ans = { ok: true, text: "The text is about the remote lighthouse on Palagruza, built in 1875." };`);
  let r = await run(TEXT);
  ok(r.ok && /^summarised without the internet in/.test(r.said), "nullcloud.read: the pasted text is summarised offline", JSON.stringify(r));
  ok(a.run(`__msg.indexOf("Palagruza island was built in 1875") > 0`), "the fixed text goes in as the source");
  a.run(`window.__web = "https://example.com/x"`);
  r = await run(TEXT);
  ok(!r.ok && /made a web request: https:\/\/example.com\/x/.test(r.said), "a web request during the check fails it", JSON.stringify(r));
  a.run(`window.__web = "http://127.0.0.1:8080/health"`);
  r = await run(TEXT);
  ok(r.ok, "a request to this phone's own model is not the internet", JSON.stringify(r));
  a.run(`window.__web = ""; window.__ans = { ok: false, error: "the engine is off" }`);
  r = await run(TEXT);
  ok(r.blocked && /start the model in Core/.test(r.said), "no model is BLOCKED with its action", JSON.stringify(r));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
