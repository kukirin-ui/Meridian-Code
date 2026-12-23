#!/usr/bin/env node
/* The pages' real dependency graph, read the way the browser reads it.

   Each app is one document: its index.html loads scripts in order (inline blocks, /*#include x#*\/ files and <script src>),
   and every classic script shares one global scope. This parses every script (acorn) and runs a scope analysis on it
   (eslint-scope, the analyser ESLint uses), so a name counts only when it is really free in that script: a local
   variable, a parameter or a property is never mistaken for another station's function.

   Per script it records
     defines   top-level function/var/let/const/class, implicit globals (assignment to an undeclared name), and
               properties put on the global object (window.X = , self.X = , and W.X = inside (function (W) {...})(window))
     uses      every free name it reads (calls and plain reads, e.g. the state object X), and every window.X it reads;
               a use under typeof, or read through window.X, cannot throw when the name is missing: it is "soft"
   Per app it resolves each use against the scripts of that same document. A use nothing in the document defines is
   a browser or JavaScript built-in, a native bridge the app's Java adds (addJavascriptInterface), or unresolved.

   Usage: node tools/check/jsgraph.js                 the graph as JSON on stdout (tools/check/jsdeps.py reads it)
          node tools/check/jsgraph.js --app chat      one app */
"use strict";
/* The host page's own runtime, kept as one file instead of a copy in each index.html: every app's page includes it inside
   its own inline block, so what it defines is part of the host contract (like a name index.html defines), not a use of
   the station the file lives in. */
const HOST_FILES = new Set(["front/shell/web/meridian-shell-runtime.js"]);
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const NM = path.join(process.env.MERIDIAN_NODE_MODULES || path.join(__dirname, "..", "node_modules"));
const acorn = require(path.join(NM, "acorn"));
const scope = require(path.join(NM, "eslint-scope"));
const globals = require(path.join(NM, "globals"));

const BUILTIN = new Set([].concat(Object.keys(globals.builtin), Object.keys(globals.browser), Object.keys(globals.es2021 || {}),
  ["undefined", "NaN", "Infinity", "arguments", "globalThis", "queueMicrotask", "structuredClone", "WebAssembly"]));
const GLOBAL_OBJ = new Set(["window", "self", "globalThis"]);
const APPS = ["chat", "core", "gaming", "parallel", "nullcloud"];

/* the native bridges each app's Java hands to its page: every addJavascriptInterface(..., "Name") in the repository */
function bridges() {
  const out = new Set(), rx = /addJavascriptInterface\([^;]*?"([A-Za-z_$][\w$]*)"\s*\)/g;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "found" || e.name === "node_modules" || e.name === "build" || e.name.startsWith(".")) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".java")) { const t = fs.readFileSync(p, "utf8"); let m; while ((m = rx.exec(t))) out.add(m[1]); }
    }
  })(ROOT);
  return out;
}

function stationOf(rel) { return rel.split("/").slice(0, 2).join("/"); }

/* the scripts of one app's document, in the order the page runs them */
function units(app, page) {
  const dir = path.join(ROOT, "front", app, "web");
  const assets = JSON.parse(fs.readFileSync(path.join(dir, "assets.json"), "utf8"));
  const www = assets.www || {}, inc = assets.include || {};
  const html = fs.readFileSync(path.join(dir, page || "index.html"), "utf8");
  const out = [], missing = [];
  const rx = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m, n = 0;
  while ((m = rx.exec(html))) {
    const attrs = m[1], body = m[2];
    if (/\btype\s*=\s*["'](?!text\/javascript|application\/javascript)[^"']+["']/i.test(attrs)) continue;   /* JSON, templates */
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (src) {
      const rel = www[src[1]] || (fs.existsSync(path.join(dir, src[1])) ? "front/" + app + "/web/" + src[1] : null);
      if (!rel || !fs.existsSync(path.join(ROOT, rel))) { missing.push(src[1]); continue; }
      out.push({ name: src[1], file: rel, station: stationOf(rel), text: fs.readFileSync(path.join(ROOT, rel), "utf8") });
      continue;
    }
    /* an inline block: each /*#include x#*\/ is its own file (and its own station); the rest is the app's index.html */
    let rest = body.replace(/\/\*#include\s+([^#]+?)#\*\//g, (all, f) => {
      const rel = inc[f.trim()];
      if (rel && fs.existsSync(path.join(ROOT, rel))) out.push({ name: f.trim(), file: rel, station: stationOf(rel), text: fs.readFileSync(path.join(ROOT, rel), "utf8") });
      else missing.push(f.trim());
      return "";
    });
    /* blank lines in front, so a line number in the block is the line in index.html */
    const before = html.slice(0, m.index + m[0].indexOf(">") + 1).split("\n").length - 1;
    if (rest.trim()) out.push({ name: (page || "index.html") + "#" + (++n), file: "front/" + app + "/web/" + (page || "index.html"), station: "front/" + app, text: "\n".repeat(before) + rest });
  }
  return { units: out, missing };
}

