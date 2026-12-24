/* The living background holds its last frame while the page scrolls: a full-screen shader every
   frame next to a scrolling page made Parallel stutter. It moves again 600 ms after the last scroll, keeps its time (no
   jump), and a scroll draws no extra frame. mfx-gl.js runs here with a stand-in WebGL2 that accepts every call, a stand-in
   clock and stand-in animation frames.   node tools/check/test_stations.js front/theme */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };

/* a WebGL2 that takes any call and answers with something usable */
function glStub(counter) {
  const any = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 1 : k === "then" ? undefined : any, apply: () => any });
  return new Proxy({}, { get: (t, k) => {
    if (k === "drawArrays") return () => { counter.draws++; };
    if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
    if (k === "getExtension") return () => ({});
    if (typeof k === "string" && /^[A-Z_0-9]+$/.test(k)) return 1;
    return () => any;
  } });
}
const counter = { draws: 0 };
let now = 1000, rafs = [], timers = [];
const listeners = {};
const D = {
  hidden: false, readyState: "complete", body: { insertBefore() { }, firstChild: null }, head: { appendChild() { } },
  documentElement: { classList: { add() { }, remove() { }, contains() { return false; } }, getAttribute: () => null, setAttribute() { }, style: { getPropertyValue() { return "#3B9EFF"; }, setProperty() { } } },
  createElement: (tag) => tag === "canvas" ? { getContext: () => glStub(counter), style: {}, setAttribute() { }, addEventListener() { }, width: 0, height: 0, parentNode: null } : { style: {}, setAttribute() { }, addEventListener() { } },
  addEventListener: (ev, f) => { (listeners[ev] = listeners[ev] || []).push(f); },
  getElementById: () => null, querySelector: () => null
};
const W = {
  document: D, location: { href: "file:///www_parallel/index.html", search: "" }, innerWidth: 412, innerHeight: 915, devicePixelRatio: 1,
  localStorage: { getItem: () => JSON.stringify({ motion: "on" }), setItem() { } },
  matchMedia: () => ({ matches: false }), addEventListener() { }, getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: (f) => { rafs.push(f); return rafs.length; }, cancelAnimationFrame: () => { rafs = []; },
  setTimeout: (f, ms) => { timers.push({ f, at: now + ms }); return timers.length; }, clearTimeout: () => { },
  Date: { now: () => now }, MERIDIAN_APP: "parallel", MeridianClock: { every() { } }, Float32Array, Uint8Array, Math, JSON, performance: { now: () => now }
};
W.window = W; W.self = W;
const ctx = vm.createContext(W);
vm.runInContext(K.page, ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "mfx-gl.js"), "utf8"), ctx, { filename: "mfx-gl.js" });
const api = W.MfxGL;
function frames(ms) { const end = now + ms; let n = 0; while (now < end) { now += 16; const due = timers.filter((t) => t.at <= now); timers = timers.filter((t) => t.at > now); due.forEach((t) => t.f()); const fs2 = rafs; rafs = []; fs2.forEach((f) => { n++; f(now); }); } return n; }
const fire = (ev) => (listeners[ev] || []).forEach((f) => f({ type: ev }));

ok(api && api.active, "the background is running (stand-in WebGL2)");
let d0 = counter.draws; frames(500);
const moving = counter.draws - d0;
ok(moving > 10, "it draws while nothing scrolls", moving);
d0 = counter.draws;
for (let i = 0; i < 20; i++) { fire(i % 2 ? "wheel" : "scroll"); frames(50); }
const whileScrolling = counter.draws - d0;
ok(whileScrolling === 0, "while you scroll (1 s of scroll and wheel events) it draws nothing: the last frame stays on screen", whileScrolling);
d0 = counter.draws; frames(400);
ok(counter.draws - d0 === 0, "it still holds 400 ms after the last scroll", counter.draws - d0);
d0 = counter.draws; frames(800);
ok(counter.draws - d0 > 5, "and moves again once 600 ms have passed", counter.draws - d0);
fire("touchmove"); d0 = counter.draws; frames(300);
ok(counter.draws - d0 === 0, "a finger moving the page holds it too", counter.draws - d0);
frames(800); fire("pointerdown"); d0 = counter.draws; frames(300);
ok(counter.draws - d0 === 0, "a press has the phone to itself: the background holds while the page answers it", counter.draws - d0);
/* a phone that cannot keep up: every frame takes 40 ms */
frames(800); ok(!api.eased, "a phone that keeps up gets every frame", api.eased);
const slow = (ms) => { const end = now + ms; while (now < end) { now += 40; const due = timers.filter((t) => t.at <= now); timers = timers.filter((t) => t.at > now); due.forEach((t) => t.f()); const r = rafs; rafs = []; r.forEach((f) => f(now)); } };
slow(5000); ok(api.eased >= 1, "one that does not is asked for less", api.eased);
d0 = counter.draws; frames(1000); const eased = counter.draws - d0; ok(eased > 5 && eased < moving * 1.3, "about half the frames from then on", eased + " in 1 s, before " + moving + " in half a second");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
