/* Gaming reads the phone from Core first (DUPLICATES C7): the chip and GPU from Core's profile (MeridianPlatform), and,
   connected, everything else from Core's reading (MeridianTelemetry, with PhoneRead's probe and status in it). Standalone
   it takes the same PhoneRead in its own process; with an older Core reading (no probe in it) Core's values still win.
   node front/gaming/test/corefirsttest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const a = K.app("gaming");
const rawAppRun = a.run;
a.run = (code) => {
  try { return rawAppRun(code); }
  catch (error) {
    console.error("CORE_FIRST_APP_EVAL_FAILED: " + String(code).slice(0, 500));
    console.error(error && error.stack ? error.stack : String(error));
    throw error;
  }
};
const J = (code) => {
  try { return JSON.parse(a.run("JSON.stringify(" + code + ")")); }
  catch (error) {
    console.error("CORE_FIRST_JSON_EVAL_FAILED: " + String(code).slice(0, 500));
    console.error(error && error.stack ? error.stack : String(error));
    throw error;
  }
};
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
/* connected, Core knows everything (2026-12-13): Core's reading carries the app-level part (PhoneRead probe and status), and
   Gaming then reads nothing itself */
a.run(`window.__own = 0; window.MeridianPhone = { probe: function () { window.__own++; return "{}"; }, status: function () { window.__own++; return "{}"; } };
  window.MeridianTelemetry.fresh = function () { return { at: 2, memTotal: 12000000, memAvail: 6000000, probe: { memTotal: 12288000000, memFree: 6144000000, zramTotal: 8e9, zramOrig: 2e9, zramComp: 6e8, ramPlus: 8589934592, cpuPct: 21, gpuHz: 845000000 },
    status: 0, about: { model: "Galaxy S26", battery: 64, currentMa: -412, chargeMah: 3100, width: 1080, height: 2340, dpi: 450, hz: 120 } }; }; probeAt = 0;`);
