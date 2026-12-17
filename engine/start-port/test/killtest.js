/* A server start.sh starts is stopped through its parent (meridian-hold), not by signalling the pid.
   "owned": the command line becomes sleep 1 after the holder is asked. The PATH kill is not called.
   "residual": no holder. The command line changes after same() has read it and before env kill.
   That signal is still delivered. The window stays for a server this script did not start.
   A live section then starts a real stand-in and stops it. Not a phone.
   node /tmp/run-cjs.cjs engine/start-port/test/killtest.js */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawn } = require("child_process");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const sh = path.join(__dirname, "../script/start.sh");
const stopSh = path.join(__dirname, "../../stop-port/script/stop.sh");

function bin(dir, name, body) {
  fs.writeFileSync(path.join(dir, name), body, { mode: 0o755 });
}

function run(kind) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-start-"));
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
  let watcher = null;
  if (kind === "owned") {
    fs.mkdirSync(path.join(dir, "proc", "7777"), { recursive: true });
    fs.writeFileSync(path.join(dir, "proc", "7777", "cmdline"), "sh " + dir + "/meridian-hold 8080 ");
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
  if (watcher) watcher.kill("SIGKILL");
  const log = fs.existsSync(path.join(dir, "log")) ? fs.readFileSync(path.join(dir, "log"), "utf8") : "";
  return { out: out.trim(), code: code, log: log.trim() };
}

const reuse = run("reuse");
ok(reuse.code === 1 && /FAIL 8080/.test(reuse.out) && !/(^|\n)-9 /.test("\n" + reuse.log) && /^4242 CMDLINE=llama-server --port 8080/.test(reuse.log),
  "after TERM the identity change is seen, so KILL is not sent", JSON.stringify(reuse));
const owned = run("owned");
ok(owned.code === 1 && /FAIL 8080/.test(owned.out) && owned.log === "",
  "a held server is not signalled by pid when its command line changes", JSON.stringify(owned));
const residual = run("residual");
ok(residual.code === 1 && /FAIL 8080/.test(residual.out) && /^4242 CMDLINE=sleep 1/.test(residual.log) && !/(^|\n)-9 /.test("\n" + residual.log),
  "with no holder, TERM still reaches a pid that changed after the check", JSON.stringify(residual));
const gone = run("gone");
ok(gone.code === 1 && /FAIL 8080/.test(gone.out) && gone.log === "",
  "a pid with no command line is not signalled", JSON.stringify(gone));
const stuck = run("stuck");
ok(stuck.code === 1 && /FAIL 8080/.test(stuck.out) && /-9 4242/.test(stuck.log),
  "the same server still on this port is KILL'd", JSON.stringify(stuck));

function zombieKeepsItsPid() {
  const out = execFileSync("sh", ["-c", [
    "sleep 30 &",
    "c=$!",
    "kill -9 \"$c\"",
    "st=$(sed 's/.*) //' /proc/$c/stat | awk '{print $1}')",
    "echo state=$st",
    "wait \"$c\"",
    "if [ -d /proc/$c ]; then echo reaped=no; else echo reaped=yes; fi"
  ].join("\n")], { encoding: "utf8" });
  ok(/state=Z/.test(out) && /reaped=yes/.test(out), "an unreaped child keeps its pid until wait", out.trim());
}
zombieKeepsItsPid();

function groupKillStopsTheBackgroundedServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-group-"));
  const outf = path.join(dir, "out");
  const out = execFileSync("sh", ["-c", [
    "setsid sh -c 'sleep 40 & echo child=$!; echo leader=$$; wait' > \"$1\" 2>&1 &",
    "hp=$!",
    "i=0",
    "while [ ! -s \"$1\" ] && [ \"$i\" -lt 20 ]; do sleep 0.05; i=$((i+1)); done",
    "leader=$(sed -n 's/^leader=//p' \"$1\")",
    "child=$(sed -n 's/^child=//p' \"$1\")",
    "kill -TERM -\"$leader\"",
    "sleep 0.2",
    "child_state=$(sed 's/.*) //' /proc/$child/stat 2>/dev/null | awk '{print $1}')",
    "leader_state=$(sed 's/.*) //' /proc/$leader/stat 2>/dev/null | awk '{print $1}')",
    "case \"$child_state\" in Z|'') echo child=dead;; *) echo child=alive;; esac",
    "case \"$leader_state\" in Z|'') echo leader=dead;; *) echo leader=alive;; esac",
    "wait \"$hp\" 2>/dev/null || true"
  ].join("\n"), "group", outf], { encoding: "utf8" });
  ok(/child=dead/.test(out) && /leader=dead/.test(out),
    "TERM to the launcher's process group also stops the server it backgrounded", out.trim());
}
groupKillStopsTheBackgroundedServer();

