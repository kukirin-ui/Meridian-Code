/* stop.sh may say STOPPED only after the process is gone. A kill that does not take is STILL, and an empty port is NONE.
   node tools/check/test_stations.js engine/stop-port */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const sh = path.join(__dirname, "../script/stop.sh");

function bin(dir, name, body) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, body, { mode: 0o755 });
}

function run(kind) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-stop-"));
  const pid = path.join(dir, "4242");
  if (kind !== "none") fs.writeFileSync(pid, "alive");
  if (kind === "stuck") fs.writeFileSync(path.join(dir, "unkillable"), "1");
  if (kind === "none") fs.writeFileSync(path.join(dir, "empty"), "1");
  bin(dir, "pgrep", "#!/bin/sh\nif [ -f \"" + dir + "/empty\" ]; then exit 1; fi\necho 4242\n");
  bin(dir, "kill", "#!/bin/sh\nsig=\ncase \"$1\" in -0|-9) sig=$1; shift;; esac\npid=$1\nflag=\"" + dir + "/$pid\"\n"
    + "if [ \"$sig\" = -0 ]; then [ -f \"$flag\" ]; exit; fi\n"
    + "if [ -f \"" + dir + "/unkillable\" ]; then exit 0; fi\n"
    + "rm -f \"$flag\"\nexit 0\n");
  let out = "", code = 0;
  try { out = execFileSync("sh", [sh, "all"], { env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH }), encoding: "utf8" }); }
  catch (e) { out = String(e.stdout || ""); code = e.status; }
  return { out: out.trim(), code: code };
}

const none = run("none");
ok(none.out === "NONE all" && none.code === 0, "nothing running is NONE, not STOPPED", JSON.stringify(none));
const gone = run("gone");
ok(gone.out === "STOPPED all" && gone.code === 0, "a process that dies is STOPPED", JSON.stringify(gone));
const stuck = run("stuck");
ok(stuck.out === "STILL all" && stuck.code === 1, "a process that survives the kill is STILL", JSON.stringify(stuck));
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
