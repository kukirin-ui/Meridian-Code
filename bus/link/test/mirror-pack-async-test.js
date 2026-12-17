const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../../..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const ok = (v, m) => { if (!v) { console.error("FAIL " + m); process.exitCode = 1; } };
const data = read("bus/link/src/android/java/com/meridian/port/Data.java");
const snapshot = read("bus/link/src/main/java/meridian/bus/link/VersionedSnapshot.java");
const snapshotTest = read("bus/link/src/test/java/meridian/bus/link/VersionedSnapshotTest.java");
const mirror = read("library/mirror/src/android/java/com/meridian/core/mirror/MirrorApi.java");
const core = read("front/core/src/android/java/com/meridian/core/CoreActivity.java");
const app = read("front/core/src/android/java/com/meridian/core/CoreApp.java");
const page = read("front/core/web/core-page.js");
const knowledge = read("library/pack/web/meridian-knowledge.js");
const mock = read("front/core/web/mock-core.js");

const sectionStart = data.indexOf("@JavascriptInterface public String mirrorSection(String name)");
const sectionEnd = data.indexOf("private static int packVersion", sectionStart);
const sectionMethod = data.slice(sectionStart, sectionEnd);
const cacheStart = data.indexOf("private static void schedulePackSectionLocked");
const cacheEnd = data.indexOf("private static final Object MIRROR_MEMORY", cacheStart);
const cacheWorker = data.slice(cacheStart, cacheEnd);
const bindingStart = data.indexOf("private void end(boolean ok)");
const bindingEnd = data.indexOf("private static boolean fetch", bindingStart);
const bindingEndMethod = data.slice(bindingStart, bindingEnd);
const fetchStart = data.indexOf("private static boolean fetch");
const fetchEnd = data.indexOf("\n        }\n    }", fetchStart);
const fetchMethod = data.slice(fetchStart, fetchEnd);
const indexStart = mirror.indexOf("public static String index()");
const indexEnd = mirror.indexOf("public static String section", indexStart);
const indexMethod = mirror.slice(indexStart, indexEnd);

ok(data.includes("MIRROR_SECTION.execute") && data.includes("meridian-mirror-section") && /setDaemon\(true\)/.test(data),
  "large pack section extraction has a dedicated daemon worker");
ok(/mirrorPack\.beginVersion\(version\)/.test(data) && /schedulePackSectionLocked\(version, web\)/.test(data),
  "mirror index detects pack-version changes and schedules background extraction");
ok(sectionMethod.includes('if ("pack".equals(name))') && sectionMethod.includes("mirrorPack.take(expected)") &&
  sectionMethod.includes("mirrorPack.expectedVersion()") && sectionMethod.includes("schedulePackSectionLocked"),
  "pack reads consume only a version-matched cached result or return an empty pending result");
ok(cacheWorker.includes("MIRROR_SECTION.execute") && cacheWorker.includes('MirrorLayout.section(source, "pack")') &&
  cacheWorker.includes("mirrorBuf == source") && cacheWorker.includes("mirrorPack.isExpected(version)") &&
  cacheWorker.includes("synchronized (MIRROR_MEMORY)") && cacheWorker.includes("Thread.sleep(120L)") &&
  cacheWorker.includes("packVersion(meridian.bus.ports.MirrorLayout.index(source)) == version) value = snapshot") &&
  cacheWorker.includes("synchronized (Data.class) { current = mirrorBuf == source && mirrorPack.isExpected(version); }\n                            if (!current) break;") &&
  cacheWorker.indexOf("synchronized (Data.class)") < cacheWorker.indexOf('MirrorLayout.section(source, "pack")'),
  "background extraction retries the sequence lock, rechecks version after copy and avoids the bridge monitor");
ok(fetchMethod.includes("synchronized (MIRROR_MEMORY)") && fetchMethod.includes("mirrorPack.invalidate()"),
  "a remap waits for an active snapshot read and invalidates the previous version cache");
ok(snapshot.includes("beginVersion") && snapshot.includes("beginLoad") && snapshot.includes("complete") &&
  snapshot.includes("take") && snapshot.includes("invalidate") &&
  snapshotTest.includes("staleWorkerCannotPublishOrClearANewerVersionsLoad") &&
  snapshotTest.includes("concurrentVersionChangeCannotBeUndoneByOldWorker"),
  "the pure-Java snapshot gate has JVM tests for one-shot delivery, retries, remap and stale-worker races");
ok(bindingEndMethod.includes("meridian-mirror-ready") && cacheWorker.includes("meridian-pack-ready"),
  "mapping and pack-cache completion notify the knowledge reader without polling a huge section");
ok(/"knowledge\.pack"\.equals\(m\)/.test(core) && /meridian-core-pack-state/.test(core) &&
  /packState\.execute\(job\)/.test(core) && /packState\.shutdownNow\(\)/.test(core) &&
  /case "knowledge\.pack": return MirrorApi\.section\("pack"\)/.test(core),
  "Core treats the large pack response as long work and serves the already-built mirror section");
ok(app.includes('MirrorApi.text("pack", Pack::text);') && app.includes("MirrorApi.queue();"),
  "Core starts the mirror writer after registering the pack section");
ok(/if \(version\(\) == 0\) queue\(\)/.test(indexMethod) && !/refresh\(\)/.test(indexMethod),
  "MirrorApi.index never performs the full pack refresh synchronously");
ok(page.includes('start("knowledge.pack", {}, function (raw)') && page.includes('}, true);') &&
  page.includes('MeridianCore.call("mirror.index", "{}")') && !page.includes('MeridianCore.call("knowledge.pack"'),
  "Core page fetches the raw pack asynchronously and uses only the small mirror index synchronously");
ok(knowledge.includes('meridian-mirror-ready') && knowledge.includes('meridian-pack-ready') && knowledge.includes("look(true)"),
  "shared knowledge reader retries when the mirror or pack becomes ready");
ok(mock.includes('method === "mirror.index"') && mock.includes('method === "knowledge.pack"'),
  "mock Core preserves the asynchronous mirror and pack contracts");

if (!process.exitCode) console.log("all mirror pack async checks passed");
