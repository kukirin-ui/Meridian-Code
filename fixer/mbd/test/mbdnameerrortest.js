/* Diagnose MBD ranking for structured NameError exceptions in user scripts.
   Verifies:
   - Main case: user script raises NameError with structured traceback file inside project + valid line,
     while termux.storage is an alternative cause -> code.<lang> ranks first using the existing locationWeight.
   - Control 1: real shared-storage problem with access/path evidence -> termux.storage ranks first.
   - Control 2: another error type (not NameError) and message-only "NameError" -> ranking unchanged.
   - Control 3: NameError without traceback or without reliable project file/line -> ranking unchanged.
   - Control 4: traceback pointing to a file outside the user's project -> ranking unchanged.
   node fixer/mbd/test/mbdnameerrortest.js */
"use strict";
const M = require("../web/meridian-mbd.js");

let fails = 0;
function ok(cond, name, detail) {
  console.log((cond ? "ok   " : "FAIL ") + name + (!cond && detail !== undefined ? "  | " + detail : ""));
  if (!cond) fails++;
}

function probOf(ds, comp) {
  const hit = ds.find(d => d.abnormal.length === 1 && d.abnormal[0] === comp);
  return hit ? hit.p : 0;
}

function sameRanking(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].abnormal.join("+") !== b[i].abnormal.join("+")) return false;
    if (Math.abs(a[i].p - b[i].p) > 1e-12) return false;
  }
  return true;
}

const PROJ = "/data/data/com.termux/files/home/proj";
const SCRIPT = PROJ + "/total.py";

// Baseline: proc.total.py fails with generic exit:1 and no structured NameError location
const baseSess = M.session();
baseSess.observe({
  source: "sandbox",
  component: "proc.total.py",
  kind: "process",
  ok: false,
  severity: "error",
  file: null,
  line: null,
  code: "exit:1",
  message: "process exited with status 1"
});
const baseDs = baseSess.diagnoses();
ok(baseDs[0].abnormal[0] === "termux.storage",
  "baseline: unlocated proc.total.py failure has termux.storage as alternative top prior",
  JSON.stringify(baseDs.slice(0, 3)));

// Main case: user script raises NameError with structured traceback file in project + valid line
{
  const s = M.session();
  s.observe({
    source: "sandbox",
    component: "proc.total.py",
    kind: "process",
    ok: false,
    severity: "error",
    file: SCRIPT,
    line: 3,
    code: "NameError",
    message: "NameError: name 'undefined_total' is not defined",
    evidence: { traceback: true, projectRoot: PROJ }
  });
  const ds = s.diagnoses();
  const pCode = probOf(ds, "code.python");
  const pStorage = probOf(ds, "termux.storage");
  const ratio = pStorage > 0 ? pCode / pStorage : 0;
  ok(ds[0].abnormal.length === 1 && ds[0].abnormal[0] === "code.python",
    "main: structured NameError in project script ranks code.python first",
    JSON.stringify(ds.slice(0, 3)));
  ok(pStorage > 0 && Math.abs(ratio - M.DEFAULT_SD.locationWeight) < 1e-9,
    "main: termux.storage stays as alternative cause and code.python uses exact existing locationWeight (" + M.DEFAULT_SD.locationWeight + "x)",
    "pCode=" + pCode + " pStorage=" + pStorage + " ratio=" + ratio);
  // Pipeline compatibility: explain(), conflicts(), marginals(), nextProbe(), repair(), status()
  const expl = s.explain();
  const st = s.status();
  ok(typeof expl === "string" && expl.indexOf("code.python") >= 0 && Array.isArray(s.conflicts()) && st && typeof st.complete === "boolean",
    "main: result format and Fixer pipeline surface preserved",
    JSON.stringify({ st, conflicts: s.conflicts().length }));
}

// Main case variant: structured evidence.exception + interpreter proc.python3
{
  const s = M.session();
  s.observe({
    source: "sandbox",
    component: "proc.python3",
    kind: "diagnostic",
    ok: false,
    severity: "error",
    file: SCRIPT,
    line: 12,
    code: "exit:1",
    message: "",
    evidence: { exception: "NameError", traceback: true, projectRoot: PROJ }
  });
  const ds = s.diagnoses();
  ok(ds[0].abnormal.length === 1 && ds[0].abnormal[0] === "code.python",
    "main variant: proc.python3 with evidence.exception=NameError + project file/line ranks code.python first",
    JSON.stringify(ds.slice(0, 3)));
}

