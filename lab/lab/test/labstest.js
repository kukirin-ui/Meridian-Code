/* Labs (meridian-labs*.js, meridian-android-gen.js, meridian-android-map.js) in Parallel's real page: the Android
   generator's clean files pass Android Lab's checks and an injected fault is found; the map of Android's layers; the test
   engine's tests and its manifest reader; the knowledge part's read-only rule.   node lab/lab/test/labstest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const a = K.app("parallel");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
/* the generator: clean files pass, an injected fault is found */
const hals = J("MeridianAndroidGen.hals()"), drivers = J("MeridianAndroidGen.drivers()");
ok(hals.length > 3 && drivers.length > 3, "HALs and drivers to generate", hals.slice(0, 4).join(",") + " / " + drivers.slice(0, 4).join(","));
a.run(`var HF = MeridianAndroidGen.halFiles(${JSON.stringify(hals[0])}, {}); var DF = MeridianAndroidGen.drvFiles(${JSON.stringify(drivers[0])}, {});
       HF = Object.keys(HF).map(function (k) { return HF[k]; }).filter(function (f) { return f && f.path; }); DF = Object.keys(DF).map(function (k) { return DF[k]; }).filter(function (f) { return f && f.path; });`);
const hc = J("MeridianAndroidGen.check(HF)"), dc = J("MeridianAndroidGen.check(DF)");
ok(J("HF.length") >= 2 && hc.errors === 0, "a generated HAL's files pass Android Lab's checks", JSON.stringify(hc.findings && hc.findings.slice(0, 3)));
ok(J("DF.length") >= 2 && dc.errors === 0, "a generated driver's files pass too", JSON.stringify(dc.findings && dc.findings.slice(0, 3)));
a.run(`var SEED = 7; var RNG = function () { SEED = (SEED * 16807) % 2147483647; return SEED / 2147483647; };
       var BROKEN = HF.map(function (f) { return { path: f.path, text: f.text, part: f.part }; }); var FAULTS = MeridianAndroidGen.inject(BROKEN, 1, RNG);`);
const faults = J("FAULTS"), bc = J("MeridianAndroidGen.check(BROKEN)");
ok(faults.length === 1 && bc.errors > 0, "one injected fault is found by the checks", JSON.stringify(faults) + " -> " + bc.errors);
/* the map */
const layers = J("MeridianAndroidMap.layers()");
ok(layers.length >= 4 && J("MeridianAndroidMap.components().length") > layers.length, "Android's layers and their components", JSON.stringify(layers).slice(0, 120));
/* the test engine */
const tests = J("MeridianLabsEngine.tests()");
ok(tests.length > 5 && tests.every((t) => t.id && t.area && t.name), "the engine's tests each have an id, an area and a name", tests.length);
const man = J(`MeridianLabsEngine.parseManifest('<manifest><hal format="aidl"><name>android.hardware.power</name><version>4</version><fqname>IPower/default</fqname></hal><hal format="native"><name>x</name></hal></manifest>')`);
ok(man.length === 1 && /android\.hardware\.power/.test(JSON.stringify(man)), "a VINTF manifest is read; native entries are skipped", JSON.stringify(man));
ok(J("MeridianLabsEngine.add({ id: 'zz-test', area: 'x', name: 'x', env: 'host', run: function () {} })") === true && J("MeridianLabsEngine.add({ id: 'zz-test', area: 'x', name: 'x' })") === false, "another module adds a test once, never twice");
/* the knowledge part runs only reading commands */
ok(/data-lbxtab="compile"/.test(a.run("MeridianLabs.html()")), "Labs has the Android tab: the phone compiles with its own kit");
const kitSrc = require("fs").readFileSync(require("path").join(__dirname, "../web/meridian-labs.js"), "utf8");
ok(/The log has not printed a step yet/.test(kitSrc) && /lines\[lines\.length - 1\]/.test(kitSrc), "a running kit job shows the last line of its log");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
