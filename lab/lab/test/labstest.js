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
/* Google's SDK licence: both texts, one explicit yes, no download of those packages before it */
ok(/id="lbxkitagree"/.test(kitSrc) && /dl\.google\.com\/android\/repository\/repository2-3\.xml/.test(kitSrc) && !/studio\/terms/.test(kitSrc), "the Android tab links the repository that holds both licence texts");
ok(/on\("repo"\) && \(on\("licence"\) \|\| KIT\.agree\) && !KIT\.busy/.test(kitSrc), "Install stays disabled until the repo is here and the licence is accepted");
ok(/MF_SDK_LICENCE=accepted/.test(kitSrc) && !/MF_SDK_LICENCE=no/.test(kitSrc) && !/MF_SDK_PREVIEW/.test(kitSrc) && /if \(KIT\.busy \|\| KIT\.job\) return;/.test(kitSrc), "the page passes accepted only when it starts the install, and a busy page does not start another");
ok(/24333f8a63b6825ea9c5514f83c2829b004d1fee/.test(kitSrc) && /84831b9409646a918e30573bab4c9c91346d8abd/.test(kitSrc), "Look accepts the marker only when both licence hashes are recorded");
{
  const fs = require("fs"), path = require("path");
  const guestSrc = fs.readFileSync(path.join(__dirname, "../../../tools/build/phone-kit-guest.sh"), "utf8");
  const sh = fs.readFileSync(path.join(__dirname, "../../../tools/build/phone-kit.sh"), "utf8");
  const apt = guestSrc.indexOf("apt-get update"), url = guestSrc.indexOf("repository2-3.xml", apt);
  ok(apt > 0 && url > apt && guestSrc.slice(apt, url).split("\n").some((l) => l.trim() === "google_gate"), "the guest asks after apt and before Google's package list");
  ok(!/\[\s*"\$\{MF_SDK_LICENCE:-}"\s*=\s*accepted\s*\]/.test(guestSrc.split("apt-get update")[0]), "the guest does not refuse Debian's packages for lack of the Google word");
  ok(!/studio\/terms/.test(sh) && /MF_SDK_LICENCE="\$\{MF_SDK_LICENCE-\}"/.test(sh) && !/MF_SDK_LICENCE=accepted/.test(sh), "the outer script does not pretend a missing answer is a yes");
  const html = () => a.run("MeridianLabs.kit.html()");
  a.run('MeridianLabs.kit.agree(false); MeridianLabs.kit.busy(""); MeridianLabs.kit.out(""); MeridianLabs.kit.parse("repo=no\\nlicence=no\\n");');
  let h = html();
  ok(/id="lbxkitagree"/.test(h) && /repository2-3\.xml/.test(h) && /data-lbx="kit-install" disabled/.test(h), "unticked and no repo: the link is shown and Install is disabled", h.slice(0, 400));
  a.run("MeridianLabs.kit.agree(true)");
  h = html();
  ok(/id="lbxkitagree" checked/.test(h) && /data-lbx="kit-install" disabled/.test(h), "the tick survives the next paint, and Install stays disabled without the repo");
  a.run('MeridianLabs.kit.parse("repo=yes\\nlicence=no\\n")');
  h = html();
  ok(/data-lbx="kit-install"[^>]*>/.test(h) && /id="lbxkitagree" checked/.test(h), "a tick plus the repo enables Install");
  a.run('MeridianLabs.kit.agree(false); MeridianLabs.kit.parse("repo=yes\\nlicence=yes\\n")');
  h = html();
  ok(!/lbxkitagree/.test(h) && /SDK licence/.test(h) && />accepted</.test(h) && /data-lbx="kit-install"[^>]*>/.test(h), "an already recorded licence hides the box and enables Install", h.slice(0, 500));
  a.run('MeridianLabs.kit.busy("Installing. Termux and Debian come first.");');
  h = html();
  ok(/data-lbx="kit-install" disabled/.test(h) && /Termux and Debian come first/.test(h), "a running install disables the button and shows that text");
  a.run('MeridianLabs.kit.busy(""); MeridianLabs.kit.parse("repo=yes\\nlicence=yes\\n__LOG\\nERROR: sdkmanager could not install the NDK\\n__OK\\n");');
  h = html();
  ok(/could not install the NDK/.test(h) && !/licence-gate-ok/.test(h), "a failed install stays in the log and is not called success");
  a.run('MeridianLabs.kit.agree(false); MeridianLabs.kit.parse("repo=yes\\nlicence=no\\n"); MeridianLabs.kit.busy(""); MeridianLabs.kit.out(""); MeridianLabs.kit.start("install");');
  ok(a.run("MeridianLabs.kit.out()") === "Google's SDK licence is not accepted. Tick the box. Nothing was started." && a.run("MeridianLabs.kit.busy()") === "", "install without a tick does not start", a.run("MeridianLabs.kit.out()"));
  a.run('MeridianLabs.kit.busy("busy"); MeridianLabs.kit.out("kept"); MeridianLabs.kit.start("install");');
  ok(a.run("MeridianLabs.kit.out()") === "kept" && a.run("MeridianLabs.kit.busy()") === "busy", "a second start while busy does nothing");
}
/* Long-running kit work is owned by the shared Termux job service, not detached setsid processes. */
ok(kitSrc.includes('J.run("termux"') && kitSrc.includes("MeridianJobs.wait") && kitSrc.includes("MeridianJobs.cancel"), "Core kit jobs use the shared run/wait/cancel lifecycle");
ok(kitSrc.includes('startOwnedJob("lab-kit"') && kitSrc.includes('jobStatusOwned("lab-kit"') && kitSrc.includes('cancelOwnedJob("lab-kit"'), "the no-Core path reuses the existing TermuxBridge job owner");
ok(kitSrc.includes('data-lbx="kit-stop"') && kitSrc.includes("function kitStop"), "the Android kit exposes a Stop action");
ok(!kitSrc.includes("setsid sh tools/build/phone-kit.sh") && !kitSrc.includes("setsid sh tools/build/phone-build.sh"), "kit install and build are no longer detached shell processes");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);

