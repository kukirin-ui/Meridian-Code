/* The Forge's own judgement: its checkers' count of errors (each command run by a real shell with stand-in tools), its
   security review, whose voices agree, which language it takes, and what a Save that breaks in the middle leaves behind.
   node fixer/code/test/forgepartstest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c || x === undefined ? "" : "  | " + JSON.stringify(x).slice(0, 500))); if (!c) fails++; };
global.window = globalThis;
let script, arms = [], eng = null, code = null;
globalThis.MeridianPage = { provide() { }, need: () => null };
globalThis.MeridianEngines = { script: (c) => script(c), code: (q) => code(q), ask: () => Promise.resolve({ output: null }), has: () => true };
const proofs = [], verified = [];
globalThis.MeridianMind = { mirror: () => ({ arms }), proof: (k, p) => { proofs.push(p); return { ok: true, decision: "permitted", id: "p1" }; }, verify: (id, pass, why) => verified.push([id, pass, why]) };
globalThis.MeridianCodegen = { engine: () => eng };
require(K.web("meridian-code-engine.js")); require(K.web("meridian-forge.js"));
const F = globalThis.MeridianForge, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "forge-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
function lint(lang, files, tools) {   /* -> the number after COMPILE_ERRORS */
  const d = path.join(tmp, "w" + n++), bin = path.join(tmp, "b" + n); fs.mkdirSync(d); fs.mkdirSync(bin);
  Object.keys(files).forEach((f) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), files[f]); });
  Object.keys(tools).forEach((t) => fs.writeFileSync(path.join(bin, t), "#!/bin/sh\n" + tools[t] + "\n", { mode: 0o755 }));
  const r = cp.spawnSync("sh", ["-c", F._lint[lang]], { cwd: d, encoding: "utf8", env: { PATH: bin + ":/usr/bin:/bin", HOME: d } }), m = /COMPILE_ERRORS (\d+)/.exec(r.stdout);
  return m ? +m[1] : r.stdout + r.stderr;
}
(async () => {
  const bad2 = "echo 'a.x:1:1: error: one' >&2; echo 'a.x:2:1: error: two' >&2; exit 2", quiet = "exit 1", good = "exit 0";
  ok(lint("go", { "a.go": "" }, { gofmt: good, go: quiet }) === 1, "go vet that fails is not \"compiles cleanly\" (it always said 0)");
  ok(lint("c", { "a.c": "" }, { cc: bad2 }) === 2 && lint("typescript", { "a.ts": "" }, { tsc: bad2 }) === 2, "the number is the errors, not the exit code");
  ok(lint("c", { "a.c": "" }, { cc: "echo 'a.c:1:1: warning: x [-Wall]' >&2" }) === 0, "a warning is no error");
  ok(lint("rust", { "a.rs": "" }, { cargo: "[ \"$2\" = --version ] && exit 1; [ \"$1\" = check ] && { echo 'error: no'; exit 101; }; exit 0" }) === 1, "Rust without clippy is checked by cargo check");
  ok(lint("javascript", { "a b.js": "let", "sub/c.js": "x" }, { node: "case \"$2\" in *' '*) exit 1 ;; esac" }) === 1, "a file name with a space is one file");
  ok(["java", "kotlin", "perl", "php", "web"].every((l) => F._lint[l]), "the five languages the Forge did not know have their checker");
  ok(lint("php", { "a.php": "<?php", "b.php": "<?" }, { php: "case \"$2\" in *b.php) exit 255 ;; esac" }) === 1 && lint("java", { "A.java": "" }, { javac: bad2 }) === 2, "PHP and Java are counted the same way");
  { const st = { evidence: [] }, ctx = { stage: () => st, emit() { } };
    code = () => Promise.resolve({ out: "", err: "", exit: null, timedOut: true }); await F._clean(ctx, "c", []);
    ok(st.status === "warn" && !st.evidence.includes("compiles cleanly"), "a checker that ran out of time proves nothing", st);
    let asked; code = (q) => { asked = q; return Promise.resolve({ out: "COMPILE_ERRORS 0", err: "", exit: 0 }); }; await F._clean(ctx, "web", []); ok(asked.lang === "javascript", "a page's scripts are checked by Node", asked.lang); }

  const sec = (lang, text) => F._security(lang, [{ path: "f", text }]).findings.map((x) => x.rule + ":" + x.line);
  ok(sec("javascript", "const { exec } = require('child_process');\n\nfunction run(a) {\n  exec('ls ' + a);\n}").join() === "shell-injection:4", "exec far from its require is seen");
  ok(sec("javascript", "const m = /a/.exec(s); const cpu = db.exec(q);").length === 0, "a regular expression's exec is not a shell");
  ok(sec("javascript", "var a=1;" + "x;".repeat(3000) + "eval(q)").join() === "code-injection:1", "a minified line of 6000 characters is read (it was skipped)");
  ok(sec("rust", "unsafe fn f() {}\nunsafe impl Send for X {}").length === 2 && sec("php", "echo $_GET['a'];\nsystem($x);").length === 2 && sec("perl", "system(\"rm $f\");").length === 1 && sec("java", "Runtime.getRuntime().exec(\"ls \" + a);").length === 1, "unsafe fn and impl, PHP, Perl and Java have rules");

  arms = [{ key: "a|program:c", mean: 0.9 }, { key: "a|program:cpp", mean: 0.1 }]; ok(F._armMean("a|program:c") === 0.9, "C is not judged by what C++ did", F._armMean("a|program:c"));
  ok(F._overlap("error", "an error in the parser of numbers") < 0.4 && F._overlap("the index starts at one", "index starts at one instead of zero") >= 0.4, "one shared word is no agreement");
  eng = { url: "u1", name: "m", helper: { url: "u1", name: "m" }, judge: { url: "u2", name: "j" } }; ok(F._seats().length === 2, "the same model in two seats is one voice", F._seats());
  ok(F._slug("šah čž Đuro igra") === "sah-duro-igra" && F._slug("!!") === "product", "a name with č, š and đ stays readable", F._slug("šah čž Đuro igra"));
  const kind = { langs: ["python"], label: "x", id: "x" };
  ok(F._chooseLang(kind, "java", {}).lang === "java" && F._chooseLang(kind, "cobol", { python: true }).unknown === true, "Java is taken; a language it does not know is said, not swapped for Python");
  { const rep = { stages: [{ id: "learn", status: "pending", evidence: [] }], kind: "x", lang: "python", architecture: { parts: [{ path: "a", what: "b" }] }, security: { high: 1 } }, kept = [];
    const was = MeridianEngines.ask; MeridianEngines.ask = (e, w, i) => { kept.push(i); return Promise.resolve({ output: null }); };
    await F._learn(rep, { features: [] }, true); ok(!kept.some((i) => i && i.note), "a program with a high security finding is no recipe", kept);
    rep.security.high = 0; await F._learn(rep, { features: [] }, true); ok(kept.some((i) => i && i.note), "without one it is"); MeridianEngines.ask = was; }

  /* ---- Save, into a real folder ---- */
  const home = path.join(tmp, "home"); fs.mkdirSync(home); fs.mkdirSync(path.join(home, "forge")); fs.writeFileSync(path.join(home, "forge", "mine.txt"), "keep");
  const real = (c) => { const r = cp.spawnSync("sh", ["-c", c], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, TMPDIR: path.join(tmp, "no-such-folder") } }); return Promise.resolve({ ok: true, out: r.stdout + r.stderr, code: r.status }); };
  const prod = (files) => ({ ok: true, product: { name: "calc", bytes: 1, files } }), left = () => fs.readdirSync(path.join(home, "forge")).filter((x) => x !== "mine.txt");
  script = real;
  for (const p of ["../out.txt", "/etc/x", "a/../../b", "$(id)", "a/./b"]) { const r = await F.save(prod([{ path: p, text: "x" }])); ok(!r.ok && /leave the product/.test(r.why) && left().length === 0, "not saved: " + p, r); }
  const text = "print(1)\n", sum = F._sha256(text) + "  src/a.py\n";
  let r = await F.save(prod([{ path: "src/a.py", text }, { path: "MANIFEST.sha256", text: sum }]));
  ok(r.ok && fs.readFileSync(path.join(home, "forge", left()[0], "src/a.py"), "utf8") === text && verified.pop()[1] === true, "a product is saved and checked by its hashes", r);
  r = await F.save(prod([{ path: "src/a.py", text }, { path: "MANIFEST.sha256", text: sum }]));
  ok(!r.ok && /already exists/.test(r.why) && left().length === 1 && fs.existsSync(path.join(home, "forge", left()[0], "src/a.py")), "a folder that exists is neither written over nor removed", r);
  ok(verified.length === 1 && verified.pop()[1] === false, "and its proof is closed as not done", verified);
  fs.rmSync(path.join(home, "forge", left()[0]), { recursive: true });
  let k = 0; script = (c) => (++k === 2 ? real(c.replace(/base64 -d/, "false")) : real(c));
  r = await F.save(prod([{ path: "src/a.py", text }, { path: "MANIFEST.sha256", text: sum }]));
  ok(!r.ok && /was removed/.test(r.why) && left().length === 0 && fs.existsSync(path.join(home, "forge", "mine.txt")) && verified.pop()[1] === false, "it broke in the middle: the half-written folder goes, nothing else does, the proof says so", r);
  k = 0; script = (c) => (++k > 1 ? Promise.reject(new Error("Termux is gone")) : real(c));
  r = await F.save(prod([{ path: "src/a.py", text }, { path: "MANIFEST.sha256", text: sum }]));
  ok(!r.ok && /unfinished folder is left/.test(r.why) && r.folder, "Termux went away: it says what is left and where", r);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
