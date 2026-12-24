/* What a station's page tests (<station>/test/*.js) share. They are the old repository's tests (clean-meridian/tests),
   carried over: they named files by their old place (apps/<app>/web/x.js); here a file is named by its name and found in
   the station that owns it now. Nothing here changes how a test judges.

     const K = require("../../../tools/check/testkit.js");
     K.web("meridian-debug.js")       the path of that page file, wherever its station keeps it (one file of that name)
     K.root                           the repository
     K.core("tune", {...})            an answer of Core's Rust (native/), the real one
     K.page                           the source of kernel/page/web/meridian-page.js, for a test's own vm context
   Requiring the kit also loads kernel/page's MeridianPage into this process's global scope: every app loads it first,
   and the page modules hand their capabilities to it as they load.
*/
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
let index = null;
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "build" || e.name === "found" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
}
function web(name) {
  if (!index) {
    index = {};
    for (const area of fs.readdirSync(ROOT, { withFileTypes: true })) {
      if (!area.isDirectory() || ["tools", "docs", "atlas", "gradle", "models", "build", "native"].includes(area.name) || area.name.startsWith(".")) continue;
      for (const st of fs.readdirSync(path.join(ROOT, area.name), { withFileTypes: true })) {
        const w = path.join(ROOT, area.name, st.name, "web");
        if (!st.isDirectory() || !fs.existsSync(w)) continue;
        const files = []; walk(w, files);
        for (const f of files) (index[path.basename(f)] = index[path.basename(f)] || []).push(f);
      }
    }
  }
  const hit = index[path.basename(name)] || [];
  if (hit.length !== 1) throw new Error("testkit: " + name + " is " + (hit.length ? "in " + hit.length + " places" : "in no station's web/"));
  return hit[0];
}
/* in a vm context whose window is another object than its global scope, MeridianPage is put on both (as a page has it).
   The old tests stand in for a part by setting its old global (window.MeridianDiag = {...}); a module now asks kernel/page
   for it (MeridianPage.need("diag")). So each capability whose CAPS line says "was the global X" is handed in here as X
   read at the moment it is asked for: the test's stand-in, or the real module once it has loaded and handed itself in.
   The wiring itself (who hands what in) is checked by tools/check/jsdeps.py and every page's start-up (tools/check/pageload.js). */
