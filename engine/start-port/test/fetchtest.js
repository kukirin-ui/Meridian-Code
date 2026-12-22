/* fetch-model.sh: a file that already matches is kept; a download that does not match its checksum is not used.
   node engine/start-port/test/fetchtest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process"), crypto = require("crypto");
const sh = path.resolve(__dirname, "../script/fetch-model.sh");
if (cp.spawnSync("sh", ["-c", "command -v curl"]).status !== 0) { console.log("SKIP: curl is not installed here"); process.exit(0); }
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fetch-model-"));
const models = path.join(dir, "models");
fs.mkdirSync(models);
function run(args) {
  return cp.spawnSync("sh", [sh].concat(args), { encoding: "utf8" });
}
const body = Buffer.from("meridian-pin");
const dest = path.join(models, "Qwen3-0.6B.litertlm");
fs.writeFileSync(dest, body);
let r = run(["Qwen3-0.6B.litertlm", "https://example.invalid/nope", sha(body), String(body.length), dest]);
ok(r.status === 0 && /already here/.test(r.stdout), "a file that already matches is not downloaded again", r.stdout + r.stderr);
const bad = Buffer.from("not-the-model");
const src = path.join(dir, "src.bin");
fs.writeFileSync(src, bad);
const dest2 = path.join(models, "bad.litertlm");
const wrong = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
r = run(["bad.litertlm", "file://" + src, wrong, String(bad.length), dest2]);
ok(r.status !== 0 && /checksum/.test(r.stdout) && !fs.existsSync(dest2), "a file that does not match its checksum is not used", r.stdout + r.stderr);
const dest3 = path.join(models, "ok.litertlm");
r = run(["ok.litertlm", "file://" + src, sha(bad), String(bad.length), dest3]);
ok(r.status === 0 && fs.existsSync(dest3) && sha(fs.readFileSync(dest3)) === sha(bad), "a file that matches is kept", r.stdout + r.stderr);
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
