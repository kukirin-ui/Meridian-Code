/* build.program: a program from words, tested in the real local Sandbox, with a scripted model.   node fixer/code/test/programasktest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
globalThis.window = globalThis; const store = {}; globalThis.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } };
globalThis.MeridianBus = { read: () => null }; globalThis.MeridianWork = { available: () => "1" }; globalThis.MeridianSandbox = require("./_localsandbox.js");
let answer = ""; const cancelled = [];
MeridianPage.stub("parallel.cloud", { seat: () => ({ ok: true, name: "S", model: "s-1" }), cancel: (x) => cancelled.push(x), chat: () => (answer === null ? new Promise(() => { }) : Promise.resolve({ ok: true, text: answer })) });
["meridian-clock.js", "meridian-slots.js", "meridian-code-engine.js", "meridian-codegen.js"].forEach((f) => require(K.web(f)));
const E = globalThis.MeridianEngines; let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const kept = []; E.answer("knowledge", "find", (i) => ({ verdict: "found", text: i.lang ? "SKILL " + i.lang : "", used: [], cards: i.lang ? [{ id: "L-11", version: "v", from: "skill" }] : [] })); E.answer("knowledge", "outcome", () => ({})); E.answer("knowledge", "keep", (i) => { kept.push(i); return { id: "e1", verdict: "kept" }; });
const F = (p, t) => "### FILE: " + p + "\n```\n" + t + "\n```\n", ask = (i, o) => E.ask("build", "program", i, Object.assign({ from: "chat" }, o));
(async () => {
  answer = F("main.py", "def add(a, b):\n    return a + b") + F("test_main.py", "import main\nassert main.add(2, 3) == 5\nprint('OK')");
  let r = await ask({ prompt: "add two numbers", lang: "python", lines: 10, engine: false });
  ok(r.state === "done" && r.verdict === "pass" && r.output.files.length === 2 && /1 Sandbox runs/.test(r.evidence) && r.used.join() === "L-11", "its tests passed in the Sandbox: pass, the files, what was used", r);
  ok(kept.length === 1 && kept[0].episode.reward === 1 && kept[0].cards[0].id === "L-11" && r.output.report.episodes[0].id === "e1", "the proven program is stored, with the card it was written with", kept);
  answer = F("main.py", "def add(a, b):\n    return 0") + F("test_main.py", "import main\nassert main.add(2, 3) == 5"); kept.length = 0;
  r = await ask({ prompt: "add two numbers", lang: "python", lines: 10, engine: false }); ok(r.state === "done" && r.verdict === "fail" && !kept.length && /Not working/.test(r.output.note), "tests that fail: fail, and nothing is stored", r.output && r.output.note);
  r = await ask({ prompt: "x", lang: "cobol" }); ok(r.state === "failed" && /does not write cobol/.test(r.why), "a language it does not know: said", r);
  r = await ask({}); ok(r.state === "failed" && /Say what to build/.test(r.why), "nothing asked: said", r);
  answer = null; const ac = new AbortController(), p = ask({ prompt: "x", lang: "python", lines: 10, engine: false }, { signal: ac.signal }); await new Promise((z) => setTimeout(z, 50));
  r = await ask({ prompt: "y" }); ok(r.state === "failed" && /being written now/.test(r.why), "one at a time", r);
  ac.abort(); r = await p; ok(r.state === "stopped" && cancelled.length === 1, "Stop ends the model's answer too", { r, cancelled });
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
