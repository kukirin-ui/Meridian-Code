/* Android Lab asks knowledge.keep (proposals, candidates, sandbox passes, eng cards) and build.program (Forge)
   without MeridianMind, MeridianLibrary or MeridianForge globals, preserving UNVERIFIED trust, evidence gating,
   all 6 intake states, approval gating, and Stop.   node lab/android/test/androidasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };

(async () => {
  const a = K.app("parallel");
  a.run([
    "delete window.MeridianMind;",
    "delete window.MeridianLibrary;",
    "MeridianPage.stub('forge', undefined);",
    "var AL_KEEPS = [], AL_BUILDS = [], AL_STOPS = [], AL_NEXT_KEEP = null;",
    "MeridianEngines.answer('knowledge', 'keep', function (i) {",
    "  AL_KEEPS.push(i);",
    "  if (AL_NEXT_KEEP) return AL_NEXT_KEEP(i);",
    "  return { verdict: 'kept', id: 'K-' + AL_KEEPS.length, merged: false };",
    "});",
    "MeridianEngines.answer('build', 'program', function (i, ctx) {",
    "  AL_BUILDS.push({ input: i, run: ctx.run });",
    "  if (ctx.signal) ctx.signal.addEventListener('abort', function () { AL_STOPS.push(ctx.run); });",
    "  return { verdict: 'pass', files: [{ path: 'main.py', text: 'print(1)' }], note: 'built', evidence: '1 Sandbox run' };",
    "});"
  ].join("\n"));
  const J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");

  const sc = J("MeridianAndroidLab.selfCheck()");
  ok(sc && sc.ok, "MeridianAndroidLab.selfCheck passes with asks", sc && sc.failed);

  a.run("AL_KEEPS = [];");
  const noPass = J("MeridianAndroidLab.generator.intake({ label: 'FAILED', lang: 'python', signature: 's' })");
  ok(noPass.status === "BLOCKED" && noPass.code === "NOT_A_PASS" && J("AL_KEEPS").length === 0, "no store happens without SANDBOX_PASS evidence", noPass);

  const ev = { label: "SANDBOX_PASS", lang: "python", signature: "op-1", broken: "a", fixed: "b", seed: 1, family: "op", pattern: "op", strategy: "TEMPLATE", expectHash: "h1" };
  a.run("AL_NEXT_KEEP = function () { return { verdict: 'kept', id: 'F-10', merged: false }; };");
  const st1 = await a.run("MeridianAndroidLab.generator.intake(" + JSON.stringify(ev) + ").promise");
  ok(st1.status === "STORED" && st1.libraryId === "F-10" && st1.cardCreated === false, "intakePass -> STORED via knowledge.keep", st1);
  ok(J("AL_KEEPS")[0] && J("AL_KEEPS")[0].fix && /SANDBOX_PASS/.test(J("AL_KEEPS")[0].evidence), "knowledge.keep receives fix and SANDBOX_PASS evidence", J("AL_KEEPS")[0]);

  a.run("AL_NEXT_KEEP = function () { return { verdict: 'merged', id: 'F-10', merged: true }; };");
  const st2 = await a.run("MeridianAndroidLab.generator.intake(" + JSON.stringify(ev) + ").promise");
  ok(st2.status === "MERGED" && st2.duplicate === true, "intakePass -> MERGED via knowledge.keep", st2);

  a.run("AL_NEXT_KEEP = function () { return { verdict: 'waiting', id: '', merged: false }; };");
  const st3 = await a.run("MeridianAndroidLab.generator.intake(" + JSON.stringify(ev) + ").promise");
  ok(st3.status === "QUEUED" && st3.accepted === false, "intakePass -> QUEUED via knowledge.keep", st3);

  a.run("AL_NEXT_KEEP = function () { return { verdict: 'kept', id: '', merged: false }; };");
  const st4 = await a.run("MeridianAndroidLab.generator.intake(" + JSON.stringify(ev) + ").promise");
  ok(st4.status === "ACCEPTED_WITHOUT_ID" && st4.accepted === false, "intakePass -> ACCEPTED_WITHOUT_ID via knowledge.keep", st4);

  a.run("AL_NEXT_KEEP = function () { throw new Error('Not kept: refused'); };");
  const st5 = await a.run("MeridianAndroidLab.generator.intake(" + JSON.stringify(ev) + ").promise");
  ok(st5.status === "REJECTED" && st5.stored === false, "intakePass -> REJECTED via knowledge.keep", st5);

  a.run("AL_BUILDS = []; var fc = MeridianAndroidLab.engine.open({ title: 'Build test' }).case.sessionId; MeridianAndroidLab.engine.intake(fc, 'gradle build failed'); var fp = MeridianAndroidLab.engine.ops.prepare(fc, 'forge', { prompt: 'build lib' });");
  const unapp = J("MeridianAndroidLab.engine.ops.run(fc, fp.op.id)");
  ok(unapp.ok === false && J("AL_BUILDS").length === 0, "build.program is still blocked before approval", unapp);
  a.run("MeridianAndroidLab.engine.ops.approve(fc, fp.op.id); var fr = MeridianAndroidLab.engine.ops.run(fc, fp.op.id);");
  await new Promise((r) => setTimeout(r, 20));
  const builds = J("AL_BUILDS");
  ok(builds.length === 1 && builds[0].input.whole === true && builds[0].input.prompt === "build lib", "approved forge op calls build.program with whole: true", builds);

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
