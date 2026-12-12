/* Gaming reads the phone from Core first (DUPLICATES C7): the chip and GPU from Core's profile (MeridianPlatform), memory,
   swap and the GPU clock from Core's readings (MeridianTelemetry) while they are fresh, and CPU load and network rates
   when Core published them. Its own reader only for what Core does not publish, and for everything when Core is not there.
   node front/gaming/test/corefirsttest.js */
"use strict";
const K = require("../../../tools/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const a = K.app("gaming"), J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
ok(a.run("typeof MeridianPlatform") === "object" && a.run("typeof coreLive") === "function", "Gaming loads Core's profile module and reads through it");
let rates = J("MeridianTelemetry.rates({at:1000,stat:{total:1000,idle:800},net:{rxBytes:100,txBytes:40}},{at:3000,stat:{total:2000,idle:1200},net:{rxBytes:3100,txBytes:40}})");
ok(rates.cpuPct === 60 && rates.rx === 1500 && rates.tx === 0, "two Core readings become a CPU percent and byte rates", JSON.stringify(rates));
/* Gaming's own reader, as the phone would answer it */
a.run(`window.MeridianPhone = { probe: function () { return JSON.stringify({ memTotal: 8e9, memFree: 2e9, cpuPct: 37, rx: 10, gpuHz: 600000000, soc: "own-soc", renderer: "own-gpu" }); },
  status: function () { return JSON.stringify({ model: "Phone", chip: "own-chip", gpu: "own-gpu", battery: 80 }); } };`);
a.run("window.MeridianPlatform = { caps: function () { return {}; } }; window.MeridianTelemetry = Object.assign({}, window.MeridianTelemetry, { fresh: function () { return null; }, clocks: function () { return {}; } }); probeAt = 0;");
let p = J("live()"), s = J("phone()");
ok(p.from === "gaming" && p.memTotal === 8e9 && p.gpuHz === 600 && p.soc === "own-soc" && s.chip === "own-chip", "without Core: Gaming's own reader for everything", JSON.stringify([p, s]));
a.run(`window.MeridianPlatform = { caps: function () { return { soc: "Exynos 2600", gpu: "Samsung Xclipse 960", model: "Galaxy S26" }; } };
  window.MeridianTelemetry.fresh = function () { return { at: 1, memTotal: 12000000, memAvail: 5000000, swapTotal: 4000000, swapFree: 1000000 }; };
  window.MeridianTelemetry.clocks = function () { return { gpu: { now: 845 }, cpu: [] }; }; probeAt = 0;`);
p = J("live()"); s = J("phone()");
ok(p.from === "core" && p.soc === "Exynos 2600" && p.renderer === "Samsung Xclipse 960" && s.chip === "Exynos 2600" && s.gpu === "Samsung Xclipse 960" && s.from === "core", "with Core: the chip and the GPU are Core's profile", JSON.stringify([p, s]));
ok(p.memTotal === 12000000 * 1024 && p.memFree === 5000000 * 1024 && p.swapTotal === 4000000 * 1024 && p.gpuHz === 845, "memory, swap and the GPU clock are Core's readings (kB as bytes, MHz)", JSON.stringify(p));
ok(p.cpuPct === 37 && p.rx === 10, "what Core does not publish (CPU load, network) stays Gaming's own", JSON.stringify(p));
a.run(`window.MeridianTelemetry.fresh = function () { return { at: 1, memTotal: 12000000, memAvail: 5000000, swapTotal: 4000000, swapFree: 1000000, cpuPct: 12, rx: 4000, tx: 80, load1: 1.5 }; }; probeAt = 0;`);
p = J("live()");
ok(p.cpuPct === 12 && p.rx === 4000 && p.tx === 80 && p.load1 === 1.5 && p.from === "core", "CPU load and network rates are Core's when it publishes them", JSON.stringify(p));
a.run("window.MeridianTelemetry.fresh = function () { return null; }; probeAt = 0;");
p = J("live()");
ok(p.from === "core-profile" && p.memTotal === 8e9 && p.soc === "Exynos 2600", "Core's readings stale: memory falls back to Gaming's own, the profile still names the chip", JSON.stringify(p));
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
