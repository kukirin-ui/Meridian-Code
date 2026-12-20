/* Unit tests for fixer/error-facts/web/meridian-error-facts.js:
   Python 3.11+ tracebacks (caret lines, chained exceptions, multi-frame selection,
   SyntaxError, quoted/Windows paths, projectRoot) and Node.js / V8 stack traces
   (bare/paren/async/eval frames, ESM file:// URLs, node:internal/node_modules),
   plus strict rejection of non-traceback plain text. */
"use strict";
const EF = require("../web/meridian-error-facts.js");

let fails = 0;
function ok(cond, name, detail) {
  console.log((cond ? "ok   " : "FAIL ") + name + (!cond && detail !== undefined ? " | " + detail : ""));
  if (!cond) fails++;
}

/* 1. Python 3.11+ traceback with caret lines */
const py311 = [
  "Traceback (most recent call last):",
  '  File "/data/data/com.termux/files/home/proj/total.py", line 3, in <module>',
  "    print(totl + 1)",
  "          ~~~~^^",
  "NameError: name 'totl' is not defined"
].join("\n");
const t1 = EF.parseTraceback(py311, { projectRoot: "/data/data/com.termux/files/home/proj" });
ok(t1 && t1.lang === "python" && t1.file === "/data/data/com.termux/files/home/proj/total.py" && t1.line === 3 && t1.exception === "NameError" && t1.traceback === true && t1.inProject === true && t1.projectRoot === "/data/data/com.termux/files/home/proj", "Python 3.11+ caret traceback", JSON.stringify(t1));

/* 2. Python multi-frame: outer stdlib, inner user code -> picks inner user code */
const pyOuterStdlib = [
  "Traceback (most recent call last):",
  '  File "/usr/lib/python3.11/runpy.py", line 198, in _run_module_as_main',
  "    return _run_code(code, main_globals, None, '__main__')",
  '  File "/data/data/com.termux/files/home/proj/app.py", line 42, in compute',
  "    return x + missing_name",
  "NameError: name 'missing_name' is not defined"
].join("\n");
const t2 = EF.parseTraceback(pyOuterStdlib, { projectRoot: "/data/data/com.termux/files/home/proj" });
ok(t2 && t2.file === "/data/data/com.termux/files/home/proj/app.py" && t2.line === 42 && t2.inProject === true, "Python outer stdlib + inner user frame picks user frame", JSON.stringify(t2));

/* 3. Python multi-frame: outer user code, inner stdlib -> picks outer user code */
const pyInnerStdlib = [
  "Traceback (most recent call last):",
  '  File "/data/data/com.termux/files/home/proj/app.py", line 10, in parse_cfg',
  "    return json.loads(raw)",
  '  File "/data/data/com.termux/files/usr/lib/python3.11/json/__init__.py", line 346, in loads',
  "    return _default_decoder.decode(s)",
  "json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)"
].join("\n");
const t3 = EF.parseTraceback(pyInnerStdlib, { projectRoot: "/data/data/com.termux/files/home/proj" });
ok(t3 && t3.file === "/data/data/com.termux/files/home/proj/app.py" && t3.line === 10 && t3.inProject === true && t3.exception === "json.decoder.JSONDecodeError", "Python outer user + inner stdlib picks user frame", JSON.stringify(t3));

/* 4. Python chained exception (During handling / direct cause) -> picks final unhandled block */
const pyChained = [
  "Traceback (most recent call last):",
  '  File "/data/data/com.termux/files/home/proj/old.py", line 2, in step1',
  "    1 / 0",
  "ZeroDivisionError: division by zero",
  "",
  "During handling of the above exception, another exception occurred:",
  "",
  "Traceback (most recent call last):",
  '  File "/data/data/com.termux/files/home/proj/handler.py", line 9, in recover',
  "    log(undef_var)",
  "NameError: name 'undef_var' is not defined"
].join("\n");
const t4 = EF.parseTraceback(pyChained, { projectRoot: "/data/data/com.termux/files/home/proj" });
ok(t4 && t4.file === "/data/data/com.termux/files/home/proj/handler.py" && t4.line === 9 && t4.exception === "NameError", "Python chained exception uses final unhandled block", JSON.stringify(t4));

