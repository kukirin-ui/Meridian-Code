/* A server start.sh starts is stopped through its parent (meridian-hold), not by signalling the pid.
   "owned": the command line becomes sleep 1 after the holder is asked. The PATH kill is not called.
   "residual": no holder. The command line changes after same() has read it and before env kill.
   That signal is still delivered. The window stays for a server this script did not start.
   A live section then starts a real stand-in and stops it. Not a phone.
   node engine/start-port/test/killtest.js */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawn } = require("child_process");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const sh = path.join(__dirname, "../script/start.sh");
const stopSh = path.join(__dirname, "../../stop-port/script/stop.sh");

const sleepBuf = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  Atomics.wait(sleepBuf, 0, 0, ms);
}

function procState(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return "invalid";
  try {
    const stat = fs.readFileSync("/proc/" + n + "/stat", "utf8");
    const rp = stat.lastIndexOf(")");
    if (rp === -1) return "unparsed:" + stat.trim();
    const rest = stat.slice(rp + 2).trim();
    return rest ? rest.split(/\s+/)[0] : "unparsed";
  } catch (e) {
    if (e && (e.code === "ENOENT" || e.code === "ESRCH")) return "missing";
    return "err:" + (e && e.code ? e.code : String(e));
  }
}

function procCmdline(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return "";
  try {
    return fs.readFileSync("/proc/" + n + "/cmdline", "utf8").replace(/\0/g, " ").trim();
  } catch (e) {
    return "";
  }
}

function isDeadState(st) {
  return st === "missing" || st === "Z";
}

function waitUntil(predicate, describeLast, timeoutMs, pollMs) {
  const step = pollMs || 20;
  const start = Date.now();
  const deadline = start + timeoutMs;
  while (true) {
    const val = predicate();
    if (val) return { ok: true, value: val, last: describeLast(), elapsedMs: Date.now() - start };
    if (Date.now() >= deadline) {
      return { ok: false, value: null, last: describeLast(), elapsedMs: Date.now() - start };
    }
    sleepSync(step);
  }
}

function killAndWaitDead(pid, opts) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return;
  const group = opts && opts.group;
  const timeoutMs = (opts && opts.timeoutMs) || 3000;
  if (!isDeadState(procState(n))) {
    if (group) { try { process.kill(-n, "SIGKILL"); } catch (e) {} }
    try { process.kill(n, "SIGKILL"); } catch (e) {}
    waitUntil(() => isDeadState(procState(n)), () => "pid=" + n + " state=" + procState(n), timeoutMs, 15);
  }
}

function rmDirSafe(dir) {
  if (!dir) return;
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
}

function bin(dir, name, body) {
  fs.writeFileSync(path.join(dir, name), body, { mode: 0o755 });
}

