/* Smart profiles: one plan for the screen (hardware/profiles ProfilePlan), whoever applies it. Standalone Gaming writes it
   with Android's API, connected Core through its helper; the owner's settings are saved once a game. JVM: ProfilePlanTest.
   node tools/check/test_stations.js front/gaming */
"use strict";
const fs = require("fs"), path = require("path");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const own = R("front/gaming/src/android/java/com/meridian/shell/ProfileWatchService.java"), core = R("core/work/src/android/java/com/meridian/core/work/GameWatch.java");
const phone = R("front/gaming/src/android/java/com/meridian/shell/GamingPhone.java");
ok(/ProfilePlan\.settings\(/.test(own) && /Settings\.System\.putInt\(store\.getContentResolver\(\), e\.getKey\(\), e\.getValue\(\)\)/.test(own), "standalone: Gaming writes the one plan with Android's own API");
ok(/ProfilePlan\.shell\(ProfilePlan\.settings\(/.test(core) && !/settings put system screen_brightness_mode "\)/.test(core), "connected: Core writes the same plan through its helper");
ok(!/0x3a98|Math\.max\(10000, prof/.test(own + core), "no second set of limits left in either watcher");
ok(/ProfilePlan\.keep\(savedFor, pkg\)/.test(own), "standalone saves the owner's settings once a game (a restart mid-game keeps them)");
ok(/ProfileWatchState\.needsRestore\(savedFor, pkg, next != null\)/.test(own), "a restarted watcher reconciles its persisted active profile against the foreground package");
ok(/eventCursor > 0[\s\S]*BOOTSTRAP_WINDOW_MS/.test(own) && /foregroundState\.resumed\(pkg, activity\)/.test(own) && /foregroundState\.paused\(pkg, activity\)/.test(own), "foreground events are retained between polls instead of expiring after 60 seconds");
ok(/EVENT_DEVICE_SHUTDOWN/.test(own) && /foregroundState\.clear\(\)/.test(own), "device shutdown clears stale foreground activity state");
ok(/if \(prefs\(\)\.getBoolean\(KEY_WATCH, false\)\) handler\.postDelayed/.test(own), "stopped watcher does not reschedule its polling loop");
ok(/if \(!apply\(pkg\)\)/.test(own) && /return false;/.test(own), "transient profile-apply failures remain retryable instead of marking the game current");
ok(/if \(!restore\(\)\)/.test(own) && /displaySet/.test(own) && /dndSet/.test(own), "a refused restore keeps the original settings snapshot and does not apply another profile");
ok(/GameModeSnapshot\.currentMode\(listed\)/.test(own) && /GameModeSnapshot\.restoreMode\(prev\.optString\("gameMode", "standard"\)\)/.test(own), "standalone restores the previously active Game Mode instead of always forcing standard");
ok(/sp\.edit\(\)\.putBoolean\("watch_on", was\)\.apply\(\)/.test(phone) && /return "fail";/.test(phone), "a failed start/stop request rolls back the persisted watcher preference");
ok(/function gpWatchSet\(on\)[\s\S]*?status\.coreUsageAccess[\s\S]*?MeridianPhone\.profilesWatch\("1"\)/.test(R("front/gaming/web/index.html")), "connected, Core owns watching when it has Usage Access; Gaming is the permission-gated fallback");

ok(/final AtomicBoolean stopped = new AtomicBoolean\(false\)/.test(phone) && /if \(!stopped\.compareAndSet\(false, true\)\) return;/.test(phone), "GamingPhone stop is idempotent and closes its bridge lifecycle");
ok(/private void stopBench\(\)[\s\S]*?bench\.abort\.set\(true\);[\s\S]*?bench\.status = "aborted";[\s\S]*?Thread worker = benchWorker;[\s\S]*?worker\.interrupt\(\)/.test(phone), "Activity teardown aborts the native benchmark and publishes an aborted status");
ok(/downloadsConnection\.getAndSet\(null\)/.test(phone) && /connection\.disconnect\(\)/.test(phone) && /downloadsBusy\.compareAndSet\(false, true\)/.test(phone), "release downloads have a single worker and disconnect their active HTTP request on teardown");
ok(/saveOutput\.getAndSet\(null\)/.test(phone) && /savePending\.compareAndSet\(false, true\)/.test(phone) && /savePending\.set\(false\)/.test(phone), "benchmark-card export tracks its pending picker and closes its output stream on teardown");
const gamingWeb = R("front/gaming/web/index.html");
ok(/askOp\('Confirm Isolate'[\s\S]*gameOp\('iso\.run'/.test(gamingWeb), "Isolate requires explicit confirmation before Core force-stop operations");
ok(/force-stop other running apps[\s\S]*may lose unsaved work/.test(gamingWeb), "Isolate confirmation explains the impact on other running apps");

/* Permission preflight: do not partially apply a profile when one requested setting is unavailable. */
ok(/Preflight every requested permission[\s\S]*?if \(!plan\.isEmpty\(\) && !Settings\.System\.canWrite\(store\)\) return false;[\s\S]*?if \(prof\.optBoolean\("dnd", false\) && \(nm == null \|\| !nm\.isNotificationPolicyAccessGranted\(\)\)\) return false;[\s\S]*?if \(!plan\.isEmpty\(\)\) \{[\s\S]*?prev\.put\("displaySet", true\);/.test(own),
  "profile settings and Do Not Disturb permissions are checked before any setting is changed");

ok(/function gpCore\(\) \{ return !!\(window\.MeridianWork && window\.MeridianData && window\.MeridianBus\)/.test(R("front/gaming/web/index.html")),
  "Core owns shared game profiles only when its typed bus is available");
ok(/if \(coreAvailable && status\.coreWatch\)[\s\S]*?MeridianWork\.start\("watch", "watch", JSON\.stringify\(\{ on: false \}\)\)[\s\S]*?Core restoration is asynchronous[\s\S]*?return false;\s*\}[\s\S]*?if \(!status\.usageAccess\) return false;[\s\S]*?MeridianPhone\.profilesWatch\("1"\)/.test(R("front/gaming/web/index.html")),
  "Gaming defers standalone fallback to a later request after Core's asynchronous owner restore");
ok(/corePendingRestore = !!\(w && w\.data\.pendingRestore\) \|\| \(!coreWatch && !!rawCoreGame\)/.test(R("front/gaming/web/index.html")) &&
   /status\.pendingRestore \|\| status\.corePendingRestore/.test(R("front/gaming/web/index.html")),
  "Gaming consumes Core's explicit restore-pending ownership state and refuses to start an overlapping watcher");
ok(/gpSave\(list\) === false[\s\S]*?game was not launched/.test(R("front/gaming/web/gaming-helper.js")) &&
   /!W\.gpWatchSet\(true\)[\s\S]*?game was not launched/.test(R("front/gaming/web/gaming-helper.js")),
  "Smart Gaming launches a game only after profile persistence and watcher startup succeed");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
