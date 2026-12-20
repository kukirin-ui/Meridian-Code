/* Auto-tweak lowers the KV cache to q8_0 only when the Fit says the model is tight in free RAM at f16 (the same check
   fitCtx uses), never with flash attention off, and never over the owner's own choice. Runs the real autotune.js. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, detail) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && detail ? " | " + detail : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "web", "autotune.js"), "utf8");
const el = () => ({ appendChild() {}, style: {} });
/* need in KiB-free terms: f16 KV costs 2 GB more than q8_0 at 8192 */
const need = (ctx, ctk) => ({ need: (3 + (ctk === "f16" ? 2 : 1) * ctx / 8192) * 1073741824 });
const sb = { X: {}, saveX() {}, termuxRun() {}, maskCores: () => "", MeridianPage: { provide() {}, need: () => null },
  document: { getElementById: () => null, createElement: el, head: el(), querySelectorAll: () => [] },
  meshTuneFor: (m) => ({ ctx: Number(m.tune.ctx) || 8192, ctk: m.tune.ctk || "f16", fa: m.tune.fa || "auto" }),
  fitEstimate: (m, ctx, ctk) => need(ctx, ctk), setTimeout };
sb.window = sb; vm.createContext(sb); vm.runInContext(src, sb);
const AT = sb.MeridianAutoTune;
const win = (fa) => ({ s: { backend: "gpu", threads: 4, cpumask: "", ub: "256", fa: fa }, r: { pp: 100, tg: 10 } });
const run = (tune, fa, availGB) => { const m = { id: "m", name: "m", file: "m.gguf", tune: Object.assign({ ctx: "8192" }, tune) }; AT.use(m, win(fa), null, { memAvail: availGB * 1048576 }, null); return m.tune; };
/* 8192 at f16 needs 5 GB; at q8_0 4 GB. 0.85 x free is the fitCtx budget */
let t = run({}, "auto", 12);
ok(!t.ctk || t.ctk === "f16", "plenty of free RAM: the KV cache stays f16", JSON.stringify(t));
t = run({}, "auto", 5.2);
ok(t.ctk === "q8_0", "tight at f16 (5 GB need, 4.4 GB budget) with flash attention auto: q8_0", JSON.stringify(t));
t = run({}, "on", 5.2);
ok(t.ctk === "q8_0", "tight with flash attention on: q8_0", JSON.stringify(t));
t = run({}, "off", 5.2);
ok(!t.ctk || t.ctk === "f16", "tight but flash attention off (Xclipse): f16, since a quantized V cache needs flash attention", JSON.stringify(t));
t = run({ ctk: "f16" }, "auto", 5.2);
ok(t.ctk === "f16", "the owner's f16 is kept even when tight", JSON.stringify(t));
t = run({ ctk: "q4_0" }, "auto", 12);
ok(t.ctk === "q4_0", "the owner's q4_0 is kept with plenty of RAM", JSON.stringify(t));
t = run({}, "auto", 0);
ok(!t.ctk || t.ctk === "f16", "free RAM not read: nothing is lowered", JSON.stringify(t));
ok(typeof AT.kvFor === "function" && AT.kvFor({ tune: { ctx: "8192" } }, { memAvail: 5.2 * 1048576 }, { ctx: 8192, fa: "auto" }) === "q8_0", "kvFor is offered with fitCtx");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
