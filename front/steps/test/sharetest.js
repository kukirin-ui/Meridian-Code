/* The sheet's Share button (meridian-steps.js): the run as plain text, each step with its time, what failed and why;
   sent through Android's share sheet (front/shell ShareOut) and nowhere else.
   node tools/check/test_stations.js front/steps */
"use strict";
const path = require("path"), fs = require("fs");
globalThis.window = globalThis;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
require(path.join(__dirname, "..", "..", "..", "kernel", "page", "web", "meridian-page.js"));
require(path.join(__dirname, "..", "web", "meridian-steps.js"));
const S = globalThis.MeridianSteps;
const r = S.begin("Fixer", "fix calc.py");
const a = r.step("file", "Read calc.py", ""); r.done(a, true, "40 lines");
const b = r.step("check", "Run the check", ""); r.done(b, false, "AssertionError: 3 != 4\n  at test_add");
r.step("model", "Ask the model", "");
r.end(false, "The check still fails.");
const run = S.runs()[0];
const t = S.text(run, run.end + 5000);
const lines = t.split("\n");
ok(lines[0] === "Meridian · Fixer · fix calc.py" && /^failed · 3 steps · /.test(lines[1]) && lines[2] === "The check still fails.", "it opens with the engine, the task, how it ended, the steps and the time", lines.slice(0, 3));
ok(/^1\. Read calc\.py \(file\) · ok · \d/.test(lines[4]) && !/40 lines/.test(t), "a step that went well: its name, kind and time, without its detail", lines[4]);
ok(/^2\. Run the check \(check\) · failed · /.test(lines[5]) && lines[6] === "   AssertionError: 3 != 4" && lines[7] === "     at test_add", "a failed step carries its reason", lines.slice(5, 8));
ok(/^3\. Ask the model \(model\) · did not finish · /.test(lines[8]), "a step the run's end cut short says so", lines[8]);
ok(S.text(null) === "", "no run, no text");
const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-steps.js"), "utf8");
ok(/data-mst-share="1">Share<\/button><button type="button" class="mst-diagram" data-mst-diagram="1">Diagram/.test(src)
  && /W\.MeridianShareOut\.text\("Meridian · " \+ sr\.engine, text\(sr, now\(\)\)\)/.test(src) && /Sharing works in the app, through Android's share sheet\./.test(src),
  "the sheet's Share button sends the open run's text through Android's share sheet; in a browser it says sharing works in the app");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