/* and the family's one secret filter, which every app's page carries (core/secrets): a part that keeps or sends text will not work without it */
const PAGE = fs.readFileSync(path.join(ROOT, "kernel", "page", "web", "meridian-page.js"), "utf8") + `
;(function () {
  var W = typeof window !== "undefined" ? window : globalThis, P = W.MeridianPage;
  if (typeof globalThis !== "undefined") { globalThis.MeridianPage = P; globalThis.MeridianEngines = W.MeridianEngines; }
  Object.keys(P.CAPS).forEach(function (cap) {
    var m = /was the global ([A-Za-z_$][\\w$]*)\\)/.exec(P.CAPS[cap][1]); if (!m || P.has(cap)) return;
    var x = m[1];
    P.provide(cap, function () { var w = typeof window !== "undefined" ? window : undefined; return w && w[x] !== undefined ? w[x] : globalThis[x]; });
  });
  /* The run engine for a test that brings a stand-in of its own (the real parts answer these asks themselves once loaded):
     run.script by MeridianSandbox.job(cmd, ms, cancelled) or termuxRun(script, half seconds), run.code by MeridianSandbox.verify
     or run, run.tools and run.keep by its installed, tools and keep */
  function mine(n) { var w = typeof window !== "undefined" ? window : undefined; return w && w[n] || globalThis[n]; }
  function box() { var b = mine("MeridianSandbox"); if (!b) throw new Error("this test has no MeridianSandbox"); return b; }
  /* a test that loads meridian-jobs.js too (it answers run.script itself) calls runStandIn() after it, to have its stand-in back */
  W.runStandIn = globalThis.runStandIn = function () { W.MeridianEngines.answer("run", "script", byTest); };
  function byTest(q, ctx) {
    var b = mine("MeridianSandbox"), f = mine("termuxRun"), sig = ctx.signal;
    if (b && typeof b.job === "function") return Promise.resolve(b.job(q.script, Math.round((ctx.left() - 3) * 1000), function () { return !!(sig && sig.aborted); })).then(function (r) { r = r || {}; return { state: "ran", code: r.code === undefined ? 0 : r.code, out: String(r.out || ""), why: "" }; },
      function (e) { var m = String(e && e.message || e); return { state: /^Stopped/.test(m) ? "stopped" : "refused", code: null, out: "", why: m }; });
    if (typeof f !== "function") throw new Error("this test has no Termux");
    return Promise.resolve(f(q.script, Math.round((ctx.left() - 3) * 2), 0, q.quiet, q.kind)).then(function (r) { r = r || {}; return { state: r.ok === false ? "refused" : "ran", code: r.code === undefined ? 0 : r.code, out: String(r.out || ""), why: String(r.why || r.out || "") }; });
  }
  W.runStandIn();
  W.MeridianEngines.answer("run", "code", function (q) {
    var b = box(), byExit = q.expect == null, done = function (r, pass, why) { return { verdict: r.error ? "" : pass ? "pass" : "fail", why: why || "", exit: r.exit, out: r.out, err: r.err, ms: r.ms || 0, timedOut: !!r.timedOut, phase: r.phase || "run", cut: !!r.cut, error: r.error || "", used: ["sandbox:" + q.lang], evidence: null }; };
    if (typeof b.verify === "function" && !byExit) return Promise.resolve(b.verify({ lang: q.lang, files: (q.files || []).map(function (f) { return { path: f.path, broken: f.text }; }), run: { build: q.build, cmd: q.cmd, timeoutS: q.limit, buildTimeoutS: q.buildLimit, memMB: q.memMB }, expect: q.expect }, (q.files || []))).then(function (v) { v = v || {}; return done(v, !!v.pass, v.pass ? "" : v.error ? "The Sandbox could not run: " + v.error : v.diff); });
    return Promise.resolve(b.run({ lang: q.lang, files: q.files, build: q.build, cmd: q.cmd, timeoutS: q.limit, buildTimeoutS: q.buildLimit, memMB: q.memMB })).then(function (r) { r = r || {}; var ok = r.exit === 0 && !r.timedOut && !r.error && r.phase !== "build"; return done(r, ok, ok ? "" : r.error || (r.phase === "build" ? "Build failed (exit " + r.exit + "): " : "The tests fail (exit " + r.exit + "): ") + String(r.err || r.out || "").slice(-400)); });
  });
  /* a model: the test's MeridianJobs, in its own answers' form */
  W.MeridianEngines.answer("run", "model", function (q, ctx) {
    var J = globalThis.MeridianJobs || W.MeridianJobs; if (!J || !J.model || J.available && !J.available()) return { ok: false, words: "", text: "", code: 0, err: "Meridian Core is needed for this (install or open Core).", ms: 0, route: null };
    return Promise.resolve(J.model(q.job, q.path || "/v1/chat/completions", q.body, { timeoutMs: ctx.left() * 1000, prefix: q.prefix, steps: q.steps, pick: q.pick, onStart: q.onStart, onEnd: q.onEnd, onProgress: q.onProgress })).then(function (r) { var w = ""; try { w = r && r.ok && J.words ? String(J.words(r.text)) : ""; } catch (e) { w = ""; } return Object.assign({}, r, { words: w }); });
  });
  W.MeridianEngines.answer("run", "tools", function () { var b = box(); return Promise.all([b.installed ? b.installed() : {}, b.tools ? b.tools() : {}]).then(function (x) { return { verdict: "read", langs: x[0] || {}, versions: x[1] || {} }; }); });
  W.MeridianEngines.answer("run", "keep", function (q) { var b = box(); return Promise.resolve(b.keep ? b.keep(q["case"], q.files, q.model) : { ok: true, path: "" }).then(function (r) { r = r || {}; return { verdict: r.ok ? "kept" : "", path: r.path || "", episode: r.episode || "", trust: r.core || "", core: r.core || "", why: r.error || "" }; }); });
})();
(function (MeridianPage) {
` + fs.readFileSync(path.join(ROOT, "core", "secrets", "web", "meridian-secrets.js"), "utf8") + "\n})((typeof window !== \"undefined\" ? window : globalThis).MeridianPage);\n";
if (!globalThis.MeridianPage) (new Function(PAGE))();
/* Core's one read-only guard (fixer/checks ReadOnlyGuard, Java), for a test of a page that asks Core "fixer.readonly":
   K.readOnly(["ls -la", "rm x"]) -> [true, false]. Compiled once per run into a temporary folder; one java run judges the list. */
