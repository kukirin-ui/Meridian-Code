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
/* Google's SDK licence: the page shows it and starts the install only after the box is ticked; the script never installs without a yes */
ok(/id="lbxagree"/.test(kitSrc) && /developer\.android\.com\/studio\/terms/.test(kitSrc), "the Android tab shows Google's licence link with a box to tick");
ok(/!on\("repo"\) \|\| KIT\.busy \|\| !\(on\("lic"\) \|\| KIT\.agree\)/.test(kitSrc), "Install the kit stays disabled until the licence is ticked (or was accepted before)");
ok(/MF_SDK_LICENCE=' \+ \(KIT\.agree \? "accepted" : "no"\)/.test(kitSrc), "the page passes the answer to phone-kit.sh, and never 'accepted' without the box");
{
  const cp = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
  const sh = fs.readFileSync(path.join(__dirname, "../../../tools/build/phone-kit.sh"), "utf8");
  const a0 = sh.indexOf('if [ ! -f "$KIT/.sdk-licence-accepted" ]; then'), b0 = sh.indexOf('echo "[3/3]');
  ok(a0 > 0 && b0 > a0, "phone-kit.sh has the licence block before the download");
  const block = 'fail() { echo "ERROR: $*" >&2; exit 1; }\n' + sh.slice(a0, b0) + 'echo PASSED\n';
  const run = (env, input) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "kit-")), f = path.join(d, "b.sh"); fs.writeFileSync(f, block);
    const r = cp.spawnSync("sh", [f], { env: Object.assign({ PATH: process.env.PATH, KIT: d }, env), input: input || "", encoding: "utf8" });
    return { out: r.stdout + r.stderr, code: r.status, marker: fs.existsSync(path.join(d, ".sdk-licence-accepted")) };
  };
  const no = run({}, ""), yes = run({ MF_SDK_LICENCE: "accepted" }, ""), word = run({ MF_SDK_LICENCE: "no" }, "yes\n");
  ok(no.code !== 0 && !no.marker && !/PASSED/.test(no.out) && /no terminal/.test(no.out), "no terminal and no tick: it stops and nothing is accepted", no.out);
  ok(yes.code === 0 && yes.marker && /PASSED/.test(yes.out), "the page's accepted answer lets it go on and is remembered", yes.out);
  ok(word.code !== 0 && !word.marker, "MF_SDK_LICENCE=no never counts as a yes, and typed input without a terminal is not read", word.out);
  const guest = cp.spawnSync("sh", [path.join(__dirname, "../../../tools/build/phone-kit-guest.sh"), "/tmp"], {
    env: { PATH: process.env.PATH, KIT: os.tmpdir(), TERMUX_PREFIX: os.tmpdir() }, encoding: "utf8"
  });
  const gout = (guest.stderr || "") + (guest.stdout || "");
  ok(guest.status !== 0 && /not accepted/.test(gout) && !/not found/.test(gout), "the guest refuses before any download when the licence was not passed in", gout);
}
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
