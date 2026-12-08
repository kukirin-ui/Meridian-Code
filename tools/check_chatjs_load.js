#!/usr/bin/env node
/* Runs the old Chat page and the page now (every script each loads, in order) the same way, each in a sandbox where every
   browser object is a stand-in that accepts anything, and compares what they leave: the global functions (gone, added)
   and how the start-up ends. Usage: node tools/check_chatjs_load.js <clean-meridian> [functions expected to be gone, comma separated] */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.dirname(__dirname);
function stub() {
  const f = function () { return p; };
  const p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : k === "length" ? 0 : p, set: () => true, apply: () => p, construct: () => p, has: () => true });
  return p;
}
function run(scripts) {
  const g = { console: { log() {}, warn() {}, error() {} }, setTimeout() { return 0; }, setInterval() { return 0; }, clearTimeout() {}, clearInterval() {},
    JSON, Math, Date, Promise, Object, Array, String, Number, Boolean, RegExp, Error, Map, Set, Symbol, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent, Uint8Array, TextDecoder, TextEncoder };
  const s = stub();
  for (const k of ["document", "localStorage", "navigator", "location", "MeridianPhone", "MeridianFamily", "MeridianBrain", "MeridianCoreLink", "MeridianElevate", "indexedDB", "fetch", "atob", "btoa", "requestAnimationFrame", "getComputedStyle", "matchMedia", "addEventListener", "Image", "FileReader", "Blob", "URL", "CSS", "performance", "history", "screen", "alert", "confirm", "MutationObserver", "ResizeObserver", "IntersectionObserver", "AbortController", "Worker", "DOMParser", "Notification", "scrollX", "scrollY", "scrollTo"]) g[k] = s;
  g.window = g; g.self = g; g.globalThis = g;
  const ctx = vm.createContext(g); let err = "";
  try { for (const f of scripts) vm.runInContext(fs.readFileSync(f, "utf8"), ctx, { filename: f }); } catch (e) { err = String(e && e.message || e); }
  const names = vm.runInContext("Object.keys(this).filter(k => typeof this[k] === 'function').sort().join(',')", ctx);
  return { err, names };
}
/* the whole page, old and now: every script the page loads, in its order */
const oldDir = path.join(process.argv[2], "apps/chat/web"), sharedDir = path.join(process.argv[2], "shared/web");
const scripts = html => [...html.matchAll(/<script[^>]*\bsrc="([^":\/]+\.js)"/g)].map(m => m[1]);
const oldPage = scripts(fs.readFileSync(path.join(oldDir, "index.html"), "utf8")).map(n => fs.existsSync(path.join(oldDir, n)) ? path.join(oldDir, n) : path.join(sharedDir, n));
const www = JSON.parse(fs.readFileSync(path.join(ROOT, "front/chat/web/assets.json"), "utf8")).www;
const newPage = scripts(fs.readFileSync(path.join(ROOT, "front/chat/web/index.html"), "utf8")).map(n => path.join(ROOT, www[n]));
const a = run(oldPage), b = run(newPage);
const A = new Set(a.names.split(",")), B = new Set(b.names.split(","));
const gone = [...A].filter(x => !B.has(x)), added = [...B].filter(x => !A.has(x));
console.log("old page: " + A.size + " global functions, start-up " + (a.err ? "stops at: " + a.err : "runs through"));
console.log("now:      " + B.size + " global functions, start-up " + (b.err ? "stops at: " + b.err : "runs through"));
console.log("gone: " + (gone.join(", ") || "none") + "\nadded: " + (added.join(", ") || "none"));
const expected = (process.argv[3] || "").split(",").filter(Boolean);
const ok = a.err === b.err && added.length === 0 && gone.every(x => expected.includes(x)) && expected.every(x => gone.includes(x));
console.log(ok ? "as expected" : "NOT as expected (expected gone: " + (expected.join(", ") || "none") + ")");
process.exit(ok ? 0 : 1);