function live() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meridian-live-"));
  const ports = path.join(dir, "ports");
  const eng = path.join(dir, "engine", "port-preset", "script");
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
  fs.writeFileSync(path.join(dir, "model.gguf"), "not-a-header");
  function preset(args) {
    const p = path.join(dir, "preset-" + String(args).replace(/\W/g, "") + ".env");
    fs.writeFileSync(p, "ROLE='chat'\nPORT='" + port + "'\nBUILD='pkg'\nMODEL='" + dir + "/model.gguf'\nCTX='512'\nTHREADS='1'\nCORES=''\nNGL='0'\nARGS='" + args + "'\nWAIT='8'\nLORA=''\nSPEC=''\n");
    return p;
  }
  const binDir = path.join(ports, port, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  bin(binDir, "llama-server", server);
  const env = Object.assign({}, process.env, {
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
  function alive(pid) {
    if (!pid) return false;
    try { process.kill(Number(pid), 0); return true; } catch (e) { return false; }
  }
  let serverPid = "";
  try {
    const first = runSh(sh, preset(""));
    const sp = path.join(ports, port, "server.pid");
    serverPid = fs.existsSync(sp) ? fs.readFileSync(sp, "utf8").trim() : "";
    ok(first.code === 0 && first.out.split("\n").pop() === "READY " + port + " 512" && envLog() === "" && alive(serverPid),
      "start leaves the server running and does not call env kill", JSON.stringify(first) + " pid=" + serverPid + " log=" + envLog());
    const again = runSh(sh, preset(""));
    ok(again.code === 0 && again.out.split("\n").pop() === "UP " + port && envLog() === "" && alive(serverPid),
      "the same preset is UP and the holder is not signalled", JSON.stringify(again));
    const stopped = runSh(stopSh, port);
    ok(stopped.code === 0 && stopped.out === "STOPPED " + port && envLog() === "" && !alive(serverPid),
      "stop asks the parent; the server ends and env kill is not called", JSON.stringify(stopped) + " alive=" + alive(serverPid));
    const none = runSh(stopSh, port);
    ok(none.code === 0 && none.out === "NONE " + port && envLog() === "",
      "a second stop, with the holder gone, is NONE", JSON.stringify(none));
    const repl = runSh(sh, preset("--jinja"));
    const sp2 = path.join(ports, port, "server.pid");
    const pid2 = fs.existsSync(sp2) ? fs.readFileSync(sp2, "utf8").trim() : "";
    serverPid = pid2;
    ok(repl.code === 0 && repl.out.split("\n").pop() === "READY " + port + " 512" && pid2 && pid2 !== "" && envLog() === "",
      "a changed preset replaces the server without env kill", JSON.stringify(repl) + " log=" + envLog());
    // unowned: a server started with no holder is still stopped, and that path does call env kill
    const other = execFileSync("python3", ["-c", "import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()"], { encoding: "utf8" }).trim();
    const child = spawn(path.join(binDir, "llama-server"), ["-m", dir + "/model.gguf", "-c", "512", "--host", "127.0.0.1", "--port", other], { stdio: "ignore" });
    const deadline = Date.now() + 3000;
    let up = false;
    while (Date.now() < deadline) {
      try {
        execFileSync("curl", ["-s", "-m", "1", "http://127.0.0.1:" + other + "/health"], { encoding: "utf8" });
        up = true; break;
      } catch (e) { execFileSync("sleep", ["0.05"]); }
    }
    const u = runSh(stopSh, other);
    const elog = envLog().split(/\s+/);
    ok(up && u.code === 0 && u.out === "STOPPED " + other && elog.indexOf(String(child.pid)) !== -1,
      "a server with no holder is stopped, and that stop does call env kill", JSON.stringify(u) + " up=" + up + " pid=" + child.pid + " log=" + elog.join(" "));
    try { process.kill(child.pid, "SIGKILL"); } catch (e) {}
  } finally {
    try { execFileSync("sh", [stopSh, "all"], { env: env, encoding: "utf8", timeout: 15000 }); } catch (e) {}
    if (serverPid) { try { process.kill(Number(serverPid), "SIGKILL"); } catch (e) {} }
  }
}
live();

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
