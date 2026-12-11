#!/usr/bin/env node
/* Tests of page behaviour that has no Java twin, run in Node's vm with a stand-in browser (CI: the check workflow).

   1. Parallel's doctor and Core's read-only guard: a command Core judged read-only runs as a check; one Core says changes
      something is shown for review; when Core did not answer, the step is shown for review and asked again before it runs
      (MeridianDiag.recheck), and once Core answers "read-only" it is a check again, as it was written. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.dirname(__dirname);

function doctor(answer) {
  const store = new Map();
  const g = { console, JSON, Math, Date, Object, Array, String, Number, Boolean, RegExp, Error, Promise, Map, Set, setTimeout() { }, clearTimeout() { },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    MeridianData: { call: (m, json) => answer(m, JSON.parse(json)) } };
  g.window = g; g.self = g;
  vm.createContext(g);
  for (const f of ["front/parallel/web/meridian-diag.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), g, { filename: f });
  return g.MeridianDiag;
}
/* a failure no method knows: the doctor's one step is the read-only "Show the state around the error" */
function report(MD) {
  const snap = MD.snapshot({ cmd: "frobnicate --now", out: "frobnicate: something odd happened\nexit 9", exitKnown: true, exit: 9 }, { getItem() { return null; }, setItem() { } });
  const cls = MD.classify(snap);
  return MD.analyse(snap, cls, [], {});
}
let n = 0;
function test(name, fn) { fn(); n++; console.log("ok  " + name); }

test("Core says read-only: the step is a check", function () {
  const MD = doctor(() => JSON.stringify({ ok: true, readOnly: true }));
  const f = report(MD).fixes[0];
  assert.strictEqual(f.level, "inspect"); assert.strictEqual(f.guard, undefined);
});
test("Core says it changes something: shown for review, not asked again", function () {
  let asked = 0;
  const MD = doctor(() => { asked++; return JSON.stringify({ ok: true, readOnly: false }); });
  const f = report(MD).fixes[0];
  assert.strictEqual(f.level, "repair"); assert.strictEqual(f.guard, "changes"); assert.match(f.changes, /not on the read-only allowlist/);
  const before = asked; assert.strictEqual(MD.recheck(f), "changes"); assert.strictEqual(asked, before);
});
test("Core does not answer: shown for review, and a check again once Core answers read-only", function () {
  let up = false;
  const MD = doctor(() => up ? JSON.stringify({ ok: true, readOnly: true }) : "");
  const f = report(MD).fixes[0];
  assert.strictEqual(f.level, "repair"); assert.strictEqual(f.guard, "unknown"); assert.match(f.changes, /did not answer/);
  assert.strictEqual(MD.recheck(f), "unknown"); assert.strictEqual(f.level, "repair");
  up = true;
  assert.strictEqual(MD.recheck(f), ""); assert.strictEqual(f.level, "inspect"); assert.strictEqual(f.guard, undefined);
  assert.match(f.changes, /Nothing/);
});
test("Core answers with an error: the same as no answer", function () {
  const MD = doctor(() => JSON.stringify({ ok: false, why: "could not read the request" }));
  assert.strictEqual(report(MD).fixes[0].guard, "unknown");
});
console.log(n + " page tests passed");
