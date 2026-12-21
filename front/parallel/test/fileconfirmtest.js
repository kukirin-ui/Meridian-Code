/* ParallelPhone file mutations require NativeConfirm (file.write) outside Meridian's own paths (GAP-4).
   node tools/check/test_stations.js front/parallel */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const src = fs.readFileSync(path.join(root, "front/parallel/src/android/java/com/meridian/shell/ParallelPhone.java"), "utf8");

let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };

function methodBody(name) {
  const m = src.match(new RegExp("@JavascriptInterface\\s+public\\s+String\\s+" + name + "\\s*\\([^)]*\\)\\s*\\{([^}]*)\\}"));
  return m ? m[1] : "";
}

for (const fn of ["makeDir", "writeFile", "removePath", "renamePath"]) {
  const body = methodBody(fn);
  ok(body.includes("NativeConfirm.ownPath") && body.includes('confirm.ask("file.write"') && body.includes('\\"error\\":\\"cancelled\\"'),
    "GAP-4: ParallelPhone." + fn + " requires NativeConfirm (file.write) outside ownPath", body.trim());
}

const renameBody = methodBody("renamePath");
ok(renameBody.includes("NativeConfirm.ownPath(from)") && renameBody.includes("NativeConfirm.ownPath(to)"),
  "GAP-4: ParallelPhone.renamePath checks both from and to paths", renameBody.trim());

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
