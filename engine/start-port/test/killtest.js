/* start.sh re-reads the command line before KILL. That does not make the first TERM race-free.
   The "gap" case changes the pid's command line after same() has already read the server line
   and before env kill runs. TERM is still delivered. This test records that hole. It does not
   claim the hole is closed.
   node tools/check/test_stations.js engine/start-port */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const sh = path.join(__dirname, "../script/start.sh");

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
  if (kind === "gap") fs.writeFileSync(path.join(dir, "gap"), "1");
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
}

const reuse = run("reuse");
ok(reuse.code === 1 && /FAIL 8080/.test(reuse.out) && !/(^|\n)-9 /.test("\n" + reuse.log) && /^4242 CMDLINE=llama-server --port 8080/.test(reuse.log),
  "after TERM the identity change is seen, so KILL is not sent", JSON.stringify(reuse));
const gap = run("gap");
ok(gap.code === 1 && /FAIL 8080/.test(gap.out) && /^4242 CMDLINE=sleep 1/.test(gap.log) && !/(^|\n)-9 /.test("\n" + gap.log),
  "TERM still reaches a pid that changed after the check and before the signal; the race is not closed", JSON.stringify(gap));
const gone = run("gone");
ok(gone.code === 1 && /FAIL 8080/.test(gone.out) && gone.log === "",
  "a pid with no command line is not signalled", JSON.stringify(gone));
const stuck = run("stuck");
ok(stuck.code === 1 && /FAIL 8080/.test(stuck.out) && /-9 4242/.test(stuck.log),
  "the same server still on this port is KILL'd", JSON.stringify(stuck));
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
