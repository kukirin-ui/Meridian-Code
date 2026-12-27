/* repair.fix and repair.diagnose: the whole ladder behind two asks, on real programs in the local Sandbox, without a model.
   node fixer/autofeed/test/repairasktest.js */
"use strict";
const K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js")), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
globalThis.window = globalThis;
const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.MeridianBus = { read: () => null };
globalThis.MeridianSandbox = require("./_localsandbox.js");
["meridian-clock.js", "meridian-slots.js", "meridian-fix-audit.js", "meridian-diag.js", "meridian-diag-methods.js", "meridian-struct.js", "meridian-repair.js", "meridian-diag-fix.js", "meridian-gen.js", "meridian-debug.js", "meridian-autofeed.js"].forEach((f) => require(K.web(f)));
const E = globalThis.MeridianEngines; let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const kept = []; E.answer("knowledge", "find", () => ({ verdict: "nothing", text: "", used: [], cards: [], fixes: [], lessons: [] })); E.answer("knowledge", "keep", (i) => { kept.push(i); return { verdict: "kept", id: "k" }; }); E.answer("knowledge", "outcome", () => ({ verdict: "kept" }));
let onNote = () => { }; const steps = []; MeridianPage.stub("steps.sheet", { begin: (e, t) => { const r = { e, t, notes: [] }; steps.push(r); return { note: (n, d, ok, k, m) => { r.notes.push(n); (r.more = r.more || []).push(m); onNote(); return "n"; }, step: (k, n, d, m) => { r.notes.push(n); (r.patches = r.patches || []).push(Object.assign({ n }, m)); onNote(); return r.patches.length; }, done: (id, ok, d, m) => { if (r.patches && r.patches[id - 1]) Object.assign(r.patches[id - 1], { ok, d }, m); }, end: (o, n) => { r.end = [o, n]; }, onStop: (f) => { r.stop = f; } }; } });
const ask = (a, i, o) => E.ask("repair", a, i, Object.assign({ from: "labs" }, o));
const BUG = "import sys\n\ndef total(xs):\n    s = 0\n    for x in xs:\n        s += x\n    return ss\n\nprint(total([1, 2, 3]))\n";
(async () => {
  let r = await ask("fix", { files: [{ path: "main.py", text: BUG }], expect: "6\n" });
  ok(r.state === "done" && r.verdict === "pass" && r.output.by === "template" && /return s\n/.test(r.output.files[0].text) && r.output.changed.join() === "main.py", "no error given: the program is run first, then fixed; pass is the real run's word", r);
  ok(/^the Sandbox ran python3 main.py/.test(r.evidence) && /undefined-name/.test(r.used.join()) && /templates|undefined/.test(r.output.trail.map((s) => s.pattern || s.stage).join()), "with what ran, what was used and every step", [r.evidence, r.used]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rask-")); fs.writeFileSync(path.join(dir, "main.py"), BUG); const pt = cp.spawnSync("patch", ["-p1"], { cwd: dir, input: r.output.diff, encoding: "utf8" });
  ok(pt.error ? /^@@ -4,6 \+4,6 @@$/m.test(r.output.diff) && /^-    return ss$/m.test(r.output.diff) : pt.status === 0 && fs.readFileSync(path.join(dir, "main.py"), "utf8") === r.output.files[0].text, "the diff is a real patch", r.output.diff); fs.rmSync(dir, { recursive: true });
  ok(steps[0].e === "Repair" && /main.py \(for labs\)/.test(steps[0].t) && steps[0].notes.length > 0 && steps[0].end[0] === true, "the work is one run in the steps sheet", steps[0]);
  ok(kept.some((k) => k.episode && k.episode.reward === 1 && k.episode.evidence), "the repair is an episode, with its evidence", kept);
  r = await ask("fix", { files: [{ path: "main.py", text: "print(6)\n" }], expect: "6\n" }); ok(r.verdict === "pass" && r.output.already && r.output.diff === "", "a program that works is said to work, and left alone", r.output);
  r = await ask("fix", { files: [{ path: "main.py", text: "def f():\n    return g7k(1)\nassert f() == 'never'\n" }] }); ok(r.state === "done" && r.verdict === "fail" && !r.output.changed.length && r.output.noModel && r.output.why, "what nothing fixes is a fail with a reason, never a guess", r.output && [r.verdict, r.output.why, r.output.noModel]);
  const T = "import main\nassert main.add(2, 3) == 5\n"; r = await ask("fix", { files: [{ path: "main.py", text: "def add(a, b):\n    return a + bb\n" }, { path: "test_main.py", text: T }], run: { cmd: "python3 test_main.py" }, editable: ["main.py"] });
  ok(r.verdict === "pass" && r.output.files[1].text === T, "a test that may not change does not", r.output);
  for (const [n, i, w] of [["no files", { error: "x" }, /no files to fix/], ["a path outside", { files: [{ path: "../a.py", text: "x" }] }, /cannot be used/], ["nothing to run it with", { files: [{ path: "a.zig", text: "x" }] }, /Say how to run it/]]) { r = await ask("fix", i); ok(r.state === "failed" && w.test(r.why), "refused in plain words: " + n, r); }
  const ac = new AbortController(), runs = []; const V = MeridianSandbox.verify; MeridianSandbox.verify = (c, f) => { runs.push(1); return V(c, f); }; onNote = () => ac.abort(); const p = ask("fix", { files: [{ path: "main.py", text: "def f(n):\n    return n + 1\nprint(f(1) * 2 + 7 - 3)\n" }], expect: "zzz\n" }, { signal: ac.signal });  r = await p; onNote = () => { }; const at = runs.length; await new Promise((z) => setTimeout(z, 700)); MeridianSandbox.verify = V;
  ok(r.state === "stopped" && runs.length - at <= 1, "Stop ends it, and the ladder tries nothing more", { r, at, now: runs.length });

  r = await ask("diagnose", { files: [{ path: "main.py", text: BUG }], error: "Traceback (most recent call last):\n  File \"main.py\", line 9, in <module>\n    print(total([1, 2, 3]))\n  File \"main.py\", line 7, in total\n    return ss\nNameError: name 'ss' is not defined" });
  ok(r.state === "done" && r.verdict === "" && r.output.kind === "name" && r.output.where[0].line === 7 && r.output.where[0].text === "return ss" && r.output.tries.some((t) => t.pattern === "undefined-name") && /nothing was run/.test(r.evidence), "an error and its code: what failed, where, what the templates would try; no verdict, nothing ran", r.output);
  ok(!r.output.tries.some((t) => t.files), "a rewrite nobody ran is not handed out as a fix");
  r = await ask("diagnose", { files: [{ path: "main.py", text: BUG }], expect: "6\n", deep: true }); ok(r.verdict === "fails" && /^the Sandbox ran/.test(r.evidence) && /ss|total/.test(r.output.summary + r.output.view), "without an error it is run; deep adds the debugger's view", [r.verdict, r.evidence, r.output && r.output.view]);
  r = await ask("diagnose", { cmd: "cmake ..", error: { text: "bash: cmake: command not found", exit: 127 } }); ok(r.output.family !== "unknown" && r.output.causes.length && r.output.fixes.some((f) => f.cmd) && r.output.causes.every((c) => !c.confirmed), "a command's error: its family, its causes, the steps to take; nothing is called confirmed without a check", r.output);
  r = await ask("diagnose", { files: [{ path: "main.py", text: "print(1)\n" }] }); ok(r.verdict === "passes", "a program that runs has no failure to explain", r);
  r = await ask("diagnose", {}); ok(r.state === "failed" && /Give the error text/.test(r.why), "nothing given: said", r);
  /* the audit of 24.12.: a bash case's own command went into Termux as it was, past the Sandbox */
  const job = MeridianSandbox.job, sent = []; MeridianSandbox.job = (cmd, ms, x) => { sent.push(cmd); return Promise.resolve({ out: "+3: echo 1", code: 0 }); };
  const SH = "#!/bin/bash\nx=1\necho $x\nexit 3\n", E3 = { text: "exit 3", exit: 3 };
  for (const cmd of ["bash main.sh; touch pwned", "bash main.sh $(touch pwned)", "bash -c 'touch pwned'", "bash main.sh | touch pwned", "bash other.sh"]) { sent.length = 0; await ask("diagnose", { lang: "bash", files: [{ path: "main.sh", text: SH }], run: { cmd }, error: E3, deep: true }); ok(!sent.some((x) => /bash -x/.test(x)), "no trace is made of: " + cmd, sent.map((x) => x.slice(-160))); }
  sent.length = 0; r = await ask("diagnose", { lang: "bash", files: [{ path: "main.sh", text: SH }], run: { cmd: "bash ./main.sh a-1 b=2" }, error: E3, deep: true });
  ok(sent.some((x) => /bash -x -- 'main\.sh' a-1 b=2 2>&1/.test(x)), "a plain bash case still gets its trace", [r.why, sent.map((x) => x.slice(-160))]);
  MeridianSandbox.job = job;
  /* Self-Test's own question (update/setup): repaired by a template, and nothing is learned from it */
  require(K.web("meridian-selftest.js")); const q = MeridianSelfTest.probes["repair.fix"], had = kept.length;
  r = await ask("fix", q[0]); ok(q[1](r) === "" && r.output.by === "template" && kept.length === had, "Self-Test's question is answered and leaves nothing in the library", [r, kept.slice(had)]);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
