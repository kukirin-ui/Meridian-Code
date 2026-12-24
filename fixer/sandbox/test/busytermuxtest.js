/* A program still starts in the Sandbox while Termux already runs hundreds of threads (a build, a model). The kernel counts
   all of them against ulimit -u: with 256 set outright the run ended with "timeout: fork system call failed: Try again" on
   the S26. The real run.sh, with 400 threads of the same user beside it (root has no such limit, so as root both run as
   another user).   node tools/check/test_stations.js fixer/sandbox */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), vm = require("vm"), cp = require("child_process");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const w = { btoa: (s) => Buffer.from(s, "binary").toString("base64") }; w.window = w;
vm.runInNewContext(K.page + "\n" + fs.readFileSync(K.web("meridian-sandbox-run.js"), "utf8"), w);
const home = fs.mkdtempSync(path.join(os.tmpdir(), "busy-")); fs.chmodSync(home, 0o777);
const root = process.getuid() === 0, as = (cmd, args) => root ? ["setpriv", ["--reuid", "54321", "--regid", "54321", "--clear-groups", cmd, ...args]] : [cmd, args];
const env = Object.assign({}, process.env, { HOME: home, PREFIX: process.env.PREFIX || "/usr" });
fs.writeFileSync(home + "/run.sh", w.MeridianSandboxRun.text);
const inn = home + "/meridian-sandbox/gen/run-t1/in"; fs.mkdirSync(inn, { recursive: true });
const b64 = (t) => Buffer.from(t).toString("base64");
fs.writeFileSync(inn + "/0.path", b64("main.py")); fs.writeFileSync(inn + "/0.data", b64("import subprocess\nprint(6*7, subprocess.run(['echo','child'],capture_output=True,text=True).stdout.strip())\n")); fs.writeFileSync(inn + "/build", ""); fs.writeFileSync(inn + "/cmd", b64("python3 main.py"));
if (root) cp.execFileSync("chown", ["-R", "54321:54321", home]);
const [bc, ba] = as("python3", ["-c", "import threading,time\nfor i in range(400): threading.Thread(target=time.sleep,args=(60,),daemon=True).start()\nprint('up',flush=True)\ntime.sleep(60)"]);
const busy = cp.spawn(bc, ba, { env, stdio: ["ignore", "pipe", "inherit"] });
busy.stdout.once("data", () => {
  const [rc, ra] = as("sh", [home + "/run.sh", "run", "t1", "K1", "20", "20", "512", "512", "8000", "2000"]);
  const r = cp.spawnSync(rc, ra, { env, encoding: "utf8", timeout: 28000 }), out = /_OUT__\n([\s\S]*?)\n?__MSB/.exec(r.stdout) || [], err = /_ERR__\n([\s\S]*?)\n?__MSB/.exec(r.stdout) || [];
  const said = Buffer.from(out[1] || "", "base64").toString();
  ok(/^exit=0$/m.test(r.stdout) && said === "42 child\n", "a program and its own child run beside 400 other threads of Termux", r.stdout.slice(0, 200) + " | " + said + " | " + Buffer.from(err[1] || "", "base64") + r.stderr);
  busy.kill("SIGKILL"); fs.rmSync(home, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
});
