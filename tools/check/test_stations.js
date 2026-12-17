/* Runs each station test in its own Node process and preserves the complete failure trace.
   node tools/check/test_stations.js [filter] */
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..", ".."), only = process.argv[2] || "";
const tests = [];
for (const area of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (!area.isDirectory() || area.name.startsWith(".") || ["tools", "docs", "atlas", "gradle", "models", "build", "native"].includes(area.name)) continue;
  for (const st of fs.readdirSync(path.join(ROOT, area.name), { withFileTypes: true })) {
    const d = path.join(ROOT, area.name, st.name, "test");
    if (!st.isDirectory() || !fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).sort()) if (/\.(c?js)$/.test(f) && !f.startsWith("_")) tests.push(path.join(d, f));
  }
}
let failed = 0, ran = 0;
for (const t of tests) {
  const rel = path.relative(ROOT, t);
  if (only && !rel.includes(only)) continue;
  const t0 = Date.now();
  const r = cp.spawnSync(process.execPath, [t], {
    cwd: path.dirname(t), encoding: "utf8", timeout: 600000, maxBuffer: 64 << 20,
    env: Object.assign({}, process.env, { MERIDIAN_ROOT: ROOT })
  });
  ran++;
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log((ok ? "ok    " : "FAIL  ") + rel + "  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s, exit " + (r.status == null ? "null" : r.status) + ")");
  if (!ok) {
    console.log("----- BEGIN FULL STDOUT: " + rel + " -----");
    if (r.stdout) process.stdout.write(r.stdout.endsWith("\n") ? r.stdout : r.stdout + "\n");
    console.log("----- END FULL STDOUT: " + rel + " -----");
    console.log("----- BEGIN FULL STDERR: " + rel + " -----");
    if (r.stderr) process.stderr.write(r.stderr.endsWith("\n") ? r.stderr : r.stderr + "\n");
    console.log("----- END FULL STDERR: " + rel + " -----");
    if (r.error) console.log("SPAWN ERROR: " + r.error.stack);
    if (r.signal) console.log("SIGNAL: " + r.signal);
  }
}
console.log(ran + " station test files, " + failed + " failed");
process.exit(failed ? 1 : 0);
