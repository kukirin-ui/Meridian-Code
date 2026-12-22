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
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/professions/index.json"), "utf8"));
assert.strictEqual(catalog.format, "mcl-profession-packages");
assert.strictEqual(catalog.packages.length, 5);
for (const pkg of catalog.packages) assert.strictEqual(C.validate(pkg).ok, true, pkg.id);
for (const pkg of catalog.packages) {
  const sources = new Map(pkg.sources.map((source) => [source.id, source]));
  for (const source of pkg.sources) {
    assert(/^https?:\/\//.test(source.url), pkg.id + ": source URL must be HTTP(S)");
    assert(/^\d{4}-\d{2}-\d{2}$/.test(source.read_date), pkg.id + ": source read_date is required");
    assert(source.supporting_section && source.supporting_section.length <= 500, pkg.id + ": source supporting_section is required and bounded");
    assert(source.supporting_section.trim().split(/\s+/).length < 15, pkg.id + ": source support must stay under 15 words");
  }
  for (const competency of pkg.competencies) {
    const linked = (competency.source_ids || []).map((id) => sources.get(id)).filter(Boolean);
    if (["verified", "corroborated"].includes(competency.status)) {
      assert(linked.length > 0, competency.id + ": sourced claim must link at least one source");
      assert(linked.every((source) => source.read_date && source.supporting_section), competency.id + ": every linked source needs reading evidence");
      assert.strictEqual(C.recordOf(pkg, competency).trust, "SOURCE", competency.id);
    } else if (competency.status === "provisional") {
      assert.strictEqual(C.recordOf(pkg, competency).trust, "UNVERIFIED", competency.id);
    }
  }
}
const snapshot = C.snapshot(catalog.packages);
assert.strictEqual(snapshot.ok, true, JSON.stringify(snapshot.errors));
assert.strictEqual(snapshot.profession_count, catalog.packages.length);
assert.strictEqual(snapshot.competency_count, catalog.packages.reduce((n, pkg) => n + pkg.competencies.length, 0));
assert(snapshot.content.includes("Android Developer"));
assert(snapshot.content.includes("UNVERIFIED"), "provisional competencies must remain visibly unverified in a snapshot");
const onDevice = catalog.packages.find((pkg) => pkg.id === "SOFTWARE.ANDROID_ON_DEVICE_AI_ENGINEER");
assert(onDevice, "the Android Platform / On-device AI Engineer dossier must be present");
assert.strictEqual(onDevice.competencies.length, 9);
const dossierIds = new Set(onDevice.competencies.map((x) => x.id));
for (const competency of onDevice.competencies) {
  assert(competency.level && C.levels.includes(competency.level), competency.id + ": level is required");
  assert(Array.isArray(competency.prerequisites), competency.id + ": prerequisites must be explicit");
  assert(Array.isArray(competency.evidence) && competency.evidence.length > 0, competency.id + ": evidence requirements are required");
  for (const prerequisite of competency.prerequisites) assert(dossierIds.has(prerequisite), competency.id + ": prerequisite must resolve inside the dossier");
  assert(["verified", "corroborated"].includes(competency.status), competency.id + ": dossier competency must have reviewed source evidence");
}
const invalidSnapshot = C.snapshot([Object.assign({}, catalog.packages[0], { competencies: [] })]);
assert.strictEqual(invalidSnapshot.ok, false, "invalid packages must not produce a Career snapshot");
const good = {
  id: "SOFTWARE.ANDROID_DEVELOPER", title: "Android Developer", version: "1.0.0",
  sources: [{ id: "SRC-KOTLIN", title: "Kotlin documentation", url: "https://kotlinlang.org/docs/",
    read_date: "2026-12-20", supporting_section: "Basic syntax overview; Null safety" }],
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
const noSourceUrl = JSON.parse(JSON.stringify(good));
delete noSourceUrl.sources[0].url;
assert(C.validate(noSourceUrl).errors.some(x => x.includes("SOURCE source requires")));
assert.strictEqual(C.recordOf(noSourceUrl, noSourceUrl.competencies[0]).trust, "UNVERIFIED");
const noReadDate = JSON.parse(JSON.stringify(good));
delete noReadDate.sources[0].read_date;
assert(C.validate(noReadDate).errors.some(x => x.includes("SOURCE source requires")));
assert.strictEqual(C.recordOf(noReadDate, noReadDate.competencies[0]).trust, "UNVERIFIED");
const badReadDate = JSON.parse(JSON.stringify(good));
badReadDate.sources[0].read_date = "2026-02-31";
assert(C.validate(badReadDate).errors.some(x => x.includes("SOURCE source requires")));
const noSection = JSON.parse(JSON.stringify(good));
delete noSection.sources[0].supporting_section;
assert(C.validate(noSection).errors.some(x => x.includes("SOURCE source requires")));
assert.strictEqual(C.recordOf(noSection, noSection.competencies[0]).trust, "UNVERIFIED");
const unsupportedClaim = JSON.parse(JSON.stringify(good));
unsupportedClaim.competencies[0].source_ids = [];
assert(C.validate(unsupportedClaim).errors.some(x => x.includes("SOURCE claim requires")));
assert.strictEqual(C.recordOf(unsupportedClaim, unsupportedClaim.competencies[0]).trust, "UNVERIFIED");
const exported = C.exportPackage(good);
assert.strictEqual(exported.ok, true);
assert.strictEqual(JSON.parse(exported.content).id, good.id);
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
ctx.MeridianMind = { query: (q, opts) => ({ ok: true, hits: [
  { title: "Android Developer — Kotlin", trust: "SOURCE", text: "Package: SOFTWARE.ANDROID_DEVELOPER@1.0.0\\nCompetency ID: SOFTWARE.ANDROID_DEVELOPER.KOTLIN" },
  { title: "unrelated", text: "ordinary note" }
] }) };
const context = C.context("Kotlin", 3);
assert.strictEqual(context.ok, true);
assert.strictEqual(context.hits.length, 1);
assert(context.text.includes("Competency ID:"));
const root = process.env.MERIDIAN_ROOT || path.resolve(__dirname, "../../..");
const two = { ok: true, hits: [1, 2].map((n) => ({ id: "c" + n, title: "T" + n, text: "Package: P\nCompetency ID: C" + n + " " + "x".repeat(300) })) };
ctx.MeridianMind = { query: () => two };
const fitted = C.context("x", 2, 500);
assert.strictEqual(fitted.hits.map((h) => h.id).join(), "c1", "a competency that does not fit is left out whole, from the text and from the hits");
assert(fitted.text.length <= 500 && !fitted.text.includes("Competency ID: C2"));
/* one reader of the Career Library: the Knowledge engine (knowledge.find); the Fixer, the Coder and Media ask it */
{
  const source = fs.readFileSync(path.join(root, "library/pack/web/meridian-knowledge.js"), "utf8");
  assert(source.includes("MeridianCareer") && source.includes(".context"), "knowledge.find must consume Career Library context");
  const fixer = fs.readFileSync(path.join(root, "fixer/flow/web/meridian-diag-fix.js"), "utf8");
  assert(!fixer.includes("MeridianCareer") && /career: c\.careerContext === "off" \? 0 : 3/.test(fixer), "the Fixer asks knowledge.find for competencies");
}
/* the Coder and Media get the competencies with everything else the library knows (knowledge.find) */
for (const rel of ["agent/coder/web/meridian-coder.js", "media/stage/web/meridian-media.js"]) {
  const source = fs.readFileSync(path.join(root, rel), "utf8");
  assert(/ask\("knowledge", "find", \{[^}]*career: 3/.test(source), rel + " must ask for Career Library competencies");
}
const assets = JSON.parse(fs.readFileSync(path.join(root, "front/parallel/web/assets.json"), "utf8"));
assert.strictEqual(assets.www["meridian-career.js"], "library/career/web/meridian-career.js");
assert(fs.readFileSync(path.join(root, "front/parallel/web/index.html"), "utf8").includes('<script src="meridian-career.js"></script>'));
console.log("Career Library: validation, graph, trust-boundary, Mind adapter and engine wiring tests passed");
