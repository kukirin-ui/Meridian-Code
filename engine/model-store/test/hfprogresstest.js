/* Chat's Hugging Face download on the work steps (engine/model-store, in Chat's whole page): it shows on the pill and the
   thin top bar with how much of how much has come, Chat looks by itself every 4 s, and the run ends on DONE or FAIL
   (owner, 2026-12-21: nothing showed a download).   node tools/check/test_stations.js engine/model-store */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
(async function () {
  const a = K.app("chat");
  a.run(`window.__sent = []; window.__answer = ""; window.termuxRun = function (sc) { __sent.push(sc); return Promise.resolve({ ok: true, out: __answer }); };
         X.mesh.hfdl = { name: "Qwen3-4B Q8_0", file: "Qwen3-4B-Q8_0.gguf", parts: ["Qwen3-4B-Q8_0.gguf"], bytes: 4294967296, msg: "" }; hfWatch();`);
  ok(a.run("MeridianSteps.runs().some(function (r) { return !r.end && r.engine === 'Models'; })"), "a running download is a run on the work steps");
  a.run(`__answer = "  12  4096M   12  500M\\nSIZE 1073741824"; hfCheck();`);
  await new Promise((r) => setTimeout(r, 30));
  const words = a.run("JSON.stringify(MeridianSteps.runs()[0].steps[0])");
  ok(/"live":"1\.0 \/ 4\.0 GB · 25 %"/.test(words) && /"frac":0\.25/.test(words), "it says how much of how much, and how far (25 %)", words);
  ok(/stat -c %s/.test(a.run("__sent[__sent.length - 1]")) && /Qwen3-4B-Q8_0\.gguf\.part/.test(a.run("__sent[__sent.length - 1]")), "it measures the file and its .part in Termux");
  a.run(`__answer = "DONE\\nSIZE 4294967296"; hfCheck();`);
  await new Promise((r) => setTimeout(r, 30));
  ok(a.run("X.mesh.hfdl === null && MeridianSteps.runs()[0].end && MeridianSteps.runs()[0].ok === true"), "DONE ends the run as done and forgets the download");
  a.run(`X.mesh.hfdl = { name: "B", file: "b.gguf", parts: ["b.gguf"], bytes: 100, msg: "" }; hfWatch(); __answer = "FAIL 'b.gguf'\\nSIZE 10"; hfCheck();`);
  await new Promise((r) => setTimeout(r, 30));
  ok(a.run("MeridianSteps.runs().filter(function (r) { return r.title === 'Download B'; })[0].ok === false"), "FAIL ends the run as failed, with Termux's words");
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
