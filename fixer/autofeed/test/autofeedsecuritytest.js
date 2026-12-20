/* Security of the overnight Coder (GROK-TASKS-6 Step 3).
   node fixer/autofeed/test/autofeedsecuritytest.js
*/
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok  " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 200) : "")); if (!c) fails++; };

const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-autofeed.js"), "utf8");

/* path quoting: a case with ", $(, newline, .., or leading / is refused before any shell job */
ok(/function safeCasePath\(/.test(src) && /!safeCasePath\(f\.path\)/.test(src) && /Refused overnight case with unsafe file path/.test(src),
   "coderFix refuses cases with unsafe file paths (quotes, $(, newline, .., or leading /) before any shell job");

/* rm -rf is only on the generated dir under meridian-sandbox/coder/ */
ok(/rm -rf "' \+ dir \+ '"/.test(src) && /meridian-sandbox\/coder\//.test(src),
   "rm -rf uses the generated dir under meridian-sandbox/coder/");

/* the task text tells the model not to change the judge files */
ok(/never change \.meridian-expected or \.meridian-check\.sh/.test(src),
   "task text forbids changing .meridian-expected and .meridian-check.sh");

/* Sandbox verify uses the case's own expect, not a file the Coder may have changed */
const sb = fs.readFileSync(path.join(__dirname, "..", "..", "sandbox", "web", "meridian-sandbox.js"), "utf8");
ok(/caseObj\.expect/.test(sb) && /function verify/.test(sb),
   "Sandbox verify compares against caseObj.expect (the case's own), not a file in the project");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
