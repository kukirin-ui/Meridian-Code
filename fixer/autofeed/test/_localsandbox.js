/* A MeridianSandbox for node tests: run() and verify() build and run the files for real on this machine (python3, node,
   cc), in a fresh temporary folder, with a timeout, the same result shape as meridian-sandbox.js. Not a test itself
   (tests/run.sh skips it). Only for the box and CI: no isolation beyond the timeout and the temporary folder. */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
const CLANG = spawnSync("sh", ["-c", "command -v clang"]).status === 0;
function sh(cmd, cwd, timeoutS) {
  const t0 = Date.now(), r = spawnSync("timeout", ["-s", "KILL", String(timeoutS), "sh", "-c", cmd], { cwd, timeout: timeoutS * 1000 + 1500, encoding: "utf8", maxBuffer: 1 << 24, killSignal: "SIGKILL" });
  return { exit: r.status == null ? 124 : r.status, out: r.stdout || "", err: r.stderr || "", ms: Date.now() - t0, timedOut: !!(r.error && r.error.code === "ETIMEDOUT") || r.signal === "SIGKILL" || r.status === 137 };   /* timeout(1) ends the whole group: a program that never stops does not go on without us */
}
function run(o) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "msbx-"));
  try {
    (o.files || []).forEach(f => { const p = path.join(dir, f.path); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.text); });
    const cc = s => CLANG ? String(s || "") : String(s || "").replace(/(grep -qi )?\bclang(\+\+)?/g, (m, asks, cpp) => asks ? m : cpp ? "g++" : "gcc");   /* gcc stands in where clang is missing */
    if (o.build) { const b = sh(cc(o.build), dir, o.buildTimeoutS || 60); if (b.exit !== 0) return Promise.resolve(Object.assign(b, { ok: false, phase: "build" })); }
    const r = sh(cc(o.cmd), dir, o.timeoutS || 10);
    return Promise.resolve(Object.assign(r, { ok: r.exit === 0 && !r.timedOut, phase: "run", cut: false }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
let runs = 0;
function caseFiles(c, fixed) { return (c.files || []).map(f => { const g = (fixed || []).find(x => x.path === f.path); return { path: f.path, text: g ? String(g.text) : String(f.broken == null ? "" : f.broken) }; }); }
function verify(c, fixed) {
  runs++;
  const rn = c.run || {}, want = String(c.expect == null ? "" : c.expect);
  return run({ files: caseFiles(c, fixed), build: rn.build, cmd: rn.cmd, timeoutS: rn.timeoutS || 10 }).then(r => {
    const res = { pass: false, out: r.out, err: r.err, ms: r.ms, exit: r.exit, timedOut: r.timedOut, phase: r.phase, diff: "" };
    if (r.phase === "build") { res.diff = "Build failed (exit " + r.exit + "): " + r.err.slice(-300); return res; }
    if (r.timedOut) { res.diff = "Timed out."; return res; }
    if (c.pass === "exit") { if (r.exit !== 0) { res.diff = "The tests fail (exit " + r.exit + "): " + (r.err + r.out).slice(-300); return res; } res.pass = true; return res; }   /* as meridian-sandbox.js 3.0.20 */
    if (r.out !== want) { res.diff = "stdout differs."; return res; }
    if (r.exit !== 0) { res.diff = "exited with " + r.exit; return res; }
    res.pass = true; return res;
  });
}
module.exports = { run, verify, sessions: () => ({ running: 0, queued: 0, limit: 1 }), runs: () => runs, reset: () => { runs = 0; } };
