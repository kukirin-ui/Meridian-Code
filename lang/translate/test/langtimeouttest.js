/* MeridianLang's async translation stops waiting after ASYNC_MS (Core that never answers), and a late answer is dropped.
   node tools/check/test_stations.js lang/translate */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const SRC = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-lang.js"), "utf8");
const timers = [];
const sent = [];
const ctx = {
  JSON, Promise, Date,
  setTimeout(f, ms) { timers.push({ f, ms, on: true }); return timers.length; },
  clearTimeout(id) { if (timers[id - 1]) timers[id - 1].on = false; },
  MeridianEngines: { answer() {} },
  MeridianData: { lang: () => JSON.stringify({ ok: true, on: true, pack: "ready" }), langAsync(op, json, id) { sent.push(id); } }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(SRC, ctx);
(async function () {
  let out = "pending";
  ctx.MeridianLang.translate("Dobar dan", "en", "hr").then((r) => { out = r; });
  await new Promise((r) => setImmediate(r));
  ok(sent.length === 1 && timers.length === 1 && timers[0].ms === 150000, "one piece is sent and a 150 s limit starts", JSON.stringify(timers.map((t) => t.ms)));
  timers[0].f();
  await new Promise((r) => setImmediate(r));
  ok(out !== "pending" && out.ok === false && out.text === "Dobar dan", "past the limit the original text comes back with ok:false", JSON.stringify(out));
  ctx.__meridianLang(sent[0], JSON.stringify({ ok: true, text: "Good day", engine: "x" }));
  ok(out.text === "Dobar dan", "a late answer is dropped");
  let out2 = "pending";
  ctx.MeridianLang.translate("Hvala", "en", "hr").then((r) => { out2 = r; });
  await new Promise((r) => setImmediate(r));
  ctx.__meridianLang(sent[1], JSON.stringify({ ok: true, text: "Thanks", engine: "x" }));
  await new Promise((r) => setImmediate(r));
  ok(out2.ok === true && out2.text === "Thanks" && timers[1].on === false, "an answer in time is used and its timer cleared", JSON.stringify(out2));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
