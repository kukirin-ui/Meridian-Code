#!/usr/bin/env node
/* Nothing is lost by accident. Every function Meridian has is one line in tools/check/functions.txt: what the owner can do
   (capabilities, commands), what each app's page offers (its buttons, the methods of its window.Meridian... parts), what
   Android and Core answer (bridge methods, Core's calls), the engines' asks and Self-Test's steps. A line that is gone from
   the code fails the check until tools/check/functions-removed.json says why it went and what does its work now.

   node tools/check/functions.js            add what is new to functions.txt (it never takes a line away)
   node tools/check/functions.js --check    exit 1 for a function that is gone without a word, and for a list not up to date
   node tools/check/functions.js --list     print what the code has now
   --root <folder>                          read another copy of the repository */
"use strict";
const fs = require("fs"), path = require("path");
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ""; };
const HERE = path.resolve(__dirname, "..", ".."), ROOT = path.resolve(arg("--root") || HERE);
const LIST = path.join(__dirname, "functions.txt"), GONE = path.join(__dirname, "functions-removed.json"), APPS = ["chat", "core", "gaming", "nullcloud", "parallel"];
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8"), out = new Set();
const add = (kind, name) => out.add(kind + " " + String(name).replace(/\s+/g, " ").trim());

function walk(d, take) {
  for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    if (/^(\.|node_modules$|build$|target$|test$|found$|third$|docs$)/.test(e.name)) continue;
    const p = d ? d + "/" + e.name : e.name;
    if (e.isDirectory()) walk(p, take); else take(p);
  }
}
for (const g of JSON.parse(rd("tools/capabilities/capabilities.json")).groups) for (const i of g.items) add("capability", g.name + ": " + i.name);
for (const g of JSON.parse(rd("tools/commands/commands.json")).groups) for (const i of g.items || g.commands || []) add("command", i.cmd || i.command || i.run || i.name);
walk("", (p) => {
  if (!p.endsWith(".java") || p.includes("/src/test/")) return;
  const t = rd(p), cls = path.basename(p, ".java"); let m;
  const br = /@JavascriptInterface\s+(?:@\w+(?:\([^)]*\))?\s+)*public\s+(?:static\s+|final\s+|synchronized\s+)*[\w<>\[\], ?.]+?\s+(\w+)\s*\(/g;
  while ((m = br.exec(t))) add("bridge", cls + "." + m[1]);
  if (cls === "CoreActivity") for (const c of t.matchAll(/case "([a-z][\w]*(?:\.[\w]+)*)"\s*(?=:|,)/g)) add("core-call", c[1]);
  if (/selftest|CoreChecks|SelfTest/i.test(p)) for (const c of t.matchAll(/"((?:core|know|chat|par|aur|nc|gam|rec|touch|lib|bus|run|media|lab|fix|coder|sys|setup|term|recovery|parallel|aurora|nullcloud|gaming|library)\.[a-z][\w.]*)"/g)) add("self-test", c[1]);
});
const { load } = require(path.join(ROOT, "tools/check/pageload.js")), { units } = require(path.join(ROOT, "tools/check/jsgraph.js"));
for (const app of APPS) {
  /* the methods of the page's parts, as start-up leaves them */
  const names = load(app).ctx, vm = require("vm");
  const api = JSON.parse(vm.runInContext(`JSON.stringify(Object.getOwnPropertyNames(window).filter(function (n) { return /^(Meridian|Mfx|Core)[A-Z]/.test(n) || /^Aurora/.test(n); }).reduce(function (o, n) {
    var v; try { v = window[n]; } catch (e) { return o; } if (!v || (typeof v !== "object" && typeof v !== "function")) return o;
    var k = []; try { k = Object.keys(v).filter(function (x) { return typeof v[x] === "function"; }); } catch (e) { } if (k.length && k.length < 400) o[n] = k; else if (typeof v === "function") o[n] = [""]; return o; }, {}))`, names));
  for (const n of Object.keys(api)) for (const k of api[n]) add("page " + app, n + (k ? "." + k : ""));
  /* its buttons and switches: the id or the data-... that says what a tap does, when it is written out in the page */
  const text = [rd("front/" + app + "/web/index.html")].concat(units(app).units.map((u) => u.text)).join("\n");
  for (const b of text.matchAll(/<(?:button|input|select|textarea|a)\b[^>]*>?/g))
    for (const a of b[0].matchAll(/\s(id|data-(?!v\b|i\b|n\b|k\b|id\b)[a-z][\w-]*)=\\?"([A-Za-z][\w.:-]{1,60})\\?"/g)) add("button " + app, a[1] + "=" + a[2]);
}
const asks = /var ASKS = \{([\s\S]*?)\n  \};/.exec(rd("kernel/page/web/meridian-page.js"));
if (asks) for (const a of asks[1].matchAll(/^\s*"([\w.]+)":/gm)) add("ask", a[1]);

const now = [...out].sort();
if (process.argv.includes("--list")) { console.log(now.join("\n")); process.exit(0); }
const old = fs.existsSync(LIST) ? fs.readFileSync(LIST, "utf8").split("\n").filter(Boolean) : [], gone = fs.existsSync(GONE) ? JSON.parse(fs.readFileSync(GONE, "utf8")) : {};
const lost = old.filter((x) => !out.has(x) && !gone[x]), back = Object.keys(gone).filter((x) => out.has(x)), fresh = now.filter((x) => !old.includes(x)), dead = Object.keys(gone).filter((x) => !String(gone[x]).trim());
if (process.argv.includes("--check")) {
  const e = [];
  if (lost.length) e.push(lost.length + " function(s) gone without a word. Bring each back, or say in tools/check/functions-removed.json what does its work now:\n  " + lost.slice(0, 60).join("\n  ") + (lost.length > 60 ? "\n  and " + (lost.length - 60) + " more" : ""));
  if (back.length) e.push("tools/check/functions-removed.json lists what is there again: " + back.slice(0, 20).join(", "));
  if (dead.length) e.push("tools/check/functions-removed.json gives no reason for: " + dead.slice(0, 20).join(", "));
  if (fresh.length) e.push("tools/check/functions.txt lacks " + fresh.length + " new function(s): run node tools/check/functions.js (" + fresh.slice(0, 5).join(", ") + ")");
  if (e.length) { console.log(e.join("\n")); process.exit(1); }
  process.exit(0);
}
fs.writeFileSync(LIST, [...new Set(old.filter((x) => !gone[x]).concat(now))].sort().join("\n") + "\n");
console.log(now.length + " functions now, " + fresh.length + " new in the list" + (lost.length ? ", " + lost.length + " gone without a word (run --check)" : ""));
