"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const assert = require("assert");
global.window = {};
require(__K.web("meridian-codegen.js"));
const C = global.window.MeridianCodegen;
function sum(a) { return a.reduce((n, p) => n + p.lines, 0); }
let p = C.parsePlan("PART lib.py | 900 | helpers\nPART util.py | 900 | utilities\nPART main.py | 900 | entry", "python", 600);
assert.strictEqual(p.length, 3);
assert(p.every(x => x.lines >= 20));
assert(sum(p) <= 600, "allocated line budget must never exceed total");
assert.strictEqual(p[p.length - 1].path, "main.py", "entry point is last");
assert.deepStrictEqual(C.parsePlan("PART lib.js | 30 | wrong extension\nPART main.py | 30 | entry", "python", 100), [], "reject wrong language extension");
assert.deepStrictEqual(C.parsePlan("PART lib.py | 30 | helpers\nPART main.py | 30 | entry", "python", 20), [], "reject impossible minimum budget");
assert.deepStrictEqual(C.parsePlan("PART src/main.rs | 30 | entry\nPART src/lib.rs | 30 | library", "rust", 100).map(x => x.path), ["src/lib.rs", "src/main.rs"], "Rust entry remains last");
assert.deepStrictEqual(C.parsePlan("PART a.c | 30 | code\nPART a.h | 20 | header\nPART main.c | 30 | entry", "c", 100).length, 3, "C header accepted");
assert.deepStrictEqual(C.parsePlan("PART ../main.py | 30 | traversal", "python", 100), []);
console.log("codegen plan budget: 8 assertions passed");