/* 5. Python SyntaxError without Traceback header */
const pySyntax = [
  '  File "my app/main.py", line 7',
  "    if x = 1:",
  "       ^^^^^",
  "SyntaxError: invalid syntax. Maybe you meant '==' or ':=' instead of '='?"
].join("\n");
const t5 = EF.parseTraceback(pySyntax);
ok(t5 && t5.file === "my app/main.py" && t5.line === 7 && t5.exception === "SyntaxError" && t5.traceback === true && t5.inProject === true, "Python SyntaxError with spaces in path", JSON.stringify(t5));

/* 6. Python Windows path + outside projectRoot -> inProject:false */
const pyWin = [
  "Traceback (most recent call last):",
  '  File "C:\\Users\\dev\\other\\util.py", line 14, in f',
  "    return y",
  "NameError: name 'y' is not defined"
].join("\n");
const t6 = EF.parseTraceback(pyWin, { projectRoot: "C:/Users/dev/proj" });
ok(t6 && t6.file === "C:\\Users\\dev\\other\\util.py" && t6.line === 14 && t6.inProject === false, "Python Windows path outside projectRoot marked inProject:false", JSON.stringify(t6));

/* 7. Node.js V8 stack with ESM file:// URL + node:internal + node_modules */
const nodeEsm = [
  "ReferenceError: count is not defined",
  "    at inner (node:internal/process/task_queues:95:5)",
  "    at wrap (/data/data/com.termux/files/home/proj/node_modules/pkg/index.js:4:11)",
  "    at async main (file:///data/data/com.termux/files/home/proj/my%20app/index.mjs:21:9)"
].join("\n");
const t7 = EF.parseTraceback(nodeEsm, { projectRoot: "/data/data/com.termux/files/home/proj" });
ok(t7 && t7.lang === "js" && t7.file === "/data/data/com.termux/files/home/proj/my app/index.mjs" && t7.line === 21 && t7.col === 9 && t7.exception === "ReferenceError" && t7.traceback === true && t7.inProject === true, "Node ESM file:// URL skips node:internal and node_modules", JSON.stringify(t7));

/* 8. Node.js bare frame (no parens) + Error [CODE] */
const nodeBare = [
  "TypeError [ERR_INVALID_ARG_TYPE]: The path argument must be of type string",
  "    at /data/data/com.termux/files/home/proj/server.js:88:12"
].join("\n");
const t8 = EF.parseTraceback(nodeBare, { projectRoot: "/data/data/com.termux/files/home/proj" });
ok(t8 && t8.file === "/data/data/com.termux/files/home/proj/server.js" && t8.line === 88 && t8.col === 12 && t8.exception === "TypeError" && t8.inProject === true, "Node bare frame + Error [CODE]", JSON.stringify(t8));

/* 9. Non-traceback plain text MUST return null (never falsely set traceback: true) */
ok(EF.parseTraceback("NameError: name 'totl' is not defined") === null, "bare NameError without frames returns null");
ok(EF.parseTraceback("Error: EACCES: permission denied, open '/storage/emulated/0/a.csv'") === null, "bare Node Error without frames returns null");
ok(EF.parseTraceback("curl: (6) Could not resolve host: example.com") === null, "curl error returns null");
ok(EF.parseTraceback("server started at 12:34:56 on port 8080") === null, "plain log with 'at 12:34:56' returns null");
ok(EF.parseTraceback("") === null && EF.parseTraceback(null) === null, "empty/null returns null");

/* 10. Determinism: same input twice -> identical JSON */
ok(JSON.stringify(EF.parseTraceback(py311, { projectRoot: "/data/data/com.termux/files/home/proj" })) === JSON.stringify(t1), "parseTraceback is deterministic");

console.log(fails ? "FAILED: " + fails : "ALL PASSED (" + 15 + " checks)");
process.exit(fails ? 1 : 0);
