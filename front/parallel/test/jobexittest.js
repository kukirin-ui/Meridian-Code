/* A job with no exit code is not a success, a closed app does not invent exit 0,
   and a scheduler cancel that did not run is not "stopped".
   node /tmp/run-cjs.cjs front/parallel/test/jobexittest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const cp = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("parallel");

a.run("window.__codes = ["
  + "jobExitCode({ done: true, code: 0, out: 'hi\\nexit 0' }, 'hi\\nexit 0'),"
  + "jobExitCode({ done: true, out: 'hi' }, 'hi'),"
  + "jobExitCode({ done: true, code: -1, out: 'hi\\nexit -1' }, 'hi\\nexit -1'),"
  + "jobExitCode({ done: true, code: 1, out: 'no\\nexit 0' }, 'no\\nexit 0'),"
  + "jobExitCode({ done: true, code: 130, out: 'stopped\\nexit 130' }, 'stopped\\nexit 130')"
  + "]");
const codes = JSON.parse(a.run("JSON.stringify(__codes)"));
ok(codes[0] === 0, "a recorded exit 0 stays 0", JSON.stringify(codes));
ok(codes[1] === 1, "a finished job with no code is not exit 0", JSON.stringify(codes));
ok(codes[2] === 1, "Termux's -1 (no code) is not exit 0", JSON.stringify(codes));
ok(codes[3] === 1, "the job's code wins over a trailing exit 0 line", JSON.stringify(codes));
ok(codes[4] === 130, "a stop stays exit 130", JSON.stringify(codes));

a.run("sessions = [[{ title: 'Console', cmd: 'echo hi', out: 'Connecting to Termux.' }]]; closeInterruptedSessions(sessions);");
const closed = String(a.run("sessions[0][0].out"));
ok(/exit 1\s*$/.test(closed) && !/exit 0\s*$/.test(closed), "a command still connecting when the app closed is not exit 0", closed);
const counts = (o) => /(^|\n)exit 0\s*$/.test(o) && !/^Not connected/.test(o) && !/^Connecting to Termux/.test(o);
ok(!counts(closed), "that block does not count as a finished link", closed);
ok(counts("hello\nexit 0"), "a real exit 0 still counts as a finished link");

function once(opResult) {
  a.run("window.__doc = 'unset'; window.MeridianExec = { op: function (n, args, cb) { cb(" + JSON.stringify(opResult) + "); } };"
    + "doctorRun().op('doctor.netState', [], function (o) { __doc = o; });");
  return a.run("__doc");
}
ok(once({ via: "none", code: 0, out: "x", err: "" }) == null, "Core not answering is not a finished Doctor step");
ok(/exit 2\s*$/.test(String(once({ via: "core", code: 2, out: "no", err: "" }))), "a Core exit 2 stays exit 2", once({ via: "core", code: 2, out: "no", err: "" }));
ok(/exit 0\s*$/.test(String(once({ via: "core", code: 0, out: "yes", err: "" }))), "a Core exit 0 stays exit 0");
ok(/exit 1\s*$/.test(String(once({ via: "core", out: "x", err: "" }))), "a Core result with no code is not exit 0", once({ via: "core", out: "x", err: "" }));

function bash(script, home, bin, only) {
  const env = Object.assign({}, process.env, { HOME: home });
  const sh = cp.spawnSync("sh", ["-c", "command -v bash"], { encoding: "utf8" }).stdout.trim();
  if (bin) env.PATH = only ? bin : bin + ":" + env.PATH;
  const r = cp.spawnSync(sh, ["-c", script], { env: env, encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const _tmps = [];
process.on("exit", () => { for (const d of _tmps) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} } });
const mkTmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); _tmps.push(d); return d; };
const home = mkTmp("par-job-");
/* only stand-ins may answer here. The owner's phone has the real termux-job-scheduler, and this command cancels jobs: on the
   first machine without a stand-in it must not find it. PATH is a folder with the few tools the command needs, nothing else */
const bare = mkTmp("par-bare-");
for (const t of ["sh", "rm", "echo"]) { const p = cp.spawnSync("sh", ["-c", "command -v " + t], { encoding: "utf8" }).stdout.trim(); if (p.startsWith("/")) fs.symlinkSync(p, path.join(bare, t)); }
const none = bash(a.run("stopAllJobsCmd()"), home, bare, true);
ok(none.code === 3 && /MERIDIAN_NO_JOBAPI/.test(none.out), "stop all with no scheduler is not stopped", none.code + " " + none.out);
const bin = mkTmp("par-bin-");
fs.writeFileSync(path.join(bin, "termux-job-scheduler"), "#!/bin/sh\nexit 1\n");
fs.writeFileSync(path.join(bin, "timeout"), "#!/bin/sh\nshift; exec \"$@\"\n");
fs.chmodSync(path.join(bin, "termux-job-scheduler"), 0o755);
fs.chmodSync(path.join(bin, "timeout"), 0o755);
const jobs = path.join(home, ".meridian", "jobs");
fs.mkdirSync(jobs, { recursive: true });
fs.writeFileSync(path.join(jobs, "701.meta"), "701|60\n");
const failed = bash(a.run("stopAllJobsCmd()"), home, bin);
ok(failed.code === 1 && fs.existsSync(path.join(jobs, "701.meta")), "a failed cancel does not drop the saved job", failed.code + " " + failed.out);
fs.writeFileSync(path.join(bin, "termux-job-scheduler"), "#!/bin/sh\nexit 0\n");
fs.chmodSync(path.join(bin, "termux-job-scheduler"), 0o755);
const cleared = bash(a.run("stopAllJobsCmd()"), home, bin);
ok(cleared.code === 0 && !fs.existsSync(path.join(jobs, "701.meta")), "a cancel that exits 0 removes the saved job", cleared.code + " " + cleared.out);
fs.writeFileSync(path.join(jobs, "702.meta"), "702|60\n");
fs.writeFileSync(path.join(bin, "termux-job-scheduler"), "#!/bin/sh\nexit 1\n");
fs.chmodSync(path.join(bin, "termux-job-scheduler"), 0o755);
const one = bash(a.run("stopOneJobCmd(702)"), home, bin);
ok(one.code === 1 && fs.existsSync(path.join(jobs, "702.meta")) && /not cancelled/.test(one.out), "one failed cancel is not stopped", one.code + " " + one.out);
fs.writeFileSync(path.join(bin, "termux-job-scheduler"), "#!/bin/sh\nexit 0\n");
fs.chmodSync(path.join(bin, "termux-job-scheduler"), 0o755);
const oneOk = bash(a.run("stopOneJobCmd(702)"), home, bin);
ok(oneOk.code === 0 && !fs.existsSync(path.join(jobs, "702.meta")), "one cancel that exits 0 removes that job", oneOk.code + " " + oneOk.out);

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
