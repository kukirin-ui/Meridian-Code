/* Profile watcher ownership, permission gates and crash-safe restoration (real K.app("gaming") execution + Java/manifest contract). */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 300) : "")); if (!c) fails++; };

/* Real runtime tests on Gaming's gpStatus() and gpWatchSet() inside K.app("gaming") */
const a = K.app("gaming");
a.run(
  "window.__calls = []; window.__st = {}; window.__busWatch = null;" +
  "window.MeridianPhone = Object.assign({}, window.MeridianPhone || {}, {" +
  "  profilesStatus: function () { return JSON.stringify(window.__st); }," +
  "  profilesWatch: function (v) { window.__calls.push('local:' + v); return v === '0' ? 'off' : 'on'; }" +
  "});" +
  "window.MeridianWork = { available: function () { return '1'; }, start: function (k, op, body) { window.__calls.push('core:' + body); return 'ok'; } };" +
  "window.MeridianData = { available: function () { return '1'; } };" +
  "window.MeridianBus = Object.assign({}, window.MeridianBus || {}, { read: function (k) { return k === 'tlm.watch' ? window.__busWatch : null; }, publish: function () { return { ok: true }; } });"
);

/* Overlap detection: Core watching while local watcher or pendingRestore is active */
const ov = JSON.parse(a.run(
  "window.__st = { watch: true, active: 'com.game.a', pendingRestore: false, usageAccess: true, coreUsageAccess: true };" +
  "window.__busWatch = { data: { on: true, game: 'com.game.a', pendingRestore: false } };" +
  "JSON.stringify(gpStatus());"
));
ok(ov.overlap === true && ov.coreWatch === true && ov.handoff === true,
  "runtime gpStatus() detects Core + standalone watcher overlap instead of hiding it", ov);

