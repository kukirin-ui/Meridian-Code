/* Runs Parallel's old code slice (meridian-diag-fix.js) over generated programs and errors in all ten languages, and
   writes what it answers, so the Java station is held to the same answers.
     node golden.js <meridian-diag-fix.js> <found/meridian-diag-fix.js> <out-dir>
   The first file gives the constants (LOC, HEAD, KEYWORDS, the line budgets), the second the functions, both from the
   same commit. Writes <out-dir>/cases.json (the input) and <out-dir>/golden-slice.json (the old answers). */
"use strict";
const fs = require("fs"), vm = require("vm"), crypto = require("crypto");
const [whole, found, outDir] = process.argv.slice(2);
const full = fs.readFileSync(whole, "utf8");
const take = (re) => { const m = re.exec(full); if (!m) throw new Error("not found in the old file: " + re); return m[0]; };
const consts = [
  take(/var SMALL_LINES = [^\n]*/), take(/var MAX_LINES = [^\n]*/), take(/var KEYWORDS = [^\n]*/),
  take(/var LOC = \[[\s\S]*?\n  \];/), take(/var HEAD = \{[\s\S]*?\n  \};/), take(/var MAX_REGIONS = [^\n]*/)
].join("\n");
const W = {};
vm.createContext(W);
vm.runInContext(consts + "\n" + fs.readFileSync(found, "utf8"), W, { filename: "meridian-diag-fix.js" });

/* ---------------------------------------------------------------- programs, deterministic */
let seed = 20261207;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const LANGS = ["python", "c", "cpp", "javascript", "typescript", "bash", "go", "rust", "lua", "ruby"];
const EXT = { python: "py", c: "c", cpp: "cpp", javascript: "js", typescript: "ts", bash: "sh", go: "go", rust: "rs", lua: "lua", ruby: "rb" };
const NAMES = ["parse_line", "countTotal", "load_config", "helperValue", "scaleBy", "readInput", "sum_items", "format_row", "nextToken", "checkLimit", "apply_rate", "buildIndex"];