function analyse(u) {
  let ast;
  try { ast = acorn.parse(u.text, { ecmaVersion: "latest", sourceType: "script", allowReturnOutsideFunction: true, allowHashBang: true, locations: true, ranges: true }); }
  catch (e) { return { error: e.message }; }
  const sm = scope.analyze(ast, { ecmaVersion: 2022, sourceType: "script", ignoreEval: true, optimistic: false });
  const g = sm.globalScope;
  const defines = new Set(g.variables.map(v => v.name));
  /* an assignment to an undeclared name writes another script's variable, or creates a global when nobody declares it */
  const implicit = new Set(((g.implicit && g.implicit.variables) || []).map(v => v.name));
  /* identifier node -> its reference */
  const refOf = new Map();
  for (const s of sm.scopes) for (const r of s.references) refOf.set(r.identifier, r);
  /* the global object under another name: (function (W) { ... })(window) */
  const aliasVars = new Set();
  const isGlobalObj = node => {
    if (!node) return false;
    if (node.type === "ThisExpression") return true;
    if (node.type !== "Identifier") return false;
    const r = refOf.get(node);
    if (GLOBAL_OBJ.has(node.name) && (!r || !r.resolved)) return true;
    return !!(r && r.resolved && aliasVars.has(r.resolved));
  };
  const globalArg = a => !!a && (a.type === "ThisExpression" || (a.type === "Identifier" && GLOBAL_OBJ.has(a.name)) ||
    (a.type === "ConditionalExpression" && (globalArg(a.consequent) || globalArg(a.alternate))) ||
    (a.type === "LogicalExpression" && (globalArg(a.left) || globalArg(a.right))));
  /* var W = window (never assigned again) */
  for (const s of sm.scopes) for (const v of s.variables) {
    if (v.defs.length !== 1 || v.defs[0].type !== "Variable" || !globalArg(v.defs[0].node.init)) continue;
    if (v.references.filter(r => r.isWrite()).length <= 1) aliasVars.add(v);
  }
  (function findAliases(node) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "CallExpression" && /Function/.test(node.callee.type)) {
      const fn = node.callee, fs_ = sm.acquire(fn, true);
      node.arguments.forEach((a, i) => {
        const p = fn.params[i];
        if (p && p.type === "Identifier" && globalArg(a)) {
          const v = fs_ && fs_.set.get(p.name); if (v) aliasVars.add(v);
        }
      });
    }
    for (const k in node) { if (k === "parent") continue; const c = node[k];
      if (Array.isArray(c)) c.forEach(x => x && typeof x.type === "string" && findAliases(x)); else if (c && typeof c.type === "string") findAliases(c); }
  })(ast);
  const uses = new Map();   /* name -> {hard, line, how: call|read|write} */
  const RANK = { read: 0, call: 1, write: 2 };
  const use = (name, hard, line, how, caught) => { how = how || "read"; const o = uses.get(name);
    if (!o) { uses.set(name, { hard, line, how, caught: !!caught }); return; }
    if (!caught) o.caught = false;
    if (hard && !o.hard) { o.hard = true; o.line = line; }
    if (RANK[how] > RANK[o.how]) o.how = how; };
  const callees = new Set();
  /* free names */
  const typeofIds = new Set(), viaWindow = new Set(), weak = new Set();
  (function walk(node, parent, lazy) {
    if (!node || typeof node.type !== "string") return;
    /* inside a function that does not run while the script loads (not an IIFE): what it assigns is a write, not a definition */
    if (/Function/.test(node.type) && !(parent && parent.type === "CallExpression" && parent.callee === node)) lazy = true;
    if (node.type === "UnaryExpression" && node.operator === "typeof" && node.argument.type === "Identifier") typeofIds.add(node.argument);
    if ((node.type === "CallExpression" || node.type === "NewExpression") && node.callee.type === "Identifier") callees.add(node.callee);
    /* Object.defineProperty(window, "name", ...) */
    if (node.type === "CallExpression" && node.callee.type === "MemberExpression" && !node.callee.computed && node.callee.object.type === "Identifier" &&
        node.callee.object.name === "Object" && /^defineProperty$/.test(node.callee.property.name) && isGlobalObj(node.arguments[0]) &&
        node.arguments[1] && node.arguments[1].type === "Literal" && typeof node.arguments[1].value === "string") defines.add(node.arguments[1].value);
    if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" && isGlobalObj(node.object)) {
      const assigned = parent && parent.type === "AssignmentExpression" && parent.left === node;
      if (assigned && !lazy) weak.add(node.property.name);
      else if (assigned) use(node.property.name, false, node.loc.start.line, "write");
      else { use(node.property.name, false, node.loc.start.line, parent && parent.type === "CallExpression" && parent.callee === node ? "call" : "read"); viaWindow.add(node.property.name); }
    }
    for (const k in node) { const c = node[k];
      if (Array.isArray(c)) c.forEach(x => x && typeof x.type === "string" && walk(x, node, lazy)); else if (c && typeof c.type === "string") walk(c, node, lazy); }
  })(ast, null, false);
  /* uses inside try { } cannot break the page when the name is missing, nor can a name the script tests with typeof */
  const tried = [];
  (function walk(node) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "TryStatement" && node.handler) tried.push(node.block.range);
    for (const k in node) { const c = node[k];
      if (Array.isArray(c)) c.forEach(x => x && typeof x.type === "string" && walk(x)); else if (c && typeof c.type === "string") walk(c); }
  })(ast);
  /* tested: typeof X, or window.X read anywhere in the script (window.X && X.y) */
  const tested = new Set([...typeofIds].map(i => i.name).concat([...viaWindow]));
  /* soft: the script checks the name is there (typeof X, window.X) before it relies on it. A use inside try { } is not
     soft: a missing name there does not stop the page, but it silently switches the feature off */
  const soft = id => tested.has(id.name);
  const inTry = id => tried.some(r => id.range[0] >= r[0] && id.range[1] <= r[1]);
  for (const r of g.through) {
    const n = r.identifier.name;
    if (GLOBAL_OBJ.has(n)) continue;
    use(n, !soft(r.identifier), r.identifier.loc.start.line, r.isWrite() ? "write" : callees.has(r.identifier) ? "call" : "read", inTry(r.identifier));
  }
  for (const n of defines) weak.delete(n);
  /* a built-in set on window (a test swapping setTimeout and putting it back) defines nothing */
  for (const n of [...weak]) if (BUILTIN.has(n)) weak.delete(n);
  return { defines, weak, implicit, uses };
}

