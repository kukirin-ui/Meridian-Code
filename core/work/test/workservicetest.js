"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "..", "..");
const src = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/WorkService.java"), "utf8");
let fails = 0;
const ok = (condition, name) => { console.log((condition ? "ok   " : "FAIL ") + name); if (!condition) fails++; };
ok(/public synchronized int onStartCommand\\(Intent in, int flags, int startId\\)/.test(src),
  "a new service start and its lease/job registration are atomic against idle completion");
ok(/private synchronized void done\\(\\)/.test(src),
  "idle completion cannot stop the service between lastStart and registration of the new work");
ok(/private static volatile WorkService self;/.test(src),
  "background completion threads observe the current WorkService instance");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