function body(lang, name, callee, n) {
  const L = [], ind = lang === "python" || lang === "ruby" || lang === "lua" || lang === "bash" ? "    " : "  ";
  const str = pick(["\"{ not a brace }\"", "'}'", "\"x\"", "`{`"]);
  for (let i = 0; i < n; i++) {
    const k = rnd();
    if (lang === "python") L.push(k < .15 ? "" : k < .25 ? ind + "# step " + i : k < .55 ? ind + "y = " + callee + "(x) + " + i : k < .7 ? ind + "print(\"Total so far\", y)" : ind + "x = x + " + i);
    else if (lang === "bash") L.push(k < .15 ? "" : k < .3 ? ind + "# step " + i : k < .6 ? ind + "y=$(" + callee + " " + i + ")" : ind + "echo \"Total so far $y\"");
    else if (lang === "lua") L.push(k < .15 ? "" : k < .3 ? ind + "-- step " + i : k < .6 ? ind + "local y = " + callee + "(x) + " + i : ind + "print(\"Total so far\", y)");
    else if (lang === "ruby") L.push(k < .15 ? "" : k < .3 ? ind + "# step " + i : k < .6 ? ind + "y = " + callee + "(x) + " + i : ind + "puts \"Total so far #{y}\"");
    else {
      const decl = { c: "int ", cpp: "auto ", javascript: "let ", typescript: "let ", go: "", rust: "let " }[lang], eq = lang === "go" ? " := " : " = ";
      L.push(k < .1 ? "" : k < .2 ? ind + "// step " + i : k < .5 ? ind + decl + "y" + i + eq + callee + "(x) + " + i + (lang === "go" ? "" : ";")
        : k < .62 ? ind + "if (x > " + i + ") {" : k < .74 ? ind + "}" : k < .82 ? ind + "s" + i + eq + str + (lang === "go" ? "" : ";") : ind + "x = x + " + i + (lang === "go" ? "" : ";"));
    }
  }
  return L;
}
function fn(lang, name, callee, n) {
  const b = body(lang, name, callee, n);
  switch (lang) {
    case "python": return [pick(["", "async "]) + "def " + name + "(x):"].concat(b, ["    return x"]);
    case "bash": return [pick(["function " + name + " {", name + "() {"])].concat(b, ["}"]);
    case "lua": return [pick(["local function " + name + "(x)", "function M." + name + "(x)"])].concat(b, ["  return x", "end"]);
    case "ruby": return ["def " + pick(["", "self."]) + name + "(x)"].concat(b, ["  x", "end"]);
    case "c": return ["int " + name + "(int x)", "{"].concat(b, ["  return x;", "}"]);
    case "cpp": return ["static int " + name + "(int x) {"].concat(b, ["  return x;", "}"]);
    case "javascript": return [pick(["function " + name + "(x) {", "const " + name + " = (x) => {", "async function " + name + "(x) {"])].concat(b, ["  return x;", "}" + (rnd() < .5 ? "" : ";")]);
    case "typescript": return [pick(["export function " + name + "(x: number): number {", "function " + name + "(x: number) {"])].concat(b, ["  return x;", "}"]);
    case "go": return ["func " + name + "(x int) int {"].concat(b, ["  return x", "}"]);
    case "rust": return [pick(["fn ", "pub fn ", "pub(crate) fn "]) + name + "(x: i32) -> i32 {"].concat(b, ["  x", "}"]);
  }
}
function mainOf(lang, first) {
  switch (lang) {
    case "python": return ["", "if __name__ == \"__main__\":", "    print(\"Result:\", " + first + "(3))"];
    case "bash": return ["", first + " 3", "echo \"Result: done\""];
    case "lua": return ["", "print(\"Result:\", " + first + "(3))"];
    case "ruby": return ["", "puts \"Result: #{" + first + "(3)}\""];
    case "go": return ["", "func main() {", "  fmt.Println(\"Result:\", " + first + "(3))", "}"];
    case "rust": return ["", "fn main() {", "  println!(\"Result: {}\", " + first + "(3));", "}"];
    case "c": case "cpp": return ["", "int main(void) {", "  printf(\"Result: %d\\n\", " + first + "(3));", "  return 0;", "}"];
    default: return ["", "console.log(\"Result:\", " + first + "(3));"];
  }
}
function program(lang, target) {
  const L = lang === "python" ? ["import sys", ""] : lang === "go" ? ["package main", "", "import \"fmt\"", ""] : lang === "c" || lang === "cpp" ? ["#include <stdio.h>", ""] : [], names = [];
  let k = 0;
  while (L.length < target) {
    const name = NAMES[k % NAMES.length] + (k >= NAMES.length ? "_" + k : ""), callee = k > 0 ? names[int(0, names.length - 1)] : "abs";
    names.push(name); k++;
    fn(lang, name, callee, int(3, rnd() < .1 ? 220 : 40)).forEach((l) => L.push(l));
    L.push("");
  }
  mainOf(lang, names[names.length - 1]).forEach((l) => L.push(l));
  return { L: L, names: names };
}
const lineIn = (L) => { for (let t = 0; t < 50; t++) { const n = int(1, L.length); if (L[n - 1].trim()) return n; } return 1; };
function errorFor(lang, files, kind) {
  const f = files[0], n = lineIn(f.L), g = files[files.length - 1], m = lineIn(g.L), p = pick(["", "./", "/data/data/com.termux/files/home/proj/"]);
  if (kind === "none") return "";
  if (kind === "named") return pick(["NameError: name 'helperValue' is not defined", "error: use of undeclared identifier 'countTotal'", "undefined: scaleBy", "ReferenceError: nextToken is not defined", "undefined method `format_row' for nil:NilClass"]);
  if (kind === "output") return "Result: 7";
  switch (lang) {
    case "python": return "Traceback (most recent call last):\n  File \"" + p + f.path + "\", line " + n + ", in <module>\n  File \"" + g.path + "\", line " + m + ", in helper\n    y = x + 1\nTypeError: unsupported operand";
    case "c": case "cpp": return p + f.path + ":" + n + ":" + int(1, 30) + ": error: expected ';' before '}' token\n" + g.path + ":" + m + ": note: in expansion";
    case "rust": return "error[E0308]: mismatched types\n  --> " + f.path + ":" + n + ":" + int(1, 9) + "\n   |";
    case "go": return "# example\n./" + f.path + ":" + n + ":" + int(1, 9) + ": undefined: x";
    case "javascript": return p + f.path + ":" + n + "\n        y = x();\n            ^\nTypeError: x is not a function\n    at helper (" + p + g.path + ":" + m + ":5)";
    case "typescript": return pick([f.path + "(" + n + "," + int(1, 9) + "): error TS2304: Cannot find name 'q'.", f.path + ":" + n + ":3 - error TS2304"]);
    case "bash": return p + f.path + ": line " + n + ": foo: command not found";
    case "lua": return "lua: " + f.path + ":" + n + ": attempt to call a nil value (global 'x')";
    case "ruby": return f.path + ":" + n + ":in `helper': undefined method `x' (NoMethodError)";
  }
}
const cases = [];
for (const lang of LANGS) for (const size of [40, 120, 290, 320, 700, 1600, 3200]) for (const kind of ["loc", "loc", "named", "output", "none"]) for (const two of [false, true]) {
  const ext = EXT[lang], a = program(lang, size), files = [{ path: (two ? "src/" : "") + "main." + ext, L: a.L }];
  if (two) files.push({ path: "lib/util." + ext, L: program(lang, int(30, size)).L });
  const c = { lang: lang, error: { text: errorFor(lang, files, kind), exit: kind === "output" ? 0 : 1 }, expect: kind === "output" ? "Result: 9\nTotal so far 12\ndone" : "" };
  cases.push({ c: c, files: files });
}
/* the error mentions a file only by its base name, or one that is not in the program */
cases.push({ c: { lang: "python", error: { text: "  File \"/tmp/other/util.py\", line 4\nSyntaxError" } }, files: [{ path: "pkg/util.py", L: program("python", 30).L }] });
cases.push({ c: { lang: "c", error: { text: "nowhere.c:3:1: error" } }, files: [{ path: "a.c", L: program("c", 30).L }] });

