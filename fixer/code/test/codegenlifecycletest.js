"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const assert = require("assert");
global.window = {};
require(__K.web("meridian-codegen.js"));
const C = global.window.MeridianCodegen;
(async function () {
  const first = C.write("", { lang: "python" });
  const second = await C.write("second task", { lang: "python" });
  assert.strictEqual(second.ok, false, "a concurrent task is rejected");
  assert.match(second.report.note, /already running/, "the rejection explains the active task");
  const initial = await first;
  assert.strictEqual(initial.ok, false, "the first task still completes normally");
  assert.match(initial.report.note, /Describe the program/, "the first task retains its own validation result");
  const third = await C.write("", { lang: "python" });
  assert.match(third.report.note, /Describe the program/, "the lock is released after completion");
  console.log("codegen lifecycle: 5 assertions passed");
})().catch(e => { console.error(e); process.exitCode = 1; });
