/* What a station's page tests (<station>/test/*.js) share. They are the old repository's tests (clean-meridian/tests),
   carried over: they named files by their old place (apps/<app>/web/x.js); here a file is named by its name and found in
   the station that owns it now. Nothing here changes how a test judges.

     const K = require("../../../tools/check/testkit.js");
     K.web("meridian-debug.js")       the path of that page file, wherever its station keeps it (one file of that name)
     K.root                           the repository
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
const PAGE = fs.readFileSync(path.join(ROOT, "kernel", "page", "web", "meridian-page.js"), "utf8") + `
;(function () {
  var W = typeof window !== "undefined" ? window : globalThis, P = W.MeridianPage;
  if (typeof globalThis !== "undefined") { globalThis.MeridianPage = P; globalThis.MeridianEngines = W.MeridianEngines; }
  Object.keys(P.CAPS).forEach(function (cap) {
    var m = /was the global ([A-Za-z_$][\\w$]*)\\)/.exec(P.CAPS[cap][1]); if (!m || P.has(cap)) return;
    var x = m[1];
    P.provide(cap, function () { var w = typeof window !== "undefined" ? window : undefined; return w && w[x] !== undefined ? w[x] : globalThis[x]; });
  });
  /* a Termux script of the page (run.script): the test's own termuxRun(script, half seconds) answers it */
  W.MeridianEngines.answer("run", "script", function (q, ctx) { return globalThis.__termuxStandIn(q, ctx); });
  globalThis.__termuxStandIn = function (q, ctx) {
    var w = typeof window !== "undefined" ? window : undefined, f = w && w.termuxRun || globalThis.termuxRun;
    if (typeof f !== "function") throw new Error("this test has no termuxRun");
    return Promise.resolve(f(q.script, Math.round((ctx.left() - 3) * 2), 0, q.quiet, q.kind)).then(function (r) { r = r || {}; return { state: r.ok === false ? "refused" : "ran", code: r.code === undefined ? 0 : r.code, out: String(r.out || ""), why: String(r.why || r.out || "") }; });
  };
})();
`;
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
module.exports = { root: ROOT, web, page: PAGE, readOnly, app, body };
