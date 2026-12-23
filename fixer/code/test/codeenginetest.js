/* 3.0.18 the Code Engine behind Code on request (meridian-code-engine.js + meridian-codegen.js, engine: true).
   Part 1: every stage's shell runs for real on this machine (python3, cc, c++, node, tsc, go, cargo, ruby, bash when they
   are installed): strict checks catch a planted unused import, a warning, signed overflow (UBSan), a vet finding; coverage
   finds the lines no test runs and leaves out main() and a page's DOM wiring; the fuzz probe says BLOCKED without libFuzzer.
   Part 2: the whole engine end to end with a scripted model (FamilyCloud) and the real local Sandbox (tests/localsandbox.js):
   spec, tests first against a stub, a wrong first draft, a strict finding fixed, edge tests, a coverage gap filled; tests
   that check nothing are refused; a C program with undefined behaviour is fixed, and fuzzing is BLOCKED with its reason.
   node tests/codeenginetest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
let fails = 0, n = 0;
const ok = (c, name, x) => { n++; console.log((c ? "ok   " : "FAIL ") + name + (!c && x !== undefined ? "  | " + String(x).slice(0, 400) : "")); if (!c) fails++; };
const has = t => cp.spawnSync("sh", ["-c", "command -v " + t], { encoding: "utf8" }).status === 0;
/* a language's cases run only where its tool is installed; elsewhere they are skipped, and the skip says why */
const need = (t, what) => { if (has(t)) return true; console.log("skip " + what + ": " + t + " is not installed"); return false; };
/* Go is installed but may not build here (no writable build cache, a toolchain it cannot fetch): one tiny module first */
function goBuilds() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "mce-go-"));
  fs.writeFileSync(path.join(d, "go.mod"), "module probe\n\ngo 1.21\n"); fs.writeFileSync(path.join(d, "main.go"), "package main\n\nfunc main() {}\n");
  const r = cp.spawnSync("go", ["vet", "./..."], { cwd: d, encoding: "utf8", timeout: 30000 });
  fs.rmSync(d, { recursive: true, force: true });
  if (r.status === 0) return true;
  console.log("skip the Go cases: go is installed but does not build a module here (" + String(r.stderr || r.error || "").trim().split("\n").pop().slice(0, 200) + ")");
  return false;
}
global.window = {};
require(__K.web("meridian-code-engine.js"));
const E = window.MeridianCodeEngine;
function sh(files, script, extra) {
  const d0 = fs.mkdtempSync(path.join(os.tmpdir(), "mce-")), d = path.join(d0, "src"), tmp = path.join(d0, "tmp");
  fs.mkdirSync(d); fs.mkdirSync(tmp);
  files.concat(extra || []).forEach(f => { const p = path.join(d, f.path); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.text); });
  const r = cp.spawnSync("sh", ["-c", script], { cwd: d, encoding: "utf8", timeout: 300000, env: Object.assign({}, process.env, { TMPDIR: tmp }) });
  fs.rmSync(d0, { recursive: true, force: true });
  return { ok: r.status === 0, exit: r.status, out: r.stdout || "", err: r.stderr || "" };
}

/* ---------------- part 1: the stages' shell, per language ---------------- */
ok(["python", "javascript", "web", "typescript", "c", "cpp", "go", "rust", "lua", "ruby", "bash"].every(l => E.has(l) && E.plan(l).strict && E.plan(l).anchors && E.plan(l).edge), "every Code on request language has strict, anchor and edge commands");
ok(E.plan("c").fuzz && E.plan("cpp").fuzz && !E.plan("python").fuzz, "fuzzing is planned for C and C++ only");
ok(E.COVER_MIN === 80 && E.DRAFTS === 3 && E.FUZZ_S === 60, "the numbers: 80% coverage, 3 drafts, 60 s of fuzzing");

