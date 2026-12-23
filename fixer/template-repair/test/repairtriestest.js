/* A repair hands its candidates over together. The real Sandbox and real programs, over the open line's runner (native/wire) and
   without it: the same fix, one job for a handful of candidates.   node tools/check/test_stations.js fixer/template-repair */
"use strict";
const path = require("path"), fs = require("fs"), os = require("os"), cp = require("child_process"), vm = require("vm"), crypto = require("crypto");
const K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js")), WIRE = path.join(__dirname, "../../../native/target/release/meridian-wire");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
function page(wire) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "tries-")), cmds = [], store = {};
  const w = { crypto: crypto.webcrypto, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, console, Date, Promise, Uint8Array, btoa: (s) => Buffer.from(s, "binary").toString("base64"), atob: (s) => Buffer.from(s, "base64").toString("binary"),
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } };
  w.window = w; w.globalThis = w; w.MeridianClock = { every: (s, fn) => { const t = setInterval(fn, 20); return { stop() { clearInterval(t); } }; } };
  w.MeridianFixAudit = { record: async () => ({ ok: true }), archiveWith() { } };
  vm.runInNewContext(K.page + "\n" + ["meridian-jobs.js", "meridian-sandbox-run.js", "meridian-sandbox.js", "meridian-struct.js", "meridian-repair.js"].map((f) => fs.readFileSync(K.web(f), "utf8")).join("\n"), w);
  w.MeridianPage.provide("parallel.core", () => () => true);
  w.MeridianPage.provide("parallel.jobOpen", () => (cmd) => { const j = { done: false, out: "", code: 0 }; cmds.push(cmd);
    const p = cp.spawn("sh", ["-c", cmd], { env: Object.assign({}, process.env, { HOME: home, MERIDIAN_WIRE: wire ? WIRE : "" }) });
    p.stdout.on("data", (b) => { j.out += b; }); p.stderr.on("data", (b) => { j.out += b; }); p.on("close", (c) => { j.done = true; j.code = c; }); return j; });
  w.MeridianPage.provide("parallel.jobPoll", () => (j) => JSON.stringify(j)); w.MeridianPage.provide("parallel.jobCancel", () => () => { });
  return { R: w.MeridianRepair, cmds, end: () => fs.rmSync(home, { recursive: true, force: true }) };
}
const GOOD = "def mean(xs):\n    s = 0\n    for i in range(len(xs)):\n        s += xs[i]\n    return s / len(xs)\n\ndef spread(xs):\n    m = mean(xs)\n    return sum((x - m) ** 2 for x in xs) / (len(xs) - 1)\n\nprint(mean([2, 4, 9]))\nprint(spread([2, 4, 9]))\n";
const BAD = GOOD.replace("(len(xs) - 1)", "(len(xs) + 1)"), WANT = "5.0\n13.0\n";
(async () => {
  const wired = fs.existsSync(WIRE); if (!wired) console.log("skip the open line's runner is not built here (cargo build --release -p wire in native/)");
  const seen = {};
  for (const on of wired ? [false, true] : [false]) {
    const P = page(on), t0 = Date.now(), tried = [];
    const r = await P.R.repair({ lang: "python", files: [{ path: "main.py", broken: BAD }], run: { cmd: "python3 main.py", timeoutS: 20 }, expect: WANT }, { onTry: (t) => tried.push(t) });
    const how = on ? " (over the line)" : " (by run.sh)";
    ok(r.ok && /len\(xs\) - 1/.test(r.files[0].text), "the wrong sign is found and put right" + how, r);
    ok(tried.length > 1 && tried.filter((t) => t.pass).length >= 1 && tried.every((t) => t.n <= r.tries), "every candidate that ran is told" + how, [tried.length, r.tries]);
    seen[on] = { ms: Date.now() - t0, jobs: P.cmds.length, tries: r.tries };
    P.end();
  }
  if (wired) ok(seen[true].jobs < seen[false].jobs / 3, "a handful of candidates is one job in Termux", seen);
  /* a misspelt name in every language the tools offer, repaired with that language's own compiler or interpreter; one that is
     not on this machine is named, so nobody reads its line as proof */
  const LANG = { python: ["main.py", "total = 6\nprint(totl)\n", "python3 main.py"], javascript: ["main.js", "const total = 6;\nconsole.log(totl);\n", "node main.js"], typescript: ["main.ts", "const total: number = 6;\nconsole.log(totl);\n", "node main.ts"],
    bash: ["main.sh", "set -u\ntotal=6\necho $totl\n", "bash main.sh"], ruby: ["main.rb", "total = 6\nputs totl\n", "ruby main.rb"], lua: ["main.lua", "local total = 6\nprint(totl + 0)\n", "lua main.lua"], go: ["main.go", "package main\n\nimport \"fmt\"\n\nfunc main() {\n\ttotal := 6\n\tfmt.Println(totl)\n}\n", "go run main.go"],
    c: ["main.c", "#include <stdio.h>\nint main(void) {\n  int total = 6;\n  printf(\"%d\\n\", totl);\n  return 0;\n}\n", "./app", "cc -o app main.c"], cpp: ["main.cpp", "#include <iostream>\nint main() {\n  int total = 6;\n  std::cout << totl << std::endl;\n}\n", "./app", "c++ -o app main.cpp"],
    rust: ["main.rs", "fn main() {\n    let total = 6;\n    println!(\"{}\", totl);\n}\n", "./app", "rustc -o app main.rs"], java: ["Main.java", "public class Main {\n  public static void main(String[] a) {\n    int total = 6;\n    System.out.println(totl);\n  }\n}\n", "java Main", "javac Main.java"] };
  const JAVA = [["a class used without its import", "public class Main {\n  public static void main(String[] a) {\n    List<Integer> xs = new ArrayList<>();\n    xs.add(6);\n    System.out.println(xs.get(0));\n  }\n}\n", /^import java\.util\.List;\nimport java\.util\.ArrayList;/], ["a missing semicolon", "public class Main {\n  public static void main(String[] a) {\n    int n = 6\n    System.out.println(n);\n  }\n}\n", /int n = 6;/],
    ["one step too far", "public class Main {\n  static int sum(int[] xs) {\n    int s = 0;\n    for (int i = 0; i <= xs.length; i++) s += xs[i];\n    return s;\n  }\n  public static void main(String[] a) {\n    System.out.println(sum(new int[]{1, 2, 3}));\n  }\n}\n", /i < xs\.length/]];
  const away = []; { const P = page(wired);
    for (const l in LANG) { const [f, t, cmd, build] = LANG[l], tool = (build || cmd).split(" ")[0]; if (cp.spawnSync("sh", ["-c", "command -v " + tool]).status) { away.push(l); continue; }
      const r = await P.R.repair({ lang: l, files: [{ path: f, broken: t }], run: { cmd, build: build || "", timeoutS: 60, memMB: 2048 }, expect: "6\n" }, {}); ok(r.ok && /total\b(?! ?[:=]|: number)[\s\S]*$/.test(r.files[0].text) && !/totl/.test(r.files[0].text), l + ": a misspelt name is repaired and proved", r); }
    /* the twin of the call that was meant, and the end of a list. None of these is a program of tools/bench/tools/compare.js */
    const TWIN = [["python", "a text given to json.load", "import json\nRAW = '{\"port\": 8080}'\ncfg = json.load(RAW)\nprint(cfg['port'])\n", "8080\n"], ["python", "sort() kept as a value", "def top(scores, n):\n    best = scores.sort(reverse=True)\n    return best[:n]\n\nprint(top([3, 9, 4, 7], 2))\n", "[9, 7]\n"],
      ["python", "reverse() returned", "def back(xs):\n    return xs.reverse()\n\nprint(back([1, 2, 3]))\n", "[3, 2, 1]\n"], ["python", "a range that forgets its end", "def total(n):\n    s = 0\n    for i in range(n):\n        s += i\n    return s\n\nprint(total(10))\n", "55\n"],
      ["python", "a key that may not be there", "ages = {'ana': 31}\nfor who in ['ana', 'ivo']:\n    print(who, ages[who])\n", "ana 31\nivo None\n"], ["javascript", "the last of a list", "function newest(list) {\n  return list[list.length].name;\n}\nconsole.log(newest([{ name: \"a\" }, { name: \"b\" }]));\n", "b\n"],
      ["javascript", "numbers sorted as words", "const sizes = [10, 9, 100, 1];\nconsole.log(sizes.sort().join(\" \"));\n", "1 9 10 100\n"], ["cpp", "the last of a vector", "#include <iostream>\n#include <vector>\nint main() {\n  std::vector<int> v = {4, 5, 6};\n  std::cout << v.at(0) + v[v.size()] << std::endl;\n}\n", "10\n"]];
    for (const [l, n, t, want] of TWIN) { if (away.includes(l)) continue; const [f, , cmd, build] = LANG[l], r = await P.R.repair({ lang: l, files: [{ path: f, broken: t }], run: { cmd, build: build || "", timeoutS: 60, memMB: 2048 }, expect: want }, {}); ok(r.ok, l + ": " + n, r); }
    if (!away.includes("java")) for (const [n, t, want] of JAVA) { const r = await P.R.repair({ lang: "java", files: [{ path: "Main.java", broken: t }], run: { cmd: "java Main", build: "javac Main.java", timeoutS: 60, memMB: 2048 }, expect: "6\n" }, {}); ok(r.ok && want.test(r.files[0].text), "java: " + n, r); }
    P.end(); }
  if (away.length) console.log("     not on this machine, so not proved here: " + away.join(", "));
  console.log("     " + JSON.stringify(seen));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + e.stack); process.exit(1); });
