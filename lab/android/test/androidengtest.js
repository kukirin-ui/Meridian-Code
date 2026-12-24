#!/usr/bin/env node
/* tests/androidengtest.js: Android Lab's engineering layer (shared/web/modules/android-lab/meridian-android-eng.js), 3.0.15.
   Node only (vm), no browser. The real modules are loaded: meridian-secrets.js, meridian-android-lab.js, meridian-android-eng.js
   and, for the end-to-end part, Parallel's real Repro Lab (apps/parallel/web/meridian-repro.js) running real bash and real dtc
   in a temporary HOME. What is a stand-in is named as one: Core (at the bridge, MeridianData; the Mind and the Knowledge engine are the page's own), the Fixer (a deterministic edit, no
   model) and, for the loop's edge cases, a scripted Repro. Real host tools (dtc, cpp, clang, clang++, javac, xmllint, patch)
   are used when installed; a missing one is listed as SKIPPED, and with ANDROIDENG_REQUIRE_TOOLS=1 (CI) it is a failure.
   Nothing here touches a device: no adb, no fastboot, no partition.

     node tests/androidengtest.js            exit 0 only when every check passed */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
const vm = require("vm"), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const ROOT = path.join(__dirname, "..");
const R = (p) => fs.readFileSync(/\/web\//.test(p) ? __K.web(path.basename(p)) : path.join(ROOT, p), "utf8");
const FX = path.join(__dirname, "fixtures", "android");
let failed = 0, passed = 0;
const skipped = [];
function ok(cond, name, detail) {
  if (cond) { passed++; console.log("ok   " + name); }
  else { failed++; console.log("FAIL " + name + (detail !== undefined ? "\n     " + String(detail).slice(0, 600) : "")); }
}
const REQUIRE = process.env.ANDROIDENG_REQUIRE_TOOLS === "1";
const has = (t) => cp.spawnSync("bash", ["-c", "command -v " + t], { encoding: "utf8" }).status === 0;
const TOOLS = {}; ["dtc", "cpp", "clang", "clang++", "javac", "xmllint", "patch", "diff", "bash"].forEach((t) => { TOOLS[t] = has(t); });
function needTool(t, what) {
  if (TOOLS[t]) return true;
  skipped.push(what + " (" + t + " is not installed)");
  if (REQUIRE) ok(false, "tool " + t + " is required here (ANDROIDENG_REQUIRE_TOOLS=1)");
  return false;
}

/* real bash in a temporary HOME: what Repro Lab's Termux runner does on the phone */
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "aeng-home-"));
process.on("exit", () => { try { fs.rmSync(HOME, { recursive: true, force: true }); } catch (_) {} });
function sh(script) {
  const r = cp.spawnSync("bash", ["-c", script], { env: Object.assign({}, process.env, { HOME }), encoding: "utf8", maxBuffer: 64 << 20, timeout: 120000 });
  let out = (r.stdout || "") + (r.stderr || ""); if (out.length > 24000) out = out.slice(-24000);
  return out + "\nexit " + (r.status == null ? 1 : r.status);
}
function makeWindow(opts) {
  opts = opts || {};
  const store = new Map();
  const w = { console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout, TextEncoder, btoa, atob, unescape, escape, encodeURIComponent, decodeURIComponent,
    crypto: require("crypto").webcrypto,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
  w.window = w;
  const ctx = vm.createContext(w);
  const files = [].concat(opts.noSecrets ? [] : ["shared/web/meridian-secrets.js"], ["shared/web/modules/android-lab/meridian-android-lab.js", "shared/web/modules/android-lab/meridian-android-eng.js"], opts.repro ? ["apps/parallel/web/meridian-mind.js", "apps/parallel/web/meridian-library.js", "apps/parallel/web/meridian-knowledge.js", "apps/parallel/web/meridian-repro.js"] : []);
  if (opts.core) w.MeridianData = opts.core;
  vm.runInContext(__K.page, ctx, { filename: "meridian-page.js" });
  files.forEach((f) => vm.runInContext(R(f), ctx, { filename: f }));
  if (opts.repro) w.MeridianRepro.use({ termux: (s, cb) => setTimeout(() => cb(sh(s)), 0), core: (s, cb) => setTimeout(() => cb(sh(s)), 0) });
  return { w, store };
}
function fixtures() {
  const all = [];
  (function walk(d) { fs.readdirSync(d).sort().forEach((n) => { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else all.push({ path: path.relative(FX, p).split(path.sep).join("/"), text: fs.readFileSync(p, "utf8") }); }); })(FX);
  return all;
}
const ALL = fixtures();
const F = (p) => ALL.filter((f) => f.path === p)[0];
const GOOD = ["app/AndroidManifest.xml", "app/Probe.java", "dt/acme-board.dts", "dt/acme-soc.dtsi", "kernel/Kconfig", "kernel/acme_defconfig", "sepolicy/file_contexts", "sepolicy/hal_light_acme.te",
  "vendor/Android.bp", "vendor/android.hardware.light-service.acme.rc", "vendor/android.hardware.light-service.acme.xml", "vendor/service.cpp"].map(F);
const GH = "ghp_" + "Z9".repeat(18), SK = "sk-" + "test" + "Q7".repeat(12);
const leaks = (t) => [GH, SK].filter((x) => String(t).indexOf(x) >= 0);
const errs = (r) => r.findings.filter((x) => x.level === "error");
const rules = (r) => r.findings.map((x) => x.rule);

async function main() {
  const { w } = makeWindow();
  const E = w.MeridianAndroidEng, AL = w.MeridianAndroidLab;

  /* ---------- 1. registration and naming ---------- */
  ok(E && E.version === "1.0.0" && E.schema === "meridian.android-eng.evidence.v1", "1 the engineering layer loads (android-eng 1.0.0)");
  ok(AL.version === "1.11.0" && w.MeridianModules["android-lab"] === "1.11.0" && w.MeridianModules["android-eng"] === "1.0.0", "1 Android Lab (1.11.0, unchanged) and the layer register in window.MeridianModules (the check-in sends them to Core)", JSON.stringify(w.MeridianModules));
  ok(JSON.stringify(E.stages) === JSON.stringify(["GENERATED", "REVIEWED", "STATIC_CHECKED", "HOST_TESTED", "BUILD_VERIFIED", "DEVICE_TESTED", "REGRESSION_VERIFIED"]), "1 the seven engineering stages, in order");
  const sc = AL.selfCheck();
  ok(sc.ok, "1 Android Lab's own selfCheck still passes with the layer loaded", JSON.stringify(sc.failed));
  ok(AL.engine.claimBuild().ok === false && AL.engine.claimBuild("no-such-task").ok === false, "1 Android Lab claims no build without the ladder's BUILD_VERIFIED");
  ok(E.helpers().length === 12 && new Set(E.helpers().map((h) => h.id)).size === 12 && E.helpers().every((h) => h.limits && h.checks.length), "1 twelve domain helpers, each with its checks and its stated limits", E.helpers().map((h) => h.id).join(","));

  /* ---------- 2. classification and routing ---------- */
  const want = { "app/AndroidManifest.xml": "android-manifest", "app/Probe.java": "java", "dt/acme-board.dts": "dts", "dt/acme-soc.dtsi": "dtsi", "kernel/Kconfig": "kconfig", "kernel/acme_defconfig": "config-fragment",
    "sepolicy/file_contexts": "sepolicy-contexts", "sepolicy/hal_light_acme.te": "sepolicy-te", "vendor/Android.bp": "android-bp", "vendor/android.hardware.light-service.acme.rc": "init-rc",
    "vendor/android.hardware.light-service.acme.xml": "vintf", "vendor/service.cpp": "cpp", "native/bad.c": "c" };
  const wrong = Object.keys(want).filter((p) => E.classify(p, F(p).text).kind !== want[p]);
  ok(!wrong.length, "2 every fixture is classified by path and content", wrong.map((p) => p + "=" + E.classify(p, F(p).text).kind).join(", "));
  ok(E.classify("arch/arm64/configs/gki_defconfig", "CONFIG_X=y\n").kind === "config-fragment" && E.classify("device/acme/BoardConfig.mk", "TARGET_ARCH := arm64\n").kind === "product-mk", "2 a defconfig and a BoardConfig.mk are told apart from plain text", E.classify("device/acme/BoardConfig.mk", "TARGET_ARCH := arm64\n").kind);
  const ro = E.route(GOOD, { build: true }), ids = ro.helpers.map((h) => h.id);
  ok(["kernel", "vendor", "devicetree", "security", "integration", "testing"].every((x) => ids.indexOf(x) >= 0) && ro.helpers.every((h) => h.why.length && h.off === false),
    "2 routing picks the helpers the files need, each with its reason", JSON.stringify(ids));
  const one = E.route([F("dt/acme-board.dts")], {}).helpers.map((h) => h.id);
  ok(one.indexOf("devicetree") >= 0 && one.indexOf("security") < 0 && one.indexOf("integration") < 0, "2 one device tree file routes to the device tree helper only", JSON.stringify(one));
  w.MeridianBus = { read: (k) => (k === "prm.suite" ? { data: { helpers: { parallel: false } } } : null) };
  const off = E.route(GOOD, {});
  ok(off.switch === false && off.helpers.every((h) => h.off === true) && /helper is off/.test(off.note), "2 with Parallel's helper off (prm.suite) every Android helper steps aside");
  delete w.MeridianBus;

  /* ---------- 3. static checks, one format at a time ---------- */
  const good = E.check(GOOD);
  ok(good.status === "PASS" && good.errors === 0, "3 the consistent fixture set passes every static and cross-file check", JSON.stringify(good.files.filter((f) => f.errors).map((f) => f.path)) + JSON.stringify(good.cross));
  ok(good.cross.some((x) => x.level === "warn" && /CONFIG_ACME_DEBUG/.test(x.msg)), "3 a defconfig symbol no Kconfig defines is a warning (olddefconfig would drop it)");
  const semi = E.checkOne(F("dt/broken-semicolon.dts"));
  ok(errs(semi).length === 1 && errs(semi)[0].line === 7 && errs(semi)[0].rule === "dts-syntax", "3 dts: a missing ';' is an error on line 7 (where dtc reports it)", JSON.stringify(semi.findings));
  const dup = E.checkOne(F("dt/dup-prop.dts"));
  ok(errs(dup).length === 1 && /duplicate property 'model'/.test(errs(dup)[0].msg), "3 dts: a property set twice in a node is an error (dtc: duplicate_property_names)", JSON.stringify(dup.findings));
  const ref = E.check([F("dt/bad-ref.dts")]);
  ok(ref.status === "FAIL" && ref.cross.concat([].concat.apply([], ref.files.map((f) => f.findings))).some((x) => x.level === "error" && /missing_label/.test(x.msg)), "3 dts: a reference to a label no file defines is an error (dtc: phandle_references)", JSON.stringify(ref.cross));
  const frag = E.checkOne(F("kernel/bad.fragment"));
  ok(errs(frag).length === 2 && rules(frag).indexOf("config-value") >= 0 && rules(frag).indexOf("config-redefined") >= 0, "3 config fragment: a bad value and a redefined symbol (merge_config.sh's message)", JSON.stringify(frag.findings));
  const inline = [
    ["vendor/x/Android.bp", "cc_binary {\n    name: \"a\",\n    srcs: [\"a.cpp\"]\n    shared_libs: [\"libbase\"],\n}\n", "bp-syntax", 4],
    ["vendor/x/Android.bp", "cc_binary {\n    name: \"a\",\n    name: \"b\",\n}\n", "bp-duplicate-property", 3],
    ["vendor/x/Android.bp", "cc_binary {\n    srcs: [\"a.cpp\"],\n}\n", "bp-name", 1],
    ["vendor/x/init.x.rc", "service x /vendor/bin/x\n    clas main\n", "rc-option", 2],
    ["vendor/x/init.x.rc", "service x vendor/bin/x\n    class main\n", "rc-service", 1],
    ["vendor/x/init.x.rc", "on boot\n    chmod 0660\n", "rc-command", 2],
    ["sepolicy/x.te", "type x, domain\nallow x y:file read;\n", "te-syntax", 1],
    ["sepolicy/file_contexts", "/vendor/bin/x u:object_r:x_exec\n", "contexts-label", 1],
    ["app/AndroidManifest.xml", "<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\" package=\"a.b\">\n<application>\n<activity android:name=\".A\">\n<intent-filter><action android:name=\"android.intent.action.MAIN\"/></intent-filter>\n</activity>\n</application>\n</manifest>\n", "manifest", 3],
    ["vendor/x/manifest.xml", "<manifest version=\"1.0\" type=\"device\">\n<hal format=\"aidl\">\n<name>android.hardware.light</name>\n</hal>\n</manifest>\n", "vintf", 2],
    ["res/values/a.xml", "<resources>\n<string name=\"a\">x</strin>\n</resources>\n", "xml", 2],
    ["kernel/Kconfig", "config A\n\tbool \"a\"\n\tdefault y\n\tdepends on\n", "kconfig-syntax", 4]
  ];
  inline.forEach(([p, text, rule, line]) => {
    const r = E.checkOne({ path: p, text });
    const hit = r.findings.filter((x) => x.level === "error" && x.rule === rule);
    ok(hit.length >= 1 && (!line || hit[0].line === line), "3 " + r.kind + ": " + rule + " on line " + line, JSON.stringify(r.findings));
  });

  /* ---------- 4. across files ---------- */
  const withFile = (list, p, text) => list.filter((f) => f.path !== p).concat([{ path: p, text }]);
  const crossErr = (r, re) => r.cross.some((x) => x.level === "error" && re.test(x.msg));
  const crossAny = (r, re) => r.cross.some((x) => re.test(x.msg));
  const kfix = withFile(GOOD, "kernel/acme_defconfig", F("kernel/acme_defconfig").text.replace("CONFIG_ACME_GPIO=y", "CONFIG_ACME_GPIO=m"));
  const kb = E.check(kfix);
  ok(kb.status === "FAIL" && (crossErr(kb, /CONFIG_ACME_GPIO/)), "4 defconfig vs Kconfig: =m for a bool symbol is an error", JSON.stringify(kb.cross));
  const rcBad = withFile(GOOD, "vendor/android.hardware.light-service.acme.rc", F("vendor/android.hardware.light-service.acme.rc").text.replace(/\/vendor\/bin\/hw\/[\w.-]+/, "/vendor/bin/hw/android.hardware.light-service.other"));
  const rb = E.check(rcBad);
  ok(crossAny(rb, /light-service\.other/), "4 init .rc vs Android.bp: a service binary no module builds is reported", JSON.stringify(rb.cross));
  const teNa = withFile(GOOD, "sepolicy/hal_light_acme.te", F("sepolicy/hal_light_acme.te").text + "\nneverallow hal_light_acme self:capability sys_admin;\nallow hal_light_acme self:capability sys_admin;\n");
  const tn = E.check(teNa);
  ok(tn.status === "FAIL" && crossErr(tn, /neverallow/), "4 SELinux: an allow that a neverallow in the task forbids is an error", JSON.stringify(tn.cross));
  const noLabel = withFile(GOOD, "sepolicy/file_contexts", "# nothing\n");
  const nl = E.check(noLabel);
  ok(crossAny(nl, /file_contexts|label/), "4 SELinux: a /vendor binary with no file_contexts label is reported", JSON.stringify(nl.cross));
  const noVintf = E.check(GOOD.filter((f) => !/\.xml$/.test(f.path) || /AndroidManifest/.test(f.path)));
  ok(noVintf.cross.some((x) => /vintf|VINTF/.test(x.msg)), "4 a vintf_fragments file the task does not hold is reported", JSON.stringify(noVintf.cross));

  /* ---------- 5. plan, skips and device actions ---------- */
  const pl = E.plan(GOOD, {});
  const tools = pl.steps.map((s) => s.tool).sort();
  ok(pl.ok && ["clang++", "dtc", "javac", "xmllint"].every((t) => tools.indexOf(t) >= 0) && pl.steps.every((s) => !s.blocked), "5 the plan runs the tools the files need (dtc via cpp, clang++, javac, xmllint)", JSON.stringify(tools));
  const sk = pl.skipped.map((s) => s.what).join("|");
  ok(/Soong/.test(sk) && /checkpolicy/.test(sk) && /host_init_verifier/.test(sk) && /assemble_vintf/.test(sk) && /olddefconfig/.test(sk) && pl.skipped.every((s) => s.reason.length > 20),
    "5 what cannot run here is skipped with its reason (Soong, checkpolicy, host_init_verifier, assemble_vintf, the kernel's make)", sk);
  const kpl = E.plan([F("kernel/Kconfig"), F("kernel/acme_defconfig")], { kernelTree: true, arch: "arm64" });
  ok(kpl.steps.length === 2 && kpl.steps.every((s) => /olddefconfig/.test(s.cmd) && s.level === "BUILD"), "5 with a kernel tree the kernel's own olddefconfig runs", JSON.stringify(kpl.steps.map((s) => s.cmd)));
  const fw = E.plan([{ path: "frameworks/base/core/java/android/x/A.java", text: "package android.x;\nimport android.os.Bundle;\nclass A {}\n" }], {});
  ok(fw.steps.length === 0 && /android\.jar/.test(fw.skipped[0].reason), "5 framework Java without android.jar is skipped, not faked");
  ["fastboot flash boot boot.img", "dd if=boot.img of=/dev/block/by-name/boot", "adb reboot bootloader && fastboot oem unlock", "mkfs.ext4 /dev/block/sda1", "setenforce 0", "heimdall flash --BOOT boot.img", "sudo make", "rm -rf ~"].forEach((c) => {
    ok(!!E.blocked(c), "5 refused: " + c, E.blocked(c));
  });
  ok(E.blocked("dtc -q -I dts -O dtb -o a.dtb a.dts") === "" && E.blocked("javac -d .lab-classes A.java") === "", "5 ordinary build commands are not refused");

  /* ---------- 6. parity with the real tools ---------- */
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "aeng-fx-"));
  ALL.forEach((f) => { const p = path.join(work, f.path); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.text); });
  const run = (cmd) => { const r = cp.spawnSync("bash", ["-c", cmd], { cwd: work, encoding: "utf8" }); return { exit: r.status, out: (r.stdout || "") + (r.stderr || "") }; };
  if (needTool("dtc", "dtc parity")) {
    [["dt/broken-semicolon.dts", 1], ["dt/dup-prop.dts", 2], ["dt/bad-ref.dts", 2]].forEach(([p, code]) => {
      const t = run("dtc -q -I dts -O dtb -o /dev/null " + p);
      const lab = E.check([F(p)]);
      const cr = E.classifyRun({ answered: true, exit: t.exit, out: t.out });
      ok(t.exit === code && lab.status === "FAIL" && cr.status === "FAIL" && cr.errors.some((e) => e.tool === "dtc" && e.file === p), "6 dtc and the Lab agree: " + p + " fails (dtc exit " + t.exit + "), and the run's error is read with file and line", t.out + JSON.stringify(cr.errors));
    });
    const t = run("dtc -q -I dts -O dtb -o /dev/null dt/broken-semicolon.dts"), cr = E.classifyRun({ answered: true, exit: t.exit, out: t.out });
    ok(cr.errors[0] && cr.errors[0].line === 7 && errs(semi)[0].line === 7, "6 dtc and the Lab name the same line for the missing ';' (7)", JSON.stringify(cr.errors));
    if (needTool("cpp", "dtc with cpp (board .dts)")) {
      const step = pl.steps.filter((s) => s.tool === "dtc")[0];
      const b = run(step.cmd);
      ok(b.exit === 0 && fs.existsSync(path.join(work, "dt/acme-board.dts.dtb")), "6 the plan's own dtc command builds the board .dts with its .dtsi (cpp, then dtc)", b.out);
    }
  }
  if (needTool("clang", "clang parity")) {
    const t = run("clang -std=gnu11 -fsyntax-only -Wall native/bad.c"), cr = E.classifyRun({ answered: true, exit: t.exit, out: t.out });
    ok(t.exit !== 0 && cr.status === "FAIL" && cr.errors[0].file === "native/bad.c" && cr.errors[0].line === 8 && cr.errors[0].col === 20 && cr.cls === "code", "6 clang: bad.c fails at 8:20 and the run is read as a code error there", JSON.stringify(cr.errors[0]));
    ok(errs(E.checkOne(F("native/bad.c"))).length === 0, "6 honest limit: the Lab's lexical C check does not see an undeclared name; only the real compiler does (so a build step is required)");
  }
  if (needTool("clang++", "clang++ on the HAL service")) { const t = run("clang++ -std=c++17 -fsyntax-only -Wall -I . vendor/service.cpp"); ok(t.exit === 0, "6 clang++: the HAL service compiles (syntax only, no Android libraries)", t.out); }
  if (needTool("javac", "javac parity")) {
    const t = run("mkdir -p .c && javac -d .c native/BadProbe.java"), cr = E.classifyRun({ answered: true, exit: t.exit, out: t.out });
    ok(t.exit !== 0 && cr.status === "FAIL" && cr.errors[0].tool === "javac" && cr.errors[0].line === 3, "6 javac: BadProbe.java fails at line 3 and the run is read there", JSON.stringify(cr.errors[0]));
    const g = run("javac -d .c app/Probe.java"); ok(g.exit === 0, "6 javac: Probe.java compiles", g.out);
  }
  if (needTool("xmllint", "xmllint parity")) {
    ["vendor/android.hardware.light-service.acme.xml", "app/AndroidManifest.xml"].forEach((p) => { const t = run("xmllint --noout " + p); ok(t.exit === 0 && E.checkOne(F(p)).errors === 0, "6 xmllint and the Lab agree: " + p + " is well formed"); });
    fs.writeFileSync(path.join(work, "bad.xml"), "<a>\n<b></c>\n</a>\n");
    const t = run("xmllint --noout bad.xml"), cr = E.classifyRun({ answered: true, exit: t.exit, out: t.out }), lab = E.checkOne({ path: "bad.xml", text: "<a>\n<b></c>\n</a>\n" });
    ok(t.exit !== 0 && lab.errors > 0 && cr.errors[0] && cr.errors[0].tool === "xmllint" && cr.errors[0].line === 2 && errs(lab)[0].line === 2, "6 xmllint and the Lab agree on a mismatched tag (line 2)", t.out + JSON.stringify(lab.findings));
  }

  /* ---------- 7. one answer per run ---------- */
  const C = (r) => E.classifyRun(r).status;
  ok(C({ answered: false }) === "UNRESOLVED" && C({ answered: true, timedOut: true, exit: 0 }) === "UNRESOLVED" && C({ answered: true, exit: null, out: "" }) === "UNRESOLVED" && C({ answered: true, exit: 124, out: "" }) === "UNRESOLVED",
    "7 no answer, a timeout (even with exit 0) or no exit code is UNRESOLVED, never PASS");
  ok(C({ answered: true, cancelled: true, exit: 0 }) === "CANCELLED", "7 a cancelled run is CANCELLED");
  ok(C({ answered: true, exit: 127, out: "bash: dtc: command not found" }) === "INFRASTRUCTURE_ERROR" && C({ answered: true, exit: 1, out: "fatal: No space left on device" }) === "INFRASTRUCTURE_ERROR",
    "7 a missing tool or a full disk is INFRASTRUCTURE_ERROR, not a code failure");
  ok(C({ answered: true, exit: 0, out: "" }) === "PASS" && C({ answered: true, exit: 2, out: "x" }) === "FAIL", "7 exit 0 is PASS; another exit is FAIL");
  const s1 = E.classifyRun({ answered: true, exit: 1, out: "a.c:8:20: error: use of undeclared identifier 'totl'" }).signature;
  const s2 = E.classifyRun({ answered: true, exit: 1, out: "a.c:12:4: error: use of undeclared identifier 'totl'" }).signature;
  ok(s1 && s1 === s2, "7 the same error on another line has the same signature (the loop's no-progress test)", s1 + " / " + s2);
  ok(E.classifyRun({ answered: true, exit: 2, out: "make[2]: *** [scripts/Makefile.build:250: drivers/x.o] Error 1\nld.lld: error: undefined symbol: acme_probe" }).cls === "link", "7 a link error is classed as link");
  const masked = E.classifyRun({ answered: true, exit: 1, out: "token " + GH + " rejected" });
  ok(!leaks(masked.out + JSON.stringify(masked)).length, "7 a run's output is masked before it is kept");

  /* ---------- 8. diff, apply, reverse (and GNU patch) ---------- */
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let rt = 0, rtBad = 0, gnuBad = 0, gnuN = 0, gnuDiffBad = 0;
  const pd = fs.mkdtempSync(path.join(os.tmpdir(), "aeng-patch-"));
  for (let i = 0; i < 200; i++) {
    const a = []; const L = Math.floor(rnd() * 30); for (let j = 0; j < L; j++) a.push("l" + Math.floor(rnd() * 8) + (rnd() > 0.95 ? "\r" : ""));
    const b = a.filter(() => rnd() > 0.2).map((x) => (rnd() > 0.85 ? x + "x" : x)); if (rnd() > 0.5) b.splice(Math.floor(rnd() * (b.length + 1)), 0, "new");
    const A = a.join("\n") + (a.length && rnd() > 0.3 ? "\n" : ""), B = b.join("\n") + (b.length && rnd() > 0.3 ? "\n" : "");
    const u = E.diff.unified("f.txt", A, B); if (!u) continue; rt++;
    const ap = E.diff.apply(A, E.diff.parse(u).files[0]), back = E.diff.apply(B, E.diff.parse(E.diff.reverse(u)).files[0]);
    if (!ap.ok || ap.text !== B || !back.ok || back.text !== A) rtBad++;
    if (TOOLS.patch && TOOLS.diff && A && B && i % 2 === 0) {
      gnuN++;
      fs.writeFileSync(path.join(pd, "f.txt"), A); fs.writeFileSync(path.join(pd, "p"), u);
      const r = cp.spawnSync("patch", ["-p1", "-F0", "-s", "--no-backup-if-mismatch", "-i", "p"], { cwd: pd, encoding: "utf8" });
      if (r.status !== 0 || fs.readFileSync(path.join(pd, "f.txt"), "utf8") !== B) gnuBad++;
      fs.writeFileSync(path.join(pd, "a"), A); fs.writeFileSync(path.join(pd, "b"), B);
      const g = cp.spawnSync("diff", ["-u", "a", "b"], { cwd: pd, encoding: "utf8" });
      const gp = E.diff.parse(g.stdout), ga = gp.ok ? E.diff.apply(A, gp.files[0]) : { ok: false };
      if (!ga.ok || ga.text !== B) gnuDiffBad++;
    }
  }
  ok(rt > 150 && rtBad === 0, "8 Myers diff: " + rt + " random edits apply and reverse exactly (newline at end, \\r kept)", rtBad + " bad");
  if (needTool("patch", "GNU patch parity")) {
    ok(gnuN > 50 && gnuBad === 0, "8 GNU patch applies the Lab's " + gnuN + " patches with no fuzz", gnuBad + " bad");
    ok(gnuDiffBad === 0, "8 the Lab applies GNU diff -u's patches exactly", gnuDiffBad + " bad");
  }
  const base = "a\nb\nc\nd\n", u1 = E.diff.unified("x", base, "a\nB\nc\nd\n");
  ok(E.diff.apply("a\nb2\nc\nd\n", E.diff.parse(u1).files[0]).ok === false, "8 a patch that no longer fits is refused (exact context, no fuzz)");
  ok(E.diff.parse("not a patch").ok === false && E.diff.parse("--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n a\n").ok === false, "8 a broken patch is refused");

  /* ---------- 9. scope ---------- */
  const sp = (from, to, scope, o) => E.diff.scope(E.diff.unified(from, "x\n", to), scope, o);
  ok(sp("dt/a.dts", "y\n", ["dt/a.dts"]).ok, "9 a change inside the scope is accepted");
  ok(!sp("dt/b.dts", "y\n", ["dt/a.dts"]).ok, "9 a change outside the scope is refused");
  ok(!sp("../etc/passwd", "y\n", null).ok, "9 a path with .. is refused");
  ok(sp("device/acme/fstab.acme", "y\n", ["device/acme/fstab.acme"]).broad === true && sp("device/acme/BoardConfig.mk", "y\n", ["device/acme/BoardConfig.mk"]).broad === true, "9 fstab and BoardConfig.mk changes are broad (sensitive) and need a deliberate approval");
  const secretPatch = sp("dt/a.dts", "token = \"" + GH + "\";\n", ["dt/a.dts"]);
  ok(!secretPatch.ok && /secret/.test(secretPatch.problems.join(" ")) && !leaks(JSON.stringify(secretPatch)).length, "9 a patch that holds a secret is refused, and the reason does not repeat it");
  const big = sp("dt/a.dts", Array.from({ length: 700 }, (_, i) => "l" + i).join("\n") + "\n", ["dt/a.dts"]);
  ok(!big.ok && /changed lines/.test(big.problems.join(" ")), "9 a patch too large to review is refused (split the task)");

  /* ---------- 10. tasks: propose, review, apply, rollback, leases ---------- */
  const T = E.tasks;
  ok(T.create({ title: "x", files: [{ path: "dt/a.dts", text: "/dts-v1/;\n/ { key = \"" + GH + "\"; };\n" }] }).ok === false, "10 a task is not started on files that hold a secret");
  const c1 = T.create({ title: "Board", goal: "fix the board", files: [F("dt/broken-semicolon.dts")] });
  ok(c1.ok && c1.task.stage.top === "NONE", "10 a task starts with no stage held", JSON.stringify(c1.task && c1.task.stage.top));
  const id1 = c1.task.id;
  const ch = T.check(id1);
  ok(ch.status === "FAIL" && !ch.ladder.stages[2].held, "10 static checks fail: STATIC_CHECKED is not held");
  const fixed = F("dt/broken-semicolon.dts").text.replace('status = "okay"\n', 'status = "okay";\n');
  const pr = T.propose(id1, [{ path: "dt/broken-semicolon.dts", text: fixed }], "fixer:stand-in", "add the ';'");
  ok(pr.ok && pr.diff.status === "GENERATED" && /^\+\t\tstatus = "okay";$/m.test(pr.diff.patch), "10 a change becomes a reviewable diff (GENERATED), nothing written", pr.diff && pr.diff.patch);
  ok(T.apply(id1, pr.diff.id).code === "NOT_REVIEWED", "10 nothing is applied before the owner's review");
  ok(T.approve(id1, pr.diff.id, { fp: "0000000000000000" }).ok === false, "10 an approval for another version of the diff is refused");
  ok(T.approve(id1, pr.diff.id, { fp: pr.diff.fp }).ok, "10 the owner approves the diff (REVIEWED)");
  const c2 = T.create({ title: "Other", files: [F("dt/broken-semicolon.dts")] });
  const lease2 = E.leases.claim(c2.task.id, ["dt/broken-semicolon.dts"]);
  ok(lease2.ok, "10 another task can lease the path while nobody edits it");
  const blockedApply = T.apply(id1, pr.diff.id);
  ok(blockedApply.ok === false && /Another task/.test(blockedApply.why), "10 a path another task holds is not edited (lease)", JSON.stringify(blockedApply));
  E.leases.release(c2.task.id); T.remove(c2.task.id);
  const ap = T.apply(id1, pr.diff.id);
  ok(ap.ok && ap.check === "PASS" && ap.ladder.stages.slice(0, 3).every((s) => s.held), "10 applied: GENERATED, REVIEWED and STATIC_CHECKED hold for the new files", JSON.stringify(ap.ladder && ap.ladder.stages.map((s) => s.stage + ":" + s.held)));
  const rb1 = T.rollback(id1);
  ok(rb1.ok && T.files(id1)[0].text === F("dt/broken-semicolon.dts").text && T.ladder(id1).top === "NONE", "10 rollback restores the file and the stages of the new files no longer hold", JSON.stringify(T.ladder(id1).top));
  const pr2 = T.propose(id1, [{ path: "dt/broken-semicolon.dts", text: fixed }], "fixer:stand-in"); T.approve(id1, pr2.diff.id, { fp: pr2.diff.fp }); T.apply(id1, pr2.diff.id);
  T.edit(id1, "dt/broken-semicolon.dts", fixed.replace('model = "x"', 'model = "owner"'));
  const rb2 = T.rollback(id1);
  ok(rb2.ok === false && rb2.code === "USER_CHANGED" && /owner/.test(T.files(id1)[0].text), "10 a rollback never discards the owner's later edit (USER_CHANGED, the edit stays)", JSON.stringify(rb2));
  const outside = T.propose(id1, [{ path: "kernel/other.c", text: "int x;\n" }], "fixer:stand-in");
  ok(outside.ok === false && outside.code === "SCOPE", "10 a Fixer change outside the task's scope is refused", JSON.stringify(outside.why));
  T.remove(id1);

  /* ---------- 11. ladder rules ---------- */
  const c3 = T.create({ title: "Ladder", files: [F("dt/acme-board.dts"), F("dt/acme-soc.dtsi")] }), id3 = c3.task.id;
  ok(T.device(id3, { source: "termux", device: { model: "SM-S9xx", fingerprint: "x" }, check: "ls", output: "ok", result: "PASS" }).ok === false, "11 a Termux or host record is never a device record");
  ok(T.device(id3, { source: "device", device: { model: "SM-S9xx", fingerprint: "samsung/x/y:16/AP/1:user/release-keys" }, check: "cat /proc/device-tree/model", output: "Acme", result: "PASS" }).code === "PREREQUISITE", "11 DEVICE_TESTED needs BUILD_VERIFIED first");
  ok(T.card(id3).code === "PREREQUISITE", "11 no card is offered to Core before BUILD_VERIFIED");
  const noRepro = await T.build(id3, { repro: {} });
  ok(noRepro.status === "BLOCKED" && /Repro/.test(noRepro.why), "11 without Repro Lab nothing runs (BLOCKED, not PASS)");
  const notChecked = await T.build(id3, { repro: { capture: () => { throw new Error("must not run"); } } });
  ok(notChecked.status === "BLOCKED" && /static checks first/.test(notChecked.why), "11 a build waits for STATIC_CHECKED", JSON.stringify(notChecked.why));
  const v0 = await T.verify(id3, { repro: { replay: () => ({ verdict: "passes" }), stateOf: () => "PASS" } });
  ok(v0.ok === false && v0.code === "PREREQUISITE", "11 BUILD_VERIFIED needs a passing build first; a replay alone is not enough");
  T.remove(id3);

  /* ---------- 12. the Fixer, through Parallel's MeridianDiag.fixCase ---------- */
  const c4 = T.create({ title: "Fix", goal: "make the board compile", files: [F("dt/broken-semicolon.dts")], scope: ["dt/broken-semicolon.dts"] }), id4 = c4.task.id;
  ok((await T.fix(id4, { fixer: () => ({ files: [] }) })).code === "NO_FAILURE", "12 the Fixer is not asked before there is a failure");
  T.check(id4);
  ok((await T.fix(id4, {})).code === "FIXER_MISSING", "12 without Parallel's Fixer on the page nothing is changed (FIXER_MISSING)");
  let seen = null;
  const standIn = (c, o) => { seen = { c, o }; return { files: c.files.map((f) => ({ path: f.path, text: f.broken.replace('status = "okay"\n', 'status = "okay";\n') })), changed: true, model: "stand-in", note: "added ;" }; };
  w.MeridianDiag = { fixCase: standIn };
  w.MeridianPage.stub("diag", w.MeridianDiag);   /* Diagnose is handed in through kernel/page now */
  const fx = await T.fix(id4, {});
  ok(fx.ok && fx.diff.status === "GENERATED" && fx.diff.source === "fixer:stand-in", "12 MeridianDiag.fixCase's answer becomes a GENERATED diff (not applied)", JSON.stringify(fx.why));
  ok(seen && JSON.stringify(seen.o.editable) === JSON.stringify(["dt/broken-semicolon.dts"]) && /Device tree/i.test(seen.c.goal) && /dtc/i.test(seen.c.goal) && seen.c.lang === "dts" && /line 7|:7:/.test(seen.c.error.text),
    "12 the Fixer gets the Android context: the helper's constraints, the error with its line, the editable files locked to the scope", JSON.stringify(seen && { goal: seen.c.goal.slice(0, 200), err: seen.c.error.text, lang: seen.c.lang, editable: seen.o.editable }));
  w.MeridianBus = { read: (k) => (k === "prm.suite" ? { data: { helpers: { parallel: false } } } : null) };
  ok((await T.fix(id4, {})).code === "HELPER_OFF" && (await T.fix(id4, { owner: true })).ok, "12 with the helper off the Fixer is asked only when the owner asks");
  delete w.MeridianBus; delete w.MeridianDiag; w.MeridianPage.unstub("diag");
  T.remove(id4);

  /* ---------- 13. the bounded repair loop (a scripted Repro for the edge cases) ---------- */
  function scripted(states) {
    let n = 0;
    return { calls: () => n, capture: async () => { const s = states[Math.min(n, states.length - 1)]; n++;
      if (s === "hang") return new Promise(() => {});
      if (s === "throw") throw new Error("runner gone");
      const out = s === "pass" ? "" : s === "infra" ? "bash: dtc: command not found" : "Error: dt/a.dts:" + (6 + n) + ".2-3 syntax error";
      return { ok: true, bundle: { id: "p" + n, status: s === "pass" ? "passing" : "failing", observed: { code: s === "pass" ? 0 : s === "infra" ? 127 : 1, out } } }; },
      replay: async () => ({ verdict: "passes" }), stateOf: (v) => (v === "passes" ? "PASS" : "FAIL"), recheck: async () => ({ ok: true, state: "PASS" }), cardId: (b) => "repro-" + b.id };
  }
  const goodDts = { path: "dt/a.dts", text: "/dts-v1/;\n/ {\n\tmodel = \"a\";\n};\n" };
  const mk = () => { T.list().forEach((x) => T.remove(x.id)); return T.create({ title: "Loop", files: [goodDts] }).task.id; };   /* one task at a time: a task's lease on dt/a.dts lasts until it ends */
  const tweak = (c) => ({ files: c.files.map((f) => ({ path: f.path, text: f.broken + "/* " + Math.random().toString(36).slice(2, 8) + " */\n" })), changed: true, model: "stand-in" });
  let L1 = mk(); let r13 = await T.loop(L1, { repro: scripted(["pass"]) });
  ok(r13.state === "PASS" && r13.attempts.length === 1, "13 a passing first build ends the loop at once (PASS, still not BUILD_VERIFIED)", JSON.stringify(r13));
  L1 = mk(); const rpA = scripted(["fail", "fail", "fail", "fail", "fail", "fail", "fail"]);
  r13 = await T.loop(L1, { repro: rpA, fixer: tweak, approve: () => true, max: 9 });
  ok(r13.state === "UNRESOLVED" && /No progress/.test(r13.why) && rpA.calls() === 2, "13 the same failure after a change stops the loop (no progress), even with a high limit", JSON.stringify({ why: r13.why, calls: rpA.calls() }));
  L1 = mk(); let k = 0; const rpB = { capture: async () => { k++; return { ok: true, bundle: { id: "q" + k, status: "failing", observed: { code: 1, out: "dt/a.dts:" + k + ".1-2: ERROR (rule_" + "abcdefghij".charAt(k) + "): different " + "abcdefghij".charAt(k) } } }; }, cardId: (b) => "repro-" + b.id };
  r13 = await T.loop(L1, { repro: rpB, fixer: tweak, approve: () => true, max: 99 });
  ok(r13.state === "UNRESOLVED" && /limit of 5/.test(r13.why) && k === 5 && r13.attempts.length === 5, "13 the loop never runs more than 5 attempts (asked for 99)", JSON.stringify({ why: r13.why, k }));
  L1 = mk(); r13 = await T.loop(L1, { repro: scripted(["fail"]), fixer: tweak });
  ok(r13.state === "AWAITING_APPROVAL" && T.get(L1).diffs.slice(-1)[0].status === "GENERATED", "13 without the owner's approval the loop stops with the diff waiting; nothing applied", JSON.stringify(r13.why));
  L1 = mk(); r13 = await T.loop(L1, { repro: scripted(["infra"]), fixer: tweak, approve: () => true });
  ok(r13.state === "INFRASTRUCTURE_ERROR", "13 a missing tool stops the loop as an environment failure; the Fixer is not asked to repair the code", JSON.stringify(r13));
  L1 = mk(); r13 = await T.loop(L1, { repro: scripted(["fail"]), fixer: tweak, approve: () => false });
  ok(r13.state === "CANCELLED" && T.get(L1).diffs.slice(-1)[0].status === "REJECTED", "13 the owner declining the diff ends the loop; the diff is rejected");
  L1 = mk(); const L1b = L1; r13 = await T.loop(L1, { repro: scripted(["fail", "fail"]), fixer: (c) => { T.stop(L1b); return tweak(c); }, approve: () => true });
  ok(r13.state === "CANCELLED", "13 Stop ends the loop before its next step", JSON.stringify(r13));
  L1 = mk(); r13 = await T.loop(L1, { repro: scripted(["hang"]), wait: 200 });
  ok(r13.state === "UNRESOLVED" && /No answer from Repro/.test(r13.why), "13 a run with no answer in time is UNRESOLVED (the page stops waiting), never PASS", JSON.stringify(r13.why));
  L1 = mk(); r13 = await T.loop(L1, { repro: scripted(["throw"]) });
  ok(r13.state === "INFRASTRUCTURE_ERROR", "13 a runner that fails is an environment failure", JSON.stringify(r13));
  T.list().forEach((x) => T.remove(x.id));

  /* ---------- 14. end to end with the real Repro Lab, real bash and real dtc ---------- */
  if (needTool("dtc", "end to end through Repro Lab")) {
    const puts = [], told = [];
    const { w: w2 } = makeWindow({ repro: true, core: {
      mind: (op, js) => { const o = JSON.parse(js); if (op === "put" && /^aeng-/.test(o.id)) puts.push(o); if (op === "outcome") told.push(o); return JSON.stringify({ ok: true }); },
      call: (m, js) => { const b = JSON.parse(js); return JSON.stringify(b.op === "formodel" ? { used: ["x", "dts-semicolon"], statuses: ["inbox", "proven"], noCard: false, text: "CARD dts-semicolon: a property needs ';'" } : {}); } } });
    const E2 = w2.MeridianAndroidEng, T2 = E2.tasks;
    const broken = { path: "dt/board.dts", text: F("dt/broken-semicolon.dts").text.replace('model = "x";', 'model = "x";\n\tcomment = "owner key ' + SK + '";') };
    const cE = T2.create({ title: "Acme board DT", goal: "the board's device tree builds", files: [broken], allowMasked: true, project: "acme", revision: "abc123", env: "box" });
    ok(cE.ok && !leaks(JSON.stringify(T2.files(cE.task.id))).length, "14 the task keeps the files with the secret masked (allowMasked)", JSON.stringify(cE.why));
    const id = cE.task.id;
    const kn = await T2.knowledge(id);
    ok(kn.ok && kn.cards[0].id === "dts-semicolon" && kn.cards[0].trust === "proven" && T2.get(id).cards.length === 2, "14 the library's cards come back strongest first, with their own status", JSON.stringify(kn));
    const baseRun = await T2.build(id, { baseline: true, secs: 60 });
    ok(baseRun.status === "FAIL" && baseRun.run.problem && /dtc/.test(baseRun.run.why) && baseRun.run.errors.some((e) => e.line === 8), "14 baseline in Repro Lab with real dtc: FAIL, read at the line dtc names", JSON.stringify({ s: baseRun.status, why: baseRun.run && baseRun.run.why, errs: baseRun.run && baseRun.run.errors }));
    const fixerCalls = [];
    const realLoop = await T2.loop(id, { fixer: (c, o) => { fixerCalls.push(o.goal); return { files: c.files.map((f) => ({ path: f.path, text: f.broken.replace('status = "okay"\n', 'status = "okay";\n') })), changed: true, model: "stand-in" }; },
      approve: (d) => (/^\+\t\tstatus = "okay";$/m.test(d.patch) ? true : false), secs: 60 });
    ok(realLoop.state === "PASS" && realLoop.attempts.length === 2 && fixerCalls.length === 1 && /CARD dts-semicolon: a property needs ';'/.test(fixerCalls[0]), "14 the loop: static checks fail, the Fixer's diff is approved and applied, then dtc passes in Repro Lab", JSON.stringify({ st: realLoop.state, why: realLoop.why, a: realLoop.attempts }));
    const lad1 = T2.ladder(id);
    ok(lad1.stages.filter((s) => s.held).map((s) => s.stage).join(",") === "GENERATED,REVIEWED,STATIC_CHECKED,HOST_TESTED", "14 after the passing build: up to HOST_TESTED, not BUILD_VERIFIED yet", lad1.top);
    ok(w2.MeridianAndroidLab.engine.claimBuild(id).ok === false, "14 Android Lab does not claim the build yet");
    const ver = await T2.verify(id);
    ok(ver.ok && ver.status === "PASS" && T2.ladder(id).stages[4].held, "14 Verify: Repro Lab replays the same problem with real dtc, it passes again: BUILD_VERIFIED", JSON.stringify(ver));
    ok(w2.MeridianAndroidLab.engine.claimBuild(id).ok === true, "14 Android Lab's claimBuild now answers from the ladder");
    const credit = told.filter((o) => /^card-proven:/.test(o.action));
    ok(credit.length === 2 && credit.some((o) => o.card === "dts-semicolon" && o.scope === "measured" && o.reward === 1), "14 the build passed twice: the cards the Fixer's change was made with are credited", JSON.stringify(told));
    await T2.verify(id); ok(told.filter((o) => /^card-proven:/.test(o.action)).length === 2, "14 once, not with every replay");
    const reg = await T2.regression(id);
    ok(reg.ok && T2.ladder(id).stages[6].held, "14 Recheck: Repro Lab reruns every passing build: REGRESSION_VERIFIED", JSON.stringify(reg));
    ok(!T2.ladder(id).stages[5].held, "14 DEVICE_TESTED is not held: nothing ran on a device");
    const ev = T2.evidence(id);
    ok(ev.ok && !leaks(ev.json).length && ev.record.verification === "REGRESSION_VERIFIED" && ev.record.device_validated === false && ev.record.runs.some((r) => r.kind === "replay" && r.status === "PASS"), "14 evidence: exported masked, with the runs, the replay and no device claim");
    const evPath = path.join(HOME, "evidence.json"); fs.writeFileSync(evPath, ev.json);
    const py = cp.spawnSync("python3", ["-c", "import json,sys\nfrom jsonschema import Draft202012Validator as V\ns=json.load(open(sys.argv[1]));V.check_schema(s);e=list(V(s).iter_errors(json.load(open(sys.argv[2]))))\nprint('\\n'.join(x.message for x in e[:5]) or 'valid')\nsys.exit(1 if e else 0)",
      path.join(__dirname, "meridian.android-eng.evidence.v1.schema.json"), evPath], { encoding: "utf8" });
    if (py.status === 0 || !/No module named/.test(py.stderr)) ok(py.status === 0 && /valid/.test(py.stdout), "14 Python's jsonschema validates the evidence against docs/schemas/meridian.android-eng.evidence.v1.schema.json", (py.stdout + py.stderr).slice(0, 400));
    else { skipped.push("jsonschema check of the evidence (python3 jsonschema not installed)"); if (REQUIRE) ok(false, "jsonschema is required here"); }
    const cd = T2.card(id);
    ok(cd.ok && puts.length === 1 && puts[0].trust === "UNVERIFIED" && /^aeng-/.test(puts[0].id) && /^[a-z][a-z0-9-]{2,63}$/.test(puts[0].id) && !leaks(JSON.stringify(puts)).length, "14 a candidate card goes to Core as UNVERIFIED (Core decides its trust)", JSON.stringify(puts[0] && { id: puts[0].id, trust: puts[0].trust }));
    T2.edit(id, "dt/board.dts", T2.files(id)[0].text.replace('model = "x"', 'model = "y"'));
    ok(T2.ladder(id).top === "STATIC_CHECKED" && T2.ladder(id).stages[4].stale, "14 an edit after verification: the old BUILD_VERIFIED no longer holds for the new files", JSON.stringify(T2.ladder(id).stages.map((s) => s.stage + ":" + s.held + (s.stale ? "/stale" : ""))));
    const devOk = T2.device(id, { source: "device", device: { model: "SM-S9xx", fingerprint: "x" }, check: "c", output: "o", result: "PASS" });
    ok(devOk.ok === false, "14 a device record cannot be imported for files that are not BUILD_VERIFIED");
    const html = w2.MeridianAndroidEng.ui.html();
    ok(/Engineering/.test(html) && !leaks(html).length, "14 the Engineering pane renders with no secret on it");
  }

  /* ---------- 15. fail closed without the sanitizer ---------- */
  {
    const { w: w3 } = makeWindow({ noSecrets: true });
    w3.MeridianSecrets = undefined;   /* the kit's page carries it, as every app's does */
    const E3 = w3.MeridianAndroidEng;
    const c = E3.tasks.create({ title: "x", files: [goodDts] });
    ok(c.ok === false && /sanitizer/.test(c.why), "15 without meridian-secrets.js no task starts (nothing is kept unmasked)");
    const s3 = E3.diff.scope(E3.diff.unified("dt/a.dts", "x\n", "y\n"), ["dt/a.dts"]);
    ok(!s3.ok && /sanitizer/.test(s3.problems.join(" ")), "15 and no patch is accepted");
    ok(E3.classifyRun({ answered: true, exit: 1, out: "token " + GH }).out === "", "15 and a run's output is not kept");
  }

  console.log("");
  if (skipped.length) console.log("SKIPPED (not run, not counted as passed):\n  " + skipped.join("\n  "));
  console.log(passed + " passed, " + failed + " failed");
  console.log(failed ? "FAILED" : "all passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.log("FAIL the test crashed: " + (e && e.stack || e)); process.exit(1); });
