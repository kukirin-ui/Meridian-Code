/* Setup installs the engine every run and writes a preset only when the phone has none.
   A LiteRT-LM port gets an empty dispatch folder. No vendor library is copied.
   node update/setup/test/placetest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const ROOT = process.env.MERIDIAN_ROOT || path.resolve(__dirname, "../../..");
const script = path.join(ROOT, "update/setup/src/main/resources/termux/meridian-setup.sh");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const engine = [
  "engine/start-port/script/start.sh",
  "engine/start-port/script/litert-server.py",
  "engine/start-port/script/fetch-model.sh",
  "engine/stop-port/script/stop.sh",
  "engine/port-health/script/health.sh",
  "engine/fit/script/decide.sh",
  "engine/port-preset/script/check.sh",
  "engine/port-preset/script/set.sh",
  "engine/port-preset/script/change.sh",
  "engine/port-preset/script/cores.sh",
  "engine/port-preset/script/compare.sh",
  "engine/model-catalog/script/models.sh"
];
const root = fs.mkdtempSync(path.join(os.tmpdir(), "place-"));
const home = path.join(root, "home");
const stage = path.join(root, "stage");
const bundle = path.join(root, "b.tgz");
fs.mkdirSync(home);
function fill(mark) {
  fs.rmSync(stage, { recursive: true, force: true });
  for (const rel of engine) {
    const dest = path.join(stage, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const src = path.join(ROOT, rel);
    fs.writeFileSync(dest, rel.endsWith("start.sh") ? mark : fs.readFileSync(src));
  }
  fs.mkdirSync(path.join(stage, "ports/9001"), { recursive: true });
  fs.mkdirSync(path.join(stage, "ports/9002"), { recursive: true });
  fs.writeFileSync(path.join(stage, "ports/9001/preset.env"), "ROLE='chat'\nPORT='9001'\nBUILD='cpu'\n");
  fs.writeFileSync(path.join(stage, "ports/9002/preset.env"), "ROLE='chat'\nPORT='9002'\nBUILD='litert'\nMODEL='/data/data/com.termux/files/home/models/Qwen3-0.6B.litertlm'\n");
  cp.spawnSync("tar", ["-czf", bundle, "-C", stage, "engine", "ports"], { stdio: "inherit" });
}
function place() {
  return cp.spawnSync("bash", [script, "--place", bundle], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home }) });
}
const M = path.join(home, ".meridian");
fill("echo one\n");
let r = place();
ok(r.status === 0 && /PLACED/.test(r.stdout) && /OK engine/.test(r.stdout), "the bundle places the engine", r.stdout + r.stderr);
ok(fs.readFileSync(path.join(M, "engine/start-port/script/start.sh"), "utf8") === "echo one\n", "the engine script is installed");
ok((fs.statSync(path.join(M, "engine/start-port/script/start.sh")).mode & 0o111) !== 0, "a script is executable");
ok(fs.readFileSync(path.join(M, "ports/9001/preset.env"), "utf8").includes("BUILD='cpu'"), "a missing preset is written");
ok(fs.existsSync(path.join(M, "ports/9002/dispatch")) && fs.existsSync(path.join(M, "ports/9002/cache")), "a LiteRT-LM port gets an empty dispatch folder and a cache");
ok(fs.readdirSync(path.join(M, "ports/9002/dispatch")).length === 0, "the dispatch folder is empty: no vendor library is shipped");
fs.writeFileSync(path.join(M, "ports/9001/preset.env"), "EDITED\n");
fill("echo two\n");
r = place();
ok(r.status === 0, "a second run still places", r.stdout + r.stderr);
ok(fs.readFileSync(path.join(M, "engine/start-port/script/start.sh"), "utf8") === "echo two\n", "the engine script is replaced");
ok(fs.readFileSync(path.join(M, "ports/9001/preset.env"), "utf8") === "EDITED\n", "an edited preset is not replaced");
ok(fs.readFileSync(path.join(M, "ports/9001/preset.shipped"), "utf8").includes("BUILD='cpu'"), "the shipped preset is kept beside it, for Boot's way back");
const sh = fs.readFileSync(script, "utf8");
ok(!/808[0-7]/.test(sh), "the setup script still names no port of its own");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
