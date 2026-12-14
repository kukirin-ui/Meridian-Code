/* lab/labs-runner: the work a phone cannot do, on GitHub (a virtual Android phone, the Android Common Kernel build), started
   by Parallel's Labs with gh workflow run labs-runner.yml. Here: the scripts parse, a result lands in results.json the way
   Labs reads it, and the workflow takes exactly the inputs Labs sends and runs these scripts.
   node tools/check/test_stations.js lab/labs-runner */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(-800) : "")); if (!c) fails++; };
const S = path.join(__dirname, "..", "script"), ROOT = path.resolve(__dirname, "..", "..", "..");
for (const f of ["emulator.sh", "kernel.sh"]) {
  const r = cp.spawnSync("bash", ["-n", path.join(S, f)], { encoding: "utf8" });
  ok(r.status === 0, f + " parses", r.stderr);
  ok(/R\(\) \{ python3 "\$H\/result\.py"/.test(fs.readFileSync(path.join(S, f), "utf8")), f + " writes its results with the result.py beside it");
}
const out = fs.mkdtempSync(path.join(os.tmpdir(), "labs-out-")), log = path.join(out, "x.log");
fs.writeFileSync(log, "a".repeat(7000) + "END");
let r = cp.spawnSync("python3", [path.join(S, "result.py"), "boot", "Boot time", "PASS", "EMULATOR", "booted in 41 s", log], { encoding: "utf8", env: Object.assign({}, process.env, { OUT: out }) });
cp.spawnSync("python3", [path.join(S, "result.py"), "anr", "ANRs", "FAIL", "EMULATOR", "2 ANRs"], { encoding: "utf8", env: Object.assign({}, process.env, { OUT: out }) });
const j = JSON.parse(fs.readFileSync(path.join(out, "results.json"), "utf8"));
ok(r.status === 0 && /^LABS-RESULT PASS boot: booted in 41 s/m.test(r.stdout), "a result is said in the job log", r.stdout + r.stderr);
ok(j.schema === 1 && j.results.length === 2 && j.results[0].status === "PASS" && j.results[0].evidence === "EMULATOR" && j.results[0].log.length === 6000 && /END$/.test(j.results[0].log) && j.results[1].log === "",
  "results.json keeps every result, the log cut to its last 6000 characters", JSON.stringify(j).slice(0, 300));
fs.rmSync(out, { recursive: true, force: true });
const wf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "labs-runner.yml"), "utf8");
ok(/workflow_dispatch:/.test(wf) && !/\n  push:/.test(wf), "the workflow runs only when started (no Actions minutes on a push)");
for (const k of ["job", "id", "api", "branch"]) ok(new RegExp("\\n      " + k + ":\\n").test(wf), "the workflow takes the input Labs sends: " + k);
ok(/bash lab\/labs-runner\/script\/emulator\.sh/.test(wf) && /bash lab\/labs-runner\/script\/kernel\.sh/.test(wf) && /name: labs-\$\{\{ inputs\.id \}\}/.test(wf), "it runs these scripts and uploads labs-<id>, which Labs downloads");
const page = fs.readFileSync(path.join(ROOT, "lab", "lab", "web", "meridian-labs-runner.js"), "utf8");
ok(/gh workflow run labs-runner\.yml/.test(page) && /-f job=.*-f id=.*-f api=.*-f branch=/.test(page) && /-n labs-/.test(page), "Labs starts this workflow by name with those inputs and downloads labs-<id>");
ok(/"kukirin-ui\/Meridian-Code"/.test(page) && !/S\.repo = S\.repo \|\| "kukirin-ui\/Clean-Meridian"/.test(page), "Labs starts it on Meridian-Code by default, not on the old repository");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
