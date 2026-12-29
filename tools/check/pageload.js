#!/usr/bin/env node
/* Loads one app's page the way the WebView does (every script of index.html, in order, in one global scope) with a
   stand-in browser, and records what start-up leaves: every global the page's scripts define, its type, and for a value
   a digest of its contents (for a function, of its source). Two loads of the same page give the same record, so moving
   code between files is proven harmless when the record before and after is the same.

   The stand-in browser: an empty in-memory localStorage, a fixed clock and fixed random numbers, and stand-ins for the
   DOM and the native bridges that accept any call. Timers are recorded, not run (start-up is what is compared).

   Usage: node tools/check/pageload.js <app>                     print the record's summary
          node tools/check/pageload.js <app> --save <file>       write the record
          node tools/check/pageload.js <app> --compare <file>    exit 1 when the record differs, and say where
          node tools/check/pageload.js <app> --check             exit 1 when the page's start-up throws (tools/check/check.py) */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..", "..");
const { graph } = require("./jsgraph.js");

function stub() {
  const f = function () { return p; };
  const p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : k === "length" ? 0 : k === Symbol.iterator ? function* () { } : p,
    set: () => true, apply: () => p, construct: () => p, has: () => true });
  return p;
}
function storage() {
  const m = new Map();
  return { getItem: k => m.has(String(k)) ? m.get(String(k)) : null, setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: k => { m.delete(String(k)); },
    clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
function load(app, opts) {
  const g = graph(app)[app];
  const names = new Set(); g.scripts.forEach(s => s.defines.forEach(n => names.add(n)));
  /* the same unit texts jsgraph read */
  const units = require("./jsgraph.js").units(app).units;
  let seed = 1;
  const FixedDate = (function (D) { function F(...a) { return a.length ? new D(...a) : new D(1765000000000); } F.now = () => 1765000000000; F.UTC = D.UTC; F.parse = D.parse; F.prototype = D.prototype; return F; })(Date);
  const M = Object.create(Math); M.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const s = stub();
  const g0 = { console: { log() { }, warn() { }, error() { }, info() { }, debug() { } }, setTimeout() { return 1; }, setInterval() { return 1; }, clearTimeout() { }, clearInterval() { },
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() { }, queueMicrotask() { },
    JSON, Math: M, Date: FixedDate, Promise, Object, Array, String, Number, Boolean, RegExp, Error, TypeError, Map, Set, WeakMap, WeakSet, Symbol, Proxy, Reflect,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, encodeURI, decodeURI, escape, unescape, Uint8Array, Uint16Array, Int32Array, Float32Array, Float64Array, ArrayBuffer, DataView,
    TextDecoder, TextEncoder, Intl, BigInt, localStorage: storage(), sessionStorage: storage() };
  for (const k of ["document", "navigator", "location", "indexedDB", "fetch", "atob", "btoa", "getComputedStyle", "matchMedia", "addEventListener", "removeEventListener", "dispatchEvent",
    "Image", "FileReader", "Blob", "URL", "CSS", "performance", "history", "screen", "alert", "confirm", "prompt", "MutationObserver", "ResizeObserver", "IntersectionObserver",
    "AbortController", "Worker", "Notification", "scrollTo", "Event", "CustomEvent", "XMLHttpRequest", "WebSocket", "AudioContext", "speechSynthesis", "crypto",
    "HTMLElement", "Element", "Node", "devicePixelRatio", "innerWidth", "innerHeight", "visualViewport", "caches", "open", "close", "print", "getSelection", "postMessage", "onerror", "scrollX", "scrollY", "pageXOffset", "pageYOffset", "outerWidth", "outerHeight", "speechRecognition", "webkitSpeechRecognition", "SpeechSynthesisUtterance", "MediaRecorder", "Audio", "OffscreenCanvas", "Path2D", "ImageData", "createImageBitmap", "BroadcastChannel", "isSecureContext", "origin"]) g0[k] = s;
  g0.DOMParser = require("./minidom.js").DOMParser;   /* a page that is read is a real document, not a stand-in that never ends */
  const nat = new Set(); (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (/^(found|node_modules|build)$/.test(e.name) || e.name.startsWith(".")) continue; const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.endsWith(".java")) { const t = fs.readFileSync(p, "utf8"), rx = /addJavascriptInterface\([^;]*?"([A-Za-z_$][\w$]*)"\s*\)/g; let m; while ((m = rx.exec(t))) nat.add(m[1]); } } })(ROOT);
  /* no native bridge: each app must work without them (the page is also opened in a browser for its tests) */
  g0.window = g0; g0.self = g0; g0.globalThis = g0;
  /* a test may set what a real page gets before its scripts run (opts.window: { __mf: { onlineOn: true } }) */
  if (opts && opts.window) Object.assign(g0, opts.window);
  const ctx = vm.createContext(g0);
  const errors = [];
  for (const u of units) {
    try { vm.runInContext(u.text, ctx, { filename: u.file + (u.name.startsWith("index.html") ? "#" + u.name : "") }); }
    catch (e) { errors.push(u.name + ": " + String(e && e.message || e)); }
  }
  /* every name the page defines: its type and a digest of its value */
  const probe = vm.runInContext(`(function (names) {
    const out = {};
    const seen = new WeakSet();
    function norm(v, d) {
      if (v === null || typeof v !== "object" && typeof v !== "function") return typeof v === "number" && !isFinite(v) ? String(v) : v;
      if (typeof v === "function") return "fn:" + Function.prototype.toString.call(v).length;
      if (seen.has(v) || d > 6) return "[seen]";
      seen.add(v);
      try {
        if (Array.isArray(v)) return v.slice(0, 200).map(x => norm(x, d + 1));
        if (v instanceof RegExp) return "re:" + v.source + "/" + v.flags;
        const o = {}; Object.keys(v).sort().slice(0, 400).forEach(k => { try { o[k] = norm(v[k], d + 1); } catch (e) { o[k] = "[throws]"; } }); return o;
      } finally { seen.delete(v); }
    }
    names.forEach(function (n) {
      let v, t;
      try { v = eval(n); t = typeof v; } catch (e) { out[n] = { type: "missing", why: String(e && e.name) }; return; }
      let d; try { d = t === "function" ? Function.prototype.toString.call(v) : JSON.stringify(norm(v, 0)); } catch (e) { d = "[unreadable]"; }
      out[n] = { type: t, digest: String(d) };
    });
    return JSON.stringify(out);
  })`, ctx)([...names].sort());
  const rec = JSON.parse(probe);
  for (const k in rec) if (rec[k].digest != null) rec[k].digest = crypto.createHash("sha1").update(rec[k].digest).digest("hex").slice(0, 12);
  return Object.defineProperty({ errors, globals: rec }, "ctx", { value: ctx, enumerable: false });   /* ctx: the page, for a caller that runs more in it */
}