function run(kind) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-start-"));
  let watcher = null;
  try {
    fs.mkdirSync(path.join(dir, "proc", "4242"), { recursive: true });
    fs.mkdirSync(path.join(dir, "ports", "8080", "bin"), { recursive: true });
    fs.mkdirSync(path.join(dir, "engine", "port-preset", "script"), { recursive: true });
    fs.writeFileSync(path.join(dir, "model.gguf"), "x");
    fs.writeFileSync(path.join(dir, "preset.env"),
      "ROLE='chat'\nPORT='8080'\nBUILD='pkg'\nMODEL='" + dir + "/model.gguf'\nCTX='512'\nTHREADS='1'\nCORES=''\nNGL='0'\nARGS=''\nWAIT='0'\nLORA=''\nSPEC=''\n");
    bin(path.join(dir, "ports", "8080", "bin"), "llama-server", "#!/bin/sh\nexit 0\n");
    bin(path.join(dir, "engine", "port-preset", "script"), "check.sh", "#!/bin/sh\necho OK\n");
    if (kind !== "gone") fs.writeFileSync(path.join(dir, "proc", "4242", "cmdline"), "llama-server --port 8080 ");
    bin(dir, "pgrep", "#!/bin/sh\nprintf '%s\\n' '4242'\n");
    bin(dir, "curl", "#!/bin/sh\nexit 1\n");
    bin(dir, "tr", "#!/bin/sh\nin=$(cat)\n"
      + "if [ -f \"" + dir + "/gap\" ] && printf '%s' \"$in\" | grep -q 'llama-server --port 8080'; then\n"
      + "  n=0; [ -f \"" + dir + "/hits\" ] && n=$(cat \"" + dir + "/hits\"); echo $((n+1)) > \"" + dir + "/hits\"\n"
      + "  if [ \"$n\" = 1 ]; then printf '%s' 'sleep 1' > \"" + dir + "/proc/4242/cmdline\"; fi\n"
      + "fi\n"
      + "printf '%s\\n' \"$in\"\n");
    bin(dir, "kill", "#!/bin/sh\nline=$(cat \"" + dir + "/proc/$2/cmdline\" 2>/dev/null || cat \"" + dir + "/proc/$1/cmdline\" 2>/dev/null || echo missing)\n"
      + "echo \"$* CMDLINE=$line\" >> \"" + dir + "/log\"\n"
      + "sig=; case \"$1\" in -9) sig=-9; shift;; esac\npid=$1\n"
      + "if [ -f \"" + dir + "/reuse\" ] && [ -z \"$sig\" ]; then printf '%s' 'sleep 1' > \"" + dir + "/proc/$pid/cmdline\"; exit 0; fi\n"
      + "if [ -f \"" + dir + "/stuck\" ]; then exit 1; fi\n"
      + "rm -f \"" + dir + "/proc/$pid/cmdline\"\nexit 0\n");
    if (kind === "reuse") fs.writeFileSync(path.join(dir, "reuse"), "1");
    if (kind === "stuck") fs.writeFileSync(path.join(dir, "stuck"), "1");
    if (kind === "residual") fs.writeFileSync(path.join(dir, "gap"), "1");
    if (kind === "owned") {
      fs.mkdirSync(path.join(dir, "proc", "7777"), { recursive: true });
      fs.writeFileSync(path.join(dir, "proc", "7777", "cmdline"), "sh " + dir + "/meridian-hold 8080 ");
      fs.writeFileSync(path.join(dir, "ports", "8080", "hold.pid"), "7777\n");
      const watch = path.join(dir, "watch.sh");
      fs.writeFileSync(watch, "#!/bin/sh\nwhile [ ! -f \"$1\" ]; do sleep 0.02; done\nprintf '%s' 'sleep 1' > \"$2\"\nprintf '%s' 'sleep 1' > \"$3\"\n", { mode: 0o755 });
      watcher = spawn(watch, [
        path.join(dir, "ports", "8080", "stop.req"),
        path.join(dir, "proc", "4242", "cmdline"),
        path.join(dir, "proc", "7777", "cmdline")
      ], { stdio: "ignore", detached: true });
    }
    let out = "", code = 0;
    try {
      out = execFileSync("sh", [sh, path.join(dir, "preset.env")], {
        env: Object.assign({}, process.env, {
          PATH: dir + ":" + process.env.PATH,
          HOME: dir,
          MERIDIAN_PROC: path.join(dir, "proc"),
          MERIDIAN_ENGINE: path.join(dir, "engine"),
          MERIDIAN_PORTS: path.join(dir, "ports")
        }),
        encoding: "utf8"
      });
    } catch (e) { out = String(e.stdout || ""); code = e.status; }
    const log = fs.existsSync(path.join(dir, "log")) ? fs.readFileSync(path.join(dir, "log"), "utf8") : "";
    return { out: out.trim(), code: code, log: log.trim() };
  } finally {
    if (watcher && watcher.pid) {
      killAndWaitDead(watcher.pid, { group: true, timeoutMs: 3000 });
    }
    // Wait for any real meridian-hold spawned by start.sh to exit before removing dir.
    const holdPidFile = path.join(dir, "ports", "8080", "hold.pid");
    try { fs.writeFileSync(path.join(dir, "ports", "8080", "stop.req"), ""); } catch (e) {}
    if (fs.existsSync(holdPidFile)) {
      const hp = fs.readFileSync(holdPidFile, "utf8").trim();
      if (hp && hp !== "7777" && procCmdline(hp).indexOf(dir) !== -1) {
        const w = waitUntil(() => isDeadState(procState(hp)), () => "holdPid=" + hp + " state=" + procState(hp), 3000, 20);
        if (!w.ok) killAndWaitDead(hp, { timeoutMs: 2000 });
      }
    }
    rmDirSafe(dir);
  }
}