if (need("python3", "the Python cases")) {
  const P = E.plan("python");
  const main = "def add(a, b):\n    return a + b\n\ndef div(a, b):\n    if b == 0:\n        raise ValueError('b is zero')\n    return a / b\n\ndef main():\n    print(add(1, 2))\n\nif __name__ == '__main__':\n    main()\n";
  const f = [{ path: "main.py", text: main }, { path: "test_main.py", text: "import main\nassert main.add(2, 3) == 5\nassert main.div(6, 3) == 2\nprint('OK')\n" }];
  let r = sh(f, P.strict); ok(r.ok && /py_compile/.test(E.tools(r)), "Python strict: a clean program passes (" + E.tools(r) + ")", r.err);
  if (has("ruff")) { r = sh([{ path: "main.py", text: "import os\n" + main }, f[1]], P.strict); ok(!r.ok && /F401/.test(r.out + r.err) && /main\.py:1/.test(r.out + r.err), "Python strict: ruff refuses an unused import in main.py", r.out); }
  r = sh(f, P.cov, P.helpers); let cv = E.coverage("python", r, f);
  ok(cv.pct === 83.3 && cv.files[0].missed.join() === "6", "Python coverage: the untested raise is the one missed line; main() and the __main__ guard do not count", JSON.stringify(cv));
  r = sh(f.concat([{ path: "test_edge.py", text: "import main\ntry:\n    main.div(1, 0)\n    raise SystemExit(1)\nexcept ValueError:\n    pass\n" }]), P.cov, P.helpers);
  ok(E.coverage("python", r, f).pct === 100, "Python coverage: the edge test reaches it: 100%");
}
if (need("cc", "the C cases")) {
  const P = E.plan("c");
  const main = "#include <stdio.h>\nint add(int a, int b) { return a + b; }\nint clamp(int x)\n{\n    if (x < 0)\n        return 0;\n    if (x > 100)\n        return 100;\n    return x;\n}\n#ifndef TESTING\nint main(void) { printf(\"%d\\n\", add(1, 2)); return 0; }\n#endif\n";
  const test = "#ifdef TESTING\n#include <stdio.h>\nint add(int, int); int clamp(int);\nint main(void) { if (add(2, 3) != 5) return 1; if (clamp(-5) != 0) return 1; puts(\"OK\"); return 0; }\n#endif\n";
  const f = [{ path: "main.c", text: main }, { path: "test.c", text: test }];
  let r = sh(f, P.strict); ok(r.ok && /-Werror/.test(E.tools(r)) && /undefined/.test(E.tools(r)), "C strict: a clean program passes (" + E.tools(r) + ")", r.err);
  r = sh([{ path: "main.c", text: main.replace("{ return a + b; }", "{ int unused = 3; return a + b; }") }, f[1]], P.strict);
  ok(!r.ok && /main\.c:\d+:\d+: error: unused variable/.test(r.err), "C strict: -Werror refuses an unused variable in the program", r.err);
  r = sh([f[0], { path: "test.c", text: test.replace("if (add(2, 3) != 5) return 1;", "volatile int big = 2147483647; if (add(big, 1) == 0) return 1;") }], P.strict);
  ok(!r.ok && /main\.c:\d+:\d+: runtime error: signed integer overflow/.test(r.err), "C strict: UndefinedBehaviorSanitizer finds the signed overflow at its line", r.err);
  r = sh(f, P.cov); const cv = E.coverage("c", r, f);
  ok(cv.files && cv.files[0].missed.join() === "7,8,9", "C coverage: the lines no test reaches are named (gcov or llvm-cov)", JSON.stringify(cv) + r.err);
  ok(/8: return 100;/.test(E.missedText(cv, f)), "the missed lines go to the model with their code");
  const edge = f.concat([{ path: "test_edge.c", text: "#ifdef TESTING\nint clamp(int);\nint main(void) { return clamp(500) != 100 || clamp(50) != 50; }\n#endif\n" }]);
  r = sh(edge, P.anchors); ok(r.ok, "C: the locked tests and the edge tests build as two binaries and both run", r.err);
  r = sh(edge, P.cov); ok(E.coverage("c", r, edge).pct === 100, "C coverage adds up over both test binaries: 100%", r.out);
  r = sh(f, P.fuzz.probe); const fz = E.fuzzState(r);
  ok(fz.ready || /libFuzzer/.test(fz.blocked || ""), "the fuzz probe says READY or BLOCKED with the reason (" + (fz.blocked || "ready") + ")");
}
/* the repository map: a real graph of definitions and uses, ranked */
{
  const f = [{ path: "parse.py", text: "def parse(text):\n    return text.split()\n" }, { path: "report.py", text: "import parse\n\ndef report(t):\n    return len(parse.parse(t))\n" },
    { path: "main.py", text: "import report\n# parse is mentioned in a comment\nNAME = \"parse\"\n\ndef main():\n    print(report.report(\"a b\"))\n" }];
  const m = E.repoMap("python", f, { focus: ["main.py"] }), e = m.edges.map(x => x.from + ">" + x.to).sort().join(" ");
  ok(e === "main.py>report.py report.py>parse.py", "repo map: edges come from real uses; a name in a comment or a string is not a use", e);
  ok(m.rank["parse.py"] > 0 && /parse\.py[\s\S]*def parse\(text\)/.test(m.text) && m.rank["main.py"] > m.rank["parse.py"], "repo map: PageRank with the focus file first; each file lists its definition lines", JSON.stringify(m.rank));
  const big = E.repoMap("c", [{ path: "a.c", text: "int helper(int x) {\n  return x;\n}\n" }, { path: "b.c", text: "int helper(int);\nint run(void) {\n  return helper(2);\n}\n" }]);
  ok(big.edges.some(x => x.from === "b.c" && x.to === "a.c" && x.names.indexOf("helper") >= 0), "repo map: C uses across files are edges too");
}
/* mutation testing: survivors named, equivalents only when proven, unreachable code left out */
if (need("python3", "the Python cases")) {
  const P = E.plan("python"), f = [{ path: "main.py", text: "def clamp(x, lo, hi):\n    if x < lo:\n        return lo\n    if x > hi:\n        return hi\n    return x\n\ndef add(a, b):\n    return a + b\n\ndef main():\n    print(add(1, 2))\n\nif __name__ == '__main__':\n    main()\n" },
    { path: "test_main.py", text: "import main\nassert main.clamp(5, 0, 10) == 5\nassert main.clamp(-1, 0, 10) == 0\nassert main.clamp(11, 0, 10) == 10\nassert main.add(2, 3) == 5\n" }];
  const M = E.mutate("python", f, P);
  ok(M.mutants.length >= 3 && M.mutants.every(m => m.line < 11), "mutation: main() and the __main__ guard are never mutated (no test can reach them)", M.mutants.map(m => m.line + ":" + m.op).join(" "));
  const r = sh(f, M.cmd, M.extra), ms = E.mutationScore(r, M.mutants);
  ok(ms.survivors.some(m => /< -> <=/.test(m.op)) && ms.killed >= 1, "mutation: the boundary change no test checks survives and is named (" + ms.killed + " killed, " + ms.survived + " survived)", r.err);
  ok(!ms.ok, "mutation: too few valid mutants or under 80% is never a pass");
}
if (need("cc", "the C cases")) {
  const P = E.plan("c"), f = [{ path: "main.c", text: "int clampi(int x) { if (x < 0) return 0; if (x > 100) return 100; return x; }\nint add(int a, int b) { return a + b; }\n#ifndef TESTING\nint main(void) { return add(1, 2) != 3; }\n#endif\n" },
    { path: "test.c", text: "#ifdef TESTING\nint clampi(int); int add(int,int);\nint main(void) { return clampi(-3) != 0 || clampi(500) != 100 || clampi(50) != 50 || add(2,3) != 5; }\n#endif\n" }];
  const M = E.mutate("c", f, P), r = sh(f, M.cmd, M.extra), ms = E.mutationScore(r, M.mutants);
  ok(!M.mutants.some(m => m.line >= 3), "mutation: C code under #ifndef TESTING is never mutated", M.mutants.map(m => m.line + ":" + m.op).join(" "));
  ok(ms.equivalent >= 1 && M.mutants.filter(m => m.status === "equivalent").every(m => /0 -> 1|< -> <=|> -> >=/.test(m.op)), "mutation: equivalence only when proven: identical -O2 machine code (" + ms.equivalent + " proven), not counted", JSON.stringify(M.mutants.map(m => m.op + "=" + m.status)));
}
if (need("c++", "the C++ cases")) {
  const P = E.plan("cpp"), f = [{ path: "main.cpp", text: "#include <vector>\nint sum(const std::vector<int>& v)\n{\n    int s = 0;\n    for (int x : v)\n        s += x;\n    return s;\n}\nint neg(int x)\n{\n    return -x;\n}\n#ifndef TESTING\nint main() { return 0; }\n#endif\n" },
    { path: "test.cpp", text: "#ifdef TESTING\n#include <vector>\nint sum(const std::vector<int>&);\nint main() { return sum({1, 2}) != 3; }\n#endif\n" }];
  let r = sh(f, P.strict); ok(r.ok, "C++ strict: a clean program passes", r.err);
  r = sh(f, P.cov); ok(E.coverage("cpp", r, f).files[0].missed.join() === "9,11", "C++ coverage reads the program's own file, not the headers", r.out);
}
if (need("node", "the JavaScript cases")) {
  const P = E.plan("javascript"), main = "function add(a, b) {\n  return a + b;\n}\nfunction div(a, b) {\n  if (b === 0) {\n    throw new Error('zero');\n  }\n  return a / b;\n}\nfunction main() {\n  console.log(add(1, 2));\n}\nif (require.main === module) main();\nmodule.exports = { add, div };\n";
  const f = [{ path: "main.js", text: main }, { path: "test.js", text: "const assert = require('assert');\nconst m = require('./main');\nassert.strictEqual(m.add(1, 2), 3);\nassert.strictEqual(m.div(4, 2), 2);\n" }];
  let r = sh(f, P.strict); ok(r.ok, "JavaScript strict: a clean program passes", r.err);
  r = sh([{ path: "main.js", text: main.replace("return a + b;", "return a + b +;") }, f[1]], P.strict); ok(!r.ok && /main\.js:2/.test(r.err), "JavaScript strict: node --check names the syntax error", r.err);
  r = sh(f, P.cov, P.helpers); const cv = E.coverage("javascript", r, f);
  ok(cv.files && cv.files[0].missed.join() === "6", "JavaScript coverage (V8's own): the untested throw is missed, main() does not count", JSON.stringify(cv) + r.err);
  require(__K.web("meridian-slots.js")); global.window.MeridianCodegen = undefined; require(__K.web("meridian-codegen.js"));
  const W = E.plan("web"), chk = window.MeridianCodegen.extraFiles("web");
  const w = [{ path: "app.js", text: "function total(xs) {\n  return xs.reduce((a, b) => a + b, 0);\n}\nif (typeof document !== 'undefined') {\n  const el = document.getElementById('out');\n  el.textContent = String(total([1, 2]));\n}\nif (typeof module !== 'undefined') module.exports = { total };\n" },
    { path: "index.html", text: '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="style.css"><p id="out"></p><script src="app.js"></script>' }, { path: "style.css", text: "p{}" },
    { path: "test.js", text: "require('assert').strictEqual(require('./app').total([1, 2, 3]), 6);\n" }];
  r = sh(w, W.cov, W.helpers.concat(chk)); ok(E.coverage("web", r, w).pct === 100, "web coverage leaves out the page's DOM wiring, which only runs in a browser", r.out + r.err);
}
if (need("tsc", "the TypeScript cases")) {
  const P = E.plan("typescript"), ts = [{ path: "main.ts", text: "declare const require: any; declare const module: any;\nexport function sq(x: number): number {\n  const unused = 1;\n  return x * x;\n}\n" }, { path: "test.ts", text: "import { sq } from './main';\nif (sq(4) !== 16) throw new Error('sq');\n" }];
  const r = sh(ts, P.strict); ok(!r.ok && /TS6133/.test(r.out + r.err), "TypeScript strict: --noUnusedLocals refuses an unused local", r.out);
}
if (need("javac", "the Java cases")) {
  const P = E.plan("java"), f = [{ path: "Main.java", text: "public class Main {\n  public static int add(int a, int b) { return a + b; }\n  public static void main(String[] args) { System.out.println(add(1, 2)); }\n}\n" },
    { path: "TestMain.java", text: "public class TestMain {\n  public static void main(String[] args) {\n    if (Main.add(2, 3) != 5) { System.err.println(\"FAIL add\"); System.exit(1); }\n    System.out.println(\"OK\");\n  }\n}\n" }];
  let r = sh(f, P.strict); ok(r.ok && /Werror/.test(E.tools(r)), "Java strict: javac -Xlint:all -Werror on the program, then the tests", r.err + r.out);
  r = sh([{ path: "Main.java", text: "import java.util.*;\npublic class Main {\n  public static int add(int a, int b) { List l = new ArrayList(); l.add(a); return a + b; }\n}\n" }, f[1]], P.strict);
  ok(!r.ok && /Main\.java:\d+: (error|warning)/.test(r.err + r.out), "Java strict: a raw-type warning in the program is an error", (r.err + r.out).slice(0, 300));
  r = sh(f.concat([{ path: "TestEdge.java", text: "public class TestEdge {\n  public static void main(String[] a) {\n    if (Main.add(0, 0) != 0) System.exit(1);\n  }\n}\n" }]), P.anchors);
  ok(r.ok, "Java: the locked tests and the edge tests both run", r.err);
  ok(/JaCoCo/.test(E.coverage("java", sh(f, P.cov), f).blocked || ""), "Java coverage is BLOCKED with its reason, never PASS");
}
ok(E.plan("kotlin") && /kotlinc -Werror/.test(E.plan("kotlin").strict) && /TestMainKt/.test(E.plan("kotlin").anchors), "Kotlin: strict (kotlinc -Werror) and anchors are planned (kotlinc is not on this machine, so not compiled here)");
if (need("perl", "the Perl cases")) {
  const P = E.plan("perl"), f = [{ path: "main.pl", text: "use strict; use warnings;\nsub add { my ($a, $b) = @_; return $a + $b; }\nsub main { print add(1, 2), \"\\n\"; }\nmain() unless caller;\n1;\n" },
    { path: "test.pl", text: "use strict; use warnings;\nrequire './main.pl';\ndie \"FAIL add\\n\" unless add(2, 3) == 5;\nprint \"OK\\n\";\n" }];
  let r = sh(f, P.strict); ok(r.ok, "Perl strict: a clean program passes (perl -wc, then the tests)", r.err);
  r = sh([{ path: "main.pl", text: "use strict; use warnings;\nsub add { return $undeclared + 1; }\n1;\n" }, f[1]], P.strict);
  ok(!r.ok && /main\.pl/.test(r.err), "Perl strict: an undeclared variable under strict is an error at its file", r.err);
  ok(/Devel::Cover/.test(E.coverage("perl", sh(f, P.cov), f).blocked || ""), "Perl coverage is BLOCKED with its reason");
}
if (need("php", "the PHP cases")) {
  const P = E.plan("php"), f = [{ path: "main.php", text: "<?php\ndeclare(strict_types=1);\nfunction add(int $a, int $b): int { return $a + $b; }\n" },
    { path: "test.php", text: "<?php\nrequire __DIR__ . '/main.php';\nif (add(2, 3) !== 5) { fwrite(STDERR, \"FAIL add\\n\"); exit(1); }\necho \"OK\\n\";\n" }];
  let r = sh(f, P.strict); ok(r.ok, "PHP strict: a clean program passes (php -l, then the tests with every notice as an error)", r.err + r.out);
  r = sh([{ path: "main.php", text: "<?php\nfunction add($a, $b) { return $a + $b + $missing; }\n" }, f[1]], P.strict);
  ok(!r.ok && /main\.php:\d+: .*missing/i.test(r.err), "PHP strict: an undefined variable (a warning) is an error, named at its line", r.err);
  r = sh([{ path: "main.php", text: "<?php\nfunction add($a, $b) { return $a + ; }\n" }, f[1]], P.strict);
  ok(!r.ok, "PHP strict: php -l refuses a syntax error");
}
if (need("go", "the Go cases") && goBuilds()) {
  const P = E.plan("go"), g = [{ path: "go.mod", text: "module app\n\ngo 1.21\n" }, { path: "main.go", text: "package main\n\nimport \"fmt\"\n\nfunc Add(a, b int) int {\n\treturn a + b\n}\n\nfunc Abs(x int) int {\n\tif x < 0 {\n\t\treturn -x\n\t}\n\treturn x\n}\n\nfunc main() {\n\tfmt.Println(Add(1, 2))\n}\n" },
    { path: "main_test.go", text: "package main\n\nimport \"testing\"\n\nfunc TestAdd(t *testing.T) {\n\tif Add(2, 3) != 5 || Abs(4) != 4 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n" }];
  let r = sh(g, P.cov); const cv = E.coverage("go", r, g);
  ok(cv.pct === 75 && cv.files[0].missed.length > 0 && cv.files[0].missed.every((n) => n >= 10 && n <= 12) && cv.files[0].missed.some((n) => n === 11), "Go coverage from the cover profile: the untested branch (if x < 0, lines 10-12) is missed, func main does not count", JSON.stringify(cv) + r.err);
  r = sh([g[0], { path: "main.go", text: g[1].text.replace("fmt.Println(Add(1, 2))", "fmt.Printf(\"%d\\n\", \"x\")") }, g[2]], P.strict);
  ok(!r.ok && /main\.go:\d+:\d+: fmt\.Printf format %d/.test(r.out + r.err), "Go strict: go vet finds the wrong format verb", r.err);
}
if (need("ruby", "the Ruby cases")) {
  const P = E.plan("ruby"), r = sh([{ path: "main.rb", text: "def add(a, b)\n  x = 1\n  a + b\nend\n" }, { path: "test.rb", text: "require_relative 'main'\nexit(add(1, 2) == 3 ? 0 : 1)\n" }], P.strict);
  ok(!r.ok && /main\.rb:2: warning: assigned but unused/.test(r.err), "Ruby strict: -w warnings count as errors", r.err);
}
if (need("cargo", "the Rust cases")) {
  const P = E.plan("rust"), rs = [{ path: "Cargo.toml", text: "[package]\nname = \"app\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[dependencies]\n" }, { path: "src/lib.rs", text: "pub fn add(a: i32, b: i32) -> i32 {\n    let unused = 1;\n    a + b\n}\n" }, { path: "src/main.rs", text: "fn main() {\n    println!(\"{}\", app::add(1, 2));\n}\n" }, { path: "tests/test.rs", text: "#[test]\nfn t() {\n    assert_eq!(app::add(1, 2), 3);\n}\n" }];
  let r = sh(rs, P.strict); ok(!r.ok && /unused/.test(r.err), "Rust strict: warnings are errors", r.err.slice(-300));
  r = sh(rs.map(f => f.path === "src/lib.rs" ? { path: f.path, text: "pub fn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n" } : f), P.cov);
  ok(/cargo-llvm-cov/.test(E.coverage("rust", r, rs).blocked || ""), "Rust coverage is BLOCKED with its reason, never PASS");
}

