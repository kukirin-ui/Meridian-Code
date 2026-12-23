/* The tools a model may call (kernel/model-tools), run on this machine for real and measured, next to known online tools given the
   same programs. Parallel's own page with its real engines; every program really runs, in a shell; no model takes part.
     node tools/bench/tools/compare.js            in Termux or on a computer; about 5 minutes, most of it waiting for the online tools
     node tools/bench/tools/compare.js offline    without the online tools
   The end is a short table to share. What it measures is this machine; the first line says which one. */
"use strict";
const path = require("path"), fs = require("fs"), os = require("os"), vm = require("vm"), cp = require("child_process"), K = require(path.join(__dirname, "..", "..", "check", "testkit.js"));
const www = JSON.parse(fs.readFileSync(path.join(K.root, "front/parallel/web/assets.json"), "utf8")).www, html = fs.readFileSync(path.join(K.root, www["engine.html"]), "utf8");
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "engine-page-")); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
const store = new Map(), rows = {}, jobs = [], asked = [], said = []; let seq = 0, may = "1", yes = true, script = () => "";
const el = () => ({ style: {}, dataset: {}, classList: { add() { }, remove() { }, toggle() { } }, setAttribute() { }, appendChild() { }, addEventListener() { }, querySelector: () => null, querySelectorAll: () => [] });
const w = { console: Object.assign({}, console, { warn() { } }), URL, TextEncoder, TextDecoder, AbortController, crypto: globalThis.crypto, btoa, atob, performance, queueMicrotask, clearTimeout, setTimeout: (f, ms) => setTimeout(f, ms > 2000 ? ms : (ms || 0) / 12),   /* the page's beat, faster; a time limit stays what it is: a phone needs it */
  localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }, navigator: { userAgent: "test", language: "en" }, location: { href: "https://appassets.androidplatform.net/www/engine.html", search: "", hash: "" },
  document: { readyState: "complete", hidden: false, documentElement: el(), body: el(), head: el(), addEventListener() { }, removeEventListener() { }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el },
  addEventListener() { }, removeEventListener() { }, dispatchEvent() { }, fetch: () => Promise.reject(new Error("no network here")) };
w.window = w.self = w; w.globalThis = w;
const note = (ns) => setTimeout(() => w.__meridianData && w.__meridianData(ns), 0);
const put = (ns, k, d, from) => { (rows[ns] = rows[ns] || {})[k] = JSON.stringify({ seq: ++seq, at: Date.now(), from, data: d }); note(ns); };
w.MeridianData = { available: () => "1", get: (n, k) => (rows[n] || {})[k] || "", put: () => "ok", del: () => "ok", list: (n) => JSON.stringify(rows[n] || {}), watch: () => "ok", unwatch: () => "ok", since: () => "",
  pub: (p, j) => { put("port." + p, "v", JSON.parse(j), "parallel"); return JSON.stringify({ ok: true, seq }); }, send: (p, j) => { put("port." + p, "k" + (++seq), JSON.parse(j), "parallel"); return JSON.stringify({ ok: true, seq }); }, log: () => "{\"ok\":true}",
  take: (p, k) => { if (k) delete (rows["port." + p] || {})[k]; else delete rows["port." + p]; return "{\"ok\":true}"; }, lib: () => "{\"ok\":false,\"why\":\"test\"}", mind: () => "{\"ok\":false,\"why\":\"test\"}", call: () => "", mirrorIndex: () => "", mirrorSection: () => "", lang: () => "" };
