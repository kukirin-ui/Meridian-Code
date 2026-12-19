/* Code on request in the steps sheet's molecule: its stages are the chain (the model writes the specification, the tests
   and the program; the Sandbox runs the rest), each write, Sandbox run and fix hangs on its stage with its verdict. */
"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
global.window = {};
require(__K.web("meridian-codegen.js"));
const C = global.window.MeridianCodegen;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const f = C._stagesFlow();
f.on({ step: "stage", stage: "spec", name: "Specification" }); f.on({ step: "stage-done", stage: "spec", status: "PASS" });
f.on({ step: "stage", stage: "tests", name: "Tests first" }); f.on({ step: "write", part: "tests" }); f.on({ step: "result", attempt: { ok: true } });
f.on({ step: "stage", stage: "strict", name: "Strict checks" }); f.on({ step: "sandbox", round: 1 }); f.on({ step: "result", attempt: { ok: false, exit: 1, err: "E501 line too long" } });
f.on({ step: "stage-done", stage: "strict", status: "FAIL" });
const sp = f.spec(), p = {}; sp.phases.forEach((x) => { p[x.id] = x; });
ok(sp.phases.map((x) => x.id).join() === "spec,tests,strict" && p.spec.kind === "model" && p.tests.kind === "model" && p.strict.kind === "system", "the stages are the chain: the model's and the Sandbox's", sp.phases);
ok(p.spec.state === "done" && p.tests.state === "done" && p.strict.state === "failed", "a stage that passed is done, one that failed is red, and a new stage ends the one before", sp.phases);
ok(sp.items.length === 2 && sp.items[0].phase === "tests" && sp.items[0].state === "ok" && sp.items[1].phase === "strict" && sp.items[1].state === "bad" && /E501/.test(sp.items[1].info), "each write and Sandbox run hangs on its stage with its verdict and words", sp.items);
const g = C._stagesFlow(); g.on({ step: "write", part: "main" });
ok(g.spec().phases[0].id === "work" && g.spec().items[0].state === "wait", "a write before any stage (one go) still has a phase to hang on, running");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
