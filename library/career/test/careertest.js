"use strict";
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "../web/meridian-career.js"), "utf8");
const ctx = { URL, console };
ctx.window = ctx;
vm.runInNewContext(src, ctx);
const C = ctx.MeridianCareer;
const good = {
  id: "SOFTWARE.ANDROID_DEVELOPER", title: "Android Developer", version: "1.0.0",
  sources: [{ id: "SRC-KOTLIN", title: "Kotlin documentation", url: "https://kotlinlang.org/docs/" }],
  competencies: [
    { id: "SOFTWARE.ANDROID_DEVELOPER.KOTLIN", title: "Kotlin foundations", description: "Use core Kotlin language features.", level: "L1", status: "verified", source_ids: ["SRC-KOTLIN"], prerequisites: [] },
    { id: "SOFTWARE.ANDROID_DEVELOPER.COROUTINES", title: "Coroutines", description: "Apply structured concurrency.", level: "L2", status: "provisional", source_ids: ["SRC-KOTLIN"], prerequisites: ["SOFTWARE.ANDROID_DEVELOPER.KOTLIN"], evidence: ["Reviewed code", "Automated tests"] }
  ]
};
assert.strictEqual(C.validate(good).ok, true);
const missing = JSON.parse(JSON.stringify(good));
missing.competencies[1].prerequisites = ["SOFTWARE.MISSING"];
assert(C.validate(missing).errors.some(x => x.includes("missing prerequisite")));
const cycle = JSON.parse(JSON.stringify(good));
cycle.competencies[0].prerequisites = ["SOFTWARE.ANDROID_DEVELOPER.COROUTINES"];
assert(C.validate(cycle).errors.some(x => x.includes("cycle")));
const badUrl = JSON.parse(JSON.stringify(good));
badUrl.sources[0].url = "javascript:alert(1)";
assert(C.validate(badUrl).errors.some(x => x.includes("malformed")));
const badArrays = JSON.parse(JSON.stringify(good));
badArrays.competencies[0].prerequisites = "not-an-array";
assert(C.validate(badArrays).errors.some(x => x.includes("prerequisites must be an array")));
const badSource = JSON.parse(JSON.stringify(good));
badSource.competencies[0].source_ids = ["SRC-UNKNOWN"];
assert(C.validate(badSource).errors.some(x => x.includes("missing source")));
assert.strictEqual(C.recordOf(good, good.competencies[0]).trust, "SOURCE");
assert.strictEqual(C.recordOf(good, good.competencies[1]).trust, "UNVERIFIED");
const standalone = C.publish(good);
assert.strictEqual(standalone.ok, false);
assert.strictEqual(standalone.standalone, true);
const writes = [];
ctx.MeridianMind = { put: r => { writes.push(r); return { ok: true, id: "skill-" + writes.length }; } };
const published = C.publish(good);
assert.strictEqual(published.ok, true);
assert.strictEqual(published.published, 2);
assert.strictEqual(writes[0].kind, "skill");
assert.strictEqual(writes[0].trust, "SOURCE");
assert.strictEqual(writes[1].trust, "UNVERIFIED");
console.log("Career Library: 11 assertions passed");
