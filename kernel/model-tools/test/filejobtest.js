/* write_file's script in a real shell: what it says about the check is true, and a link is not written through.   node kernel/model-tools/test/filejobtest.js */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process"), K = require("../../../tools/check/testkit.js");
globalThis.window = globalThis; require(K.web("meridian-tools.js"));
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 400) : "")); if (!c) fails++; };
const home = fs.mkdtempSync(path.join(os.tmpdir(), "file-")), bin = path.join(home, "bin"); fs.mkdirSync(bin);
/* only the shell's own tools, so python3 is missing whatever this computer has */
for (const t of ["date", "mkdir", "base64", "dirname", "basename", "cp", "wc", "tail", "readlink"]) fs.symlinkSync(cp.execSync("command -v " + t, { encoding: "utf8" }).trim(), path.join(bin, t));
const run = (p, text, PATH) => { const r = cp.spawnSync("/bin/sh", ["-c", MeridianTools.fileJob(p, text).cmd], { env: { HOME: home, PATH: PATH || bin }, encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
let r = run("~/a.py", "print(1)\n");
ok(r.code === 0 && /NOT CHECKED: python3/.test(r.out) && /WRITTEN \(NOT CHECKED\): /.test(r.out) && !/CHECK OK/.test(r.out), "a file nobody could check is not called checked", r);
r = run("~/b.py", "print(1)\n", process.env.PATH); ok(r.code === 0 && /CHECK OK: /.test(r.out), "one that was checked is", r);
r = run("~/b.py", "print(\n", process.env.PATH); ok(r.code === 1 && fs.readFileSync(path.join(home, "b.py"), "utf8") === "print(1)\n", "and a wrong one is not written", r);
fs.writeFileSync(path.join(home, "start"), "mine\n"); fs.symlinkSync(path.join(home, "start"), path.join(home, "note.txt"));
r = run("~/note.txt", "other\n"); ok(r.code === 1 && /is a link to/.test(r.out) && fs.readFileSync(path.join(home, "start"), "utf8") === "mine\n", "a link is not written through: the owner allowed another name", r);
fs.rmSync(home, { recursive: true, force: true }); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
