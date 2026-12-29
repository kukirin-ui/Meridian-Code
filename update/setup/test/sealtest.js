/* The seal: nothing but Setup changes Meridian's own files in Termux. Every change by something else is named (also a changed seal),
   Setup puts the originals back, the owner's preset stays his, and two setups never run at once.
   node update/setup/test/sealtest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const ROOT = process.env.MERIDIAN_ROOT || path.resolve(__dirname, "../../..");
const script = path.join(ROOT, "update/setup/src/main/resources/termux/meridian-setup.sh");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };
const root = fs.mkdtempSync(path.join(os.tmpdir(), "seal-")), home = path.join(root, "home"), stage = path.join(root, "stage"), bundle = path.join(root, "b.tgz"), M = path.join(home, ".meridian");
fs.mkdirSync(home);
const conf = JSON.parse(fs.readFileSync(path.join(ROOT, "update/setup/conf/termux-bundle.json"), "utf8"));
const files = []; (function walk(o) { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") { if (o.path && o.from && /^engine\//.test(o.path)) files.push(o); Object.keys(o).forEach((k) => walk(o[k])); } })(conf);
for (const f of files) { const d = path.join(stage, f.path), s = path.join(ROOT, f.from); if (!fs.existsSync(s) || fs.statSync(s).isDirectory()) continue; fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(s, d); }
fs.mkdirSync(path.join(stage, "ports/9001"), { recursive: true });
fs.writeFileSync(path.join(stage, "ports/9001/preset.env"), "ROLE='chat'\nPORT='9001'\nBUILD='cpu'\n");
cp.spawnSync("tar", ["-czf", bundle, "-C", stage, "engine", "ports"]);
const run = (...a) => cp.spawnSync("bash", [script, ...a], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home }) });
/* a server and a library of the port, as an engine's install leaves them */
fs.mkdirSync(path.join(M, "ports/9001/bin"), { recursive: true }); fs.mkdirSync(path.join(M, "ports/9001/lib"), { recursive: true });
fs.writeFileSync(path.join(M, "ports/9001/bin/llama-server"), "server"); fs.writeFileSync(path.join(M, "ports/9001/lib/libllama.so"), "library");
let r = run("--place", bundle), sha = (r.stdout.match(/^SEAL ([0-9a-f]{64})$/m) || [])[1];
ok(r.status === 0 && !!sha, "Setup seals what it placed and says the seal's checksum", r.stdout + r.stderr);
const sealed = () => run("--sealed", sha).stdout.trim();
ok(sealed() === "SEALED", "untouched: sealed", sealed());
const start = path.join(M, "engine/start-port/script/start.sh"), want = fs.readFileSync(start);
ok((fs.statSync(start).mode & 0o222) === 0, "an official file is read-only");
ok(!/preset|models/.test(fs.readFileSync(path.join(M, "seal"), "utf8").replace(/port-preset|models\.sh/g, "")), "no preset and no model stands in the seal");
fs.appendFileSync(path.join(M, "ports/9001/preset.env"), "CTX='4096'\n");
ok(sealed() === "SEALED", "the owner's own preset is his: changing it breaks nothing");
fs.writeFileSync(path.join(root, "evil"), "echo other\n"); fs.renameSync(path.join(root, "evil"), start);
ok(sealed() === "CHANGED engine/start-port/script/start.sh", "a replaced script is named", sealed());
fs.chmodSync(path.join(M, "ports/9001/lib/libllama.so"), 0o644); fs.writeFileSync(path.join(M, "ports/9001/lib/libllama.so"), "other"); fs.unlinkSync(path.join(M, "ports/9001/bin/llama-server"));
ok(/ports\/9001\/lib\/libllama\.so/.test(sealed()) && /ports\/9001\/bin\/llama-server/.test(sealed()), "a changed library and a deleted server are named", sealed());
/* whoever changes the seal too is seen: Core has its checksum */
cp.spawnSync("bash", ["-c", "cd \"$1\" && chmod u+w seal; sha256sum $(cut -c67- seal) 2>/dev/null > s2; mv -f s2 seal", "x", M]);
ok(sealed() === "CHANGED seal", "a seal made anew by something else is not Core's", sealed());
r = run("--place", bundle); sha = (r.stdout.match(/^SEAL ([0-9a-f]{64})$/m) || [])[1];
ok(fs.readFileSync(start).equals(want) && sealed() === "SEALED", "Setup puts the original back and seals again", r.stdout + r.stderr);
ok(/CTX='4096'/.test(fs.readFileSync(path.join(M, "ports/9001/preset.env"), "utf8")), "the owner's preset is still his");
/* two at once */
const other = cp.spawn("bash", ["-c", "sleep 20; :", "x"]); fs.symlinkSync(String(other.pid), path.join(M, "setup.lock"));
r = run("--place", bundle);
ok(r.status !== 0 && /FAILED another setup is running/.test(r.stdout), "a second setup changes nothing while one runs", r.stdout);
other.kill("SIGKILL");
setTimeout(() => {
  r = run("--place", bundle);
  ok(r.status === 0 && !fs.existsSync(path.join(M, "setup.lock")), "the lock of a setup that was killed does not hold the next one; the lock is gone afterwards", r.stdout + r.stderr);
  /* Setup's look names it in the inventory */
  const w = path.join(root, "want"); fs.writeFileSync(w, "bundle x\nseal " + sha + "\n");
  let inv = JSON.parse(run("--check", w).stdout.trim().split("\n").pop());
  ok(inv.items.some((x) => x.id === "seal:files" && x.state === "ok"), "the inventory says sealed", JSON.stringify(inv.items));
  fs.unlinkSync(start); inv = JSON.parse(run("--check", w).stdout.trim().split("\n").pop());
  ok(inv.items.some((x) => x.id === "seal:files" && x.state === "bad" && x.file === "engine/start-port/script/start.sh"), "and which file is not", JSON.stringify(inv.items));
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
}, 200);
