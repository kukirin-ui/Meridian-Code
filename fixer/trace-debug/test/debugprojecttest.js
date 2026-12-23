/* The Debugger page and the project around the place where a program stopped (build.look); with a stand-in for the reader.
   node fixer/trace-debug/test/debugprojecttest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
const page = require("fs").readFileSync(require("path").join(K.root, "front/parallel/web/index.html"), "utf8");
const i = page.indexOf('<script id="parallel-debugger-js">'), src = page.slice(page.indexOf(">", i) + 1, page.indexOf("</script>", i));
ok(i > 0, "the page has the debugger block");
/* the block's own functions, reached by one line added before its end */
const code = src.replace(/\}\)\(\);\s*$/, "window.T = { lookAround: lookAround, projectHtml: projectHtml, projectOf: projectOf, toCoder: toCoder };\n})();");
const asked = [], filled = [], went = []; let coder = "", items = [];
const HOME = "/data/data/com.termux/files/home";
const w = { console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, Promise, JSON, Date, view: "debug", cwd: "$HOME", esc: (s) => s.replace(/[&<>"]/g, "_"), pjCore: () => true, goNav: (x) => went.push(x.view),
  localStorage: { getItem: (k) => k === "m-coder" ? coder : null, setItem() {}, removeItem() {} }, document: { addEventListener() {}, getElementById: () => null }, addEventListener() {},
  MeridianDebug: { onOpen() {}, STOPPED_BY_ANDROID: "" }, MeridianCoder: { prefill: (...a) => filled.push(a) },
  MeridianEngines: { has: (e, a) => e + a === "buildlook", ask: (e, a, q) => { asked.push(q); return Promise.resolve(q.op === "around" ? { verdict: "found", output: { items } } : { verdict: "found", output: { text: "total_price is defined in app/prices.py:1" } }); } } };
w.window = w; require("vm").runInNewContext(code, w);
const doc = (file, v) => ({ file, s: { view: Object.assign({ status: "paused", note: "", stack: [], locals: [], output: "" }, v) } });
(async () => {
  coder = JSON.stringify({ root: "~/shop" });
  ok(w.T.projectOf(HOME + "/shop/app/cart.py") === HOME + "/shop" && w.T.projectOf(HOME + "/other/x.py") === HOME + "/other", "the Coder's project when the file is in it, else the file's folder");
  items = [{ role: "target", file: "app/cart.py", name: "show", start_line: 3 }, { role: "caller", file: "app/page.py", name: "page", start_line: 7 }, { role: "callee", file: "app/prices.py", name: "total_price", start_line: 1 }];
  let d = doc(HOME + "/shop/app/cart.py", { stack: [{ file: HOME + "/shop/app/cart.py", line: 4, func: "show" }, { file: "/usr/lib/python3/bdb.py", line: 9, func: "run", lib: true }] });
  w.T.lookAround(d); await new Promise((r) => setImmediate(r));
  ok(asked.length === 1 && asked[0].op === "around" && asked[0].places.length === 1 && asked[0].places[0].path === "app/cart.py" && asked[0].places[0].line === 4, "paused: the frames that are the project's own, once", asked);
  let h = w.T.projectHtml(d); ok(/Called from[\s\S]*page · app\/page\.py:7/.test(h) && /What it uses[\s\S]*total_price · app\/prices\.py:1/.test(h) && !/show · /.test(h), "who calls it and what it uses, each a button", h);
  w.T.lookAround(d); ok(asked.length === 1, "the same place is not read again");
  d.s.view = Object.assign(d.s.view, { status: "fault", note: "NameError: name 'total_price' is not defined", line: 4, func: "show", file: d.file, locals: [{ name: "items", value: "[1]" }], localsOf: "show" });
  w.T.lookAround(d); await new Promise((r) => setImmediate(r));
  ok(asked.length === 3 && asked[2].op === "error" && /total_price/.test(asked[2].error) && /defined in app\/prices\.py:1/.test(w.T.projectHtml(d)), "a fault: also what the project says about the error, without a model", asked);
  w.T.toCoder(d); ok(went[0] === "coder" && filled[0][0] === "project" && filled[0][2] === HOME + "/shop" && /items = \[1\]/.test(filled[0][1]) && /defined in app\/prices\.py:1/.test(filled[0][1]) && /page \(app\/page\.py:7\)/.test(filled[0][1]) && !/bdb/.test(filled[0][1]), "and all of it goes to the Coder's model as a task, when the owner says so", filled);
  const n = asked.length; w.T.lookAround(doc(HOME + "/lone.py", { stack: [{ file: HOME + "/lone.py", line: 1, func: "x" }] })); ok(asked.length === n, "a file straight in the home folder: the home is not read");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
