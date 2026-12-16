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
const successBranch = body.indexOf("if (code === 0)");
const failureBranch = body.indexOf("} else {");
const undone = body.indexOf('f.status = "undone"');
const failed = body.indexOf('f.status = "failed"');
const clearVerdict = body.indexOf("rec.verdict = null");
ok(!!body, "dgUndo implementation is present");
ok(successBranch >= 0 && failureBranch > successBranch, "rollback result has explicit success and failure branches");
ok(undone > successBranch && undone < failureBranch, "only successful rollback marks a fix undone");
ok(failed > failureBranch, "rollback failure is represented as failed");
ok(/Rollback failed \\(exit /.test(body), "rollback failure explains that the repair may still be applied");
ok(clearVerdict > successBranch && clearVerdict < failureBranch, "successful repair verdict is cleared only after successful rollback");
ok(!/f\\.undoCmd\\s*=/.test(body), "rollback failure does not discard the undo command");
ok(/f\\.undoCmd/.test(body), "undo command remains available for a retry");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);