/* The MoE master (moe.js) in Chat's real page: what a GGUF's header says about its experts, and
   the one Fit's word (engine/fit, asked through Core) with the memory free now; no limit of this page's own.
   node engine/model-catalog/test/moetest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const a = K.app("chat");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
/* a 30B-A3B-like model: 128 experts, 8 used per token, 48 layers */
a.run(`var MOE_M = { id: "q30", name: "Qwen3-30B-A3B", bytes: 17.3e9, meta: { experts: 128, expertsUsed: 8, layers: 48, nEmb: 2048, expFfn: 768 } };
       var DENSE_M = { id: "d", name: "dense", bytes: 2e9, meta: { experts: 0 } };`);
const i = J("MeridianMoE.info(MOE_M)");
ok(i && i.experts === 128 && i.used === 8 && i.activeB < i.totalB && i.expertGB > i.restGB, "the header gives experts, used per token, active below total, experts most of the file", JSON.stringify(i));
ok(J("MeridianMoE.info(DENSE_M)") === null, "a dense model is not MoE");
const big = J("MeridianMoE.fromCore({ memTotal: 12 * 1048576, memAvail: 7 * 1048576, swapTotal: 8 * 1048576, swapFree: 8 * 1048576, disk: { dataFree: 20e9 } })");
ok(big && big.ramMB === 12288 && big.plusMB === 8192, "Core's reading becomes real RAM and RAM Plus, apart", JSON.stringify(big));
a.run("var BIG = " + JSON.stringify(big) + ", ASKED = null;");
/* the one Fit decides, with the memory free now; the file's size and the free storage do not (the file is on the phone already) */
a.run("fitEstimate = function (m, ctx, ctk, free) { ASKED = free; return { status: 'FIT', realMb: 900 }; };");
let f = J("MeridianMoE.fit(Object.assign({}, MOE_M, { bytes: 22e9 }), BIG)");
ok(f.ok && f.needMB === 900 && J("ASKED") === 7168 * 1048576, "a 22 GB file on a phone with 20 GB of free storage fits when the one Fit says so", JSON.stringify(f));
a.run("fitEstimate = function () { return { status: 'TIGHT', realMb: 3000 }; };");
f = J("MeridianMoE.fit(MOE_M, BIG)");
ok(f.ok && f.tight, "tight is said, and still fits", JSON.stringify(f));
a.run("fitEstimate = function () { return { status: 'NO_FIT', realMb: 9000 }; };");
f = J("MeridianMoE.fit(MOE_M, BIG)");
ok(!f.ok && /9000 MB of its own and 7168 MB is free/.test(f.why), "no fit: refused, with both numbers", f.why);
a.run("fitEstimate = function () { return { status: '', need: Infinity }; };");
f = J("MeridianMoE.fit(MOE_M, BIG)");
ok(!f.ok && /no memory estimate/.test(f.why), "no estimate from Core: the fit says it is not known (no second formula)", f.why);
/* a running Master is not judged again by the memory that is left beside it */
a.run("fitEstimate = function () { return { status: 'NO_FIT', realMb: 9000 }; };");
ok(J("(function () { var p = pipeState(), was = p.up; p.up = { chat: 'q30' }; var r = MeridianMoE.active(MOE_M).on; p.up = {}; var o = MeridianMoE.active(MOE_M).on; p.up = was; return [r, o]; })()").join() === "true,false", "a Master that runs stays on; one that does not is judged by the Fit");
/* the old switch "Hold the experts in memory" is taken back from every MoE model, once */
const h = J("(function () { var m = Object.assign({}, MOE_M, { tune: { mmap: 'off', ctx: 4096 } }), d = Object.assign({}, DENSE_M, { tune: { mmap: 'off' } }), was = meshModels; meshModels = function () { return [m, d]; }; X.moe = { inMem: true }; MeridianMoE.heal(); meshModels = was; return [m.tune.mmap, m.tune.ctx, d.tune.mmap, 'inMem' in X.moe]; })()");
ok(h.join() === ",4096,off,false", "the switch that turned our engine's own memory off is taken back; everything else stays", JSON.stringify(h));
ok(!/tier|Hold the experts|Storage/.test(J("MeridianMoE.card()")), "the card has no tier, no storage and no such switch");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