w.MeridianWork = { available: () => "1", app: () => "parallel", lease: () => "ok", cancel: () => "ok", start: (kind, id, json) => {
  const r = JSON.parse(json), done = (d) => put("port.tlm.work.parallel", id, d, "core"); jobs.push(kind);
  if (kind === "termux") { put("port.tlm.work.parallel", id, { state: "running" }, "core"); const c = cp.spawn("sh", ["-c", r.script], { env: Object.assign({}, process.env, { HOME }) }); let o = "", e = ""; c.stdout.on("data", (x) => { o += x; }); c.stderr.on("data", (x) => { e += x; }); c.on("close", (code) => done({ state: "done", text: o, err: e, code, ms: 1 })); }   /* as Core's TermuxDone: the output, the error and the code apart */
  else if (r.job) { const t = JSON.parse(r.body || "{}").messages.map((m) => m.content).join("\n"); said.push(r.job); setTimeout(() => done({ state: "done", code: 200, text: JSON.stringify({ choices: [{ message: { content: script(r.job, t) } }] }), route: { port: 8080, job: r.job } }), 0); }
  else setTimeout(() => done({ state: "error", err: "no " + kind + " here", code: 0 }), 0);
  return "ok"; } };
w.MeridianEngineHost = { can: () => may, drop() { }, ask: (id, kind, title, text) => { asked.push([kind, title, text]); setTimeout(() => w.__meridianOwner(id, yes, "yes"), 0); } };
const order = [...html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)].map((m) => m[1] || { inline: m[2] });
vm.createContext(w);
const ask = async (engine, name, input, seconds) => { const id = "a" + (++seq); put("port.cmd.ask.parallel", "k" + id, { kind: "ask", id, body: JSON.stringify({ engine, ask: name, input, from: "chat", run: "r", seconds: seconds || 60 }) }, "core");
  for (const t = Date.now(); Date.now() - t < 60000;) { const o = rows["port.cmd.ask.core"] || {}; for (const k in o) { const d = JSON.parse(o[k]).data; if (d.id === id) { delete o[k]; return JSON.parse(d.body); } } await new Promise((r) => setTimeout(r, 10)); } return null; };
