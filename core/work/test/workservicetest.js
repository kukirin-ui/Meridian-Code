"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "..", "..");
const src = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/WorkService.java"), "utf8");
const watch = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/GameWatch.java"), "utf8");
const termux = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/TermuxRunner.java"), "utf8");
let fails = 0;
const ok = (condition, name) => { console.log((condition ? "ok   " : "FAIL ") + name); if (!condition) fails++; };
ok(/public synchronized int onStartCommand\(Intent in, int flags, int startId\)/.test(src),
  "a new service start and its lease/job registration are atomic against idle completion");
ok(/private synchronized void done\(\)/.test(src),
  "idle completion cannot stop the service between lastStart and registration of the new work");
ok(/private static volatile WorkService self;/.test(src),
  "background completion threads observe the current WorkService instance");
ok(/watch\.restoring\(\) \? "Restoring game settings"/.test(src) && /void watchFinished\(\) \{ done\(\); \}/.test(src),
  "Core keeps the foreground service alive until the game profile restore worker completes");
ok(!/onDestroy\(\)\s*\{\s*if \(watch\.running\(\)\) watch\.set\(false\)/.test(src),
  "service teardown does not enqueue a restore and immediately destroy its owner");
ok(/private volatile boolean on, guarded, modelsMoved, pendingRestore, resumeAfterRestore;/.test(watch),
  "watcher recovery state is declared and visible across Core threads");
const appliedAt = watch.indexOf('"Profile applied: "');
const activeStateAt = watch.lastIndexOf("state(on, p, false);", appliedAt);
ok(appliedAt >= 0 && activeStateAt >= 0,
  "a successfully applied profile clears pendingRestore while Core continues watching");
ok(/\.put\("pendingRestore", pendingRestore\)/.test(watch),
  "tlm.watch publishes explicit pending-restore ownership to Gaming and Core consumers");
const setStart = watch.indexOf("void set(boolean want)");
const restoreStart = watch.indexOf("private final Runnable restorePending");
const tickStart = watch.indexOf("private final Runnable tick", restoreStart);
const setBlock = setStart >= 0 && restoreStart > setStart ? watch.slice(setStart, restoreStart) : "";
const restoreBlock = restoreStart >= 0 && tickStart > restoreStart ? watch.slice(restoreStart, tickStart) : "";
const hPendingStart = setBlock.indexOf("if (h != null)");
const hResume = setBlock.indexOf("resumeAfterRestore = true;", hPendingStart);
ok(hPendingStart >= 0 && hResume > hPendingStart,
  "a Start request during pending restoration is remembered instead of being discarded");
const emptyOwner = restoreBlock.indexOf("if (saved.length() == 0)");
const resumeBranch = restoreBlock.indexOf("if (resumeAfterRestore)", emptyOwner);
const resumeTick = restoreBlock.indexOf("me.post(tick);", resumeBranch);
const finishAfterRestore = restoreBlock.indexOf("finishStop();", resumeBranch);
ok(emptyOwner >= 0 && resumeBranch > emptyOwner && resumeTick > resumeBranch && finishAfterRestore > resumeTick,
  "a restart resumes watching after restore even when there was no active profile snapshot");


ok(/savedPackage\(\)/.test(watch) && /watch\.prev/.test(watch) && /hasSavedSnapshot\(\)/.test(watch),
  "a restarted watcher reconciles its durable owner snapshot instead of relying only on in-memory package state");
ok(/!was\.ok \|\| was\.code != 0 \|\| !more\.ok \|\| more\.code != 0/.test(watch),
  "profile application refuses to proceed without a valid owner settings snapshot");
ok(/!screen\.ok \|\| screen\.code != 0/.test(watch) && /!posture\.ok \|\| posture\.code != 0/.test(watch),
  "profile is not marked active when either shell operation exits unsuccessfully");
ok(/!restored\.ok \|\| restored\.code != 0/.test(watch) && /saved snapshot was retained/.test(watch),
  "failed owner-setting restore preserves the only recovery snapshot");
ok(/resumeModels\(modelsRequested\)/.test(watch) && /TermuxRunner\.stream\(s, null, GamePosture\.termuxLeave\(\)/.test(watch),
  "model resume is confirmed through Termux before the recovery snapshot is cleared");
ok(/set -e;/.test(watch) && /applied\.code != 0/.test(watch),
  "multi-command profile and heat-guard shell paths propagate intermediate failures");
ok(/resumeAfterRestore = true/.test(watch) && /state\(false, saved, true\)/.test(watch) &&
   /state\(true, "", false\)/.test(watch),
  "a failed game transition pauses the watcher, restores its owner snapshot, then resumes polling");
ok(/modelsMoved \|\| TermuxRunner\.installed\(s\)/.test(watch) &&
   /static boolean installed\(Context c\)/.test(termux),
  "legacy snapshots can restore Termux model posture after Core process restart");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