function graph(only) {
  const natives = bridges();
  const apps = {};
  /* an app's other pages (assets.json "pages": Parallel's engine.html) are documents of their own: "parallel/engine.html" */
  const docs = [];
  for (const app of APPS) { docs.push([app, app, null]); for (const p of JSON.parse(fs.readFileSync(path.join(ROOT, "front", app, "web", "assets.json"), "utf8")).pages || []) docs.push([app + "/" + p, app, p]); }
  for (const [name, app, page] of docs) {
    if (only && app !== only) continue;
    const { units: us, missing } = units(app, page);
    const owner = new Map(), twice = [];
    const parsed = us.map(u => Object.assign(u, analyse(u)));
    /* a native bridge (addJavascriptInterface) is the app's Java, never a page's: a script that keeps it under its name
       (const NC = window.NC) or a test that swaps it does not own it */
    for (const u of parsed) if (!u.error) for (const n of natives) { u.defines.delete(n); u.weak.delete(n); }
    for (const u of parsed) {
      if (u.error) continue;
      for (const d of u.defines) {
        if (owner.has(d) && owner.get(d).station !== u.station) twice.push({ name: d, first: owner.get(d).file, again: u.file });
        if (!owner.has(d)) owner.set(d, u);
      }
    }
    /* window.X = ... : owned by the first script that sets it when nobody declares it; a later one writes it (a hook
       filled, a test that swaps it and puts it back) */
    for (const u of parsed) if (!u.error) for (const d of u.weak) { if (!owner.has(d)) { owner.set(d, u); u.defines.add(d); } else if (owner.get(d) !== u) u.uses.set(d, { hard: false, line: 0, how: "write" }); }
    /* a global nobody declares: the first script that assigns it owns it */
    for (const u of parsed) if (!u.error) for (const d of u.implicit) if (!owner.has(d)) { owner.set(d, u); u.defines.add(d); }
    const edges = [], unresolved = [];
    for (const u of parsed) {
      if (u.error) continue;
      for (const [n, o] of u.uses) {
        if (u.defines.has(n)) continue;
        const def = owner.get(n);
        if (def) { if (def.station !== u.station) edges.push({ user: u.station, file: u.file, line: o.line, owner: def.station, defFile: def.file, name: n, hard: o.hard, how: o.how }); continue; }
        if (BUILTIN.has(n) || natives.has(n)) continue;
        unresolved.push({ station: u.station, file: u.file, line: o.line, name: n, hard: o.hard, caught: o.caught });
      }
    }
    const host = new Set(); parsed.filter(u => !u.error && (u.name.startsWith("index.html#") || HOST_FILES.has(u.file))).forEach(u => u.defines.forEach(n => host.add(n)));
    apps[name] = { host: [...host].sort(), hostFiles: [...HOST_FILES], scripts: parsed.map(u => ({ name: u.name, file: u.file, station: u.station, error: u.error || null, defines: u.error ? [] : [...u.defines].sort(), sets: u.error ? [] : [...u.weak].filter(n => !u.defines.has(n)).sort(), implicit: u.error ? [] : [...u.implicit].filter(n => !u.defines.has(n)).sort() })),
                  missing, twice, edges, unresolved };
  }
  return apps;
}

if (require.main === module) {
  const i = process.argv.indexOf("--app");
  process.stdout.write(JSON.stringify(graph(i > 0 ? process.argv[i + 1] : null)));
}
module.exports = { graph, units };
