/* Gaming's picture of memory, heat and clocks: only what the phone gave, a held clock is said, a missing reading is said.
   And its work is on the work steps: an operation Core refuses is a failed step with the reason.
   node tools/check/test_stations.js front/gaming */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const a = K.app("gaming"), pic = () => JSON.parse(a.run("JSON.stringify(phonePicture())")), by = (p, l) => p.entities.find((e) => e.label.indexOf(l) === 0);
a.run("live = function () { return {}; }; phone = function () { return {}; }; coreReading = function () { return null; }; livePolicies = function () { return []; };");
let p = pic();
ok(!by(p, "Memory") && /no memory reading/.test(p.limits.join()) && /one by one need Meridian Core/.test(p.limits.join()) && by(p, "Heat").state === "" && a.run("MeridianDiagram.check(phonePicture()).ok"), "with no reading nothing is drawn for it, and it is said", p.limits);
a.run("var G = 1073741824; live = function () { return { from: 'core', memTotal: 10 * G, memFree: 1 * G, memCached: 3 * G, gpuHz: 702, cpuPct: 63 }; }; phone = function () { return { temp: 46, tempKnown: true }; }; coreReading = function () { return { zones: [{ n: 'skin', t: 41 }, { n: 'BIG', t: 83.2 }, { n: 'x', t: null, bad: 1 }] }; }; livePolicies = function () { return [{ name: 'CPU7', now: 1800, limit: 2400, hw: 3800 }]; };");
p = pic();
ok(by(p, "Memory").meter === 0.9 && /90% held · 1\.0 GB of 10\.0 GB/.test(by(p, "Memory").sub[0].s) && !by(p, "Moved out"), "memory is what is really held; no virtual memory is drawn when the phone gives none", by(p, "Memory"));
ok(by(p, "Heat").state === "failed" && p.entities[p.entities.findIndex((e) => e.label.indexOf("Heat") === 0) + 1].label === "BIG", "the hottest sensor comes first", p.entities.map((e) => e.label));
ok(/1800 MHz now of 3800 MHz · held at 2400 MHz/.test(by(p, "CPU7").sub[0].s) && by(p, "CPU7").state === "waiting" && /63% busy/.test(by(p, "Clocks").sub[0].s), "a cluster that is held down says so", by(p, "CPU7"));
a.run("MeridianExec.op = function (op, args, cb) { cb(op === 'sysfs.restoreAll' ? { code: 1, out: 'permission denied', via: 'core' } : { code: 0, out: 'ok', via: 'core' }); }; opWork('Reset everything', [['tune.resetAll', []], ['sysfs.restoreAll', []]], function () {});");
const r = JSON.parse(a.run("JSON.stringify(MeridianSteps.runs()[0])"));
ok(r.engine === "Tuning" && r.ok === false && r.steps.map((s) => s.title + ":" + s.ok).join() === "tune.resetAll:true,sysfs.restoreAll:false" && r.steps[1].engine === "phone" && r.summary, "a setting is a run: each operation a step, a refused one failed with its reason", r);
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
