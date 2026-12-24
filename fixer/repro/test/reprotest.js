/* Repro Lab (meridian-repro.js) with real bash in a throwaway HOME (its "termux" runner, as on the phone) and the family's
   sanitizer (meridian-secrets.js): a failing program is captured with its files and fingerprint, replayed to the same
   failure, the fingerprint survives a new temp path and line number, a secret never reaches the log or the page, a fixed
   file makes the failure gone, and ddmin finds the smallest set of lines that still fails the same way.
   node fixer/repro/test/reprotest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "repro-home-"));
const store = {};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
/* Core, stood in at the bridge (window.MeridianData); the page's own Mind, Knowledge engine and fix library are the real ones */
const puts = [], told = [], packAsks = [], order = [];
let CORE = "up";
globalThis.MeridianData = {
  mind: (op, js) => {
    if (op === "stats") return JSON.stringify({ ok: true });
    if (CORE === "down" && (op === "put" || op === "outcome")) return JSON.stringify({ ok: false, why: "Survival Mode: read only" });
    const o = JSON.parse(js);
    if (op === "put") { puts.push(o); order.push("put " + o.id); return JSON.stringify({ ok: true, trust: "SOURCE" }); }
    if (op === "outcome") { told.push(o); order.push(o.action); return JSON.stringify(o.learner ? { ok: false, why: "a learner reports only its own outcomes" } : { ok: true, mean: 0.7, trust: o.card ? "OBSERVED" : undefined }); }
    if (op === "episodes") return JSON.stringify({ ok: true, rows: [{ id: "e1", prompt: "divide safely", reply: "guard the divisor", evidence: "ran" }] });
    if (op === "reason") return JSON.stringify({ ok: true, status: "ranked", top: [{ p: 0.8, why: "a zero divisor" }] });
    return JSON.stringify({ ok: false });
  },
  call: (m, js) => { const b = JSON.parse(js); if (m !== "engine.pack") return ""; packAsks.push(b); return JSON.stringify(b.op === "formodel" ? { used: ["c-div"], statuses: ["proven"], noCard: false, text: "CARD c-div: check the divisor" } : {}); },
  lib: (op, js) => JSON.stringify(op === "search" ? { ok: true, cards: [{ id: "f-div", lang: JSON.parse(js).lang, error: { signature: "ZeroDivisionError: division by zero" }, fixed: "y = y or 1" }, { id: "f-other", lang: JSON.parse(js).lang, error: { signature: "KeyError: name missing in config" }, fixed: "z = 3" }] } : { ok: false })
};
["meridian-mind.js", "meridian-library.js", "meridian-knowledge.js"].forEach((f) => require(K.web(f)));
require(K.web("meridian-slots.js")); require(K.web("meridian-secrets.js"));
require(K.web("meridian-repro.js"));
const R = globalThis.MeridianRepro;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };
R.use({ termux: (script, cb) => setTimeout(() => {
  const r = cp.spawnSync("bash", ["-c", script], { env: Object.assign({}, process.env, { HOME, TMPDIR: os.tmpdir() }), encoding: "utf8", timeout: 120000 });
  cb((r.stdout || "") + (r.stderr || "") + "\nexit " + r.status);
}, 0) });