let guardDir = null;
function readOnly(cmds) {
  const cp = require("child_process"), os = require("os");
  if (!guardDir) {
    guardDir = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
    fs.writeFileSync(path.join(guardDir, "Judge.java"), "import java.io.*; import java.nio.charset.StandardCharsets; public class Judge { public static void main(String[] a) throws Exception {"
      + " BufferedReader r = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)); String l;"
      + " while ((l = r.readLine()) != null) System.out.println(meridian.fixer.checks.ReadOnlyGuard.readOnly(new String(java.util.Base64.getDecoder().decode(l), StandardCharsets.UTF_8))); } }");
    const c = cp.spawnSync("javac", ["-nowarn", "-encoding", "UTF-8", "-d", guardDir, path.join(ROOT, "fixer/checks/src/main/java/meridian/fixer/checks/ReadOnlyGuard.java"), path.join(guardDir, "Judge.java")], { encoding: "utf8" });
    if (c.status !== 0) throw new Error("testkit: the guard does not compile: " + c.stderr);
  }
  const r = cp.spawnSync("java", ["-cp", guardDir, "Judge"], { input: cmds.map((x) => Buffer.from(String(x), "utf8").toString("base64")).join("\n") + "\n", encoding: "utf8" });
  if (r.status !== 0) throw new Error("testkit: the guard did not run: " + r.stderr);
  return r.stdout.trim().split("\n").map((x) => x.trim() === "true");
}
/* an app's whole page started as tools/check/pageload.js starts it (its stand-in browser): K.app("chat") -> { ctx, run(code) }.
   K.app("chat", { window: {...} }) sets those names on the page before its scripts run.
   A station's part is tested where it lives, with every other part of the page around it. */
function app(name, opts) {
  const vm = require("vm"), r = require(path.join(ROOT, "tools", "check", "pageload.js")).load(name, opts);
  if (r.errors.length) throw new Error("testkit: " + name + " does not start: " + r.errors.join("; "));
  /* a test that puts its own termuxRun on the page stands in for Termux: the engines' scripts (run.script) go to it too */
  vm.runInContext(`if (typeof termuxJob === "function") (function () { var own = termuxRun; MeridianEngines.answer("run", "script", function (q, ctx) {
    if (window.termuxRun !== own) return Promise.resolve(window.termuxRun(q.script, 0, 0, q.quiet, q.kind)).then(function (r) { r = r || {}; return { state: r.ok === false ? "refused" : "ran", code: 0, out: String(r.out || ""), why: String(r.why || r.out || "") }; });
    return scriptAsk(q, ctx); }); })();`, r.ctx);
  return { ctx: r.ctx, run: (code) => vm.runInContext(code, r.ctx) };
}
/* one Java method's body by its exact signature (comments out, braces matched); a missing method is a failed test, said */
function body(source, signature) {
  const src = String(source).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, ""), at = src.indexOf(signature);
  if (at < 0) throw new Error("no method: " + signature);
  let i = src.indexOf("{", at), depth = 0; const from = i;
  for (; i < src.length; i++) { if (src[i] === "{") depth++; else if (src[i] === "}" && --depth === 0) return src.slice(from, i + 1); }
  throw new Error("unclosed method: " + signature);
}
/* Core's Rust, the real one, for a page that asks it: K.core("tune", {...}) -> the answer (native/meridian_jni's own table
   of ops, through its example "ask"; built the first time). One process answers one question. */
