/* If Termux lacks the timeout utility, diagnostic probes must fail closed and never execute unbounded checks. */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const path = require("path"), fs = require("fs"), os = require("os"), cp = require("child_process");
globalThis.window = globalThis;
require(__K.web("meridian-diag.js"));
const D = globalThis.MeridianDiag;
let fail = 0;
function ok(c, n, x) { console.log((c ? "ok   " : "FAIL ") + n + (x ? "  | " + x : "")); if (!c) fail++; }
const st = { getItem: () => "0", setItem: () => {} };
const s = D.snapshot({ cmd: "sleep 10", out: "", cwd: "" }, st);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "diag-timeout-guard-"));
const bin = path.join(dir, "bin"), marker = path.join(dir, "should-not-run"); fs.mkdirSync(bin);
function findExecutable(name) {
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch (_) {}
  }
  throw new Error("required test utility not found on PATH: " + name);
}
for (const x of ["date", "head", "sh"]) fs.symlinkSync(findExecutable(x), path.join(bin, x));
const script = D.probeScript(s, [{ id: "t.hang", cmd: `touch '${marker}'; sleep 10` }], { bare: true });
const f = path.join(dir, "probe.sh"); fs.writeFileSync(f, script);
const run = cp.spawnSync(path.join(bin, "sh"), [f], { encoding: "utf8", env: { PATH: bin } });
const pr = D.parseProbe(run.stdout || "");
D.applyEvidence(s, pr);
ok(run.status === 0, "fallback probe shell exits cleanly", String(run.stderr || "").slice(0, 100));
ok(pr.timeoutUnavailable === true, "timeout absence is explicitly detected");
ok(pr.sections["t.hang"] && pr.sections["t.hang"].state === "skipped", "unbounded check is marked skipped rather than run");
ok(!fs.existsSync(marker), "dangerously long check was not executed");
ok(s.missing.some(m => /timeout utility is unavailable/.test(m)), "report explains why checks were skipped");
fs.rmSync(dir, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
