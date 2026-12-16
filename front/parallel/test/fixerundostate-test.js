/* Regression coverage for Parallel Fixer rollback state.
   node tools/check/test_stations.js front/parallel */
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (condition, name, detail) => {
  console.log((condition ? "ok   " : "FAIL ") + name + (!condition && detail ? "  | " + detail : ""));
  if (!condition) fails++;
};
const page = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
const start = page.indexOf("  function dgUndo(i) {");
const end = page.indexOf("\n  /* ---------- Diagnose", start);
const body = start >= 0 && end > start ? page.slice(start, end) : "";
ok(!!body, "dgUndo implementation is present");
ok(/if\s*\(code\s*===\s*0\)/.test(body), "rollback success is checked explicitly");
ok(/f\.status\s*=\s*"undone"/.test(body), "only the success branch marks a fix undone");
ok(/f\.status\s*=\s*"failed"/.test(body), "rollback failure is represented as failed");
ok(/Rollback failed \(exit /.test(body), "rollback failure explains that the repair may still be applied");
const clearVerdict = body.indexOf("rec.verdict = null");
const successBranch = body.indexOf('if (code === 0)');
const failureBranch = body.indexOf("} else {", successBranch);
ok(clearVerdict > successBranch && clearVerdict < failureBranch, "successful repair verdict is cleared only after successful rollback");
ok(/f\.undoCmd/.test(body), "failed rollback retains the undo command for a retry");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