p = J("live()"); s = J("phone()");
ok(a.run("window.__own") === 0, "connected: Gaming reads nothing itself (no MeridianPhone.probe or status call)", a.run("window.__own"));
ok(p.zramTotal === 8e9 && p.ramPlus === 8589934592 && s.currentMa === -412 && s.chargeMah === 3100 && s.hz === 120 && s.dpi === 450, "RAM Plus, zram, battery current and the display come from Core", JSON.stringify([p, s]));
ok(p.from === "core" && p.memTotal === 12000000 * 1024, "Core's elevated readings still win where it has them", JSON.stringify(p));
const fs = require("fs"), path = require("path");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");
ok(/new PhoneRead\(c\)/.test(R("core/work/src/android/java/com/meridian/core/work/PhoneReader.java")) && /j\.put\("probe", new JSONObject\(app\.probe\(\)\)\)/.test(R("core/work/src/android/java/com/meridian/core/work/PhoneReader.java")), "Core publishes PhoneRead's probe and status on tlm.phone, with or without its helper");
ok(/j\.put\("about", new JSONObject\(app\.status\(\)\)\)/.test(R("core/work/src/android/java/com/meridian/core/work/PhoneReader.java")) && !/j\.put\("status"/.test(R("core/work/src/android/java/com/meridian/core/work/PhoneReader.java")), "its names go out as about: status is the heat level, and the port refuses anything else there");
ok(/new PhoneRead\(act\)/.test(R("front/gaming/src/android/java/com/meridian/shell/GamingPhone.java")) && !fs.existsSync(path.join(__dirname, "..", "src", "android", "java", "com", "meridian", "shell", "GamingRead.java")), "standalone Gaming uses the same reader (hardware/system PhoneRead); it has none of its own");
const gamingPage = R("front/gaming/web/index.html");
ok(/const active = !document\.hidden && \(view === "hardware" \|\| view === "battery"\)/.test(gamingPage), "Gaming requests Core telemetry only while Hardware or Battery is visible");
ok(/window\.addEventListener\("pagehide", function \(\) \{[\s\S]*?MeridianTelemetry\.want\(false\)/.test(gamingPage), "Gaming releases its Core telemetry request when the page is left");
ok(/function restoreNav\(s\) \{[\s\S]*?paintTlm\(\);/.test(gamingPage), "Gaming reconciles Core telemetry immediately on client-side navigation");
ok(!/setInterval\(paintTlm/.test(gamingPage), "Gaming does not poll just to detect screen navigation");
const gamingHelper = R("front/gaming/web/gaming-helper.js");
ok(/var active = !D\.hidden && !!D\.getElementById\("gh"\) && GH\.sub === "home"/.test(gamingHelper), "Smart gaming subscribes only while its live home panel is visible");
ok(/document\.addEventListener\("visibilitychange", function \(\) \{\s*if \(D\.hidden\) releaseTelemetry\(\);\s*else if \(D\.getElementById\("gh"\)\) bind\(\);\s*\}\)/.test(gamingHelper), "Smart Gaming releases its telemetry subscription when the WebView backgrounds and rebinds only when visible");
ok(/bench\.last = null/.test(gamingPage) && /bench\._nativeExtra = null; \/\//.test(gamingPage), "a new benchmark clears stale results and per-run native metadata");
ok(/getShaderParameter\(vs, gl\.COMPILE_STATUS\)/.test(gamingPage) && /getShaderParameter\(fs, gl\.COMPILE_STATUS\)/.test(gamingPage), "WebGL benchmark rejects vertex and fragment shader compilation failures");
ok(/getProgramParameter\(prog, gl\.LINK_STATUS\)/.test(gamingPage), "WebGL benchmark rejects program link failures");
ok(/gl\.isContextLost\(\)/.test(gamingPage) && /gl\.getError\(\) !== gl\.NO_ERROR/.test(gamingPage), "WebGL context loss and GL draw/setup errors invalidate the measurement");
ok(/const elapsed = performance\.now\(\) - startedAt/.test(gamingPage) && /frames \/ \(elapsed \/ 1000\)/.test(gamingPage), "WebGL FPS uses the measured elapsed interval, not the requested duration");
ok(/st\.status === "done" \|\| st\.status === "aborted" \|\| st\.status === "error"/.test(gamingPage), "native benchmark errors terminate polling immediately");
ok(/function releaseTelemetry\(\)[\s\S]*?G4\.tele\.unsub\(painting\)/.test(gamingHelper) && /unbind: releaseTelemetry/.test(gamingHelper), "leaving Smart gaming releases its telemetry subscription immediately");
ok(/function paint\(\)[\s\S]*?syncTelemetry\(\)/.test(gamingHelper), "Smart gaming re-evaluates telemetry ownership after its own navigation");
ok(/T\.unsub = function \(f\)[\s\S]*?if \(!T\.subs\.length\) T\.stop\(\)/.test(gamingPage), "the last Gaming telemetry subscriber stops the reader immediately");
ok(/D\.addEventListener\('visibilitychange', function \(\)[\s\S]*?if \(D\.hidden\) T\.stop\(\)[\s\S]*?else if \(T\.subs\.length && !T\.on\) T\.start\(T\.every\)/.test(gamingPage), "Gaming telemetry pauses in background and resumes only for active subscribers");
ok(/GHelper\.unbind\(\)/.test(gamingPage) && /unbind: releaseTelemetry/.test(gamingHelper), "leaving the helper route releases its subscription before the next page renders");
ok(!/setInterval\(function \(\) \{ if \(T\.on && !T\.subs\.length\) T\.stop\(\); \}, 5000\)/.test(gamingPage), "the five-second cleanup poll is removed");
const refreshBlock = (gamingPage.match(/function startRefresh\(\) \{[\s\S]*?\n\}/) || [])[0] || "";
ok(/if \(document\.hidden\) return/.test(refreshBlock), "screen refresh timers are not started while Gaming is backgrounded");
ok(/if \(view === "home"\)[\s\S]*?setInterval\(paintMeters, meters\)[\s\S]*?setInterval\(paintGraph, graph\)[\s\S]*?else if \(view === "hardware"\)[\s\S]*?setInterval\(paintHardware, meters\)[\s\S]*?else if \(view === "battery"\)[\s\S]*?setInterval\(paintBattery, meters\)/.test(refreshBlock), "only the active Dashboard, Hardware or Battery panel owns a refresh timer");
ok(/fillEmptyCards\(\);\s*startRefresh\(\);/.test(gamingPage), "navigation reassigns refresh timers immediately after rendering");

/* Frontend provenance and benchmark lifecycle regressions. */
const cpuValues = J("[cpuPercent({}), cpuPercent({cpuPct:0}), cpuPercent({cpuPct:140}), cpuPercent({cpuPct:-4})]");
ok(cpuValues[0] === null && cpuValues[1] === 0 && cpuValues[2] === 100 && cpuValues[3] === 0,
  "an unavailable CPU reading stays unavailable; a real zero remains zero", JSON.stringify(cpuValues));
a.run(`window.__benchOwn = 0;
  window.MeridianPhone.probe = function () { window.__benchOwn++; return JSON.stringify({ zones: [{ temp: 39 }], coresLive: [{ hz: 1200000 }], memTotal: 8e9 }); };
  window.MeridianTelemetry.fresh = function () { return { at: Date.now(), probe: { zones: [{ temp: 44.5 }], coresLive: [{ hz: 1800000 }] } }; };
  probeAt = 0;`);
const coreBenchSnap = J("benchProbeSnap()");
ok(a.run("window.__benchOwn") === 0 && coreBenchSnap.temp === 44.5 && coreBenchSnap.clock === 1800,
  "benchmark samples fresh Core phone telemetry before calling GamingPhone", JSON.stringify(coreBenchSnap));
a.run(`window.MeridianTelemetry.fresh = function () { return { at: Date.now(), probe: {
  zones: [{ temp: 43 }, { temp: 76 }], clocks: [], coresLive: [{ hz: 1200000 }]
} }; }; probeAt = 0;`);
const hottestBenchSnap = J("benchProbeSnap()");
ok(hottestBenchSnap.temp === 76 && hottestBenchSnap.clock === 1200,
  "benchmark heat guard uses the hottest sensor zone and falls back to core clocks when the clocks array is empty", JSON.stringify(hottestBenchSnap));
a.run(`window.MeridianBus = Object.assign({}, window.MeridianBus, { read: function (n) { return n === "prm.suite" ? { data: { heat: { on: true, batt: 45, holdMin: 5 }, safe: { batt: 40 } } } : null; } }); MeridianPhone.status = function () { return "{}"; };`);
a.run(`window.MeridianTelemetry.fresh = function () { return { at: Date.now(), probe: { zones: { malformed: true }, clocks: { malformed: true } } }; }; probeAt = 0;`);
const malformedBenchSnap = J("benchProbeSnap()");
const malformedGuard = J("benchHeatStop(benchProbeSnap())");
ok(malformedBenchSnap.temp === null && malformedBenchSnap.clock === null && malformedGuard === true,
  "malformed sensor collections stay unavailable and trip an enabled heat guard", JSON.stringify({ malformedBenchSnap, malformedGuard }));
a.run(`window.MeridianTelemetry.fresh = function () { return null; }; probeAt = 0;`);
const ownBenchSnap = J("benchProbeSnap()");
ok(a.run("window.__benchOwn") === 1 && ownBenchSnap.temp === 39 && ownBenchSnap.clock === 1200,
  "benchmark falls back to PhoneRead only when Core has no fresh reading", JSON.stringify(ownBenchSnap));
const heatStates = J("[benchHeatStop({temp:92,batt:44}), benchHeatStop({temp:44,batt:45}), benchHeatStop({batt:null}), benchHeatStop({batt:'bad'})]");
const thrownHeatState = J("(function () { const old = benchProbeSnap; benchProbeSnap = function () { throw new Error('sensor read failed'); }; const stopped = benchHeatStop(); benchProbeSnap = old; return stopped; })()");
a.run(`window.MeridianBus.read = function () { return null; };`);
ok(heatStates[0] === false && heatStates[1] === true && heatStates[2] === true && heatStates[3] === true && thrownHeatState === true,
  "a configured heat guard fails closed at the limit, on missing/malformed samples, and on sensor exceptions", JSON.stringify({ heatStates, thrownHeatState }));
ok(/const telemetry = window\.MeridianTelemetry;[\s\S]*?telemetry\.want\(true, "gaming-bench"\)/.test(gamingPage) &&
   /telemetry\.want\(false, "gaming-bench"\)/.test(gamingPage),
  "benchmark owns Core telemetry only for the duration of a run");
ok(/function stopBenchForBackground\(\)[\s\S]*?bench\.abort = true[\s\S]*?benchNativeAbort/.test(gamingPage),
  "a benchmark is aborted when Gaming is backgrounded or the page is left");
ok(/if \(bench\.abort\) \{ benchLog\(t\("bnAborted"\)\); return; \}[\s\S]*?No valid measurement was returned; no score was saved/.test(gamingPage),
  "aborted or empty benchmark runs never persist a partial/zero score");
ok(/"bnGpu":"WebGL FPS"/.test(gamingPage) && /WebGL FPS is not a native GPU compute score/.test(gamingPage),
  "the GPU benchmark identifies the WebView WebGL FPS measurement honestly");
ok(/if \(!held\) \{ pushCpu\(p\); pushGpu\(p\); \}/.test(gamingPage),
  "Hold freezes both CPU and GPU history graphs");

ok(gamingPage.includes('if (bench.running && !(view === "tools" && more === "bench" && openCmd === "")) stopBenchForBackground();'),
  "leaving the Benchmark route aborts active benchmark work");
ok(gamingPage.includes('ctx.fillText("Meridian Gaming · " + benchKindLabel(r.kind), 48, 80);'),
  "benchmark exports use the same truthful measurement label as the UI");
/* The phone reader emits {name,c}; Core's elevated reader may emit {n,t,type}. */
a.run(`window.MeridianPhone = { probe: function () { return JSON.stringify({ memTotal: 8e9, zones: [{ name: "cpu", c: 43 }, { name: "gpu", c: 76 }] }); },
  status: function () { return "{}"; } };
  window.MeridianTelemetry.fresh = function () { return null; }; probeAt = 0; probeCache = {};`);
let heatSnap = J("benchProbeSnap()");
ok(heatSnap.temp === 76, "standalone thermal zones read the existing c field and select the hottest zone", JSON.stringify(heatSnap));
a.run(`window.MeridianTelemetry.fresh = function () { return { probe: { memTotal: 8e9, zones: [{ n: "cpu", t: 81, type: 0 }, { n: "gpu", t: 43, type: 1 }] } }; }; probeAt = 0; probeCache = {};`);
heatSnap = J("benchProbeSnap()");
ok(heatSnap.temp === 81, "Core thermal zones read the t field and select the hottest zone", JSON.stringify(heatSnap));

/* Smart Gaming must not turn missing telemetry into zero or claim Android thermal status is direct throttling. */
const helperAnalytics = J("GHelper.analyze(" + JSON.stringify("H 100 com.example.game base device\n" +
  "S 100 16666667\nS 101 16666667\nS 102 16666667\nS 103 16666667\nS 104 16666667\n" +
  "S 105 16666667 16.7\nS 106 16666667 16.7\nS 107 16666667 16.7\nS 108 16666667 16.7\nS 109 16666667 16.7\n" +
  "BAT 0 0 0\n") + ")");
ok(helperAnalytics.series[0].fps === null && helperAnalytics.series[1].fps > 0 &&
   helperAnalytics.fps > 0 && helperAnalytics.low1 > 0 && helperAnalytics.jank === 0 &&
   helperAnalytics.thermalSamples === 0 && helperAnalytics.charging === null && helperAnalytics.w === null,
  "Smart Gaming keeps missing per-window frame, thermal-status and battery-power samples unavailable", JSON.stringify(helperAnalytics));
const chargingAnalytics = J("GHelper.analyze(" + JSON.stringify("H 100 com.example.game base device\nS 100 16666667 16.7\nBAT 0 0 0 Charging\nT 100\nTS 1\n") + ")");
ok(chargingAnalytics.charging === true && chargingAnalytics.thermalSamples === 1 &&
   chargingAnalytics.throttle.status === 1,
  "Smart Gaming distinguishes charging state and Android thermal status from direct CPU/GPU throttling");
ok(/recorded FPS/.test(gamingHelper) && /not a direct CPU\/GPU throttling measurement/.test(gamingHelper) &&
   /Thermal trend estimate/.test(gamingHelper),
  "Smart Gaming labels recorded frame data and thermal-status forecasts without claiming measured throttling");


/* Dashboard values must distinguish unavailable counters from a measured zero. */
ok(/if \(!n\) return;[\s\S]*hist\.push\(Math\.round\(sum \/ n\)\)/.test(gamingPage) &&
   /if \(!Number\.isFinite\(load\) \|\| load < 0\) return;[\s\S]*ghist\.push\(Math\.max\(0, Math\.min\(100, load\)\)\)/.test(gamingPage),
  "missing CPU clock and GPU load samples do not become false zero history points");
ok(/gaugeHtml\("GPU", gpuN == null \? "—" : gpuN/.test(gamingPage) &&
   /gaugeHtml\("MEM", memPctN == null \? "—" : memPctN/.test(gamingPage) &&
   /gaugeHtml\("BAT", s\.battery >= 0 \? s\.battery : "—"/.test(gamingPage),
  "Home keeps CPU, GPU, memory and battery gauge slots visible while telemetry is unavailable");
ok(/setText\("H-GPU", p\.gpuHz > 0 \? p\.gpuHz \+ " MHz" : "—"\)/.test(gamingPage) &&
   /setText\("H-LOAD", Number\.isFinite\(Number\(p\.gpuLoad\)\) && Number\(p\.gpuLoad\) >= 0 \? p\.gpuLoad \+ "%" : "—"\)/.test(gamingPage) &&
   /setText\("H-DISKFREE", p\.diskTotal > 0 \? gb\(p\.diskFree\) : "—"\)/.test(gamingPage),
  "Hardware clears stale CPU/GPU/memory/storage values to unavailable when the next sample is missing");
ok(/data-k="BatTemp"/.test(gamingPage) && /liveSpan\("BatTherm"/.test(gamingPage) &&
   /liveSpan\("BatHeatStatus"/.test(gamingPage) && /liveSpan\("BatVoltage"/.test(gamingPage) &&
   /liveSpan\("BatCurrent"/.test(gamingPage) && /liveSpan\("BatCharge"/.test(gamingPage),
  "Battery keeps live thermal, voltage, current and charge placeholders mounted");
ok(/const GP_CORE_MIGRATED = "g-profile-core-migrated"/.test(gamingPage) &&
   /MeridianBus\.read\("prm\.games"\)/.test(gamingPage) &&
   /gpPublish\(legacy\)/.test(gamingPage),
  "legacy local game profiles migrate once into Core's authoritative prm.games store");


ok(/liveSpan\("H-GPU"/.test(gamingPage) && /liveSpan\("H-LOAD"/.test(gamingPage) &&
   /liveSpan\("H-DISKFREE"/.test(gamingPage) && /data-k="BatTemp"/.test(gamingPage) &&
   /liveSpan\("BatTherm"/.test(gamingPage) && /liveSpan\("BatHeatStatus"/.test(gamingPage) &&
   /liveSpan\("BatVoltage"/.test(gamingPage) && /liveSpan\("BatCurrent"/.test(gamingPage) &&
   /liveSpan\("BatCharge"/.test(gamingPage),
  "Hardware and Battery keep live placeholders mounted for late telemetry updates");


ok(/if \(!s \|\| s\.fps == null \|\| s\.low1 == null\) return null;/.test(gamingHelper) &&
   /s\.low1 != null && s\.dur >= 60/.test(gamingHelper) &&
   /frame data unavailable/.test(gamingHelper),
  "empty frame sessions are excluded from target selection, efficiency curves and game summaries");

/* Telemetry provenance: unknown or malformed samples must remain unavailable, never be interpreted as measured zero. */
ok(/ts: null/.test(gamingPage) && /if \(Number\.isInteger\(ts\) && ts >= 0 && ts <= 6\) r\.ts = ts/.test(gamingPage),
  "missing or malformed Android thermal status remains unavailable");
ok(/rawTemp !== '' && Number\.isFinite\(tv\)/.test(gamingPage) &&
   /cpuTemp = cpuT\.length \? Math\.max\.apply\(null, cpuT\) : null/.test(gamingPage),
  "malformed and missing CPU/GPU/skin thermal sensors are not fabricated as 0 °C");
ok(/function thermalStatus\(s\)[\s\S]*?raw !== null && raw !== undefined && raw !== ""/.test(gamingPage) &&
   /Android status/.test(gamingPage) && !/r\.ts >= 3 \? ' \(throttling\)'/.test(gamingPage),
  "Android thermal severity is reported by its actual status name, not claimed as measured throttling");
ok(/g\.length\) \{ var g0 = Number\(g\[0\]\)/.test(gamingPage) &&
   /r\.bat\.ua != null/.test(gamingPage),
  "malformed GPU and valid zero battery-current samples retain correct availability semantics");
ok(/window\.MeridianWork && window\.MeridianData && window\.MeridianBus/.test(gamingPage),
  "Core profile ownership requires the complete typed data-bus path");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