const reuse = run("reuse");
ok(reuse.code === 1 && /FAIL 8080/.test(reuse.out) && !/(^|\n)-9 /.test("\n" + reuse.log) && /^4242 CMDLINE=llama-server --port 8080/.test(reuse.log),
  "after TERM the identity change is seen, so KILL is not sent",
  "expected=code:1,FAIL 8080,TERM only on 4242 observed=" + JSON.stringify(reuse));
const owned = run("owned");
ok(owned.code === 1 && /FAIL 8080/.test(owned.out) && owned.log === "",
  "a held server is not signalled by pid when its command line changes",
  "expected=code:1,FAIL 8080,empty kill log observed=" + JSON.stringify(owned));
const residual = run("residual");
ok(residual.code === 1 && /FAIL 8080/.test(residual.out) && /^4242 CMDLINE=sleep 1/.test(residual.log) && !/(^|\n)-9 /.test("\n" + residual.log),
  "with no holder, TERM still reaches a pid that changed after the check",
  "expected=code:1,FAIL 8080,TERM on changed 4242 observed=" + JSON.stringify(residual));
const gone = run("gone");
ok(gone.code === 1 && /FAIL 8080/.test(gone.out) && gone.log === "",
  "a pid with no command line is not signalled",
  "expected=code:1,FAIL 8080,empty kill log observed=" + JSON.stringify(gone));
const stuck = run("stuck");
ok(stuck.code === 1 && /FAIL 8080/.test(stuck.out) && /-9 4242/.test(stuck.log),
  "the same server still on this port is KILL'd",
  "expected=code:1,FAIL 8080,-9 4242 in log observed=" + JSON.stringify(stuck));

function zombieKeepsItsPid() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-zombie-"));
  const pidFile = path.join(dir, "child.pid");
  const doneFile = path.join(dir, "reaped.done");
  let parent = null;
  let childPid = 0;
  try {
    const pyCode = [
      "import os, signal, subprocess, sys",
      "p = subprocess.Popen(['sleep', '30'])",
      "try:",
      "    os.kill(p.pid, signal.SIGKILL)",
      "    with open(sys.argv[1], 'w') as f:",
      "        f.write(str(p.pid) + '\\n')",
      "    sys.stdin.readline()",
      "finally:",
      "    try: os.kill(p.pid, signal.SIGKILL)",
      "    except OSError: pass",
      "    p.wait()",
      "with open(sys.argv[2], 'w') as f:",
      "    f.write('done\\n')"
    ].join("\n");
    parent = spawn("python3", ["-c", pyCode, pidFile, doneFile], { stdio: ["pipe", "ignore", "ignore"], detached: true });

    const gotPid = waitUntil(() => {
      if (!fs.existsSync(pidFile)) return false;
      const t = fs.readFileSync(pidFile, "utf8").trim();
      return /^\d+$/.test(t) ? Number(t) : false;
    }, () => "pidFileExists=" + fs.existsSync(pidFile) + " parentState=" + procState(parent.pid), 5000, 15);
    childPid = gotPid.ok ? gotPid.value : 0;

    let zombieWait = { ok: false, last: "no child pid" };
    let procExistsWhileZombie = false;
    if (gotPid.ok) {
      zombieWait = waitUntil(() => procState(childPid) === "Z",
        () => "childPid=" + childPid + " state=" + procState(childPid) + " procExists=" + fs.existsSync("/proc/" + childPid),
        5000, 15);
      procExistsWhileZombie = fs.existsSync("/proc/" + childPid);
    }

    try { parent.stdin.end("go\n"); } catch (e) {}
    let reapedWait = { ok: false, last: "skipped" };
    if (gotPid.ok) {
      reapedWait = waitUntil(() => fs.existsSync(doneFile) && procState(childPid) === "missing",
        () => "doneFile=" + fs.existsSync(doneFile) + " childPid=" + childPid + " state=" + procState(childPid),
        5000, 15);
    }

    ok(gotPid.ok && zombieWait.ok && procExistsWhileZombie && reapedWait.ok,
      "an unreaped child keeps its pid until wait",
      "expected=child reaches state=Z with /proc/<pid> present, then state=missing after wait"
        + " observed=gotPid(" + gotPid.last + ") zombie(" + zombieWait.last + ") reaped(" + reapedWait.last + ")");
  } finally {
    if (parent && parent.stdin && !parent.stdin.destroyed) { try { parent.stdin.end(); } catch (e) {} }
    if (childPid) killAndWaitDead(childPid, { timeoutMs: 2000 });
    if (parent && parent.pid) killAndWaitDead(parent.pid, { group: true, timeoutMs: 3000 });
    rmDirSafe(dir);
  }
}
zombieKeepsItsPid();

function groupKillStopsTheBackgroundedServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-group-"));
  const outf = path.join(dir, "out");
  let outFd = null;
  let leaderProc = null;
  let leaderPid = 0;
  let childPid = 0;
  try {
    outFd = fs.openSync(outf, "w");
    leaderProc = spawn("sh", ["-c", "sleep 40 & echo child=$!; echo leader=$$; wait"], {
      detached: true,
      stdio: ["ignore", outFd, outFd]
    });
    fs.closeSync(outFd);
    outFd = null;

    const parsed = waitUntil(() => {
      if (!fs.existsSync(outf)) return false;
      const txt = fs.readFileSync(outf, "utf8");
      const cm = /^child=(\d+)$/m.exec(txt);
      const lm = /^leader=(\d+)$/m.exec(txt);
      return cm && lm ? { child: Number(cm[1]), leader: Number(lm[1]) } : false;
    }, () => "out=" + JSON.stringify(fs.existsSync(outf) ? fs.readFileSync(outf, "utf8") : "")
      + " leaderProcState=" + procState(leaderProc.pid), 5000, 15);

    if (parsed.ok) {
      childPid = parsed.value.child;
      leaderPid = parsed.value.leader;
    }

    let bothLive = { ok: false, last: "no pids" };
    if (parsed.ok) {
      bothLive = waitUntil(() => !isDeadState(procState(childPid)) && !isDeadState(procState(leaderPid)),
        () => "child=" + childPid + ":" + procState(childPid) + " leader=" + leaderPid + ":" + procState(leaderPid),
        5000, 15);
      try { process.kill(-leaderPid, "SIGTERM"); } catch (e) {}
    }

    let bothDead = { ok: false, last: "not signalled" };
    if (parsed.ok) {
      bothDead = waitUntil(() => isDeadState(procState(childPid)) && isDeadState(procState(leaderPid)),
        () => "child=" + childPid + ":" + procState(childPid) + " leader=" + leaderPid + ":" + procState(leaderPid),
        5000, 15);
    }

    ok(parsed.ok && bothLive.ok && bothDead.ok,
      "TERM to the launcher's process group also stops the server it backgrounded",
      "expected=child and leader both reach state Z or missing after SIGTERM to -leader"
        + " observed=parsed(" + parsed.last + ") live(" + bothLive.last + ") dead(" + bothDead.last + ")");
  } finally {
    if (outFd !== null) { try { fs.closeSync(outFd); } catch (e) {} }
    if (leaderPid) killAndWaitDead(leaderPid, { group: true, timeoutMs: 3000 });
    else if (leaderProc && leaderProc.pid) killAndWaitDead(leaderProc.pid, { group: true, timeoutMs: 3000 });
    if (childPid) killAndWaitDead(childPid, { timeoutMs: 3000 });
    rmDirSafe(dir);
  }
}
groupKillStopsTheBackgroundedServer();

