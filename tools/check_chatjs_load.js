#!/usr/bin/env node
/* Runs the old chat.js and the moved pieces (in chat.load.json's order) the same way, each in its own sandbox where
   every browser object is a stand-in that accepts anything, and compares what they leave: the same global names, and
   the same start-up error if the start-up throws. Usage: node tools/check_chatjs_load.js <clean-meridian> */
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
const a = run([path.join(process.argv[2], "apps/chat/web/chat.js")]);
const order = JSON.parse(fs.readFileSync(path.join(ROOT, "front/chat/web/chat.load.json"), "utf8")).order.map(f => path.join(ROOT, f));
const b = run(order);
const same = a.err === b.err && a.names === b.names;
console.log((same ? "same" : "DIFFERENT") + ": " + a.names.split(",").length + " global functions; start-up " + (a.err ? "stops at: " + a.err : "runs through") + (same ? "" : "\n  pieces: " + b.names.split(",").length + " functions; " + (b.err || "runs through")));
process.exit(same ? 0 : 1);
