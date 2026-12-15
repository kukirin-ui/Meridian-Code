/* Parallel's Phone control on Core's typed operations (Ops.java and its script catalog Scripts.java): every reading, change,
   the live monitor and Restore send an operation name and arguments, never a script; the confirmation sheet shows those.
   node tools/check/test_stations.js front/parallel */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
const el = path.join(__dirname, "..", "..", "..", "phone", "elevation", "src", "main", "java", "meridian", "phone", "elevation");
const java = fs.readFileSync(path.join(el, "Scripts.java"), "utf8") + fs.readFileSync(path.join(el, "Ops.java"), "utf8");
const known = new Set([...java.matchAll(/add\("([a-z0-9.]+[A-Za-z0-9.]*)"/g)].map((m) => m[1])
  .concat([...java.matchAll(/"((?:sysfs|vm)\.[A-Za-z.]+)"\.equals\(op\)/g)].map((m) => m[1])));
ok(known.has("tune.clocks") && known.has("tune.keep") && known.has("tune.prime.now") && known.has("sysfs.writeAll"), "Core knows the phone page's operations");
ok(!/function phoneRun\(|coreAsync|__coreAsync|PH_PRE|PH_W\b|phGpuStep|PH_MON|PROF_FN|hgCmd|PRIME_CPU|loadTestCmd|PW_FREE|pwKeepSet|pwBenchSet/.test(src),
  "the page builds no phone script: no phoneRun, coreAsync, su prelude or script constants");

const a = K.app("parallel");
a.run("window.__sent = []; window.__answer = function (op) { return op === 'tune.clocks' ? 'P|/sys/devices/system/cpu/cpufreq/policy0|300000 900000 1500000 1800000|walt performance|1600000|1800000\\nP|/sys/devices/system/cpu/cpufreq/policy4|500000 2000000|walt|500000|2000000\\nS|1000 800 600 400 200\\n' : op === 'tune.prime.now' ? 'NOW=1\\nCPU 7' : 'NOW=done'; };"
  + "MeridianExec.op = function (op, args, cb) { __sent.push([op, args]); cb({ ok: true, code: 0, out: __answer(op), err: '', via: 'core' }); };");
a.run(String.raw`window.__ctl = phoneControls().map(function (c) {
    var v = c.opts ? c.opts[c.opts.length - 1][0] : (c.collect ? { on: true, c: 200, g: "x", b: 10, act: "boil" } : "");
    var o = { id: c.id, read: c.nowOp || null, act: null };
    if (c.prepare) c.prepare(v, function (ops) { o.act = ops; }); else o.act = c.op(v);
    return o; });`);
const ctl = JSON.parse(a.run("JSON.stringify(__ctl)"));
const isOps = (l) => Array.isArray(l) && l.every((o) => Array.isArray(o) && typeof o[0] === "string" && Array.isArray(o[1]) && o[1].every((x) => typeof x === "string"));
const bad = ctl.filter((c) => !isOps(c.act) || (c.read && !isOps([c.read])));
ok(ctl.length === 19 && !bad.length, "every control's reading and Apply are [name, [text args]] operations (" + ctl.length + ")", JSON.stringify(bad.slice(0, 3)));
const used = new Set([].concat(...ctl.map((c) => [].concat(c.act || [], c.read ? [c.read] : []).map((o) => o[0]))));
ok([...used].every((n) => known.has(n)), "every operation is one Core knows", [...used].filter((n) => !known.has(n)).join(", "));
const act = (id) => ctl.filter((c) => c.id === id)[0].act;
ok(JSON.stringify(act("cpulock")) === JSON.stringify([["sysfs.writeAll", ["/sys/devices/system/cpu/cpufreq/policy0/scaling_governor", "performance",
  "/sys/devices/system/cpu/cpufreq/policy0/scaling_max_freq", "1800000", "/sys/devices/system/cpu/cpufreq/policy0/scaling_min_freq", "1800000",
  "/sys/devices/system/cpu/cpufreq/policy4/scaling_max_freq", "2000000", "/sys/devices/system/cpu/cpufreq/policy4/scaling_min_freq", "2000000"]]]),
  "Lock CPU: top step as max and min per policy, the performance governor only where offered", JSON.stringify(act("cpulock")));
ok(JSON.stringify(act("cpucap")) === JSON.stringify([["sysfs.writeAll", ["/sys/devices/system/cpu/cpufreq/policy0/scaling_min_freq", "900000", "/sys/devices/system/cpu/cpufreq/policy0/scaling_max_freq", "900000"]]]),
  "Cap CPU: the third step from the top, the min lowered first; a policy with fewer than three steps is left alone", JSON.stringify(act("cpucap")));
ok(JSON.stringify(act("gpulock")) === JSON.stringify([["sysfs.writeAll", ["/sys/kernel/gpu/gpu_max_clock", "1000000", "/sys/kernel/gpu/gpu_min_clock", "1000000"]]]),
  "Lock GPU: Samsung's MHz table written in kHz, max and min", JSON.stringify(act("gpulock")));
ok(JSON.stringify(act("gpucap")) === JSON.stringify([["sysfs.writeAll", ["/sys/kernel/gpu/gpu_max_clock", "600000"]]]), "Cap GPU: third step from the top", JSON.stringify(act("gpucap")));
ok(JSON.stringify(act("prime")) === JSON.stringify([["sysfs.write", ["/sys/devices/system/cpu/cpu7/online", "0"]]]), "Top core: the core tune.prime.now measured, written with sysfs.write", JSON.stringify(act("prime")));
ok(JSON.stringify(act("guard")) === JSON.stringify([["tune.heatguard", ["110", "80", "30", "gentle"]]]), "heat guard limits are clamped to what Core accepts", JSON.stringify(act("guard")));
ok(JSON.stringify(act("restore")) === JSON.stringify([["tune.resetAll", []], ["sysfs.restoreAll", []]]), "Restore: Core's reset, then every value Core kept put back");
/* the page's stand-in browser has no DOM, so the sheet is checked on a small stand-in document */
a.run("window.__els = {}; document = { getElementById: function (id) { return __els[id] || (__els[id] = { id: id, innerHTML: '', hidden: true }); } };"
  + "window.__ran = 0; phAsk('Lock', 'why', [['sysfs.writeAll', ['/sys/x', '1']], ['tune.sync', []]], function () { __ran++; });");
const sheet = String(a.run("__els.sheet.innerHTML"));
ok(/<pre class="cmdline">sysfs\.writeAll \/sys\/x 1\ntune\.sync<\/pre>/.test(sheet) && !/<textarea|contenteditable/.test(sheet) && Number(a.run("__ran")) === 0,
  "the sheet shows the operations, cannot be edited, and runs nothing before Run", sheet.slice(0, 300));
a.run("__els.phaskrun.onclick()");
ok(Number(a.run("__ran")) === 1 && a.run("__els.sheet.hidden") === true, "Run closes the sheet and runs them");
a.run("__sent.length = 0; window.__mon = null; phoneOps([['tune.mon', []], ['tune.thr', []]], function (o) { __mon = o; });");
ok(a.run("JSON.stringify(__sent.map(function (x) { return x[0]; }))") === '["tune.mon","tune.thr"]', "the monitor reads tune.mon then tune.thr");
a.run("__sent.length = 0; var _pop = MeridianExec.op; MeridianExec.op = function (op, args, cb) { __sent.push([op, args]); cb({ ok: false, code: 1, out: 'MERIDIAN_REFUSED scaling_governor', err: '', via: 'core' }); }; phoneOps([['tune.resetAll', []], ['sysfs.restoreAll', []]], function () {}); MeridianExec.op = _pop;");
ok(a.run("JSON.stringify(__sent.map(function (x) { return x[0]; }))") === '["tune.resetAll"]', "a refused phone step does not start the next", a.run("JSON.stringify(__sent)"));
a.run("__sent.length = 0; MeridianExec.op = function (op, args, cb) { __sent.push([op, args]); cb({ ok: false, code: 1, out: 'permission denied', err: '', via: 'core' }); }; phoneOps([['tune.resetAll', []], ['sysfs.restoreAll', []]], function (o) { window.__held = o; });");
ok(a.run("JSON.stringify(__sent.map(function (x) { return x[0]; }))") === '["tune.resetAll"]' && a.run("__held") === "permission denied", "a non-zero phone step does not start the next and is not dropped", a.run("JSON.stringify(__sent)") + " | " + a.run("__held"));
a.run("__sent.length = 0; window.__both = null; MeridianExec.op = function (op, args, cb) { __sent.push([op, args]); cb({ ok: true, code: 0, out: 'NOW=ok', err: '', via: 'core' }); }; phoneOps([['tune.resetAll', []], ['sysfs.restoreAll', []]], function (o) { __both = o; });");
ok(a.run("JSON.stringify(__sent.map(function (x) { return x[0]; }))") === '["tune.resetAll","sysfs.restoreAll"]' && a.run("__both") === "NOW=ok\nNOW=ok", "two accepted steps still both run", a.run("__both"));
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
