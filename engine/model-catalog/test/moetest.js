/* The MoE master (moe.js) in Chat's real page: what a GGUF's header says about its experts, the tier a phone gets from
   Core's reading, and the fit by the part that must stay in real RAM (engine/fit's estimate; RAM Plus never counts).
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
const big = J("MeridianMoE.fromCore({ memTotal: 12 * 1048576, memAvail: 7 * 1048576, swapTotal: 8 * 1048576, swapFree: 8 * 1048576, disk: { dataFree: 200e9 } })");
ok(big && big.ramMB === 12288 && big.plusMB === 8192, "Core's reading becomes real RAM and RAM Plus, apart", JSON.stringify(big));
a.run("var BIG = " + JSON.stringify(big) + ";");
ok(J("MeridianMoE.tier(BIG)") === 50 && J("MeridianMoE.tier({ ramMB: 8000, diskGB: 200 })") === 20 && J("MeridianMoE.tier({ ramMB: 12288, diskGB: 40 })") === 20, "50 GB needs 11 GB RAM and 60 GB free storage; else 20 GB");
/* engine/fit's estimate decides the resident part */
a.run("fitEstimate = function () { return { stream: 3000 * 1048576, need: 18000 * 1048576 }; };");
let f = J("MeridianMoE.fit(MOE_M, BIG)");
ok(f.ok && f.needMB === 3000 && f.tier === 50, "fits: the resident part (3000 MB) is within the 6 GB real-RAM budget", JSON.stringify(f));
a.run("fitEstimate = function () { return { stream: 7000 * 1048576 }; };");
f = J("MeridianMoE.fit(MOE_M, BIG)");
ok(!f.ok && /RAM Plus does not count/.test(f.why), "over the budget: refused, and RAM Plus does not count", f.why);
a.run("fitEstimate = function () { return null; };");
f = J("MeridianMoE.fit(MOE_M, BIG)");
ok(!f.ok && /no memory estimate/.test(f.why), "no estimate from Core: the fit says it is not known (no second formula)", f.why);
a.run("fitEstimate = function () { return { stream: 3000 * 1048576 }; };");
f = J("MeridianMoE.fit(Object.assign({}, MOE_M, { bytes: 30e9 }), { ramMB: 8000, availMB: 4000, diskGB: 100 })");
ok(!f.ok && /over the 20 GB MoE tier/.test(f.why), "a 30 GB file on a 20 GB tier phone does not fit", f.why);
f = J("MeridianMoE.fit(MOE_M, { ramMB: 12288, availMB: 1000, diskGB: 200 })");
ok(f.ok && f.tight, "fits the budget but little is free now: tight", JSON.stringify(f));
ok(J("MeridianMoE.BUDGET") === 6144, "the real-RAM budget is 6 GB");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