(async () => {
  const sig1 = R.signature(1, "Traceback (most recent call last):\n  File \"/tmp/a1b2/main.py\", line 7, in <module>\nZeroDivisionError: division by zero");
  const sig2 = R.signature(1, "Traceback (most recent call last):\n  File \"/tmp/zz99/main.py\", line 12, in <module>\nZeroDivisionError: division by zero");
  ok(sig1 === sig2 && /zerodivisionerror/i.test(sig1) && !/traceback/i.test(sig1), "the fingerprint survives a new temp path and line number", sig1 + " vs " + sig2);
  ok(R.signature(1, "NameError: name 'x' is not defined") !== sig1, "a different error is a different fingerprint");

  const code = "import os\nTOKEN = 'ghp_" + "a".repeat(36) + "'\nprint('start')\nx = 1\ny = 0\nprint('token', TOKEN)\nprint(x / y)\n";
  const cap = await R.capture({ title: "divide", files: [{ path: "main.py", text: code }], cmds: ["python3 main.py"], expect: "fail" });
  ok(cap && cap.ok !== false && cap.bundle, "a failing program is captured", JSON.stringify(cap && (cap.why || cap.verdict)));
  const b = cap.bundle || cap;
  ok(/zerodivisionerror/i.test(b.sig || ""), "with its fingerprint", b.sig);
  const shown = JSON.stringify(R.get(b.id));
  ok(!/ghp_a{36}/.test(shown) && !/ghp_a{36}/.test(JSON.stringify(puts)), "the secret in the program's output never reaches the page or Core");
  const logDir = path.join(HOME, "meridian-repro", b.id);
  const logs = fs.existsSync(logDir) ? cp.spawnSync("bash", ["-c", "cat \"$1\"/logs/* 2>/dev/null", "x", logDir], { encoding: "utf8" }).stdout : "";
  ok(!/ghp_a{36}/.test(logs), "nor the log on disk (the sanitizer runs between the command and the log)", logs.slice(0, 200));
  let r = await R.replay(b.id);
  ok(r && r.verdict === "same", "a replay in a fresh folder gives the same failure", r && r.verdict);
  /* ddmin: the smallest set of lines that still fails the same way */
  const m = await R.minimize(b.id);
  const after = R.get(b.id);
  const mini = after && (after.minimized || after.mini || {});
  const lines = JSON.stringify(mini);
  ok(m && /y = 0|x \/ y/.test(lines) && !/print\('start'\)/.test(lines), "ddmin keeps the lines the failure needs and drops the rest", lines.slice(0, 300));
  /* files that did not get there are not told as a small case */
  const small = path.join(HOME, "meridian-repro", b.id, "minimal"), had = JSON.stringify(R.get(b.id).minimized); fs.renameSync(small, small + "-1"); fs.writeFileSync(small, "");
  const m2 = await R.minimize(b.id); ok(m2.ok === false && /did not reach Termux/.test(m2.why) && JSON.stringify(R.get(b.id).minimized) === had, "a small case whose files were not written is not kept", JSON.stringify(m2));
  fs.rmSync(small); fs.renameSync(small + "-1", small);
  /* a log the mask could not be put on is not packed */
  const bin = path.join(HOME, "bin"), sed = cp.execSync("command -v sed", { encoding: "utf8" }).trim(), PATH = process.env.PATH; fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "sed"), "#!/bin/sh\ncase \" $* \" in *' -i '*) exit 4;; esac\nexec " + sed + " \"$@\"\n", { mode: 0o755 }); process.env.PATH = bin + ":" + PATH;
  const ex0 = await R.export(b.id); process.env.PATH = PATH;
  ok(ex0.ok === false && /hide the secrets|secret mask/.test(ex0.why) && !fs.readdirSync(path.join(HOME, "meridian-repro")).some((f) => /\.tar\.gz$/.test(f)), "a package whose log could not be masked is not made", JSON.stringify(ex0));
  /* the likely cause: the model gets what the Knowledge engine finds for the failure, once, and the problem says how much */
  let asked = "";
  globalThis.MeridianCodegen = { ask: (msgs) => { asked = msgs[1].content; return Promise.resolve({ ok: true, text: "The divisor is zero.", model: "stand-in" }); } };
  const ex = await R.explain(b.id), at = asked.indexOf("What this phone already knows:");
  ok(ex.ok && at > 0 && ["CARD c-div", "PROVEN FIX f-div [python, Sandbox-tested]", "error: ZeroDivisionError: division by zero", "fixed:\ny = y or 1", "guard the divisor", "a zero divisor"].every((t) => asked.indexOf(t) > at) && asked.indexOf("f-other") < 0, "the model gets the library's card, the proven fix with its code, a verified task and the Reasoner's causes", asked.slice(at));
  ok(JSON.stringify(ex.used) === JSON.stringify({ cards: 1, fixes: 1, examples: 1, reasoner: 1 }), "and the problem keeps how many of each", JSON.stringify(ex.used));
  const pq = packAsks.filter((x) => x.op === "formodel");
  ok(pq.length === 1 && /ZeroDivisionError/i.test(pq[0].q) && !/ghp_a{36}/.test(JSON.stringify(packAsks)), "one question to the library, about the failure, with no secret in it", JSON.stringify(pq).slice(0, 300));
  /* the file fixed: gone */
  for (const d of ["files", "minimal"]) { const f = path.join(logDir, d, "main.py"); if (fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("y = 0", "y = 1")); }
  r = await R.replay(b.id);
  ok(r && r.verdict === "gone" && R.get(b.id).status === "fixed", "after the fix the failure is gone and the problem is fixed", r && r.verdict);
  /* how a run ended goes through the engine; while Core cannot take the card, the proof waits behind it, never before it */
  ok(told.every((o) => o.learner === undefined), "no name but the app's own goes along (Core knows which app calls)", JSON.stringify(told));
  globalThis.MeridianSandbox = { run: () => Promise.resolve({ ok: true, exit: 0, stdout: "", stderr: "", ms: 1 }) };
  await R.linkFix(b.id, "divisor-recipe");
  CORE = "down"; order.length = 0;
  const pr = await R.prove(b.id);
  ok(pr.ok && pr.proven && pr.core && pr.core.queued === true && R.get(b.id).proven.core.queued === true && !R.get(b.id).proven.core.trust, "proven while Core is read-only: the proof waits, and no trust is claimed", JSON.stringify(pr.why || pr.core));
  R.flush(); await new Promise((d) => setTimeout(d, 20));
  ok(R.queued() === 2 && JSON.parse(store["m-repro-mindq"]).map((x) => x.op).join() === "put,outcome" && order.length === 0, "asked again while Core is still read-only: both keep waiting, in their order", store["m-repro-mindq"]);
  CORE = "up"; R.flush(); await new Promise((d) => setTimeout(d, 20));
  ok(order.indexOf("put repro-" + b.id) === 0 && order.indexOf("repro:proof") > 0 && order.filter((x) => x === "repro:proof").length === 1, "Core is back: the card first, then its proof, once", order.join(", "));
  ok(((R.get(b.id).proven || {}).core || {}).trust === "OBSERVED" && R.queued() === 0, "and the trust Core gave stands on the problem", JSON.stringify(R.get(b.id).proven.core));
  const rc = await R.recheck(b.id);
  ok(rc && told.some((o) => o.action === "repro:recheck" && o.reward === 1), "a recheck is told too", JSON.stringify(rc && rc.why));
  fs.rmSync(HOME, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
