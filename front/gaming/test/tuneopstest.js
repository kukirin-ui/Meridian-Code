/* Gaming on Core's typed operations (Ops.java and its script catalog Scripts.java): the scan, every control's read, apply
   and reset, Reset all, the live reading, Isolate and the helper send an operation name and arguments, never a script.
   node tools/check/test_stations.js front/gaming */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
ok(!/function tuneWrite\(|function tuneRestore\(|function tuneProbeCmd\(/.test(src), "the page no longer builds the scan, write or restore scripts");
ok(/gameOp\("tune\.probe", \[\], onProbe\)/.test(src), "the scan is tune.probe");
ok(/gameOp\("sysfs\.read", \[read\]/.test(src), "a control's value is read with sysfs.read");
ok(/opWork\(title, \[\["sysfs\.write", \[c\.node, String\(val\)\]\]\], applied\)/.test(src), "Apply on a sysfs control is sysfs.write with the path and the value");
ok(/opWork\(title, \[\["sysfs\.restore", \[c\.node\]\]\], restored\)/.test(src), "Reset on a sysfs control is sysfs.restore");
ok(/readOp: \["gpu\.info", \[\]\]/.test(src) && !/PW_GPUINFO/.test(src), "the GPU card is the gpu.info reading; the page keeps no copy of its script");
ok(/\[\["tune\.resetAll", \[\]\], \["sysfs\.restoreAll", \[\]\]\]/.test(src), "Reset all is Core's tune.resetAll, then every value Core kept put back (sysfs.restoreAll)");
const a = K.app("gaming");
a.run("window.__sent = []; MeridianExec.op = function (op, args, cb, o) { __sent.push([op, args, !!(o && o.live)]); cb({ ok: true, code: 0, out: '0=performance', err: '', via: 'core' }); }");
a.run("window.__got = null; gameOp('sysfs.read', ['/sys/devices/system/cpu/cpufreq/policy0/scaling_governor'], function (o) { __got = o; })");
const sent = JSON.parse(a.run("JSON.stringify(__sent)"));
ok(sent.length === 1 && sent[0][0] === "sysfs.read" && sent[0][1][0] === "/sys/devices/system/cpu/cpufreq/policy0/scaling_governor", "gameOp sends the name and the arguments", JSON.stringify(sent));
ok(/0=performance\nexit 0/.test(String(a.run("__got"))), "the answer comes back in the tuning screen's text shape", a.run("__got"));
ok(!/opLevel|\[\s*"(?:root|shell)",/.test(src), "the page sends no shell or root level: the helper writes the file itself");
ok(/function tuneFail\(o\)/.test(src) && /tuneFail\(o\) \|\| t\("tuneResetDone"\)/.test(src) && /tuneFail\(o\) \|\| t\("tuneResetAllDone"\)/.test(src), "Reset and Reset all use the same refusal check as Apply");
a.run("window.__fail = tuneFail('MERIDIAN_NOACCESS\\nCORE_WHY=helper off\\nexit 1'); window.__deny = tuneFail('MERIDIAN_REFUSED scaling_governor\\nexit 1'); window.__okf = tuneFail('NOW=walt\\nexit 0'); window.__exit = tuneFail('permission denied\\nexit 2'); window.__last = tuneFail('exit 1\\nNOW=walt\\nexit 0');");
ok(/helper off/.test(String(a.run("__fail"))) && /scaling_governor/.test(String(a.run("__deny"))) && a.run("__okf") === "" && /exit 2/.test(String(a.run("__exit"))) && a.run("__last") === "", "a refused reset or a non-zero exit is not called done; exit 0 is", a.run("__fail") + " | " + a.run("__exit") + " | " + a.run("__last"));
a.run("window.__iso = G4.isoFail('MERIDIAN_NOACCESS\\nCORE_WHY=helper off\\nexit 1'); window.__isook = G4.isoFail('MEMB 100\\nSTOP com.example.app\\nMEMA 200\\nexit 0')");
ok(/helper off/.test(String(a.run("__iso"))) && a.run("__isook") === "", "Isolate names Core's refusal and does not call a real run a failure", a.run("__iso"));
ok(/if \(!isoRan\(out\)\)/.test(src) && /ISO\.res\.watchFail = wf/.test(src), "a refused Isolate does not draw a zero result or start the watch");
a.run("window.__seq = []; var _gop = gameOp; gameOp = function (op, args, done) { __seq.push(op); done(op === 'tune.resetAll' ? 'MERIDIAN_NOACCESS\\nCORE_WHY=helper off\\nexit 1' : 'exit 0'); return true; }; gameOps([['tune.resetAll', []], ['sysfs.restoreAll', []]], function () {}); gameOp = _gop;");
ok(a.run("__seq.join(',')") === "tune.resetAll", "a refused step does not start the next operation", a.run("__seq.join(',')"));
a.run("window.__seq2 = []; var _gop2 = gameOp; gameOp = function (op, args, done) { __seq2.push(op); done('exit 0'); return true; }; gameOps([['tune.resetAll', []], ['sysfs.restoreAll', []]], function () {}); gameOp = _gop2;");
ok(a.run("__seq2.join(',')") === "tune.resetAll,sysfs.restoreAll", "both steps run when the first is not refused", a.run("__seq2.join(',')"));
a.run("window.__seq3 = []; var _gop3 = gameOp; gameOp = function (op, args, done) { __seq3.push(op); done(op === 'tune.resetAll' ? 'permission denied\\nexit 2' : 'exit 0'); return true; }; gameOps([['tune.resetAll', []], ['sysfs.restoreAll', []]], function () {}); gameOp = _gop3;");
ok(a.run("__seq3.join(',')") === "tune.resetAll", "a non-zero exit does not start the next operation", a.run("__seq3.join(',')"));

/* every operation the page and the helper name is one Core knows */
const helper = fs.readFileSync(path.join(__dirname, "..", "web", "gaming-helper.js"), "utf8");
const java = fs.readFileSync(path.join(__dirname, "..", "..", "..", "phone", "elevation", "src", "main", "java", "meridian", "phone", "elevation", "Scripts.java"), "utf8")
  + fs.readFileSync(path.join(__dirname, "..", "..", "..", "phone", "elevation", "src", "main", "java", "meridian", "phone", "elevation", "Ops.java"), "utf8");
const known = new Set([...java.matchAll(/add\("([a-z0-9.]+[A-Za-z0-9.]*)"/g)].map((m) => m[1]).concat([...java.matchAll(/"((?:sysfs|vm|gpu|logs|tune|pm)\.[A-Za-z.]+)"\.equals\(op\)|case "([a-z]+\.[A-Za-z.]+)":/g)].map((m) => m[1] || m[2])));
const named = new Set([...(src + helper).matchAll(/(?:gameOp|MeridianExec\.op|\bop)\(\s*['"]([a-z]+\.[A-Za-z.]+)['"]|\[\s*['"]((?:tune|sysfs|vm|gpu|disp|game|iso|rec|fp|app)\.[A-Za-z.]+)['"]\s*,\s*\[/g)].map((m) => m[1] || m[2]));
const unknown = [...named].filter((n) => !known.has(n));
ok(named.size > 40 && !unknown.length, "every operation Gaming names is in Core's catalog or Ops (" + named.size + ")", unknown.join(", "));
ok(!/MeridianExec\.run|coreAsync|askRun|privJob|coreJob|anyJob|execJob|tunePrelude|readCmd|nowCmd/.test(src), "the page has no script runner left: no MeridianExec.run, coreAsync, askRun or job functions");
ok(!/W\.coreJob|\bjob\(|MeridianExec\.run/.test(helper), "the helper sends only operations");
/* every control, built from a scan, reads and acts with operations only */
a.run(String.raw`window.MeridianCap = Object.assign({}, window.MeridianCap, { has: function () { return true; } });
  tune = tuneParse("ACCESS|rish=0|su=1\nCPU|0|gov=walt|govs=walt performance|max=1800000|min=300000|cur=900000|freqs=300000 900000 1500000 1800000\nGPUKIND|sgpu\nGPU|path=/sys/kernel/gpu|gnode=gpu_governor|minnode=gpu_min_clock|maxnode=gpu_max_clock|curnode=gpu_clock|div=1000|gov=Default|govs=Default|min=200000|max=900000|cur=400000|freqs=200 400 700 900\nZRAM|4294967296");
  window.__ctl = tuneControls().map(function (c) {
    var o = { id: c.id, read: c.readOp || c.nowOp || (c.node ? ["sysfs.read", [c.node]] : null) };
    if (c.action) { var v = c.opts ? c.opts[c.opts.length - 1][0] : (c.collect ? { on: true, c: 200, g: "x", b: 10, act: "boil" } : ""); o.act = opList(c.action(v)); }
    if (c.reset) o.undo = opList(c.reset());
    return o; });`);
const ctl = JSON.parse(a.run("JSON.stringify(__ctl)"));
const isOps = (l) => Array.isArray(l) && l.every((o) => Array.isArray(o) && typeof o[0] === "string" && Array.isArray(o[1]) && o[1].every((x) => typeof x === "string"));
const bad = ctl.filter((c) => (c.act && !isOps(c.act)) || (c.undo && !isOps(c.undo)) || (c.read && !isOps([c.read])));
ok(ctl.length > 25 && !bad.length, "every control's reading, Apply and Reset are [name, [text args]] operations (" + ctl.length + " controls)", JSON.stringify(bad.slice(0, 3)));
const used = new Set([].concat(...ctl.map((c) => [].concat(c.act || [], c.undo || [], c.read ? [c.read] : []).map((o) => o[0]))));
ok([...used].every((n) => known.has(n)), "every control's operation is one Core knows", [...used].filter((n) => !known.has(n)).join(", "));
const lock = ctl.filter((c) => c.id === "cpulock")[0].act[0];
ok(lock[0] === "sysfs.writeAll" && lock[1].join(" ") === "/sys/devices/system/cpu/cpufreq/policy0/scaling_governor performance /sys/devices/system/cpu/cpufreq/policy0/scaling_max_freq 1800000 /sys/devices/system/cpu/cpufreq/policy0/scaling_min_freq 1800000",
  "Lock clocks: the governor, max and min of each policy as sysfs.writeAll pairs from the scan", JSON.stringify(lock));
const gcap = ctl.filter((c) => c.id === "gpucap")[0].act[0];
ok(gcap[0] === "sysfs.writeAll" && gcap[1].join(" ") === "/sys/kernel/gpu/gpu_max_clock 400000", "GPU step-down: the third step from the top, in kHz like the node", JSON.stringify(gcap));
const hg = ctl.filter((c) => c.id === "heatguard")[0].act[0];
ok(hg[0] === "tune.heatguard" && hg[1].join(" ") === "110 80 30 gentle", "heat guard limits are clamped to what Core accepts before they are sent", JSON.stringify(hg));
const drop = ctl.filter((c) => c.id === "drop")[0];
ok(drop && drop.act.map((o) => o[0]).join(" ") === "tune.sync vm.dropCaches", "Drop caches: sync, then Core's typed drop_caches write", JSON.stringify(drop));
(async function () {
  a.run("window.coreUp = function () { return true; }; window.__ops = []; window.__launched = 0; window.gpLoad = function () { return []; }; window.gpSave = function () { __launched++; }; window.gpStatus = function () { return {}; }; window.gpWatchSet = function () {}; window.MeridianPhone = { openApp: function () { __launched += 10; } };"
    + "MeridianExec.op = function (op, args, cb) { __ops.push(op); var out = op === 'iso.run' ? 'MERIDIAN_REFUSED am' : op === 'rec.list' ? 'MERIDIAN_NOACCESS' : op === 'fp.policies' ? 'POL 0 0 1 2000000\\nBST Discharging' : 'MERIDIAN_REFUSED fp'; cb({ ok: false, code: 1, out: out, err: '', via: 'core' }); };");
  a.run("GHelper.play('com.example.game', { models: 'full', close: [] }); GHelper.importNew(); GHelper.fingerprint();");
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
  const ops = String(a.run("__ops.join(',')"));
  ok(ops.indexOf("iso.run") >= 0 && ops.indexOf("app.launch") < 0 && Number(a.run("__launched")) === 0, "Full offload does not open the game when Isolate is refused", ops + " launched=" + a.run("__launched"));
  ok(ops.split(",").filter((x) => x === "rec.pid").length === 0, "a refused recording list does not ask for the recorder", ops);
  ok(ops.split(",").filter((x) => x === "fp.run").length === 0, "a fingerprint listing that exits non-zero does not start a measurement", ops);
  a.run("window.__ops = []; window.__launched = 0; GHelper.state().done = {}; MeridianExec.op = function (op, args, cb) { __ops.push(op); cb({ ok: false, code: 1, out: '', err: '', via: 'none', why: 'helper off' }); }; GHelper.play('com.example.game', { models: 'full', close: [] }); GHelper.importNew();");
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  const down = String(a.run("__ops.join(',')"));
  ok(down.indexOf("iso.run") >= 0 && down.indexOf("rec.pid") < 0 && Number(a.run("__launched")) === 0, "Full offload does not open the game when Core is not there", down);
  a.run("window.__ops = []; window.__launched = 0; MeridianExec.op = function (op, args, cb) { __ops.push(op); var out = op === 'iso.run' ? 'MEMB 1000\\nSTOP com.example.other\\nMEMA 2000' : op === 'rec.list' ? '/data/local/tmp/meridian-rec/com.example.game.1.rec' : op === 'rec.pid' ? '' : op === 'rec.size' ? '12' : op === 'rec.part' ? 'H 1 com.example.game k m' : op === 'fp.policies' ? 'POL 0 0 1800000\\nBST Discharging' : 'IDLE 1\\nRUN 5 1 300 310 4000000\\nCUR 100\\nFRQ 1800000'; cb({ ok: true, code: 0, out: out, err: '', via: 'core' }); };"
    + "GHelper.play('com.example.game', { models: 'full', close: [] }); GHelper.importNew();");
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
  ok(Number(a.run("__launched")) > 0 && String(a.run("__ops.join(',')")).indexOf("rec.pid") >= 0, "a finished Isolate opens the game, and a real recording list asks for the recorder", a.run("__ops.join(',')"));
  a.run("GHelper.state().done = {}; GHelper.state().games = {}; window.__ops = [];"
    + "MeridianExec.op = function (op, args, cb) { __ops.push(op); var bad = op === 'rec.part'; cb({ ok: !bad, code: bad ? 1 : 0, out: op === 'rec.list' ? '/data/local/tmp/meridian-rec/com.example.game.1.rec' : op === 'rec.pid' ? '' : op === 'rec.size' ? '12' : 'H 1 com.example.game k m', err: '', via: 'core' }); };"
    + "GHelper.importNew();");
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
  ok(!a.run("GHelper.state().done['/data/local/tmp/meridian-rec/com.example.game.1.rec']") && Object.keys(JSON.parse(a.run("JSON.stringify(GHelper.state().games)"))).length === 0,
    "a recording part that exits non-zero is not stored as imported", a.run("JSON.stringify(GHelper.state().done)"));
  a.run("window.__ops = []; GHelper.state().fp = null;"
    + "MeridianExec.op = function (op, args, cb) { __ops.push(op); var n = __ops.filter(function (x) { return x === 'fp.run'; }).length; var bad = op === 'fp.run' && n > 1; cb({ ok: !bad, code: bad ? 2 : 0, out: op === 'fp.policies' ? 'POL 0 0 1 2000000\\nBST Discharging' : 'IDLE 1\\nRUN 5 1 300 310 4000000\\nCUR 100\\nFRQ 1800000', err: '', via: 'core' }); };"
    + "GHelper.fingerprint();");
  for (let i = 0; i < 16; i++) await new Promise((r) => setImmediate(r));
  const fpOps = String(a.run("__ops.join(',')"));
  ok(fpOps.split(",").filter((x) => x === "fp.run").length === 2 && a.run("GHelper.state().fp") == null, "a failed fingerprint run does not start the next thread or save the result", fpOps);
  /* the limits in the list follow the live reading: they stood still while the heat moved them (S26, 26 December) */
  ok(/function freshClocks\(\)/.test(src) && /box\.innerHTML = catLive\(ADV\.cat, r\); freshClocks\(\);/.test(src), "the clock limits in the list are painted with every live reading");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
