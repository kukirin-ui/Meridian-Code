/* library/learn-merge: the daily merge runs from Meridian's own place, with no clone, and keeps only passed work without
   secrets, no row twice, a new version only past the minimum.   node tools/check/test_stations.js library/learn-merge */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const ROOT = path.resolve(__dirname, "..", "..", "..");
const SCRIPT = path.join(__dirname, "..", "script", "merge.py");
const RULES = path.join(ROOT, "core", "secrets", "conf", "secret-rules.json");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "learn-merge-")), src = path.join(tmp, "exports"), out = path.join(tmp, "train");
fs.mkdirSync(src);
const row = (q, a, o) => JSON.stringify(Object.assign({ messages: [{ role: "user", content: q }, { role: "assistant", content: a }], app: "parallel" }, o)) + "\n";
const run = (min, extra) => cp.spawnSync("python3", [SCRIPT, "--from", src, "--out", out, "--min", String(min), "--rules", RULES].concat(extra || []), { encoding: "utf8" });

fs.writeFileSync(path.join(src, "train_fixer-shell_20261212.jsonl"),
  row("pkg says unable to locate", "Run pkg update first.", { outcome: "pass" })
  + row("same again", "Run pkg update first.", { outcome: "pass" })
  + row("it failed", "no idea", { outcome: "fail" })
  + row("my token", "use ghp_" + "a".repeat(30), { outcome: "pass" })
  + row("teacher said", "The judged answer.", { outcome: "teacher" })
  + row("verified work", "Done and checked.", { trust: "VERIFIED" }));
let r = run(10);
ok(r.status === 0 && /fixer-shell 4 new rows waiting \(a new version at 10\)/.test(r.stdout) && /LEARN-OK/.test(r.stdout) && !fs.existsSync(path.join(out, "fixer-shell_v1.jsonl")), "below the minimum the rows wait and nothing is written", r.stdout + r.stderr);
ok(/left out 1 rows that look like they hold a key/.test(r.stdout), "a row with a key is left out (the family's secret shapes)", r.stdout);
r = run(1);
const v1 = path.join(out, "fixer-shell_v1.jsonl");
ok(r.status === 0 && /^ready fixer-shell 4$/m.test(r.stdout) && fs.existsSync(v1) && fs.readFileSync(v1, "utf8").trim().split("\n").length === 4, "past the minimum a new version holds the passed rows and says ready", r.stdout);
ok(!/ghp_/.test(fs.readFileSync(v1, "utf8")) && !/no idea/.test(fs.readFileSync(v1, "utf8")), "no secret and no failed work in the training data");
r = run(1);
ok(/fixer-shell nothing new/.test(r.stdout) && !fs.existsSync(path.join(out, "fixer-shell_v2.jsonl")) && !/^ready /m.test(r.stdout), "a second run adds no row twice", r.stdout);
fs.appendFileSync(path.join(src, "train_fixer-shell_20261212.jsonl"), row("new one", "A new fix.", { outcome: "pass" }));
r = run(1);
ok(/^ready fixer-shell 1$/m.test(r.stdout) && fs.readFileSync(path.join(out, "fixer-shell_v2.jsonl"), "utf8").trim().split("\n").length === 5 && fs.existsSync(v1), "a new row makes v2 with all rows; v1 is kept", r.stdout);
ok(fs.readdirSync(src).length === 1, "the exports are never deleted");
r = run(1, ["--rules", path.join(tmp, "none.json")]);
ok(r.status === 1 && /^LEARN-FAILED the secret shapes could not be read/m.test(r.stdout), "without the secret shapes nothing is merged and it says why", r.stdout);
const empty = fs.mkdtempSync(path.join(os.tmpdir(), "learn-empty-"));
r = cp.spawnSync("python3", [SCRIPT, "--from", empty, "--out", out, "--rules", RULES], { encoding: "utf8" });
ok(r.status === 0 && /no exports in/.test(r.stdout) && /LEARN-OK/.test(r.stdout), "no exports yet is not an error");
fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(empty, { recursive: true, force: true });
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
