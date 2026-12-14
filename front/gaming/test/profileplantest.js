/* Smart profiles: one plan for the screen (hardware/profiles ProfilePlan), whoever applies it. Standalone Gaming writes it
   with Android's API, connected Core through its helper; the owner's settings are saved once a game. JVM: ProfilePlanTest.
   node tools/check/test_stations.js front/gaming */
"use strict";
const fs = require("fs"), path = require("path");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const own = R("front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java"), core = R("core/work/src/android/java/com/meridian/core/work/GameWatch.java");
ok(/ProfilePlan\.settings\(/.test(own) && /Settings\.System\.putInt\(store\.getContentResolver\(\), e\.getKey\(\), e\.getValue\(\)\)/.test(own), "standalone: Gaming writes the one plan with Android's own API");
ok(/ProfilePlan\.shell\(ProfilePlan\.settings\(/.test(core) && !/settings put system screen_brightness_mode "\)/.test(core), "connected: Core writes the same plan through its helper");
ok(!/0x3a98|Math\.max\(10000, prof/.test(own + core), "no second set of limits left in either watcher");
ok(/ProfilePlan\.keep\(savedFor, pkg\)/.test(own), "standalone saves the owner's settings once a game (a restart mid-game keeps them)");
ok(/MeridianPhone\.profilesWatch\("0"\); \} catch \(e\) \{\}   \/\* one watcher: Core's \*\//.test(R("front/gaming/web/index.html")), "connected, only Core's watcher runs");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
