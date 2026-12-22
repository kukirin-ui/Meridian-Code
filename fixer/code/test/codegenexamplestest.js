"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
/* 3.0.00 Code on request learns from what passed before: the write request it sends the model carries Core's worked
   examples (knowledge.find, VERIFIED episodes, this language's slot first), and the report says which. node tests/codegenexamplestest.js */
const assert = require("assert");
global.window = {};
const sent = [], asked = [];
window.FamilyCloud = {
  seat: function () { return { ok: true, name: "TestCloud", model: "test-model" }; },
  chat: function (messages) { sent.push(messages); return Promise.resolve({ ok: false, err: "stop here" }); }
};
/* Core present (Code on request reaches every model through Core) */
window.MeridianWork = { available: function () { return "1"; }, start: function () { return "ok"; }, cancel: function () { return "ok"; } };
window.MeridianBus = { read: function () { return null; }, subscribe: function () { } };
global.MeridianWork = window.MeridianWork; global.MeridianBus = window.MeridianBus;   /* the page's globals, as in a WebView */
window.MeridianAdapters = { codeSlot: function (x) { return /py/.test(String(x)) ? "code-py" : ""; } };
let there = true;
MeridianEngines.answer("knowledge", "find", function (i) { if (!there) throw new Error("no Core"); if (i.examples) asked.push({ q: i.q, o: i }); return i.examples ? { text: "Worked examples from Core: EXAMPLE-MARK", used: ["e-9"], cards: [] } : { text: "", used: [], cards: [] }; });
require(__K.web("meridian-codegen.js"));
const C = global.window.MeridianCodegen;
(async function () {
  const r = await C.write("write a python program that prints the sum of 1, 2 and 3", { lang: "python", via: "online", maxLines: 20 });
  assert.strictEqual(asked.length, 1, "Core is asked once for examples");
  assert.strictEqual(asked[0].o.slot, "code-py", "this language's slot first");
  assert.strictEqual(asked[0].o.examples, 2, "two examples for an online model");
  const user = (sent[0] || []).filter(m => m.role === "user").map(m => m.content).join("\n");
  assert.match(user, /EXAMPLE-MARK/, "the write request carries the worked examples");
  assert.deepStrictEqual(r.report.examples, ["e-9"], "the report names the examples used");
  /* no Core client (standalone Parallel): the write still goes out, without examples */
  there = false; sent.length = 0;
  const r2 = await C.write("write a python program that prints hello", { lang: "python", via: "online", maxLines: 20 });
  assert.ok(sent.length === 1 && !/EXAMPLE-MARK/.test(JSON.stringify(sent[0])) && !r2.report.examples, "without Core: no examples, the request still goes");
  console.log("codegen examples: 6 assertions passed");
})().catch(e => { console.error(e); process.exitCode = 1; });
