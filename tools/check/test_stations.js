/* Runs every station's page tests: <area>/<station>/test/*.js, each in its own node process from its own folder (the old
   tests run as scripts and exit non-zero on a failure). A test that needs a tool this machine lacks says SKIP itself.
     node tools/check/test_stations.js [filter]     exit 1 when any test fails */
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
  const t0 = Date.now(), r = cp.spawnSync(process.execPath, [t], { cwd: path.dirname(t), encoding: "utf8", timeout: 600000, maxBuffer: 64 << 20,
    env: Object.assign({}, process.env, { MERIDIAN_ROOT: ROOT }) });
  ran++;
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log((ok ? "ok    " : "FAIL  ") + rel + "  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
  if (!ok) console.log(((r.stdout || "") + (r.stderr || "")).split("\n").filter((l) => /FAIL|Error|assert|expected/i.test(l)).slice(0, 12).map((l) => "      " + l).join("\n") + (r.error ? "\n      " + r.error.message : ""));
}
console.log(ran + " station test files, " + failed + " failed");
process.exit(failed ? 1 : 0);