/* the Language Capability Contract matches the code: every full or partial language has its layout, its Sandbox entry, its
   strict, edge and coverage commands; every planned one names its Termux package and has no half-wired layout */
{
  global.window.MeridianCodegen = global.window.MeridianCodegen || (require(__K.web("meridian-codegen.js")), window.MeridianCodegen);
  const K = E.contract(), CGL = window.MeridianCodegen.langs(), SB = fs.readFileSync(__K.web("meridian-sandbox.js"), "utf8");
  const live = Object.keys(K).filter(l => K[l].status !== "planned"), planned = Object.keys(K).filter(l => K[l].status === "planned");
  const sbl = (SB.match(/var LANGS = \[([^\]]*)\]/) || [])[1] || "";
  ok(live.every(l => CGL.indexOf(l) >= 0 && E.plan(l) && E.plan(l).strict && E.plan(l).cov && (l === "web" || sbl.indexOf('"' + l + '"') >= 0)), "contract: every full/partial language has its layout, Sandbox entry, strict and coverage commands (" + live.length + ")", live.filter(l => !(CGL.indexOf(l) >= 0 && E.plan(l))).join());
  ok(live.every(l => K[l].status === "full" ? !!K[l].cov : !!K[l].missing), "contract: a full language has coverage; a partial one names what it lacks");
  ok(planned.length === 11 && planned.every(l => K[l].pkg && CGL.indexOf(l) < 0), "contract: 11 planned languages name their Termux package and are not offered half-wired");
}

