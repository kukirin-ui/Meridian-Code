/* The Android Lab's own self-check (MeridianAndroidLab.selfCheck), run inside Parallel's real page with every other part
   around it (the Sandbox, Diagnose, Repro Lab handed in through kernel/page).   node lab/android/test/selfchecktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const a = K.app("parallel");
const r = a.run("(function () { var x = window.MeridianAndroidLab.selfCheck(); return JSON.stringify({ ok: x.ok, failed: x.failed }); })()");
const o = JSON.parse(r);
console.log((o.ok ? "ok   " : "FAIL ") + "the Android Lab's self-check passes in Parallel" + (o.ok ? "" : "  | " + JSON.stringify(o.failed)));
process.exit(o.ok ? 0 : 1);
