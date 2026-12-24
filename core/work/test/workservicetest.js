"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "..", "..");
const src = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/WorkService.java"), "utf8");
const watch = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/GameWatch.java"), "utf8");
const termux = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/TermuxRunner.java"), "utf8");
let fails = 0;
const ok = (condition, name) => { console.log((condition ? "ok   " : "FAIL ") + name); if (!condition) fails++; };
/* one decision for every job: the router is asked in one place, with the choice among running models, and a choice starts nothing */
ok((src.match(/\.resolve\(/g) || []).length === 1 && /resolve\(job, app, verified, PROBE, breaker, now, new Choice\(pick, image, tokens, WorkService::seat, rec\)\.weighed\(need\)\)/.test(src),
  "every job's port is decided in WorkService.decide");
ok(/if \(r\.mayWake\(\)\) \{\s*String eng = engine\(\);/.test(src) && !/if \(r\.none\(\)\) \{\s*String eng/.test(src), "a server is started only when nothing runs for the job, never because of a choice");
ok(/router\.after\(job, order, port,/.test(src), "after a failed answer the job goes on in the order it was decided in");
ok(!/wake|TermuxRunner|start\(/i.test(fs.readFileSync(path.join(ROOT, "engine/router/src/main/java/meridian/engine/router/Choice.java"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*/g, "")), "the choice itself has no way to start or stop a server");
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
ok(/if \(watch\.recover\(\)\) foreground\("Restoring game settings"\)/.test(src),
  "Core checks the durable watcher snapshot during service creation, before accepting another profile request");
ok(/private int continuation\(\) \{ return watch != null && watch\.running\(\) \? START_STICKY : START_NOT_STICKY; \}/.test(src) &&
   /return continuation\(\);/.test(src),
  "the WorkService remains sticky while an active watcher or restore owns it, and becomes non-sticky when idle");
ok(/boolean recover\(\)[\s\S]*?boolean resume = wanted\(\), snapshot = hasSavedSnapshot\(\)/.test(watch) &&
   /state\(false, saved\.length\(\) > 0 \? saved : "unknown", true\)/.test(watch) &&
   /h\.post\(restorePending\)/.test(watch),
  "a restarted Core restores a durable owner snapshot before it can apply a new game profile");
ok(/FamilyDataProvider\.write\(s, "core", "watch\.enabled", value \? "1" : "0"\)/.test(watch) &&
   /wanted\(false\);/.test(watch) && /wanted\(true\);/.test(watch),
  "explicit Watch intent survives a Core process restart without confusing Stop with recovery");
ok(watch.includes("private volatile boolean on, guarded, modelsMoved, pendingRestore, resumeAfterRestore;"),
  "watcher recovery state is declared and visible across Core threads");
ok(watch.includes('.put("pendingRestore", pendingRestore)'),
  "tlm.watch publishes explicit pending-restore ownership to Gaming and Core consumers");
ok(/TermuxCancellation\.begin\(app \+ ":" \+ id\)/.test(src) && /TermuxCancellation\.finish\(key\)/.test(src),
  "every WorkService job opens and closes an explicit cancellation lifecycle");
ok(/TermuxCancellation\.cancel\(key\)/.test(src),
  "a cancel request is recorded even before Termux has published its process id");
ok(/WorkService\.cancellationRequested\(key\)/.test(termux) && /if \(WorkService\.cancellationRequested\(key\)\) cancel\(c, key\)/.test(termux),
  "a late Termux PID is immediately terminated when cancellation arrived before its PID event");
ok(/out\.cancelled = key != null && \(WorkService\.cancellationRequested\(key\)/.test(termux),
  "the streamed result retains cancellation state even when no PID was received");
ok(/r\.cancelled \? "cancelled" : r\.err\.length\(\) > 0 \? "error" : "done"/.test(src),
  "a cancelled stream reports cancelled instead of a connection-timeout error");
ok(/if \(key != null && WorkService\.cancellationRequested\(key\)\) \{ out\.cancelled = true; return out; \}/.test(termux),
  "a cancellation queued before the worker starts prevents Termux from launching the script");
ok(/if \(key != null && WorkService\.cancellationRequested\(key\)\) \{\s*out\.cancelled = true;\s*ss\.close\(\);\s*return out;/.test(termux),
  "a cancellation received after channel setup but before RUN_COMMAND also prevents launch");
const appliedAt = watch.indexOf('"Profile applied: "');
const activeStateAt = watch.lastIndexOf("state(on, p, false);", appliedAt);
ok(appliedAt >= 0 && activeStateAt >= 0,
  "a successfully applied profile clears pendingRestore while Core continues watching");
const watchSetStart = watch.indexOf("void set(boolean want)");
const watchRestoreStart = watch.indexOf("private final Runnable restorePending");
const watchTickStart = watch.indexOf("private final Runnable tick", watchRestoreStart);
const watchSetBlock = watch.slice(watchSetStart, watchRestoreStart);
const watchRestoreBlock = watch.slice(watchRestoreStart, watchTickStart);
const pendingStart = watchSetBlock.indexOf("if (h != null)");
const resumeStart = watchSetBlock.indexOf("resumeAfterRestore = true;", pendingStart);
ok(pendingStart >= 0 && resumeStart > pendingStart,
  "a Start request during pending restoration is remembered instead of being discarded");
const emptyOwner = watchRestoreBlock.indexOf("if (saved.length() == 0)");
const resumeBranch = watchRestoreBlock.indexOf("if (resumeAfterRestore)", emptyOwner);
const resumeTick = watchRestoreBlock.indexOf("me.postDelayed(tick, POLL_MS);", resumeBranch);
const finishAfterRestore = watchRestoreBlock.indexOf("finishStop();", resumeBranch);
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
ok(/!Double\.isFinite\(guardC\)/.test(watch) && /!Double\.isFinite\(t\)/.test(watch),
  "battery guard ignores missing, NaN and infinite thresholds/readings instead of applying a fabricated thermal cap");
ok(/resumeAfterRestore = true/.test(watch) && /state\(false, saved, true\)/.test(watch) &&
   /state\(true, "", false\)/.test(watch),
  "a failed game transition pauses the watcher, restores its owner snapshot, then resumes polling");
ok(/modelsMoved \|\| TermuxRunner\.installed\(s\)/.test(watch) &&
   /static boolean installed\(Context c\)/.test(termux),
  "legacy snapshots can restore Termux model posture after Core process restart");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
