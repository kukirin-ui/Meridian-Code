/* Profile watcher ownership, permission gates and crash-safe restoration. */
"use strict";
const fs = require("fs"), path = require("path");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const phone = R("front/gaming/src/android/java/com/meridian/shell/GamingPhone.java");
const own = R("front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java");
const core = R("core/work/src/android/java/com/meridian/core/work/Front.java");
const ui = R("front/gaming/web/index.html");
const coreManifest = R("front/core/src/android/AndroidManifest.xml");
const gamingManifest = R("front/gaming/src/android/AndroidManifest.xml");

ok(/return !p\.getBoolean\(KEY_WATCH, false\) && p\.getString\(KEY_PREV, ""\)\.length\(\) > 0/.test(own),
  "a saved owner snapshot is pending only after Watch is off");
ok(/private final Runnable restorePending/.test(own) &&
   /if \(!restore\(\)\)[\s\S]*?handler\.postDelayed\(this, POLL_MS\)/.test(own),
  "failed restoration stays foreground and retries instead of discarding the owner snapshot");
ok(/intent == null && !prefs\(\)\.getBoolean\(KEY_WATCH, false\)/.test(own) &&
   /handler\.post\(restorePending\)/.test(own),
  "a sticky service restart resumes restoration rather than silently enabling Watch again");
ok(/ACTION_WATCH_STOP\.equals\(action\)[\s\S]*?handler\.post\(restorePending\)[\s\S]*?return START_STICKY/.test(own),
  "Stop schedules durable restoration and keeps the service alive until it succeeds");
ok(/PendingIntent\.FLAG_UPDATE_CURRENT \| PendingIntent\.FLAG_IMMUTABLE/.test(own),
  "the profile watcher notification uses an Android 12+ immutable PendingIntent");

ok(/hasUsageAccess\(String packageName\)/.test(phone) &&
   /hasUsageAccess\(act\.getPackageName\(\)\)/.test(phone) &&
   /hasUsageAccess\("com\.meridian\.core"\)/.test(phone),
  "Gaming checks Usage Access separately for Gaming and Core");
ok(/o\.put\("pendingRestore", ProfileWatchService\.pendingRestore\(act\)\)/.test(phone) &&
   /o\.put\("usageAccess", hasUsageAccess\(act\.getPackageName\(\)\)\)/.test(phone) &&
   /o\.put\("coreUsageAccess", hasUsageAccess\("com\.meridian\.core"\)\)/.test(phone),
  "the bridge exposes restore state and both possible watcher owners' permissions");
ok(/Settings\.ACTION_USAGE_ACCESS_SETTINGS/.test(phone),
  "the Usage Access action opens Android's Usage Access settings");

const watchSet = ui.slice(ui.indexOf("function gpWatchSet(on)"), ui.indexOf("/* 2.3.7: which installed apps are games."));
ok(/MeridianPhone\.profilesWatch\("0"\)/.test(watchSet) &&
   /local\.active \|\| local\.pendingRestore/.test(watchSet) &&
   /status\.coreUsageAccess/.test(watchSet) &&
   /status\.usageAccess/.test(watchSet),
  "watcher handoff stops the previous owner, waits for restore and checks the selected owner's permission");
ok(/const coreCanWatch = !!st\.coreUsageAccess/.test(ui) &&
   /st\.overlap = coreWatch && \(localWatch \|\| !!localActive \|\| pendingRestore\)/.test(ui),
  "Core and standalone watcher overlap is detected instead of hidden");
ok(/Retry after restore/.test(ui) &&
   /Both Core and the standalone watcher are present/.test(ui) &&
   /Core Usage Access is granted/.test(ui),
  "Game Profiles explains pending restore, overlap and local fallback");
ok(/"gpPermUsage":"Allow Usage Access to Meridian Gaming"/.test(ui) && /"gpPermCoreUsage":"Allow Usage Access to Meridian Core"/.test(ui),
  "Game Profiles has explicit translations for both Usage Access owners");
ok(/if \(!gpWatchSet\(!st\.watch\)\) toast\(/.test(ui) &&
   /Grant Usage Access to /.test(ui),
  "watcher start/stop failures and missing Usage Access are visible to the user");
ok(/android\.permission\.PACKAGE_USAGE_STATS/.test(coreManifest) &&
   /android\.permission\.PACKAGE_USAGE_STATS/.test(gamingManifest) &&
   /UsageStatsManager/.test(core),
  "both possible watcher owners declare and use UsageStats permission");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
