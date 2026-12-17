/* The engine.* API is a Core composition contract, not a second implementation of each engine rule. */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "../../..");
let fails = 0;
const ok = (c, n, detail) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && detail ? " | " + detail : "")); if (!c) fails++; };
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const core = read("front/core/src/android/java/com/meridian/core/CoreApp.java");
const station = JSON.parse(read("front/core/station.json"));
const api = read("engine/router/src/android/java/com/meridian/core/engine/EngineApi.java");
const ask = read("engine/router/src/main/java/meridian/engine/router/Ask.java");
const provider = read("bus/ports/src/android/java/com/meridian/core/data/FamilyDataProvider.java");
const methods = ["speed", "fit", "memory", "tokens", "learn", "pulse", "pack"];
ok(/step\("EngineApi\.dispatcher", \(\) -> \{/.test(core) && /FamilyDataProvider\.extend\("engine\.", \(ctx, method, x, caller\) -> EngineApi\.handle\(method, x\)\)/.test(core) && /EngineApi\.warm\(\)/.test(core), "CoreApp owns engine.* registration and warm-up during composition");
ok(!/^import\\s+com\\.meridian\\.core\\.data\\.FamilyDataProvider/m.test(api) && /public static Bundle handle\\(/.test(api) && /Ask\\.answer\\(method/.test(api), "EngineApi is a provider-independent handler delegated to Ask");
ok(methods.every(m => ask.includes('"engine.' + m + '"')), "Ask implements all seven engine.* operations");
ok(station.after.includes("engine/router") && station.after.includes("engine/fit") && station.after.includes("engine/speed-predictor") && station.after.includes("library/learn-gate") && station.after.includes("care/pulse"), "Core declares Router and each direct owner dependency");
ok(!JSON.parse(read("engine/router/station.json")).after.includes("bus/ports"), "Router no longer declares Core provider infrastructure as its dependency");
ok(/WARMING\.compareAndSet\(false, true\)/.test(api) && /WARMED\.get\(\)/.test(api) && /worker\.setDaemon\(true\)/.test(api), "Router warm-up is single-flight, daemonized and retryable after failure");
ok(/synchronized \(FamilyDataProvider\.class\)/.test(provider) && /method\.startsWith\(e\.getKey\(\)\)/.test(provider), "FamilyDataProvider synchronizes extension lookup and dispatches by registered prefix");
const consumers = [
  ["engine/speed-predictor/web/speed-predict.js", /engine\.speed/],
  ["engine/fit/web/chat-engine-fit.js", /engine\.(?:fit|memory|tokens)/],
  ["library/pack/web/meridian-knowledge.js", /engine\.pack/]
];
ok(consumers.every(([p, re]) => re.test(read(p))), "speed, fit and Knowledge consumers call the registered engine.* API");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
