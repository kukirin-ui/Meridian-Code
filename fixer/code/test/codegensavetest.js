"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const assert = require("assert");
global.window = {};
require(__K.web("meridian-codegen-save.js"));
const S = global.window.MeridianCodegenSave;
(async function () {
  const calls = [];
  const phone = {
    makeDir: p => { calls.push(["mkdir", p]); return ""; },
    writeFile: (p, t) => { calls.push(["write", p, t]); return ""; }
  };
  const result = await S.save([{ path: "main.py", text: "print('ok')" }, { path: "src/lib.py", text: "VALUE = 1" }], "projects/demo", phone);
  assert.strictEqual(result.ok, true);
  assert.deepStrictEqual(result.files, ["$HOME/projects/demo/main.py", "$HOME/projects/demo/src/lib.py"]);
  assert(calls.some(x => x[0] === "mkdir" && x[1] === "$HOME/projects/demo/src"));
  assert.strictEqual(calls.filter(x => x[0] === "write").length, 2);
  await assert.rejects(S.save([{ path: "../escape", text: "x" }], "projects/demo", phone), /Unsafe generated path/);
  await assert.rejects(S.save([{ path: "main.py", text: "x" }, { path: "main.py", text: "y" }], "projects/demo", phone), /Duplicate/);
  await assert.rejects(S.save([{ path: "main.py", text: "x" }], "../outside", phone), /safe folder/);
  const failing = { makeDir: () => "", writeFile: () => "permission denied\nexit 1" };
  await assert.rejects(S.save([{ path: "a.py", text: "x" }], "projects/demo", failing), /permission denied/);
  await assert.rejects(S.save([{ path: "big.py", text: "x".repeat(60001) }], "projects/demo", phone), /60 KB/);
  await assert.rejects(S.save([{ path: "hr.txt", text: "č".repeat(40000) }], "projects/demo", phone), /60 KB/);   /* 80,000 bytes in 40,000 letters */
  calls.length = 0;
  await assert.rejects(S.save([{ path: "foo", text: "x" }, { path: "foo/bar.js", text: "y" }], "projects/demo", phone), /same name/);
  assert.strictEqual(calls.length, 0);   /* found before anything is written */
  assert.strictEqual(result.shown, "~/projects/demo");
  console.log("codegen save: 12 assertions passed");
})().catch(e => { console.error(e); process.exitCode = 1; });
