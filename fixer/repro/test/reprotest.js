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
const puts = [];
globalThis.MeridianMind = { available: () => true, put: (c) => { puts.push(c); return { ok: true }; }, outcome: () => ({ ok: true }) };
require(K.web("meridian-secrets.js"));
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
  /* the file fixed: gone */
  for (const d of ["files", "minimal"]) { const f = path.join(logDir, d, "main.py"); if (fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("y = 0", "y = 1")); }
  r = await R.replay(b.id);
  ok(r && r.verdict === "gone" && R.get(b.id).status === "fixed", "after the fix the failure is gone and the problem is fixed", r && r.verdict);
  fs.rmSync(HOME, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