if (require.main === module) {
  const app = process.argv[2];
  if (!app) { console.error("usage: node tools/check/pageload.js <app> [--save f | --compare f]"); process.exit(2); }
  const r = load(app);
  if (process.argv.includes("--check")) {
    const r = load(app);
    if (r.errors.length) { console.log("the " + app + " page stops at start-up: " + r.errors.join(" | ")); process.exit(1); }
    process.exit(0);
  }
  const i = process.argv.indexOf("--save"), j = process.argv.indexOf("--compare");
  if (i > 0) { fs.writeFileSync(process.argv[i + 1], JSON.stringify(r, null, 1)); console.log(app + ": " + Object.keys(r.globals).length + " globals, " + r.errors.length + " start-up errors saved"); }
  else if (j > 0) {
    const a = JSON.parse(fs.readFileSync(process.argv[j + 1], "utf8")), diff = [];
    if (JSON.stringify(a.errors) !== JSON.stringify(r.errors)) diff.push("start-up errors: before " + JSON.stringify(a.errors) + ", now " + JSON.stringify(r.errors));
    const keys = new Set(Object.keys(a.globals).concat(Object.keys(r.globals)));
    for (const k of [...keys].sort()) {
      const x = a.globals[k] || { type: "missing" }, y = r.globals[k] || { type: "missing" };
      if (x.type !== y.type || x.digest !== y.digest) diff.push(k + ": " + x.type + (x.digest ? " " + x.digest : "") + " -> " + y.type + (y.digest ? " " + y.digest : ""));
    }
    if (diff.length) { console.log(app + ": the page is not the same\n  " + diff.join("\n  ")); process.exit(1); }
    console.log(app + ": the same page (" + keys.size + " globals, " + r.errors.length + " start-up errors, as before)");
  } else console.log(app + ": " + Object.keys(r.globals).length + " globals; start-up " + (r.errors.length ? "errors: " + r.errors.join(" | ") : "runs through"));
}
module.exports = { load };