/* ---------------------------------------------------------------- the old answers */
const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex").slice(0, 16);
const golden = cases.map(({ c, files }) => {
  const hits = W.locations(String(c.error.text || ""), files).map((h) => [h.file, h.line]);
  const sl = W.makeSlice(c, files);
  const all = W.regionsFor(c, files, sl, () => true).map((r) => [r.file, r.a, r.b, r.name]);
  const lock = files.length > 1 ? W.regionsFor(c, files, sl, (p) => p !== files[0].path).map((r) => [r.file, r.a, r.b, r.name]) : null;
  const shown = sl.segs.map((s) => sha(W.numbered(W.fileOf(files, s.file), s)));
  return { locations: hits, whole: sl.whole, total: sl.total, hits: sl.hits.map((h) => [h.file, h.line]), segs: sl.segs.map((s) => [s.file, s.a, s.b]), regions: all, regionsLocked: lock, numbered: shown };
});
fs.writeFileSync(outDir + "/cases.json.gz", require("zlib").gzipSync(JSON.stringify({ cases: cases.map(({ c, files }) => ({ lang: c.lang, error: c.error.text, exit: c.error.exit == null ? 1 : c.error.exit, expect: c.expect || "", files: files.map((f) => ({ path: f.path, lines: f.L })) })) }), { level: 9 }));
fs.writeFileSync(outDir + "/golden-slice.json", JSON.stringify({ answers: golden }));
console.log("code-slice golden: " + cases.length + " cases, " + golden.filter((g) => !g.whole).length + " sliced");
