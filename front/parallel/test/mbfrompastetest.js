/* Pasted tracebacks in Parallel Diagnose: mbFromPaste must parse Python tracebacks
   and Node stack lines through fixer/error-facts into structured MBD observations
   so a pasted NameError ranks code.python first while a pasted storage error does not. */
"use strict";
const K = require("../../../tools/check/testkit.js");

let fails = 0;
function ok(cond, name, detail) {
  console.log((cond ? "ok   " : "FAIL ") + name + (!cond && detail !== undefined ? " | " + detail : ""));
  if (!cond) fails++;
}

const a = K.app("parallel");

function diagnosePaste(cmd, out, cwd) {
  const code = "(function () {"
    + "localStorage.removeItem('md-diag-v1');"
    + "window.pmDiagnose({ cmd: " + JSON.stringify(cmd) + ", out: " + JSON.stringify(out) + ", cwd: " + JSON.stringify(cwd || "") + " });"
    + "var hist = JSON.parse(localStorage.getItem('md-diag-v1') || '[]');"
    + "var rec = hist[0] || {};"
    + "var sess = window.MeridianMBD.session({});"
    + "if (rec.paste && rec.paste.length) sess.observe(rec.paste);"
    + "var ds = sess.diagnoses();"
    + "return JSON.stringify({ topStr: rec.top || '', paste: rec.paste || [], top: ds.slice(0, 3).map(function (d) { return { abnormal: d.abnormal, prob: Math.round(d.prob * 10000) / 100 }; }) });"
    + "})()";
  return JSON.parse(a.run(code));
}

/* 1. Pasted Python NameError with command -> structured observation + code.python ranked #1 */
const pyNameErr = [
  "Traceback (most recent call last):",
  "  File \"/data/data/com.termux/files/home/proj/total.py\", line 3, in <module>",
  "    print(totl)",
  "          ^^^^",
  "NameError: name 'totl' is not defined",
  "exit 1"
].join("\n");

const r1 = diagnosePaste("python3 total.py", pyNameErr, "/data/data/com.termux/files/home/proj");
ok(r1.paste.length === 1, "py NameError produces 1 observation", JSON.stringify(r1.paste));
const o1 = r1.paste[0] || {};
ok(o1.file === "/data/data/com.termux/files/home/proj/total.py", "py NameError extracts file", JSON.stringify(o1));
ok(o1.line === 3, "py NameError extracts line 3", JSON.stringify(o1));
ok(o1.evidence && typeof o1.evidence === "object" && o1.evidence.exception === "NameError", "py NameError sets evidence.exception=NameError", JSON.stringify(o1.evidence));
ok(o1.evidence && o1.evidence.traceback === true, "py NameError sets evidence.traceback=true", JSON.stringify(o1.evidence));
ok(o1.evidence && o1.evidence.projectRoot === "/data/data/com.termux/files/home/proj", "py NameError preserves projectRoot", JSON.stringify(o1.evidence));
ok(r1.topStr === "code.python" && r1.top.length > 0 && r1.top[0].abnormal[0] === "code.python", "pasted Python NameError ranks code.python first", JSON.stringify(r1.top));

/* 2. Pasted Python NameError WITHOUT a command line -> still derives proc and ranks code.python #1 */
const r2 = diagnosePaste("", pyNameErr, "/data/data/com.termux/files/home/proj");
ok(r2.paste.length === 1 && r2.paste[0].component === "proc.total.py", "py NameError without cmd derives proc.total.py", JSON.stringify(r2.paste));
ok(r2.topStr === "code.python" && r2.top.length > 0 && r2.top[0].abnormal[0] === "code.python", "py NameError without cmd ranks code.python first", JSON.stringify(r2.top));

/* 3. Pasted Python storage error (PermissionError / EACCES) -> does NOT rank code.python first */
const pyStorageErr = [
  "Traceback (most recent call last):",
  "  File \"/data/data/com.termux/files/home/proj/read_csv.py\", line 4, in <module>",
  "    open('/storage/emulated/0/Download/input.csv')",
  "PermissionError: [Errno 13] Permission denied: '/storage/emulated/0/Download/input.csv'",
  "exit 1"
].join("\n");

const r3 = diagnosePaste("python3 read_csv.py", pyStorageErr, "/data/data/com.termux/files/home/proj");
ok(r3.paste.length === 1 && r3.paste[0].evidence && r3.paste[0].evidence.exception === "PermissionError", "py storage error extracts PermissionError", JSON.stringify(r3.paste));
ok(r3.topStr !== "code.python" && r3.top.length > 0 && r3.top[0].abnormal[0] !== "code.python", "pasted storage error does NOT rank code.python first", JSON.stringify(r3.top));

/* 4. Pasted Node.js stack trace (with node:internal + project file) -> structured observation */
const nodeStack = [
  "/data/data/com.termux/files/home/proj/app.js:12",
  "console.log(missingVar);",
  "            ^",
  "",
  "ReferenceError: missingVar is not defined",
  "    at run (/data/data/com.termux/files/home/proj/app.js:12:13)",
  "    at Module._compile (node:internal/modules/cjs/loader:1364:14)",
  "exit 1"
].join("\n");

const r4 = diagnosePaste("node app.js", nodeStack, "/data/data/com.termux/files/home/proj");
const o4 = r4.paste[0] || {};
ok(o4.file === "/data/data/com.termux/files/home/proj/app.js" && o4.line === 12 && o4.col === 13, "Node stack extracts file:line:col", JSON.stringify(o4));
ok(o4.evidence && o4.evidence.exception === "ReferenceError" && o4.evidence.traceback === true, "Node stack extracts ReferenceError + traceback:true", JSON.stringify(o4.evidence));

/* 5. Non-traceback plain text -> file: null, line: null, NOT traceback: true */
const plainErr = "NameError: name 'totl' is not defined\nexit 1";
const r5 = diagnosePaste("python3 total.py", plainErr, "/data/data/com.termux/files/home/proj");
const o5 = r5.paste[0] || {};
ok(o5.file === null && o5.line === null, "plain text keeps file:null, line:null", JSON.stringify(o5));
ok(!(o5.evidence && typeof o5.evidence === "object" && o5.evidence.traceback === true), "plain text does NOT set traceback:true", JSON.stringify(o5.evidence));
ok(r5.topStr !== "code.python" && r5.top.length > 0 && r5.top[0].abnormal[0] !== "code.python", "plain text NameError without traceback does NOT rank code.python first", JSON.stringify(r5.top));

/* 6. Pasted Python NameError where only stdlib frame exists -> inProject:false, does NOT rank code.python first */
const stdlibErr = [
  "Traceback (most recent call last):",
  "  File \"/data/data/com.termux/files/usr/lib/python3.11/json/__init__.py\", line 346, in loads",
  "    return _default_decoder.decode(s)",
  "NameError: name 'x' is not defined",
  "exit 1"
].join("\n");
const r6 = diagnosePaste("python3 total.py", stdlibErr, "/data/data/com.termux/files/home/proj");
ok(r6.topStr !== "code.python" && r6.top.length > 0 && r6.top[0].abnormal[0] !== "code.python", "stdlib-only NameError does NOT rank code.python first", JSON.stringify(r6.top));

console.log(fails ? "FAILED: " + fails : "ALL PASSED");
process.exit(fails ? 1 : 0);