// Control 1: real shared-storage problem with access/path evidence
{
  const s = M.session();
  s.observe({
    source: "sandbox",
    component: "proc.total.py",
    kind: "process",
    ok: false,
    severity: "error",
    file: "/storage/emulated/0/Download/input.csv",
    line: null,
    code: "EACCES",
    message: "PermissionError: [Errno 13] Permission denied: '/storage/emulated/0/Download/input.csv'"
  });
  s.observe({
    source: "old:permission",
    component: "termux.storage",
    kind: "log",
    ok: false,
    severity: "error",
    file: "/storage/emulated/0/Download/input.csv",
    line: null,
    code: "sign:denied",
    message: "Permission denied: /storage/emulated/0/Download/input.csv",
    evidence: { weak: true }
  });
  const ds = s.diagnoses();
  ok(ds[0].abnormal.length === 1 && ds[0].abnormal[0] === "termux.storage" && probOf(ds, "code.python") === 0,
    "control 1: real shared-storage problem with path/access evidence keeps termux.storage first",
    JSON.stringify(ds.slice(0, 3)));
}

// Control 2: another error type (not NameError) + message-only NameError
{
  const sOther = M.session();
  sOther.observe({
    source: "sandbox",
    component: "proc.total.py",
    kind: "process",
    ok: false,
    severity: "error",
    file: SCRIPT,
    line: 3,
    code: "ValueError",
    message: "ValueError: invalid literal for int()",
    evidence: { traceback: true, projectRoot: PROJ }
  });
  ok(sameRanking(sOther.diagnoses(), baseDs),
    "control 2a: non-NameError exception (ValueError) does not change ranking",
    JSON.stringify(sOther.diagnoses().slice(0, 3)));

  const sMsgOnly = M.session();
  sMsgOnly.observe({
    source: "sandbox",
    component: "proc.total.py",
    kind: "process",
    ok: false,
    severity: "error",
    file: SCRIPT,
    line: 3,
    code: "exit:1",
    message: "NameError: name 'undefined_total' is not defined"
  });
  ok(sameRanking(sMsgOnly.diagnoses(), baseDs),
    "control 2b: message text containing NameError without structured error code does not change ranking",
    JSON.stringify(sMsgOnly.diagnoses().slice(0, 3)));
}

// Control 3: NameError without traceback or without reliable location
{
  const cases = [
    { label: "no file and no line", file: null, line: null, evidence: {} },
    { label: "project file but missing line", file: SCRIPT, line: null, evidence: { projectRoot: PROJ } },
    { label: "project file but invalid line 0", file: SCRIPT, line: 0, evidence: { projectRoot: PROJ } },
    { label: "project file and line but traceback:false", file: SCRIPT, line: 3, evidence: { traceback: false, projectRoot: PROJ } }
  ];
  cases.forEach(c => {
    const s = M.session();
    s.observe({
      source: "sandbox",
      component: "proc.total.py",
      kind: "process",
      ok: false,
      severity: "error",
      file: c.file,
      line: c.line,
      code: "NameError",
      message: "NameError: name 'x' is not defined",
      evidence: c.evidence
    });
    ok(sameRanking(s.diagnoses(), baseDs),
      "control 3 (" + c.label + "): ranking unchanged",
      JSON.stringify(s.diagnoses().slice(0, 3)));
  });
}

// Control 4: traceback pointing to a file outside the user's project
{
  const outsideCases = [
    { label: "Termux stdlib path", file: "/data/data/com.termux/files/usr/lib/python3.12/json/__init__.py", line: 42, evidence: { traceback: true, projectRoot: PROJ } },
    { label: "virtual <string> frame", file: "<string>", line: 1, evidence: { traceback: true, projectRoot: PROJ } },
    { label: "absolute path outside projectRoot", file: "/tmp/external/helper.py", line: 12, evidence: { traceback: true, projectRoot: PROJ } },
    { label: "explicit inProject:false", file: "/data/data/com.termux/files/home/other/helper.py", line: 5, evidence: { traceback: true, inProject: false } },
    { label: "system path", file: "/system/bin/helper.py", line: 10, evidence: { traceback: true } }
  ];
  outsideCases.forEach(c => {
    const s = M.session();
    s.observe({
      source: "sandbox",
      component: "proc.total.py",
      kind: "process",
      ok: false,
      severity: "error",
      file: c.file,
      line: c.line,
      code: "NameError",
      message: "NameError: name 'x' is not defined",
      evidence: c.evidence
    });
    ok(sameRanking(s.diagnoses(), baseDs),
      "control 4 (" + c.label + "): outside-project traceback does not change ranking",
      JSON.stringify(s.diagnoses().slice(0, 3)));
  });
}

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
