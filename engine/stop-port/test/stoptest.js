/* stop.sh identifies a server by its command line, not by kill -0. A reused pid is not signalled and is not STILL.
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
  fs.writeFileSync(path.join(dir, name), body, { mode: 0o755 });
}

function proc(dir, pid, cmd) {
  fs.mkdirSync(path.join(dir, "proc", String(pid)), { recursive: true });
  fs.writeFileSync(path.join(dir, "proc", String(pid), "cmdline"), cmd);
}

function run(kind, arg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-stop-"));
  fs.mkdirSync(path.join(dir, "proc"), { recursive: true });
  const pids = { none: "", bad: "abc", gone: "4242", stuck: "4242", reuse: "4242", port: "7\n8" }[kind];
  if (kind === "stuck" || kind === "reuse" || kind === "gone") proc(dir, 4242, "llama-server --port 8080 ");
  if (kind === "gone") fs.rmSync(path.join(dir, "proc", "4242"), { recursive: true });
  if (kind === "port") { proc(dir, 7, "llama-server --port 8081 "); proc(dir, 8, "llama-server --port 8080 "); }
  bin(dir, "pgrep", "#!/bin/sh\nprintf '%s\\n' '" + pids + "'\n");
  bin(dir, "kill", "#!/bin/sh\necho \"$*\" >> \"" + dir + "/log\"\n"
    + "sig=; case \"$1\" in -9) sig=-9; shift;; esac\npid=$1\n"
    + "if [ -f \"" + dir + "/reuse\" ] && [ -z \"$sig\" ]; then printf '%s' 'sleep 1' > \"" + dir + "/proc/$pid/cmdline\"; exit 0; fi\n"
    + "if [ -f \"" + dir + "/stuck\" ]; then exit 1; fi\n"
    + "rm -f \"" + dir + "/proc/$pid/cmdline\"\nexit 0\n");
  if (kind === "reuse") fs.writeFileSync(path.join(dir, "reuse"), "1");
  if (kind === "stuck") fs.writeFileSync(path.join(dir, "stuck"), "1");
  let out = "", code = 0;
  try {
    out = execFileSync("sh", [sh, arg], { env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH, MERIDIAN_PROC: path.join(dir, "proc") }), encoding: "utf8" });
  } catch (e) { out = String(e.stdout || ""); code = e.status; }
  const log = fs.existsSync(path.join(dir, "log")) ? fs.readFileSync(path.join(dir, "log"), "utf8") : "";
  return { out: out.trim(), code: code, log: log.trim() };
}

const none = run("none", "all");
ok(none.out === "NONE all" && none.code === 0 && none.log === "", "no server is NONE and nothing is signalled", JSON.stringify(none));
const bad = run("bad", "all");
ok(bad.out === "NONE all" && bad.code === 0 && bad.log === "", "a non-numeric pid is ignored", JSON.stringify(bad));
const gone = run("gone", "all");
ok(gone.out === "STOPPED all" && gone.code === 0 && gone.log === "", "a pid with no command line is gone, and is not signalled", JSON.stringify(gone));
const reuse = run("reuse", "all");
ok(reuse.out === "STOPPED all" && reuse.code === 0 && !/(^|\n)-9 /.test("\n" + reuse.log), "a pid reused by another program is not STILL and is not KILL'd", JSON.stringify(reuse));
const stuck = run("stuck", "all");
ok(stuck.out === "STILL all" && stuck.code === 1 && /-9 4242/.test(stuck.log), "the same server still in /proc after KILL is STILL", JSON.stringify(stuck));
const one = run("port", "8080");
ok(one.out === "STOPPED 8080" && one.code === 0 && /\b8\b/.test(one.log) && !/\b7\b/.test(one.log), "only the server whose command line has this port is signalled", JSON.stringify(one));
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
