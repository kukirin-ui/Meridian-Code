/* How the code engine reads its own evidence: a mutant is judged by what really ran, coverage belongs to the right file,
   a brace or a quote inside a string is no code, a review may only reorder the plan. Scripts run in a real shell.
   node fixer/code/test/codejudgetest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c || x === undefined ? "" : "  | " + JSON.stringify(x).slice(0, 500))); if (!c) fails++; };
global.window = globalThis; require(K.web("meridian-code-engine.js"));
const E = globalThis.MeridianCodeEngine, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "judge-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (d, files) => files.forEach((f) => { fs.mkdirSync(path.dirname(path.join(d, f.path)), { recursive: true }); fs.writeFileSync(path.join(d, f.path), f.text); });
let n = 0;
function mutants(lang, files, anchors, more) {
  const d = path.join(tmp, "m" + n++), m = E.mutate(lang, files, { isTest: E.plan(lang).isTest, anchors }); put(d, files); put(d, m.extra); (more || (() => { }))(d);
  const r = cp.spawnSync("sh", ["-c", m.cmd], { cwd: d, encoding: "utf8", timeout: 120000 }); return { d, m, r, s: E.mutationScore({ out: r.stdout }, m.mutants) };
}
{ /* a parser whose tests print the words "syntax error" and pass or fail on their own */
  const prog = { path: "p.sh", text: "f() {\n  a=$1\n  [ $a == 5 ] && echo \"syntax error\"\n  b=7\n  echo $b\n}\n" }, test = { path: "test.sh", text: ". ./p.sh\n[ \"$(f 5)\" = \"syntax error\n7\" ] || exit 1\n" };
  const x = mutants("bash", [prog, test], "sh -c '. ./p.sh; echo \"syntax error\"; [ \"$b\" = \"\" ]'\n"); ok(x.s.survived > 0 && x.s.invalid === 0, "a mutant whose tests pass has survived, whatever they printed (it was dropped as \"does not build\")", x.s); }
{ const f = [{ path: "main.py", text: "def f(a):\n    return a + 1\n" }, { path: "a file.txt", text: "x" }, { path: "test_main.py", text: "import main\nassert main.f(1) == 2\n" }];
  const x = mutants("python", f, "[ -f 'a file.txt' ] || { echo gone; exit 9; }\n[ ! -e target ] || exit 8\npython3 test_main.py || exit 1\n", (d) => { fs.mkdirSync(path.join(d, "target")); fs.writeFileSync(path.join(d, "target", "big"), "x".repeat(1000)); });
  ok(x.s.killed === x.m.mutants.length && x.s.killed >= 2 && fs.existsSync(path.join(x.d, "target/big")), "names with spaces are copied, what a build left behind is not", [x.s, x.r.stdout, x.r.stderr]); }

const go = "MERIDIAN-GOCOV\nmode: set\napp/main.go:3.13,5.2 2 1\napp/a/util.go:3.2,4.2 1 1\napp/b/util.go:3.2,4.2 1 0\napp/cmd/main.go:5.13,7.2 3 0\n";
const gf = [{ path: "main.go", text: "package main\n\nfunc F() {\n}\n" }, { path: "a/util.go", text: "" }, { path: "b/util.go", text: "" }, { path: "cmd/main.go", text: "package main\n\n\n\nfunc main() {\n  x()\n}\n" }];
{ const c = E.coverage("go", { ok: true, out: go }, gf); ok(c.files.map((f) => f.file).join() === "main.go,a/util.go,b/util.go" && c.covered === 3 && c.total === 4, "two util.go are two files; main() of cmd/ does not count", c); }

{ const src = "if (a) { s = \"}\"; /* } */ // }\n b('\\'}'); }x"; ok(E._blockEnd(src, 0) === src.length - 1, "a brace in a string or a comment closes nothing", E._blockEnd(src, 0)); }
ok(E.helper("meridian_cov.js").includes("function blockEnd(src, at)") && (E.helper("meridian_cov.js").match(/function blockEnd/g) || []).length === 1, "the coverage helper carries the same function");
{ const d = path.join(tmp, "web"); put(d, [{ path: "app.js", text: "function f() { return 1; }\nif (typeof document !== 'undefined') {\n  document.x = '}';\n  document.y = 1;\n}\nif (typeof document !== \"undefined\") {\n  document.z = 2;\n}\nmodule.exports = { f };\n" }, { path: "test.js", text: "if (require('./app.js').f() !== 1) process.exit(1);\n" }, { path: "meridian_cov.js", text: E.helper("meridian_cov.js") }]);
  const r = cp.spawnSync("node", ["meridian_cov.js"], { cwd: d, encoding: "utf8", env: Object.assign({}, process.env, { MCOV_WEB: "1", MCOV_TESTS: "test.js", MCOV_PROG: "app.js" }) });
  ok(/^MERIDIAN-COV app\.js (\d+) \1 -$/m.test(r.stdout), "a page's DOM wiring is left out, every block of it", r.stdout + r.stderr); }

