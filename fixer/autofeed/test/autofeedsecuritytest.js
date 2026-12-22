/* Security of the overnight Coder (real MeridianAutoFeed._coderFix & MeridianSandbox.verify execution).
   node fixer/autofeed/test/autofeedsecuritytest.js */
"use strict";
const path = require("path");
const __K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok  " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };

global.window = globalThis;
require(__K.web("meridian-clock.js"));
require(__K.web("meridian-sandbox-run.js"));
require(__K.web("meridian-sandbox.js"));
const RealSandbox = globalThis.MeridianSandbox;

const jobs = [];
let coderInput = null;
globalThis.MeridianEngines.answer("build", "project", (input) => {
  coderInput = input;
  return { state: "done", verdict: "fixed", output: { files: [{ path: "main.py", text: "print(5)\n" }], summary: "ok" } };
});
globalThis.MeridianSandbox = Object.assign({}, RealSandbox, {
  job: (cmd) => { jobs.push(cmd); return Promise.resolve({ code: 0, out: "ok" }); },
  verify: (c, files) => Promise.resolve({ pass: true, diff: "", files, expect: c.expect }),
});
require(__K.web("meridian-autofeed.js"));
const AF = globalThis.MeridianAutoFeed;

(async () => {
  const badPaths = ["../escape.py", "/etc/passwd", 'a"b.py', "a$(id).py", "a\nb.py", "~/x.py"];
  for (const bp of badPaths) {
    jobs.length = 0;
    const c = { id: "bad", lang: "python", files: [{ path: bp, broken: "x" }], expect: "1\n", run: { cmd: "python3 main.py" } };
    const res = await AF._coderFix({ on: true }, 1, c);
    ok(res && res.fix && res.fix.refused === true && res.v && res.v.refused === true && jobs.length === 0,
      "coderFix refuses unsafe path " + JSON.stringify(bp) + " before running any shell job", JSON.stringify({ res, jobs }));
  }

  jobs.length = 0;
  coderInput = null;
  const good = { id: "ok1", lang: "python", files: [{ path: "main.py", broken: "print(1)\n" }], expect: "5\n", run: { cmd: "python3 main.py" }, error: { text: "wrong output" } };
  await AF._coderFix({ on: true }, 1, good);
  const rmJobs = jobs.filter(j => /rm -rf/.test(j));
  ok(rmJobs.length >= 1 && rmJobs.every(j => /rm -rf "[^"]*meridian-sandbox\/coder\/[a-z0-9]+"/.test(j)),
    "rm -rf only removes the generated dir under meridian-sandbox/coder/", JSON.stringify(rmJobs));
  ok(coderInput && /never change \.meridian-expected or \.meridian-check\.sh/.test(String(coderInput.task || coderInput.prompt || JSON.stringify(coderInput))),
    "task text handed to build.project forbids changing .meridian-expected and .meridian-check.sh", JSON.stringify(coderInput));

  /* Real MeridianSandbox.verify compares stdout against caseObj.expect, not a tampered file in the project */
  const local = require("./_localsandbox.js");
  const badVerdict = await local.verify(
    { lang: "python", files: [{ path: "main.py", broken: "" }], expect: "REAL_EXPECT\n", run: { cmd: "python3 main.py", timeoutS: 5 } },
    [{ path: "main.py", text: 'print("TAMPERED")\n' }, { path: ".meridian-expected", text: "TAMPERED\n" }]
  );
  const goodVerdict = await local.verify(
    { lang: "python", files: [{ path: "main.py", broken: "" }], expect: "REAL_EXPECT\n", run: { cmd: "python3 main.py", timeoutS: 5 } },
    [{ path: "main.py", text: 'print("REAL_EXPECT")\n' }, { path: ".meridian-expected", text: "TAMPERED\n" }]
  );
  ok(badVerdict.pass === false && goodVerdict.pass === true,
    "Sandbox verify compares against caseObj.expect (the case's own), ignoring a tampered .meridian-expected file",
    JSON.stringify({ bad: badVerdict.pass, good: goodVerdict.pass }));

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
