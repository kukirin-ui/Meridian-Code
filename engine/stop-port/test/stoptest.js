/* stop.sh asks meridian-hold when that parent is alive, and does not signal the server pid.
   A server with no holder is still identified by its command line. A reused pid is not KILL'd and is not STILL.
   The command line is read, then env kill runs. That window stays on the unowned path.
   node /tmp/run-cjs.cjs engine/stop-port/test/stoptest.js */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawn } = require("child_process");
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
  fs.mkdirSync(path.join(dir, "ports"), { recursive: true });
  const pids = { none: "", bad: "abc", gone: "4242", stuck: "4242", reuse: "4242", port: "7\n8", owned: "4242" }[kind];
  if (kind === "stuck" || kind === "reuse" || kind === "gone" || kind === "owned") proc(dir, 4242, "llama-server --port 8080 ");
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
  let watcher = null;
  if (kind === "owned") {
    proc(dir, 7777, "sh " + dir + "/meridian-hold 8080 ");
    fs.mkdirSync(path.join(dir, "ports", "8080"), { recursive: true });
    fs.writeFileSync(path.join(dir, "ports", "8080", "hold.pid"), "7777\n");
    const watch = path.join(dir, "watch.sh");
    fs.writeFileSync(watch, "#!/bin/sh\nwhile [ ! -f \"$1\" ]; do sleep 0.05; done\nprintf '%s' 'sleep 1' > \"$2\"\nprintf '%s' 'sleep 1' > \"$3\"\n", { mode: 0o755 });
    watcher = spawn(watch, [
      path.join(dir, "ports", "8080", "stop.req"),
      path.join(dir, "proc", "4242", "cmdline"),
      path.join(dir, "proc", "7777", "cmdline")
    ], { stdio: "ignore" });
  }
  let out = "", code = 0;
  try {
    out = execFileSync("sh", [sh, arg], {
      env: Object.assign({}, process.env, {
        PATH: dir + ":" + process.env.PATH,
        HOME: dir,
        MERIDIAN_PROC: path.join(dir, "proc"),
        MERIDIAN_PORTS: path.join(dir, "ports")
      }),
      encoding: "utf8",
      timeout: 15000
    });
  } catch (e) { out = String(e.stdout || ""); code = e.status; }
  if (watcher) watcher.kill("SIGKILL");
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
const owned = run("owned", "8080");
ok(owned.out === "STOPPED 8080" && owned.code === 0 && owned.log === "", "a held server is not signalled by pid; stop.req is the request", JSON.stringify(owned));
const ownedAll = run("owned", "all");
ok(ownedAll.out === "STOPPED all" && ownedAll.code === 0 && ownedAll.log === "", "stop all asks the holder and does not signal the server pid", JSON.stringify(ownedAll));
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
