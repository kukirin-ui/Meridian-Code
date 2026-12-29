/* The Fixer's question to a model names the first lines that differ, and the expected output also after a crash (meridian-diag-fix.js).
   node fixer/flow/test/differstest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), a = K.app("parallel"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const ask = (exit, text, expect) => a.run("(function () { var f = { path: 'prog.py', text: 'print(1)', L: ['print(1)'] }; return MeridianDiag.fix.prompt({ lang: 'python', run: { cmd: 'python3 prog.py' }, error: { exit: " + exit + ", text: " + JSON.stringify(text) + " }, expect: " + JSON.stringify(expect) + " }, [f], { whole: true, total: 1, segs: [{ file: 'prog.py', a: 1, b: 1 }] }, '', '', { mode: 'whole' }).user; })()");
const p = ask(0, "a=1\nb=2\nc=3\n", "a=1\nb=5\nc=3\nd=4\n");
ok(p.includes('line 2: it printed "b=2", expected "b=5"') && p.includes('line 4: it printed nothing, expected "d=4"') && !p.includes("line 1: it"), "the lines that differ, and only those", p);
const q = ask(136, "Floating point exception", "quiet used=0 avg=0\n");
ok(q.includes("The expected output starts:\nquiet used=0 avg=0") && !q.includes("Where it goes wrong first"), "after a crash the expected output is shown, without a comparison", q);
ok(!/expected output/.test(ask(1, "boom", "")), "nothing is said about an expected output nobody gave");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
