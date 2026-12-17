/* CoreAsync is the shared family-app client for Core's privileged service. */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const src = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/shell/CoreAsync.java"), "utf8");

assert(src.includes("import meridian.bus.link.BoundedCalls;"), "CoreAsync reuses the shared queue owner");
assert(src.includes('BoundedCalls.lane("MeridianCoreAsync-run", 1, 1, 16)'), "normal Core operations use one bounded worker and finite queue");
assert(src.includes('BoundedCalls.lane("MeridianCoreAsync-live", 1, 1, 4)'), "live reads have a separate bounded lane");
assert(src.includes('BoundedCalls.lane("MeridianCoreAsync-state", 1, 1, 1)'), "state refresh has its own single-slot lane");
assert(!src.includes("Executors.newSingleThreadExecutor") && !/\.execute\(/.test(src), "CoreAsync must not retain unbounded executor submission paths");
assert((src.match(/BoundedCalls\.start\(/g) || []).length === 3, "all async work enters a bounded lane and can return a busy response");
assert(src.includes("Core is busy; try again."), "a full lane returns a retryable result instead of growing the queue");
assert(src.includes("MAX_ARGS_JSON_CHARS = 32768") && src.includes("MAX_ARGS = 64") && src.includes("MAX_ARG_CHARS = 4096"),
  "typed operation payload size and argument count are bounded before JSON parsing");
assert(src.includes("MAX_CONFIRM_CHARS = 32768") && src.includes("title.length() > 160"),
  "native confirmation dialog content is bounded before display");
assert(src.includes("if (!web.post(") && src.includes("isDestroyed()"), "a failed UI post or destroyed Activity releases the one-shot confirmation token");
console.log("all passed");