/* ---------------- part 2: the engine end to end ---------------- */
const SB = require("./_localsandbox.js");
/* where the compiler has libFuzzer (Termux's clang), the fuzz stage runs for 3 s here, not the 60 s the owner gets */
const short = o => o && o.cmd ? Object.assign({}, o, { cmd: String(o.cmd).replace("-max_total_time=" + E.FUZZ_S, "-max_total_time=3") }) : o;
const sbRun = SB.run, sbVerify = SB.verify;
SB.run = o => sbRun(short(o)); SB.verify = (c, fixed) => sbVerify(Object.assign({}, c, { run: short(c.run) }), fixed);
window.MeridianSandbox = SB;
global.MeridianWork = window.MeridianWork = { available: () => "1" };
global.MeridianBus = window.MeridianBus = { read: () => null };
const asks = [];
let script = null;
window.FamilyCloud = {
  seat: () => ({ ok: true, name: "Scripted", model: "scripted-1" }),
  chat: (messages) => { const u = messages[messages.length - 1].content; asks.push(u); return Promise.resolve({ ok: true, text: script(u) }); },
  cancel: () => { }
};
const C = window.MeridianCodegen;
const F = (p, t) => "### FILE: " + p + "\n```\n" + t + "\n```\n";
const SPEC = "PURPOSE: arithmetic helpers\nINTERFACE:\nadd(a: int, b: int) -> int\nsafe_div(a: int, b: int) -> float, raises ValueError when b is 0\nINPUTS: integers\nOUTPUTS: numbers\nERRORS: ValueError on division by zero\nEDGE CASES:\nzero\nnegative\nEXAMPLES:\nadd(2, 3) -> 5\nadd(-1, 1) -> 0\nsafe_div(6, 3) -> 2.0\nsafe_div(1, 0) -> ValueError\nadd(0, 0) -> 0";
const TESTS = "import main\nassert main.add(2, 3) == 5\nassert main.add(-1, 1) == 0\nassert main.safe_div(6, 3) == 2.0\nprint('OK')";
const STUB = "def add(a, b):\n    return 0\n\ndef safe_div(a, b):\n    return 0.0";
const BAD = "def add(a, b):\n    return a - b\n\ndef safe_div(a, b):\n    return a / b";
const GOOD = "import os\n\ndef add(a, b):\n    return a + b\n\ndef safe_div(a, b):\n    if b == 0:\n        raise ValueError('b is zero')\n    return a / b\n\ndef unused_helper(x):\n    if x:\n        return 1\n    return 2";
const CLEAN = GOOD.replace("import os\n\n", "");
const EDGE1 = "import main\nassert main.add(0, 0) == 0\nassert main.add(-5, -5) == -10\ntry:\n    main.safe_div(1, 0)\n    raise SystemExit('no error')\nexcept ValueError:\n    pass\nprint('OK')";
const EDGE2 = EDGE1.replace("print('OK')", "assert main.unused_helper(1) == 1\nassert main.unused_helper(0) == 2\nprint('OK')");
(async () => {
  if (!has("python3")) { console.log("python3 missing: part 2 skipped"); return; }
  let drafts = 0;
  script = u => {
    if (/Write the specification/.test(u)) return SPEC;
    if (/Write the tests FIRST/.test(u)) return F("test_main.py", TESTS) + F("main.py", STUB);
    if (/The tests are written and locked/.test(u)) return F("main.py", ++drafts === 1 ? BAD : GOOD);
    if (/strict check/.test(u)) return F("main.py", CLEAN);
    if (/These lines never run|lines never run/.test(u)) return F("test_edge.py", EDGE2);
    if (/Write test_edge\.py: more tests/.test(u)) return F("test_edge.py", EDGE1);
    return "no";
  };
  const steps = [];
  let r = await C.write("arithmetic helpers: add and a safe division", { lang: "python", maxLines: 30, via: "online", engine: true, onProgress: p => steps.push(p) });
  const st = id => (r.report.stages || []).filter(s => s.id === id)[0] || {};
  ok(r.ok && r.report.verdict === "WORKING", "the engine: WORKING", r.report.note);
  ok(st("spec").status === "PASS" && /5 worked examples/.test(st("spec").detail) && /INTERFACE/.test(r.report.spec), "1 spec: written by the model with its worked examples", st("spec").detail);
  ok(st("tests").status === "PASS" && /fail on the stub/.test(st("tests").detail), "2 tests first: they run and fail on the stub, then they are locked", st("tests").detail);
  ok(asks.findIndex(a => /Write the tests FIRST/.test(a)) < asks.findIndex(a => /The tests are written and locked/.test(a)), "the tests were asked for before any program");
  ok(st("write").status === "PASS" && /Draft 2/.test(st("write").detail) && !r.report.drafts[0].ok && (has("ruff") ? r.report.drafts.length === 3 && /fails the strict checks/.test(st("write").detail) && /best of the passing drafts/.test(st("write").detail) : true), "3 write: the wrong first draft fails the tests; a passing draft that fails the strict checks makes the engine try the next, then the best by tests, static checks, examples, agreement wins", st("write").detail);
  ok(asks.filter(a => /The tests are written and locked/.test(a)).every(a => a.indexOf(TESTS.split("\n")[1]) >= 0), "each draft sees the locked tests");
  ok(st("strict").status === (has("ruff") ? "PASS" : "PASS") && (has("ruff") ? /after the Fixer/.test(st("strict").detail) : true), "4 strict: " + st("strict").detail);
  ok(!/import os/.test((r.files.find(f => f.path === "main.py") || {}).text) || !has("ruff"), "the unused import the strict check found is gone from the program");
  ok(st("edge").status === "PASS" && r.files.some(f => f.path === "test_edge.py"), "5 edge: the edge tests pass and are part of the result", st("edge").detail);
  ok(st("coverage").status === "PASS" && /after 1 round/.test(st("coverage").detail) && /100%/.test(st("coverage").detail), "6 coverage: a gap under 80% got tests for its lines, then 100%", st("coverage").detail);
  ok(asks.some(a => /lines never run/.test(a) && /unused_helper|return 1|return 2/.test(a)), "the coverage prompt names the lines no test runs, with their code");
  ok(((r.files.find(f => f.path === "test_main.py") || {}).text || "").trim() === TESTS, "the locked tests come back exactly as they were locked");
  ok(steps.some(p => p.step === "stage" && p.stage === "coverage") && steps.some(p => p.step === "stage-done"), "progress names each stage as it runs");
  ok(!(r.report.stages || []).some(s => s.id === "fuzz"), "no fuzz stage for Python");

  /* tests that check nothing are refused */
  asks.length = 0;
  script = u => /Write the specification/.test(u) ? SPEC : /Write the tests FIRST/.test(u) ? F("test_main.py", "import main\nprint('OK')") + F("main.py", STUB) : "no";
  r = await C.write("arithmetic helpers", { lang: "python", maxLines: 30, via: "online", engine: true });
  ok(!r.ok && r.report.verdict === "NOT WORKING" && /check nothing/.test(((r.report.stages || [])[1] || {}).detail), "tests that pass on a stub that does nothing are refused (asked again once, then FAIL)", JSON.stringify(r.report.stages));
  ok(asks.filter(a => /Write the tests FIRST/.test(a)).length === 2 && asks.some(a => /PASSED on the stub/.test(a)), "the second ask says why the first tests were refused");
  ok(!asks.some(a => /The tests are written and locked/.test(a)), "no program is written on tests that check nothing");

  /* a spec the model does not give in form: BLOCKED, the request is the spec, the run goes on */
  script = u => /Write the specification/.test(u) ? "sure, here you go" : /Write the tests FIRST/.test(u) ? F("test_main.py", TESTS) + F("main.py", STUB)
    : /The tests are written and locked/.test(u) ? F("main.py", CLEAN) : /Write test_edge\.py/.test(u) ? F("test_edge.py", EDGE2) : "no";
  r = await C.write("arithmetic helpers", { lang: "python", maxLines: 30, via: "online", engine: true });
  ok(r.ok && ((r.report.stages || [])[0] || {}).status === "BLOCKED" && /not checked here: specification/.test(r.report.note), "a spec not in the asked form is BLOCKED and said in the verdict; the run goes on", r.report.note);

  /* C: undefined behaviour found by the strict stage and fixed; fuzzing BLOCKED without libFuzzer. band() has boundaries the
     edge tests can check, so the mutation score does not hang on how many of add()'s equivalent changes this compiler proves */
  if (has("cc")) {
    const CT = "#ifdef TESTING\n#include <stdio.h>\n#include <limits.h>\nint add(int, int); int band(int);\nint main(void) {\n    if (add(2, 3) != 5) return 1;\n    if (band(500) != 3) return 1;\n    if (band(-3) != 1) return 1;\n    if (add(INT_MAX, 1) != INT_MAX) return 1;\n    puts(\"OK\");\n    return 0;\n}\n#endif";
    const CSTUB = "int add(int a, int b) { (void)a; (void)b; return 0; }\nint band(int x) { (void)x; return 0; }\n#ifndef TESTING\nint main(void) { return 0; }\n#endif";
    const CUB = "#include <limits.h>\nint add(int a, int b) { long long s = (long long)a + b; if (a + b < a && b > 0) return INT_MAX; return (int)(s > INT_MAX ? INT_MAX : s); }\nint band(int x)\n{\n    if (x < 10) return 1;\n    if (x > 90) return 3;\n    if (x == 50) return 4;\n    if (x == 60) return 5;\n    return 2;\n}\n#ifndef TESTING\nint main(void) { return add(1, 2) != 3; }\n#endif";
    const COK = "#include <limits.h>\nint add(int a, int b) { long long s = (long long)a + b; if (s > INT_MAX) return INT_MAX; if (s < INT_MIN) return INT_MIN; return (int)s; }\nint band(int x)\n{\n    if (x < 10) return 1;\n    if (x > 90) return 3;\n    if (x == 50) return 4;\n    if (x == 60) return 5;\n    return 2;\n}\n#ifndef TESTING\nint main(void) { return add(1, 2) != 3; }\n#endif";
    asks.length = 0;
    script = u => /Write the specification/.test(u) ? SPEC.replace("safe_div", "band") : /Write the tests FIRST/.test(u) ? F("test.c", CT) + F("main.c", CSTUB)
      : /The tests are written and locked/.test(u) ? F("main.c", CUB) : /strict check/.test(u) ? F("main.c", COK)
      : /Write test_edge\.c/.test(u) ? F("test_edge.c", "#ifdef TESTING\nint band(int);\nint main(void) { return band(9) != 1 || band(10) != 2 || band(11) != 2 || band(90) != 2 || band(91) != 3 || band(50) != 4 || band(51) != 2 || band(60) != 5 || band(61) != 2; }\n#endif") : /libFuzzer harness/.test(u) ? F("fuzz.c", "#include <stdint.h>\n#include <stddef.h>\nint add(int, int);\nint LLVMFuzzerTestOneInput(const uint8_t *d, size_t n) { if (n >= 2) add(d[0], d[1]); return 0; }") : "no";
    r = await C.write("saturating add and the band a number falls in", { lang: "c", maxLines: 30, via: "online", engine: true });
    const sc = id => (r.report.stages || []).filter(s => s.id === id)[0] || {};
    ok(sc("write").status === "PASS" && /Draft 1/.test(sc("write").detail), "C: the first draft passes the plain tests (the overflow goes unnoticed there)", sc("write").detail);
    ok(sc("strict").status === "PASS" && /after the Fixer/.test(sc("strict").detail) && r.report.attempts.some(a => a.part === "strict" && !a.ok && /runtime error/.test(a.err)), "C: the strict stage's UBSan run finds the signed overflow, the Fixer's fix passes", JSON.stringify(sc("strict")));
    ok(/long long s = \(long long\)a \+ b; if \(s > INT_MAX\)/.test((r.files.find(f => f.path === "main.c") || {}).text), "C: the fixed program is what comes back");
    ok(sc("mutation").status === "PASS", "C: the edge tests catch the changes to the program", JSON.stringify(sc("mutation")));
    const fz = sc("fuzz");
    ok(fz.status === "BLOCKED" ? /libFuzzer/.test(fz.detail) : fz.status === "PASS", "C: fuzzing is " + fz.status + (fz.status === "BLOCKED" ? " with its reason (" + fz.detail + ")" : ""));
    ok(r.ok === !(r.report.stages || []).some(s => s.status === "FAIL"), "C: the verdict follows the stages (" + r.report.verdict + ")", r.report.note);
  }

  /* a program too big for one go: the spec goes into the plan, each part is tested in order, then the hardening stages run on the whole */
  asks.length = 0;
  const UTIL = "def add(a, b):\n    return a + b\n\ndef safe_div(a, b):\n    if b == 0:\n        raise ValueError('b is zero')\n    return a / b";
  const MAIN = "import util\n\ndef total(xs):\n    s = 0\n    for x in xs:\n        s = util.add(s, x)\n    return s\n\nif __name__ == '__main__':\n    print(total([1, 2]))";
  script = u => /Write the specification/.test(u) ? SPEC : /too big to write in one go/.test(u) ? "PART util.py | 600 | add and safe_div\nPART main.py | 600 | total(xs) using util"
    : /Now write part 1/.test(u) ? F("util.py", UTIL) + F("test_util.py", "import util\nassert util.add(1, 2) == 3\nassert util.safe_div(4, 2) == 2") : /Now write part 2/.test(u) ? F("main.py", MAIN) + F("test_main.py", "import main\nassert main.total([1, 2, 3]) == 6")
    : /Write test_edge\.py/.test(u) ? F("test_edge.py", "import util, main\nassert main.total([]) == 0\ntry:\n    util.safe_div(1, 0)\n    raise SystemExit(1)\nexcept ValueError:\n    pass") : "no";
  r = await C.write("arithmetic helpers and a total", { lang: "python", maxLines: 1500, via: "online", engine: true });
  const sp = id => (r.report.stages || []).filter(s => s.id === id)[0] || {};
  ok(r.ok && sp("write").status === "PASS" && /2 parts/.test(sp("write").detail) && /in parts writes each part's tests/.test(sp("tests").detail), "in parts: each part proven by its tests, then the stages on the whole program (" + r.report.verdict + ")", JSON.stringify(r.report.stages));
  ok(asks.some(a => /too big to write in one go/.test(a) && /Specification:/.test(a) && /INTERFACE/.test(a)), "in parts: the plan is made from the request and its specification");
  ok(["strict", "edge", "coverage"].every(id => sp(id).status === "PASS"), "in parts: strict checks, edge cases and coverage run on the whole program");

  /* the earlier bug: a program in parts was refused at its first part (no entry file yet); without the engine too */
  r = await C.write("arithmetic helpers and a total", { lang: "python", maxLines: 1500, via: "online" });
  ok(r.ok && (r.report.parts || []).length === 2 && r.report.parts.every(x => x.ok), "a program in parts passes part by part (its first part no longer needs the entry file)", r.report.note);

  /* the plain path (no engine) is unchanged: one ask writes program and tests together */
  asks.length = 0;
  script = u => F("main.py", CLEAN) + F("test_main.py", TESTS);
  r = await C.write("arithmetic helpers", { lang: "python", maxLines: 30, via: "online" });
  ok(r.ok && !r.report.stages && asks.length === 1, "without engine: the earlier one-ask path, unchanged");
})().then(() => { console.log(fails ? fails + " FAILED of " + n : "all ok (" + n + " checks)"); process.exit(fails ? 1 : 0); }, e => { console.error(e); process.exit(1); });
