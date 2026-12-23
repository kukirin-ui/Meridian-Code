/* Runs each station test in its own Node process and preserves the complete failure trace. Several run at once (half the
   cores, at most 4; MERIDIAN_TEST_JOBS sets it); one that fails then runs again alone, and only that run counts: a test may
   need a port or a time that a busy phone did not give it.   node tools/check/test_stations.js [filter]
   node tools/check/test_stations.js --quick <pages.log> <commit>   leaves out a test that took 10 s or more in that log of a
   full run, unless something it uses changed since the commit that run passed on (tools/check/phone-test.sh quick) */
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), os = require("os");
const ROOT = path.resolve(__dirname, "..", ".."), quick = process.argv[2] === "--quick", only = quick ? "" : process.argv[2] || "";
const tests = [];
for (const area of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (!area.isDirectory() || area.name.startsWith(".") || ["tools", "docs", "atlas", "gradle", "models", "build", "native"].includes(area.name)) continue;
  for (const st of fs.readdirSync(path.join(ROOT, area.name), { withFileTypes: true })) {
    const d = path.join(ROOT, area.name, st.name, "test");
    if (!st.isDirectory() || !fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).sort()) if (/\.(c?js)$/.test(f) && !f.startsWith("_")) tests.push(path.join(d, f));
  }
}
/* not os.cpus(): it reads /proc/stat, which Android refuses to an app, and so finds no core there */
const jobs = Math.max(1, Number(process.env.MERIDIAN_TEST_JOBS) || Math.min(4, Math.floor(os.availableParallelism() / 2) || 1));
const SLOW_S = 10, slow = new Set(), changed = [];
if (quick) {
  for (const l of fs.readFileSync(process.argv[3], "utf8").split("\n")) { const m = /^ok +(\S+) +\(([0-9.]+) s,/.exec(l); if (m && Number(m[2]) >= SLOW_S) slow.add(m[1]); }
  const git = (...a) => cp.execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8" }).split("\n").filter(Boolean);
  changed.push(...git("diff", "--name-only", process.argv[4], "--"), ...git("ls-files", "--others", "--exclude-standard"));
}
/* what a test uses: its own station, the stations its station.json names, and any file its text names; the native code
   when the text speaks of it. A changed lock file touches every test, this
   runner none: the tests only say its name in a comment, and tools/check/test/quick-tests.sh tests it */
function touched(t) {
  const st = path.relative(ROOT, t).split(path.sep).slice(0, 2).join("/"), text = fs.readFileSync(t, "utf8");
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(ROOT, st, "station.json"), "utf8")); } catch (_) { /* a folder of tests alone */ }
  const uses = [st, ...(meta.after || []).map((d) => (d.includes("/") ? d : st.split("/")[0] + "/" + d))];
  return changed.some((f) => f !== "tools/check/test_stations.js" && ( f === "tools/package-lock.json" || uses.some((u) => f.startsWith(u + "/"))
    || (f.startsWith("native/") && /native|wire/.test(text)) || (path.basename(f).length > 7 && text.includes(path.basename(f)))));
}
const left = tests.filter((t) => slow.has(path.relative(ROOT, t)) && !touched(t));
const todo = tests.filter((t) => (!only || path.relative(ROOT, t).includes(only)) && !left.includes(t));
/* a test that looks at every process of the phone says so in its text and is not started beside others */
const alone = (t) => fs.readFileSync(t, "utf8").includes("runs alone (tools/check/test_stations.js)"), again = jobs > 1 ? todo.filter(alone) : [];
let failed = 0, ran = 0;
function run(t) {
  return new Promise((done) => {
    const t0 = Date.now(), out = [], err = [];
    const p = cp.spawn(process.execPath, [t], { cwd: path.dirname(t), env: Object.assign({}, process.env, { MERIDIAN_ROOT: ROOT }), stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => p.kill("SIGKILL"), 600000); let error = null;
    p.stdout.on("data", (b) => out.push(b)); p.stderr.on("data", (b) => err.push(b)); p.on("error", (e) => { error = e; });
    p.on("close", (code, signal) => { clearTimeout(timer); done({ rel: path.relative(ROOT, t), t, code, signal, error, s: ((Date.now() - t0) / 1000).toFixed(1), out: Buffer.concat(out).toString("utf8"), err: Buffer.concat(err).toString("utf8") }); });
  });
}
function show(r) {
  ran++; const ok = r.code === 0; if (!ok) failed++;
  console.log((ok ? "ok    " : "FAIL  ") + r.rel + "  (" + r.s + " s, exit " + r.code + ")  " + ran + "/" + todo.length);
  if (ok) return;
  const nl = (x) => (x && !x.endsWith("\n") ? x + "\n" : x);
  console.log("----- BEGIN FULL STDOUT: " + r.rel + " -----\n" + nl(r.out) + "----- END FULL STDOUT: " + r.rel + " -----");
  console.log("----- BEGIN FULL STDERR: " + r.rel + " -----\n" + nl(r.err) + "----- END FULL STDERR: " + r.rel + " -----");
  if (r.error) console.log("SPAWN ERROR: " + r.error.stack);
  if (r.signal) console.log("SIGNAL: " + r.signal);
}
(async () => {
  const queue = todo.filter((t) => !again.includes(t));
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (let t; (t = queue.shift());) { const r = await run(t); if (r.code === 0 || jobs === 1) show(r); else { again.push(t); console.log("again " + r.rel + "  (failed beside others, runs alone at the end)"); } }
  }));
  for (const t of again) show(await run(t));
  if (quick) console.log("left out, nothing they use changed since the last full run: " + (left.map((t) => path.relative(ROOT, t)).join(", ") || "none"));
  console.log(ran + " station test files, " + failed + " failed" + (left.length ? ", " + left.length + " slow ones left out" : ""));
  process.exitCode = failed ? 1 : 0;
})();
