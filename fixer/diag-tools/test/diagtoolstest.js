/* fixer/diag-tools: the two read-only tools Parallel's Diagnose writes into Termux, their own tests (Python unittest:
   real broken code through the analysers that are installed, a stand-in LSP server, the monitor's readings), and the page
   copy Parallel ships (fixer/flow/web/meridian-diag-tools.js) is what tools/gen/gendiag.py makes of them today.
   node tools/check/test_stations.js fixer/diag-tools */
"use strict";
const path = require("path"), cp = require("child_process"), fs = require("fs"), zlib = require("zlib");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(-1500) : "")); if (!c) fails++; };
const HERE = __dirname, ROOT = path.resolve(HERE, "..", "..", "..");
const r = cp.spawnSync("python3", ["-m", "unittest", "discover", "-s", HERE, "-p", "test_*.py"], { encoding: "utf8", timeout: 600000 });
const tail = (r.stdout + r.stderr).trim().split("\n").slice(-3).join(" ");
ok(r.status === 0 && /\nOK/.test("\n" + (r.stderr || "")), "analyze.py and monitor.py pass their own tests: " + tail, r.stdout + r.stderr);
const g = cp.spawnSync("python3", [path.join(ROOT, "tools", "gen", "gendiag.py"), "--check"], { encoding: "utf8" });
ok(g.status === 0, "Parallel's page copy is what tools/gen/gendiag.py makes of the two tools today", g.stdout + g.stderr);
global.window = global;
require(path.join(ROOT, "fixer", "flow", "web", "meridian-diag-tools.js"));
const T = global.MERIDIAN_DIAG_TOOLS;
ok(T && /^[0-9a-f]{12}$/.test(T.version) && Object.keys(T.files).sort().join(",") === "analyze.py,monitor.py", "the page names both tools and a version", T && Object.keys(T.files));
for (const n of ["analyze.py", "monitor.py"]) {
  const back = T && T.files[n] ? zlib.gunzipSync(Buffer.from(T.files[n].gz64, "base64")) : Buffer.alloc(0);
  ok(back.equals(fs.readFileSync(path.join(HERE, "..", "script", n))) && back.length === T.files[n].bytes, n + " unpacks to the same bytes the page writes into Termux");
}
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
