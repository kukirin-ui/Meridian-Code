/* Gaming's tuning on Core's typed operations (Ops.java): the scan, a sysfs control's read, write and reset send an
   operation name and arguments, never a script. node tools/check/test_stations.js front/gaming */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
ok(!/function tuneWrite\(|function tuneRestore\(|function tuneProbeCmd\(/.test(src), "the page no longer builds the scan, write or restore scripts");
ok(/gameOp\("tune\.probe", \[\], onProbe\)/.test(src), "the scan is tune.probe");
ok(/gameOp\("sysfs\.read", \[read\]/.test(src), "a control's value is read with sysfs.read");
ok(/gameOp\("sysfs\.write", \[c\.node, String\(val\)\], applied\)/.test(src), "Apply on a sysfs control is sysfs.write with the path and the value");
ok(/gameOp\("sysfs\.restore", \[c\.node\], restored\)/.test(src), "Reset on a sysfs control is sysfs.restore");
ok(/readOp: \["gpu\.info", \[\]\]/.test(src) && !/PW_GPUINFO/.test(src), "the GPU card is the gpu.info reading; the page keeps no copy of its script");
ok(/gameOp\("sysfs\.restoreAll", \[\]/.test(src), "Reset all also puts back every value Core kept (sysfs.restoreAll)");
const a = K.app("gaming");
a.run("window.__sent = []; MeridianExec.op = function (op, args, cb, o) { __sent.push([op, args, !!(o && o.live)]); cb({ ok: true, code: 0, out: '0=performance', err: '', via: 'core' }); }");
a.run("window.__got = null; gameOp('sysfs.read', ['/sys/devices/system/cpu/cpufreq/policy0/scaling_governor'], function (o) { __got = o; })");
const sent = JSON.parse(a.run("JSON.stringify(__sent)"));
ok(sent.length === 1 && sent[0][0] === "sysfs.read" && sent[0][1][0] === "/sys/devices/system/cpu/cpufreq/policy0/scaling_governor", "gameOp sends the name and the arguments", JSON.stringify(sent));
ok(/0=performance\nexit 0/.test(String(a.run("__got"))), "the answer comes back in the tuning screen's text shape", a.run("__got"));
ok(!/opLevel|\[\s*"(?:root|shell)",/.test(src), "the page sends no shell or root level: the helper writes the file itself");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