(async () => {
  for (const f of order) vm.runInContext(f.inline !== undefined ? f.inline : fs.readFileSync(path.join(K.root, www[f]), "utf8"), w, { filename: f.inline !== undefined ? "inline" : f });
  const E = w.MeridianEngines, out = [];
  const S = w.MeridianTools.session({ room: 6000, again: true, ask: (e, a, inp, sec) => E.ask(e, a, inp, { from: "chat", seconds: sec }) });
  const go = async (name, args) => { const t = Date.now(), r = await S.run({ function: { name, arguments: JSON.stringify(args) } }); return Object.assign({ ms: Date.now() - t }, r); };
  const tally = {}; const T = (k, good, ms, note) => { const x = tally[k] = tally[k] || { n: 0, ok: 0, right: [], bad: [] }; x.n++; if (good) { x.ok++; x.right.push(ms); } else x.bad.push(note); };
  /* sums and products of two 50-digit numbers, against this machine's own whole numbers */
  let seed = 99; const dg = () => { let t = String(1 + (seed = seed * 48271 % 2147483647) % 9); while (t.length < 50) t += (seed = seed * 48271 % 2147483647) % 10; return t; };
  for (let k = 0; k < 200; k++) { const p = dg(), q = dg(), r = await go("calculate", { expression: p + (k % 2 ? " * " : " + ") + q }); T("exact sums of 50-digit numbers", r.said === String(k % 2 ? BigInt(p) * BigInt(q) : BigInt(p) + BigInt(q)), r.ms, r.said); }
  /* the family's own Rust programs, as Core carries them on the phone: the project reader, and the runner that runs programs without
     run.sh's twenty-odd extra processes. Without the second one this measured only the way for a phone where Core's line is not open */
  const rust = { MERIDIAN_SCAN: "meridian-scan", MERIDIAN_WIRE: "meridian-wire" }, REL = path.join(K.root, "native/target/release");
  if (Object.keys(rust).some((k) => !process.env[k] && !fs.existsSync(path.join(REL, rust[k])))) { console.log("building the reader and the runner once .."); cp.spawnSync("cargo", ["build", "--release", "--locked", "-q", "-p", "scan", "-p", "wire"], { cwd: path.join(K.root, "native"), stdio: ["ignore", "ignore", "inherit"] }); }
  for (const k in rust) { process.env[k] = process.env[k] || path.join(REL, rust[k]); if (!fs.existsSync(process.env[k])) console.log("not here: " + rust[k] + (k === "MERIDIAN_WIRE" ? "; programs run the slow way (run.sh)" : "")); }
  /* run_code: real programs in the languages of this machine */
  const P = [["python", "print(sum(range(101)))", "5050"], ["python", "import sys\nprint(sys.stdin.read().upper())", "ABC", "abc"], ["javascript", "console.log([3,1,2].sort().join())", "1,2,3"], ["bash", "for i in 1 2 3; do echo -n $i; done", "123"],
    ["c", "#include <stdio.h>\nint main(){printf(\"%d\\n\",6*7);}", "42"], ["cpp", "#include <iostream>\nint main(){std::cout<<(1<<10)<<\"\\n\";}", "1024"], ["rust", "fn main(){println!(\"{}\",(1..=10).product::<u64>());}", "3628800"]];
  const each = {}, bare = [];
  for (let n = 0; n < 3; n++) for (const p of P) { const r = await go("run_code", Object.assign({ language: p[0], code: p[1] }, p[3] ? { input: p[3] } : {})); T("programs run", r.ok && r.text.includes(p[2]), r.ms, p[0] + ": " + r.text.slice(0, 160)); (each[p[0]] = each[p[0]] || []).push(r.ms); }
  /* what the language itself takes for the same program, with nothing of Meridian around it: the rest is ours */
  { const D = fs.mkdtempSync(path.join(os.tmpdir(), "bare-")), mid = (a) => a.sort((x, y) => x - y)[a.length >> 1], RUN = { python: "python3 main.py", javascript: "node main.js", bash: "bash main.sh", c: "cc -std=c11 -O1 -Wall -o m main.c -lm && ./m", cpp: "c++ -std=c++17 -O1 -Wall -o m main.cpp && ./m", rust: "rustc -O -o m main.rs && ./m" }, F = { python: "main.py", javascript: "main.js", bash: "main.sh", c: "main.c", cpp: "main.cpp", rust: "main.rs" };
    for (const l in RUN) { const p = P.find((x) => x[0] === l), a = []; fs.writeFileSync(path.join(D, F[l]), p[1]); for (let k = 0; k < 3; k++) { const t = process.hrtime.bigint(); cp.spawnSync("sh", ["-c", RUN[l]], { cwd: D }); a.push(Number(process.hrtime.bigint() - t) / 1e6); } bare.push(l + " " + mid(each[l]) + " (" + Math.round(mid(a)) + " bare)"); }
    fs.rmSync(D, { recursive: true, force: true }); }
  let r = await go("run_code", { language: "python", code: "while True: pass" }); T("endless and crashing programs caught", !r.ok && /did not end/.test(r.text), r.ms, r.text);
  r = await go("run_code", { language: "python", code: "print(1/0)" }); T("endless and crashing programs caught", !r.ok && /ZeroDivisionError/.test(r.text), r.ms, r.text);
  /* fix_code: my own small broken programs; the exact output judges */
  const B = [["python", "def mean(xs):\n    return sum(xs) / len(xs) + 1\nprint(mean([2, 4, 6]))\n", "4.0\n"], ["python", "def last(xs):\n    return xs[len(xs)]\nprint(last([1, 2, 3]))\n", "3\n"], ["python", "def up_to(n):\n    return [i for i in range(1, n)]\nprint(up_to(4))\n", "[1, 2, 3, 4]\n"],
    ["python", "def is_even(n):\n    return n % 2 == 1\nprint(is_even(4), is_even(3))\n", "True False\n"], ["python", "def big(a, b):\n    if a < b:\n        return a\n    return b\nprint(big(3, 9))\n", "9\n"], ["python", "d = {'a': 1}\nprint(d['b'] if 'b' in d else d['c'])\n", "None\n"],
    ["python", "import json\ndef load(s):\n    return json.load(s)\nprint(load('[1, 2]'))\n", "[1, 2]\n"], ["python", "def fact(n):\n    if n == 0:\n        return 0\n    return n * fact(n - 1)\nprint(fact(5))\n", "120\n"], ["javascript", "function sum(a) {\n  let s = 0;\n  for (let i = 0; i <= a.length; i++) s += a[i];\n  return s;\n}\nconsole.log(sum([1, 2, 3]));\n", "6\n"],
    ["javascript", "const o = null;\nfunction name(u) {\n  return u.name;\n}\nconsole.log(name(o));\n", "undefined\n"], ["c", "#include <stdio.h>\nint main(void) {\n  int s = 0;\n  for (int i = 1; i < 10; i++) s += i;\n  printf(\"%d\\n\", s);\n  return 0;\n}\n", "55\n"], ["python", "words = 'b a c'.split()\nprint(words.sort())\n", "['a', 'b', 'c']\n"]];
  for (const b of B) { const r = await go("fix_code", { language: b[0], code: b[1], expected: b[2] }); T("broken programs fixed, no model", r.ok, r.ms, b[1].slice(0, 60).replace(/\n/g, "|") + " -> " + r.text.slice(0, 120)); }
  /* and twelve written after the Fixer's patterns, run once and left as they fell; no pattern is added for one of these */
  const N = [["python", "def celsius(f):\n    return f - 32 * 5 / 9\nprint(celsius(212))\n", "100.0\n"], ["python", "def count(text, ch):\n    n = 0\n    for c in text:\n        if c == ch:\n            n = 1\n    return n\nprint(count('banana', 'a'))\n", "3\n"],
    ["python", "def join(names):\n    return ', '.join(name for n in names)\nprint(join(['ana', 'ivo']))\n", "ana, ivo\n"], ["python", "def longest(words):\n    best = ''\n    for w in words:\n        if len(w) < len(best):\n            best = w\n    return best\nprint(longest(['a', 'abc', 'ab']))\n", "abc\n"],
    ["python", "total = 0\nfor x in ['4', '5']:\n    total += x\nprint(total)\n", "9\n"], ["javascript", "function max(a) {\n  let m = 0;\n  for (const x of a) if (x > m) m = x;\n  return m;\n}\nconsole.log(max([-5, -2, -9]));\n", "-2\n"],
    ["javascript", "const full = (p) => p.first + p.last;\nconsole.log(full({ first: 'Ana', last: 'Kos' }));\n", "Ana Kos\n"], ["javascript", "function find(list, id) {\n  list.forEach((x) => { if (x.id === id) return x.name; });\n}\nconsole.log(find([{ id: 1, name: 'a' }, { id: 2, name: 'b' }], 2));\n", "b\n"],
    ["c", "#include <stdio.h>\nint main(void) {\n  int a = 7, b = 2;\n  printf(\"%.1f\\n\", a / b);\n  return 0;\n}\n", "3.5\n"], ["cpp", "#include <iostream>\n#include <string>\nint main() {\n  std::string s = \"abc\", r;\n  for (int i = s.size(); i >= 0; i--) r += s[i];\n  std::cout << r.size() << r << std::endl;\n}\n", "3cba\n"],
    ["rust", "fn main() {\n    let v = vec![1, 2, 3];\n    let s: i32 = v.iter().sum();\n    let w = v;\n    println!(\"{} {}\", s, v.len() + w.len());\n}\n", "6 6\n"], ["bash", "n=3\nwhile [ $n -gt 1 ]; do echo $n; n=$((n - 1)); done\n", "3\n2\n1\n"]];
  for (const q of N) { const r = await go("fix_code", { language: q[0], code: q[1], expected: q[2] }); T("new broken programs fixed, no model", r.ok, r.ms, q[0] + ": " + q[1].slice(0, 60).replace(/\n/g, "|")); }
  /* look_in_project: the real reader on this repository */
  cp.execSync("git clone -q --depth 1 file://" + K.root + " " + HOME + "/repo"); store.set("m-coder", JSON.stringify({ root: "~/repo" }));
  const Q = [[{ look: "find", what: "governor pause" }, /Governor/], [{ look: "uses", what: "lens" }, /meridian-deck\.js/], [{ look: "uses", what: "calculate" }, /meridian-tools\.js/], [{ look: "search", what: "MERIDIAN_SCAN" }, /meridian-look\.js/], [{ look: "impact", what: "kernel/model-tools/web/meridian-tools.js" }, /./], [{ look: "map" }, /./], [{ look: "uses", what: "ochiai" }, /struct/i]];
  for (const q of Q) { const r = await go("look_in_project", q[0]); T("questions about a project", r.ok && q[1].test(r.text), r.ms, JSON.stringify(q[0]) + " -> " + r.text.slice(0, 200)); }
  /* the same programs on known online tools that need no account; only these small programs are sent */
  const post = async (u, b) => { const t = Date.now(); try { const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "meridian-bench/1" }, body: JSON.stringify(b), signal: AbortSignal.timeout(45000) }); return { ms: Date.now() - t, text: await r.text(), ok: r.ok }; } catch (e) { return { ms: Date.now() - t, text: "", ok: false }; } };
  const WB = { python: "cpython-3.15.2", javascript: "nodejs-20.17.0", bash: "bash", c: "gcc-13.2.0-c", cpp: "gcc-13.2.0", rust: "rust-1.100.0" }, GB = { python: "python39", c: "cg142", cpp: "g142", rust: "r1990" };
  const ONLINE = { Wandbox: (p) => post("https://wandbox.org/api/compile.json", { compiler: WB[p[0]], code: p[1], stdin: p[3] || "" }),
    Godbolt: (p) => GB[p[0]] ? post("https://godbolt.org/api/compiler/" + GB[p[0]] + "/compile", { source: p[1], lang: p[0] === "cpp" ? "c++" : p[0], options: { userArguments: "", executeParameters: { args: "", stdin: p[3] || "" }, compilerOptions: { executorRequest: true }, filters: { execute: true } } }) : Promise.resolve({ ms: 0, text: "", ok: false, none: true }) };
  if (process.argv[2] !== "offline") for (const n in ONLINE) for (const p of P) { process.stderr.write("."); const r = await ONLINE[n](p); T(n + " (online)", r.ok && r.text.includes(p[2]), r.ms, p[0] + (r.none ? ": not offered" : ": no answer")); await new Promise((x) => setTimeout(x, 1000)); }
  const prop = (k) => { try { return cp.execSync("getprop " + k, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch (e) { return ""; } };
  console.log("\nMERIDIAN TOOLS " + /versionName=(.*)/.exec(fs.readFileSync(path.join(K.root, "front/core/conf/version.properties"), "utf8"))[1] + " " + cp.execSync("git -C " + K.root + " rev-parse --short HEAD", { encoding: "utf8" }).trim() + " on " + (prop("ro.product.model") || os.type() + " " + os.arch()) + " " + prop("ro.soc.model") + " " + new Date().toISOString().slice(0, 16));
  for (const k in tally) { const x = tally[k], good = x.right.sort((a, b) => a - b); console.log(x.ok + "/" + x.n + "  " + k + (good.length ? "  median " + good[good.length >> 1] + " ms" : "")); if (k === "programs run") console.log("      each, ms: " + bare.join(", ")); x.bad.slice(0, 12).forEach((b) => console.log("      missed: " + String(b).slice(0, 90))); }
  fs.rmSync(HOME, { recursive: true, force: true }); process.exit(0);
})().catch((e) => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
