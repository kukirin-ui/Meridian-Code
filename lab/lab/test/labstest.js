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
  const a0 = sh.indexOf('if [ ! -s "$KIT/.sdk-licence-accepted" ]; then'), b0 = sh.indexOf('echo "[3/3]');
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
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-"));
  fs.writeFileSync(path.join(emptyDir, ".sdk-licence-accepted"), "");
  const emptyFile = path.join(emptyDir, "b.sh");
  fs.writeFileSync(emptyFile, block);
  const empty = cp.spawnSync("sh", [emptyFile], { env: Object.assign({ PATH: process.env.PATH, KIT: emptyDir }), encoding: "utf8" });
  const emptyOut = (empty.stdout || "") + (empty.stderr || "");
  ok(empty.status !== 0 && !/PASSED/.test(emptyOut) && fs.statSync(path.join(emptyDir, ".sdk-licence-accepted")).size === 0, "an empty SDK marker is not a yes", emptyOut);
  const p0 = sh.indexOf('if [ ! -s "$KIT/.sdk-preview-licence-accepted" ]; then'), p1 = sh.indexOf("proot-distro login");
  ok(p0 > b0 && p1 > p0, "the preview question is a separate block, after the SDK question");
  const pblock = 'fail() { echo "ERROR: $*" >&2; exit 1; }\nPREVIEW_NEW=0\n' + sh.slice(p0, p1) + 'echo PASSED\n';
  const prun = (env, input) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "kitp-")), f = path.join(d, "b.sh"); fs.writeFileSync(f, pblock);
    const r = cp.spawnSync("sh", [f], { env: Object.assign({ PATH: process.env.PATH, KIT: d }, env), input: input || "", encoding: "utf8" });
    const marker = path.join(d, ".sdk-preview-licence-accepted");
    return { out: r.stdout + r.stderr, code: r.status, marker: fs.existsSync(marker) && fs.statSync(marker).size > 0 };
  };
  const pno = prun({}, ""), pyes = prun({ MF_SDK_PREVIEW: "accepted" }, ""), pword = prun({ MF_SDK_PREVIEW: "no" }, "yes\n");
  ok(pno.code !== 0 && !pno.marker && /no terminal/.test(pno.out) && !/PASSED/.test(pno.out), "no preview yes and no terminal: the NDK is not accepted", pno.out);
  ok(pyes.code === 0 && pyes.marker && /PASSED/.test(pyes.out), "the page's preview yes is remembered on its own marker", pyes.out);
  ok(pword.code !== 0 && !pword.marker, "MF_SDK_PREVIEW=no is not a yes, and typed input without a terminal is not read", pword.out);
  ok(/id="lbxpreview"/.test(kitSrc) && /android-sdk-preview-license/.test(kitSrc) && /MF_SDK_PREVIEW=' \+ \(KIT\.preview \? "accepted" : "no"\)/.test(kitSrc), "Labs has a separate preview checkbox and passes accepted or no");
  ok(/!\(on\("preview"\) \|\| KIT\.preview\)/.test(kitSrc), "Install stays disabled until the preview licence is ticked or was accepted before");
  const guestSrc = fs.readFileSync(path.join(__dirname, "../../../tools/build/phone-kit-guest.sh"), "utf8");
  ok(/Nothing of the NDK was downloaded/.test(guestSrc) && /preview-accept.py/.test(guestSrc) && !/android-sdk.sh" "platforms;android-35" "build-tools;35.0.0" "ndk;/.test(guestSrc), "the NDK is not installed by the blind SDK installer");
  const py = path.join(__dirname, "../../../tools/build/preview-accept.py");
  const stub = path.join(os.tmpdir(), "sdkmanager-stub-" + process.pid);
  fs.writeFileSync(stub, "#!/bin/sh\nprintf '%s\\n' \"License ${LICID:-android-sdk-preview-license}:\"\nprintf '%s' 'Accept? (y/N): '\nread -r ans\nprintf '%s' \"$ans\" > \"$STUB_OUT\"\ncase \"$ans\" in y|Y) exit 0 ;; *) printf '%s\\n' 'Skipping following packages as the license is not accepted'; exit 1 ;; esac\n");
  fs.chmodSync(stub, 0o755);
  const once = (env, licid) => {
    const out = path.join(os.tmpdir(), "stub-out-" + Math.random().toString(16).slice(2));
    const r = cp.spawnSync("python3", [py, stub], { env: Object.assign({ PATH: process.env.PATH, ANDROID_HOME: os.tmpdir(), STUB_OUT: out, LICID: licid || "android-sdk-preview-license" }, env), encoding: "utf8" });
    let got = ""; try { got = fs.readFileSync(out, "utf8"); } catch (e) {}
    return { code: r.status, got: got, err: (r.stderr || "") + (r.stdout || "") };
  };
  const refused = once({ MF_SDK_PREVIEW: "accepted" }, "android-sdk-license");
  ok(refused.code === 2 && refused.got === "n", "a different licence id is not answered with yes", refused.err + " got=" + refused.got);
  const noWord = once({ MF_SDK_PREVIEW: "no" });
  ok(noWord.code === 2 && noWord.got === "", "without the preview word the installer is not started", noWord.err);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lic-"));
  fs.mkdirSync(path.join(home, "licenses"));
  fs.writeFileSync(path.join(home, "licenses", "android-sdk-preview-license"), "oldhash\n");
  const changed = cp.spawnSync("python3", [py, stub], { env: { PATH: process.env.PATH, ANDROID_HOME: home, STUB_OUT: path.join(home, "o"), LICID: "android-sdk-preview-license", MF_SDK_PREVIEW: "accepted" }, encoding: "utf8" });
  ok(changed.status === 3 && fs.readFileSync(path.join(home, "o"), "utf8") === "n", "a stored hash plus a new prompt is not silently accepted", (changed.stderr || "") + (changed.stdout || ""));
  const fresh = once({ MF_SDK_PREVIEW: "accepted", MF_SDK_PREVIEW_NEW: "1" });
  ok(fresh.code === 0 && fresh.got === "y", "a new preview yes answers only that prompt with y", fresh.err + " got=" + fresh.got);
}
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
