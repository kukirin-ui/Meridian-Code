/* One assistant, two windows: work written in Chat goes to Aurora, a question stays Chat's, and what she says stays in the
   conversation.   node agent/turn/test/handovertest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const a = K.app("chat"), hers = (t) => a.run("MeridianAurora.hers(" + JSON.stringify(t) + ")");
  for (const t of ["otvori Gaming", "Open the Fixer", "gdje je Self-Test?", "odvedi me u postavke", "take me to Core", "Aurora, what can you do", "what is my battery level", "run a quick self-test"]) ok(!!hers(t), "hers: " + t, hers(t));
  for (const t of ["what is a mutex?", "open source licences, which one is best", "napiši mi poruku za šefa", "why is the sky blue", "Where is Croatia?", "fix this:\n```python\nprint(1\n```", "gdje je Zagreb"]) ok(!hers(t), "Chat's: " + t, hers(t));
  a.run("window.__took = []; MeridianAurora.take = function (t, tell) { __took.push(t); tell('Opening Gaming.'); tell('Done.'); return true; }; window.__asked = 0; var __e = MeridianEngines.ask; MeridianEngines.ask = function (e, n) { if (e === 'models') __asked++; return __e.apply(this, arguments); };");
  a.run("draft = 'otvori Gaming'; sendMessage()"); await sleep(120);
  const m = JSON.parse(a.run("JSON.stringify(curChat().messages.slice(-2))"));
  ok(a.run("__took.join()") === "otvori Gaming" && m[0].role === "user" && m[1].role === "assistant" && m[1].content === "Opening Gaming.\n\nDone." && /Aurora/.test(m[1].seat), "Chat hands it over once, and her words are the answer in the conversation", m);
  ok(a.run("__asked") === 0 && a.run("busy") === false, "no model was asked, and Chat is free for the next message");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