function live() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-live-"));
  const ports = path.join(dir, "ports");
  const eng = path.join(dir, "engine", "port-preset", "script");
  let serverPid = "";
  let holdPid = "";
  let unownedChild = null;
  let env = null;
  const used = [];
  try {
    fs.mkdirSync(eng, { recursive: true });
    fs.mkdirSync(path.join(dir, "bin"), { recursive: true });
    bin(eng, "check.sh", "#!/bin/sh\necho OK\n");
    bin(path.join(dir, "bin"), "pgrep", "#!/bin/sh\n# names this sandbox has no procps for\n" +
      "for d in /proc/[0-9]*; do\n" +
      "  c=$(cat \"$d/comm\" 2>/dev/null) || continue\n" +
      "  case \"$c\" in llama-server|litert-server) echo \"${d##*/}\";; esac\n" +
      "done\n");
    const log = path.join(dir, "envkill.log");
    bin(path.join(dir, "bin"), "kill", "#!/bin/sh\necho \"$*\" >> \"" + log + "\"\nkill \"$@\"\n");
    const server = "#!/usr/bin/env python3\n" +
      "import ctypes, sys\n" +
      "from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer\n" +
      "ctypes.CDLL(None).prctl(15, b'llama-server', 0, 0, 0)\n" +
      "args = sys.argv[1:]\n" +
      "def arg(f, d='0'):\n" +
      "    return args[args.index(f)+1] if f in args and args.index(f)+1 < len(args) else d\n" +
      "port = int(arg('--port')); ctx = int(arg('-c', '512'))\n" +
      "class H(BaseHTTPRequestHandler):\n" +
      "    def log_message(self, *a): pass\n" +
      "    def do_GET(self):\n" +
      "        if self.path == '/health': b = b'{\"status\":\"ok\"}'\n" +
      "        elif self.path == '/props': b = ('{\"n_ctx\":%d}' % ctx).encode()\n" +
      "        else:\n" +
      "            self.send_response(404); self.end_headers(); return\n" +
      "        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)\n" +
      "ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()\n";
    const pyPort = execFileSync("python3", ["-c", "import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()"], { encoding: "utf8" }).trim();
    const port = String(Number(pyPort));
    used.push(port);
    fs.writeFileSync(path.join(dir, "model.gguf"), "not-a-header");
    function preset(args) {
      const p = path.join(dir, "preset-" + String(args).replace(/\W/g, "") + ".env");
      fs.writeFileSync(p, "ROLE='chat'\nPORT='" + port + "'\nBUILD='pkg'\nMODEL='" + dir + "/model.gguf'\nCTX='512'\nTHREADS='1'\nCORES=''\nNGL='0'\nARGS='" + args + "'\nWAIT='8'\nLORA=''\nSPEC=''\n");
      return p;
    }
    const binDir = path.join(ports, port, "bin");
    fs.mkdirSync(binDir, { recursive: true });
    bin(binDir, "llama-server", server);
    /* start.sh takes the phone's wake lock: here a stand-in does, or the test would leave it held on a real phone */
    fs.mkdirSync(path.join(dir, "bin"), { recursive: true }); fs.writeFileSync(path.join(dir, "bin", "termux-wake-lock"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    env = Object.assign({}, process.env, {
      PATH: path.join(dir, "bin") + ":" + process.env.PATH,
      HOME: dir,
      MERIDIAN_ENGINE: path.join(dir, "engine"),
      MERIDIAN_PORTS: ports
    });
    function runSh(script, arg) {
      let out = "", code = 0;
      try {
        out = execFileSync("sh", [script, arg], { env: env, encoding: "utf8", timeout: 20000 });
      } catch (e) { out = String(e.stdout || ""); code = e.status == null ? 1 : e.status; }
      return { out: out.trim(), code: code };
    }
    function envLog() { return fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim() : ""; }
    function readPid(name) {
      const p = path.join(ports, port, name);
      return fs.existsSync(p) ? fs.readFileSync(p, "utf8").trim() : "";
    }

    const first = runSh(sh, preset(""));
    serverPid = readPid("server.pid");
    holdPid = readPid("hold.pid");
    const firstState = procState(serverPid);
    ok(first.code === 0 && first.out.split("\n").pop() === "READY " + port + " 512" && envLog() === "" && !isDeadState(firstState),
      "start leaves the server running and does not call env kill",
      "expected=code:0,READY " + port + " 512,empty envkill.log,server live observed=" + JSON.stringify(first) + " pid=" + serverPid + " state=" + firstState + " log=" + envLog());

    const again = runSh(sh, preset(""));
    const againState = procState(serverPid);
    ok(again.code === 0 && again.out.split("\n").pop() === "UP " + port && envLog() === "" && !isDeadState(againState),
      "the same preset is UP and the holder is not signalled",
      "expected=code:0,UP " + port + ",empty envkill.log,server live observed=" + JSON.stringify(again) + " state=" + againState);

    const stopped = runSh(stopSh, port);
    const stoppedWait = waitUntil(() => procState(serverPid) === "missing",
      () => "serverPid=" + serverPid + " state=" + procState(serverPid) + " holdPid=" + holdPid + " holdState=" + procState(holdPid),
      3000, 15);
    ok(stopped.code === 0 && stopped.out === "STOPPED " + port && envLog() === "" && stoppedWait.ok,
      "stop asks the parent; the server ends and env kill is not called",
      "expected=code:0,STOPPED " + port + ",empty envkill.log,server state=missing observed=" + JSON.stringify(stopped) + " " + stoppedWait.last);

    const none = runSh(stopSh, port);
    ok(none.code === 0 && none.out === "NONE " + port && envLog() === "",
      "a second stop, with the holder gone, is NONE",
      "expected=code:0,NONE " + port + ",empty envkill.log observed=" + JSON.stringify(none));

    const repl = runSh(sh, preset("--jinja"));
    const pid2 = readPid("server.pid");
    holdPid = readPid("hold.pid");
    serverPid = pid2;
    const replState = procState(pid2);
    ok(repl.code === 0 && repl.out.split("\n").pop() === "READY " + port + " 512" && pid2 && !isDeadState(replState) && envLog() === "",
      "a changed preset replaces the server without env kill",
      "expected=code:0,READY " + port + " 512,new live server,empty envkill.log observed=" + JSON.stringify(repl) + " pid2=" + pid2 + " state=" + replState + " log=" + envLog());

    // unowned: a server started with no holder is still stopped, and that path does call env kill
    const other = execFileSync("python3", ["-c", "import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()"], { encoding: "utf8" }).trim();
    used.push(other);
    unownedChild = spawn(path.join(binDir, "llama-server"), ["-m", dir + "/model.gguf", "-c", "512", "--host", "127.0.0.1", "--port", other], { stdio: "ignore" });
    let lastHealthErr = "not tried";
    const upWait = waitUntil(() => {
      if (isDeadState(procState(unownedChild.pid))) return false;
      try {
        const body = execFileSync("curl", ["-sf", "-m", "1", "http://127.0.0.1:" + other + "/health"], { encoding: "utf8" });
        return body.indexOf('"ok"') !== -1;
      } catch (e) {
        lastHealthErr = e && e.message ? e.message.split("\n")[0] : String(e);
        return false;
      }
    }, () => "pid=" + unownedChild.pid + " state=" + procState(unownedChild.pid) + " healthErr=" + lastHealthErr, 8000, 30);

    const u = runSh(stopSh, other);
    const uDeadWait = waitUntil(() => isDeadState(procState(unownedChild.pid)),
      () => "pid=" + unownedChild.pid + " state=" + procState(unownedChild.pid), 3000, 15);
    const elog = envLog().split(/\s+/);
    ok(upWait.ok && u.code === 0 && u.out === "STOPPED " + other && uDeadWait.ok && elog.indexOf(String(unownedChild.pid)) !== -1,
      "a server with no holder is stopped, and that stop does call env kill",
      "expected=health ok,code:0,STOPPED " + other + ",child dead,pid in envkill.log"
        + " observed=up(" + upWait.last + ") stop=" + JSON.stringify(u) + " dead(" + uDeadWait.last + ") pid=" + unownedChild.pid + " log=" + elog.join(" "));
  } finally {
    /* only this test's own ports, never "all": the pgrep above names every llama-server of the phone, also the owner's */
    for (const p of env ? used : []) {
      try { execFileSync("sh", [stopSh, p], { env: env, encoding: "utf8", timeout: 15000 }); } catch (e) {}
    }
    if (unownedChild && unownedChild.pid) killAndWaitDead(unownedChild.pid, { timeoutMs: 3000 });
    if (serverPid) killAndWaitDead(serverPid, { timeoutMs: 3000 });
    if (holdPid) killAndWaitDead(holdPid, { timeoutMs: 3000 });
    rmDirSafe(dir);
  }
}
live();

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