const Q = E._inQuotes;
ok(Q("a = \"it's == b\"", 11) && Q("a = \"x\\\" == b\"", 9) && !Q("f(\"it's\") == b", 10) && !Q("fn f<'a>(x: &'a str) == b", 21) && Q("f(x, 'abc == d')", 10), "strings: an apostrophe in \"...\", an escaped quote, Rust's lifetimes");
const S = E._stripCode;
ok(/\buse_me\b/.test(S("javascript", "// don't\nuse_me();\nvar s = 'x'; // it's\n")) && !/hidden/.test(S("javascript", "var u = \"http://hidden\"; /* hidden */")) && /g2/.test(S("rust", "fn f<'a>(x: &'a str) { g2('\\'') }")), "a comment's apostrophe opens no string, a web address is no comment", S("javascript", "// don't\nuse_me();"));
ok(E.checks("// assert(a)\nassert(b);\n  # assert c\n/* expect(d) */\n") === 1, "checks in comments are not counted", E.checks("// assert(a)\nassert(b);\n  # assert c\n/* expect(d) */\n"));
ok(E.install("typescript") === "pkg install -y nodejs && npm install -g typescript" && E.install("web") === "pkg install -y nodejs" && E.install("java") === "pkg install -y openjdk-21" && E.install("zig") === "" && E.install("cobol") === "", "one install command a language, none for one that is only planned");
{ /* python: the program's warnings are errors, the locked test's own are not */
  const run = (main, test) => { const d = path.join(tmp, "py" + n++); put(d, [{ path: "main.py", text: main }, { path: "test_main.py", text: test }]); return cp.spawnSync("sh", ["-c", E.plan("python").strict.replace(/if command -v ruff[^\n]*\n/g, "")], { cwd: d, encoding: "utf8" }).status; };
  ok(run("import warnings\ndef f():\n    warnings.warn('old', DeprecationWarning, stacklevel=1)\n", "import main\nmain.f()\n") === 1 && run("def f(): pass\n", "import warnings, main\nwarnings.warn('old', DeprecationWarning)\n") === 0, "Python: a warning of the program fails, one of the locked test does not"); }

/* CodeGen */
globalThis.MeridianPage = globalThis.MeridianPage || { provide() { }, need: () => null }; globalThis.MeridianEngines = globalThis.MeridianEngines || { answer() { }, has: () => false, ask: () => Promise.resolve({}) };
require(K.web("meridian-codegen.js")); const C = globalThis.MeridianCodegen, T = C._judge;
ok(T.parse({ ok: true, ms: 1, text: ": keep-alive\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"hi\"}}]}\n\ndata: [DONE]\n" }, "m").text === "hi", "a streamed answer that begins with a comment is read");
{ const p = [{ path: "a.py", lines: 9 }, { path: "b.py" }, { path: "main.py" }];
  ok(T.reordered(p, [{ path: "main.py" }, { path: "b.py" }, { path: "a.py", lines: 9999 }], "main.py").map((x) => x.path + (x.lines || "")).join() === "b.py,a.py9,main.py" && T.reordered(p, [{ path: "x.py" }, { path: "b.py" }, { path: "a.py" }], "main.py") === p && T.reordered(p, [p[0], p[0], p[1]], "main.py") === p && T.reordered(p, null, "main.py") === p, "a review can only reorder the plan: the same parts, the entry file last"); }
{ const c = { path: "sub/x.c", text: "int a;" }, m = { path: "main.c", text: "" }, t = { path: "test.c", text: "" }, go2 = [{ path: "sub/x.go", text: "" }, { path: "main.go", text: "" }, { path: "main_test.go", text: "" }];
  ok(/sub-folder/.test(T.validateFiles([c, m, t], "c")) && T.validateFiles(go2, "go") === "", "a C file in a sub-folder would not be built: said, not lost; Go's are built", T.validateFiles([c, m, t], "c")); }
{ const e = T.examplesToTests("javascript", "EXAMPLES:\n- f([True, None]) -> [False, \"True\"]\n- f(True) -> None\n- f(1) -> 2\n- f(2) -> 3\n"); const x = e && e.file.text || "";
  ok(/m\.f\(\[true, null\]\), \[false, "True"\]/.test(x) && /m\.f\(true\), null/.test(x), "True, False and None inside lists and arguments become JavaScript's", x || e); }
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