let askBin = null;
function core(op, args) {
  const cp = require("child_process"), dir = path.join(ROOT, "native");
  if (!askBin) {
    const b = cp.spawnSync("cargo", ["build", "--release", "--offline", "--locked", "-q", "-p", "meridian_jni", "--example", "ask"], { cwd: dir, encoding: "utf8" });
    if (b.status !== 0) throw new Error("testkit: the core does not build: " + (b.stderr || b.error));
    askBin = path.join(dir, "target", "release", "examples", "ask");
  }
  const r = cp.spawnSync(askBin, [], { input: op + "\t" + JSON.stringify(args) + "\n", encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error("testkit: the core did not answer: " + r.stderr);
  return JSON.parse(r.stdout);
}
/* a GBNF matcher: literals, classes, groups, |, ? * + {m,n}, rule names; true when the whole text fits root */
function gbnf(src) {
  const rules = {}; src.trim().split("\n").forEach((l) => { const m = /^([\w-]+) ::= (.*)$/.exec(l); rules[m[1]] = m[2]; });
  const memo = {};
  function compile(name) { if (memo[name]) return memo[name]; const o = { alts: null }; memo[name] = o; let i = 0; const s = rules[name];
    const ws = () => { while (s[i] === " ") i++; };
    const esc = () => { const c = s[i++]; if (c !== "\\") return c; const e = s[i++]; if (e === "x") { const h = s.substr(i, 2); i += 2; return String.fromCharCode(parseInt(h, 16)); } return { n: "\n", r: "\r", t: "\t" }[e] || e; };
    function alts() { const a = [seq()]; ws(); while (s[i] === "|") { i++; a.push(seq()); ws(); } return a; }
    function seq() { const q = []; for (;;) { ws(); if (i >= s.length || s[i] === "|" || s[i] === ")") return q; let n;
      if (s[i] === '"') { i++; let t = ""; while (s[i] !== '"') t += esc(); i++; n = { lit: t }; }
      else if (s[i] === "[") { i++; const no = s[i] === "^"; if (no) i++; const rs = []; while (s[i] !== "]") { const a = esc(); if (s[i] === "-" && s[i + 1] !== "]") { i++; rs.push([a, esc()]); } else rs.push([a, a]); } i++; n = { no, rs }; }
      else if (s[i] === "(") { i++; n = { alts: alts() }; ws(); if (s[i++] !== ")") throw new Error("grammar: no )"); }
      else { const m = /^[\w-]+/.exec(s.slice(i)); if (!m || !rules[m[0]]) throw new Error("grammar: no rule " + s.slice(i, i + 20)); i += m[0].length; n = { ref: m[0] }; }
      if (s[i] === "?") { i++; n = { of: n, a: 0, b: 1 }; } else if (s[i] === "*") { i++; n = { of: n, a: 0, b: 1e9 }; } else if (s[i] === "+") { i++; n = { of: n, a: 1, b: 1e9 }; }
      else if (s[i] === "{") { const m = /^\{(\d+),(\d+)\}/.exec(s.slice(i)); i += m[0].length; n = { of: n, a: +m[1], b: +m[2] }; }
      q.push(n); } }
    o.alts = alts(); return o; }
  /* the set of ends a node can reach from a set of starts */
  function ends(n, t, from) {
    if (n.lit !== undefined) return from.filter((p) => t.startsWith(n.lit, p)).map((p) => p + n.lit.length);
    if (n.rs) return from.filter((p) => p < t.length && n.rs.some((r) => t[p] >= r[0] && t[p] <= r[1]) !== n.no).map((p) => p + 1);
    if (n.ref) return ends(compile(n.ref), t, from);
    if (n.of) { let out = n.a ? [] : from.slice(), cur = from; for (let k = 1; k <= n.b && cur.length; k++) { cur = [...new Set(ends(n.of, t, cur))]; if (k >= n.a) out = [...new Set(out.concat(cur))]; } return out; }
    const o = new Set(); n.alts.forEach((q) => { let c = from; q.forEach((x) => { c = c.length ? ends(x, t, c) : c; }); c.forEach((p) => o.add(p)); }); return [...o];
  }
  return (t) => ends({ ref: "root" }, t, [0]).includes(t.length);
}
module.exports = { root: ROOT, web, page: PAGE, readOnly, app, body, core, gbnf };
