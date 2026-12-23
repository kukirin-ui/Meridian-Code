/* A repair hands its candidates over together. The real Sandbox and real programs, over the open line's runner (native/wire) and
   without it: the same fix, one job for a handful of candidates.   node tools/check/test_stations.js fixer/template-repair */
"use strict";
const path = require("path"), fs = require("fs"), os = require("os"), cp = require("child_process"), vm = require("vm"), crypto = require("crypto");
const K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js")), WIRE = path.join(__dirname, "../../../native/target/release/meridian-wire");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
function page(wire) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "tries-")), cmds = [], store = {};
  const w = { crypto: crypto.webcrypto, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, console, Date, Promise, Uint8Array, btoa: (s) => Buffer.from(s, "binary").toString("base64"), atob: (s) => Buffer.from(s, "base64").toString("binary"),
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } };
  w.window = w; w.globalThis = w; w.MeridianClock = { every: (s, fn) => { const t = setInterval(fn, 20); return { stop() { clearInterval(t); } }; } };
  w.MeridianFixAudit = { record: async () => ({ ok: true }), archiveWith() { } };
  vm.runInNewContext(K.page + "\n" + ["meridian-jobs.js", "meridian-sandbox-run.js", "meridian-sandbox.js", "meridian-struct.js", "meridian-repair.js"].map((f) => fs.readFileSync(K.web(f), "utf8")).join("\n"), w);
  w.MeridianPage.provide("parallel.core", () => () => true);
  w.MeridianPage.provide("parallel.jobOpen", () => (cmd) => { const j = { done: false, out: "", code: 0 }; cmds.push(cmd);
    const p = cp.spawn("sh", ["-c", cmd], { env: Object.assign({}, process.env, { HOME: home, MERIDIAN_WIRE: wire ? WIRE : "" }) });
    p.stdout.on("data", (b) => { j.out += b; }); p.stderr.on("data", (b) => { j.out += b; }); p.on("close", (c) => { j.done = true; j.code = c; }); return j; });
  w.MeridianPage.provide("parallel.jobPoll", () => (j) => JSON.stringify(j)); w.MeridianPage.provide("parallel.jobCancel", () => () => { });
  return { R: w.MeridianRepair, cmds, end: () => fs.rmSync(home, { recursive: true, force: true }) };
}
const GOOD = "def mean(xs):\n    s = 0\n    for i in range(len(xs)):\n        s += xs[i]\n    return s / len(xs)\n\ndef spread(xs):\n    m = mean(xs)\n    return sum((x - m) ** 2 for x in xs) / (len(xs) - 1)\n\nprint(mean([2, 4, 9]))\nprint(spread([2, 4, 9]))\n";
const BAD = GOOD.replace("(len(xs) - 1)", "(len(xs) + 1)"), WANT = "5.0\n13.0\n";
(async () => {
  const wired = fs.existsSync(WIRE); if (!wired) console.log("skip the open line's runner is not built here (cargo build --release -p wire in native/)");
  const seen = {};
  for (const on of wired ? [false, true] : [false]) {
    const P = page(on), t0 = Date.now(), tried = [];
    const r = await P.R.repair({ lang: "python", files: [{ path: "main.py", broken: BAD }], run: { cmd: "python3 main.py", timeoutS: 20 }, expect: WANT }, { onTry: (t) => tried.push(t) });
    const how = on ? " (over the line)" : " (by run.sh)";
    ok(r.ok && /len\(xs\) - 1/.test(r.files[0].text), "the wrong sign is found and put right" + how, r);
    ok(tried.length > 1 && tried.filter((t) => t.pass).length >= 1 && tried.every((t) => t.n <= r.tries), "every candidate that ran is told" + how, [tried.length, r.tries]);
    seen[on] = { ms: Date.now() - t0, jobs: P.cmds.length, tries: r.tries };
    P.end();
  }
  if (wired) ok(seen[true].jobs < seen[false].jobs / 3, "a handful of candidates is one job in Termux", seen);
  console.log("     " + JSON.stringify(seen));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
