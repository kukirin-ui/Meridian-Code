"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const assert = require("assert");
global.window = {};
require(__K.web("meridian-codegen.js"));
const C = global.window.MeridianCodegen;
const good = [
  { path: "main.py", text: "def main(): pass\n" },
  { path: "test_main.py", text: "assert True\n" }
];
assert.strictEqual(C.validateFiles(good, "python"), "", "valid project passes contract");
assert.match(C.validateFiles([good[0], good[0], good[1]], "python"), /Duplicate file path/);
assert.match(C.validateFiles([{path:"../main.py",text:"x"}, good[1]], "python"), /Unsafe or invalid file path/);
/* 3.0.00, Constitution C7: no artificial size cap; a file over the old 512 KiB limit is accepted (paths are still checked) */
assert.strictEqual(C.validateFiles([{path:"main.py",text:"x".repeat(524289)}, good[1]], "python"), "", "a large file is accepted (C7)");
assert.match(C.validateFiles([{path:"main.py",text:"x"}], "python"), /no test file/);
assert.match(C.validateFiles([{path:"test_main.py",text:"x"}], "python"), /missing its entry file/);
assert.strictEqual(C.parsePlan("PART lib.py | 40 | helpers\nPART main.py | 50 | entry", "python", 100).slice(-1)[0].path, "main.py");
assert.deepStrictEqual(C.parsePlan("PART lib.py | 40 | helpers\nPART lib.py | 50 | duplicate", "python", 100), [], "duplicate plan paths are rejected");
assert.deepStrictEqual(C.parsePlan("PART lib.py | 40 | helpers", "python", 100), [], "plan without entry point is rejected");
const parsed = C.parseFiles("### FILE: main.py\n```python\ndef main(): pass\n```\n### FILE: test_main.py\n```python\nassert True\n```", "python");
assert.strictEqual(parsed.length, 2, "well-formed file blocks parse");
console.log("codegen contract: 10 assertions passed");
