"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const page = read("front/shell/src/android/java/meridian/front/shell/Page.java");
const host = read("front/shell/src/android/java/com/meridian/shell/MainActivity.java");
let failed = 0;
function check(ok, name) { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) failed++; }
check(/implements AutoCloseable/.test(page) && /AtomicBoolean closed/.test(page) && /void close\(\)\s*\{\s*closed\.set\(true\)/.test(page),
  "Page has an idempotent close state for its Activity owner");
check(/if \(!alive\(\) \|\| js == null\) return/.test(page) && /act\.runOnUiThread\(\(\) -> \{\s*if \(!alive\(\)\) return/.test(page),
  "Page rejects dead owners before queueing and rechecks after UI-thread dispatch");
check(/!act\.isFinishing\(\) && !act\.isDestroyed\(\)/.test(page),
  "Page liveness includes finishing/destroyed Activity state");
check(/if \(page != null\) page\.close\(\)/.test(host) && /onDestroy\(\)[\s\S]*?page\.close\(\)/.test(host),
  "MainActivity closes Page before dependent bridge teardown");
check(/public void signal\(\) \{ if \(page == null \|\| !page\.alive\(\)\)/.test(host) &&
  /if \(page != null && page\.alive\(\)\) web\.evaluateJavascript/.test(host),
  "network and link notifications suppress callbacks after WebView teardown");
check(/v -> \{ if \(page == null \|\| !page\.alive\(\)\) return;/.test(host),
  "late asynchronous Back result is discarded after the Page has closed");
check(!host.includes("page.close();\\n        if (family") && /page\.close\(\);\s*\n\s*if \(family != null\) family\.close\(\)/.test(host),
  "MainActivity teardown statements are valid separate Java source lines");
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