/* Core pendingRestore blocks starting a new watcher */
const pr = JSON.parse(a.run(
  "window.__calls = [];" +
  "window.__st = { watch: false, active: '', pendingRestore: true, usageAccess: true, coreUsageAccess: true };" +
  "window.__busWatch = { data: { on: false, game: '', pendingRestore: false } };" +
  "var r = gpWatchSet(true);" +
  "JSON.stringify({ r: r, calls: window.__calls });"
));
ok(pr.r === false && !pr.calls.some(c => /local:1|on":true/.test(c)),
  "runtime gpWatchSet(true) refuses to start a watcher while restore is pending", pr);

/* Missing Usage Access prevents starting either Core or standalone watcher */
const noPerm = JSON.parse(a.run(
  "window.__calls = [];" +
  "window.__st = { watch: false, active: '', pendingRestore: false, usageAccess: false, coreUsageAccess: false };" +
  "window.__busWatch = { data: { on: false, game: '', pendingRestore: false } };" +
  "var r = gpWatchSet(true);" +
  "JSON.stringify({ r: r, calls: window.__calls });"
));
ok(noPerm.r === false && !noPerm.calls.some(c => /local:1|on":true/.test(c)),
  "runtime gpWatchSet(true) refuses to start when neither Core nor Gaming has Usage Access", noPerm);

/* Handoff from local watcher to Core stops local watcher first */
const ho = JSON.parse(a.run(
  "window.__calls = [];" +
  "window.__st = { watch: true, active: 'com.game.a', pendingRestore: false, usageAccess: true, coreUsageAccess: true };" +
  "window.__busWatch = { data: { on: false, game: '', pendingRestore: false } };" +
  "var r = gpWatchSet(true);" +
  "JSON.stringify({ r: r, calls: window.__calls });"
));
ok(ho.calls.indexOf("local:0") >= 0,
  "runtime gpWatchSet(true) stops previous standalone owner before Core handoff", ho);

/* Clean Core start when Core has Usage Access and no pending restore */
const coreOk = JSON.parse(a.run(
  "window.__calls = [];" +
  "window.__st = { watch: false, active: '', pendingRestore: false, usageAccess: false, coreUsageAccess: true };" +
  "window.__busWatch = { data: { on: false, game: '', pendingRestore: false } };" +
  "var r = gpWatchSet(true);" +
  "JSON.stringify({ r: r, calls: window.__calls });"
));
ok(coreOk.r === true && coreOk.calls.some(c => /core:.*"on":true/.test(c)),
  "runtime gpWatchSet(true) starts Core watcher when Core Usage Access is granted", coreOk);

/* Standalone fallback when Core lacks Usage Access but Gaming has Usage Access */
const locOk = JSON.parse(a.run(
  "window.__calls = [];" +
  "window.__st = { watch: false, active: '', pendingRestore: false, usageAccess: true, coreUsageAccess: false };" +
  "window.__busWatch = { data: { on: false, game: '', pendingRestore: false } };" +
  "var r = gpWatchSet(true);" +
  "JSON.stringify({ r: r, calls: window.__calls });"
));
ok(locOk.r === true && locOk.calls.indexOf("local:1") >= 0,
  "runtime gpWatchSet(true) starts standalone watcher when only Gaming has Usage Access", locOk);

/* Native Java & AndroidManifest ownership/restoration contracts */
const phone = R("front/gaming/src/android/java/com/meridian/shell/GamingPhone.java");
const own = R("front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java");
const core = R("core/work/src/android/java/com/meridian/core/work/Front.java");
const ui = R("front/gaming/web/index.html");
const coreManifest = R("front/core/src/android/AndroidManifest.xml");
const gamingManifest = R("front/gaming/src/android/AndroidManifest.xml");

ok(/return !p\.getBoolean\(KEY_WATCH, false\) && p\.getString\(KEY_PREV, ""\)\.length\(\) > 0/.test(own),
  "a saved owner snapshot is pending only after Watch is off");
ok(/private final Runnable restorePending/.test(own) && /if \(!restore\(\)\)[\s\S]*?handler\.postDelayed\(this, POLL_MS\)/.test(own),
  "failed restoration stays foreground and retries instead of discarding the owner snapshot");
ok(/intent == null && !prefs\(\)\.getBoolean\(KEY_WATCH, false\)/.test(own) && /handler\.post\(restorePending\)/.test(own),
  "a sticky service restart resumes restoration rather than silently enabling Watch again");
ok(/ACTION_WATCH_STOP\.equals\(action\)[\s\S]*?handler\.post\(restorePending\)[\s\S]*?return START_STICKY/.test(own),
  "Stop schedules durable restoration and keeps the service alive until it succeeds");
ok(/PendingIntent\.FLAG_UPDATE_CURRENT \| PendingIntent\.FLAG_IMMUTABLE/.test(own),
  "the profile watcher notification uses an Android 12+ immutable PendingIntent");
ok(/hasUsageAccess\(String packageName\)/.test(phone) && /hasUsageAccess\(act\.getPackageName\(\)\)/.test(phone) && /hasUsageAccess\("com\.meridian\.core"\)/.test(phone),
  "Gaming checks Usage Access separately for Gaming and Core");
ok(/o\.put\("pendingRestore", ProfileWatchService\.pendingRestore\(act\)\)/.test(phone) && /o\.put\("usageAccess", hasUsageAccess\(act\.getPackageName\(\)\)\)/.test(phone) && /o\.put\("coreUsageAccess", hasUsageAccess\("com\.meridian\.core"\)\)/.test(phone),
  "the bridge exposes restore state and both possible watcher owners' permissions");
ok(/Settings\.ACTION_USAGE_ACCESS_SETTINGS/.test(phone), "the Usage Access action opens Android's Usage Access settings");
ok(/Retry after restore/.test(ui) && /Both Core and the standalone watcher are present/.test(ui) && /Core Usage Access is granted/.test(ui),
  "Game Profiles explains pending restore, overlap and local fallback");
ok(/"gpPermUsage":"Allow Usage Access to Meridian Gaming"/.test(ui) && /"gpPermCoreUsage":"Allow Usage Access to Meridian Core"/.test(ui),
  "Game Profiles has explicit translations for both Usage Access owners");
ok(/android\.permission\.PACKAGE_USAGE_STATS/.test(coreManifest) && /android\.permission\.PACKAGE_USAGE_STATS/.test(gamingManifest) && /UsageStatsManager/.test(core),
  "both possible watcher owners declare and use UsageStats permission");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
