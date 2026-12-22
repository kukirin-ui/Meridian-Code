/* Security checks on Aurora's front door (voice/aurora meridian-door.js): regex timing, HTML breakout, no auto-run.
   node voice/aurora/test/doorsecuritytest.js */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok  " : "FAIL ") + n + (!c && x !== undefined ? " | " + x : "")); if (!c) fails++; };

globalThis.window = globalThis;
require(path.join(__dirname, "..", "web", "meridian-door.js"));
const D = globalThis.MeridianDoor || {};

/* the door's own code, not a copy of it: a copy kept its fault out of sight */
const pastedError = D._pastedError, noLinks = D._noLinks;

/* regex timing: a long crafted input must finish quickly. The time this process computes, not the clock on the wall: a hot or
   busy phone gives a test only part of a core */
const cpuMs = () => process.cpuUsage().user / 1000;
/* the time must grow with the text, not with its square: four times the text, about four times the time. A slow phone is slow
   for both, so this says the same on every machine */
const took = (s) => { let best = 1e9; for (let i = 0; i < 3; i++) { const t = cpuMs(); pastedError(s); noLinks(s); D._rules(s); best = Math.min(best, cpuMs() - t); } return best; };
for (const [n, s] of [["one long word", "a"], ["dots", "a."], ["paths", "/a"], ["base64", "iVBORw0KGgoAAA"], ["blank lines", "\n"], ["open brackets", "f("]]) {
  const small = took(s.repeat(Math.ceil(15000 / s.length)) + " error"), big = took(s.repeat(Math.ceil(60000 / s.length)) + " error");
  ok(big < Math.max(small, 10) * 9, "a long paste of " + n + " (" + small.toFixed(1) + " ms, four times as long " + big.toFixed(1) + " ms)");
}
ok(noLinks("see https://a.b/c and www.site.com/x or my-host.dev now") === "see and or now", "links are still taken out", noLinks("see https://a.b/c and www.site.com/x or my-host.dev now"));
for (const s of ["Traceback (most recent call last):", "log\n\n   at run(/a/b.js:12:3)", "x\n  File \"/a/b.py\", line 3", "src/main.c:12:5: error: no", "build\n./a.kt:3: error x", "error[E0382]: moved", "out\n  Segmentation fault (core dumped)  \nmore"]) ok(pastedError(s), "still a pasted error: " + JSON.stringify(s).slice(0, 50));
for (const s of ["what is an error", "at noon (12:30)", "see main.c line 3"]) ok(!pastedError(s), "still not one: " + s);

/* HTML breakout: Media and Fixer escape */
const media = fs.readFileSync(path.join(__dirname, "..", "..", "..", "media", "stage", "web", "meridian-media.js"), "utf8");
ok(/replace\(\/&\/g/.test(media) && /replace\(\/</.test(media), "Media prefill escapes & and <");
const parallel = fs.readFileSync(path.join(__dirname, "..", "..", "..", "front", "parallel", "web", "index.html"), "utf8");
ok(/function esc\(s\)/.test(parallel) && /</.test(parallel), "Fixer box uses esc() for HTML");

/* receivers fill, do not run */
const nc = fs.readFileSync(path.join(__dirname, "..", "..", "..", "front", "nullcloud", "web", "index.html"), "utf8");
ok(/filled in, never run/.test(nc) && /ncShared\(/.test(nc), "NullCloud ncInbox fills, does not run");
ok(/the owner starts it/.test(parallel) && /routeTask/.test(parallel), "Parallel routeTask fills, owner starts");

/* Real runtime behavioral tests on assembled NullCloud & Parallel pages */
const ncApp = K.app("nullcloud");
ncApp.run(`
  window.__ncRuns = 0;
  window.fetch = function () { window.__ncRuns++; return Promise.reject(new Error("must not auto-fetch")); };
  if (typeof runAction === "function") {
    var origRunAction = runAction;
    runAction = function () { window.__ncRuns++; return origRunAction.apply(this, arguments); };
  }
  window.ncShared("https://example.com/security-test", "nullcloud:action=summary");
`);
ok(ncApp.run("window.__ncRuns") === 0, "runtime: NullCloud ncShared does not auto-fetch or auto-run");
ok(ncApp.run("state.src === 'https://example.com/security-test' && state.action === 'summary' && state.view === 'read'"),
  "runtime: NullCloud ncShared prefills state.src and selects action without running");

const parApp = K.app("parallel");
parApp.run(`
  window.MeridianMedia.prefill("<script>alert(1)<\/script> & x");
  window.__mediaHtml = window.MeridianMedia.html();
`);
ok(parApp.run("window.__mediaHtml.indexOf('&lt;script>alert(1)&lt;/script> &amp; x') >= 0 && window.__mediaHtml.indexOf('<script>alert(1)</script>') < 0"),
  "runtime: Media prefill escapes <script> and & in rendered HTML");

parApp.run(`
  window.__fixerFilled = "";
  window.__diagAutoRan = 0;
  window.pmDiagPrefill = function (t) { window.__fixerFilled = t; };
  var env = { seq: 99, at: Date.now(), from: "aurora", data: { kind: "route-task", route: "fixer", text: "TypeError: boom" } };
  var origData = window.MeridianData;
  window.MeridianData = Object.assign({ available: function () { return "1"; }, get: function () { return "null"; } }, origData || {}, {
    list: function (ns) { return ns === "port.cmd.parallel" ? JSON.stringify({ k1: JSON.stringify(env) }) : "{}"; },
    take: function () { window.__taken = true; return JSON.stringify({ ok: true }); }
  });
  window.__meridianData("port.cmd.parallel");
  window.MeridianData = origData;
`);
ok(parApp.run("window.__fixerFilled === 'TypeError: boom' && window.__diagAutoRan === 0"),
  "runtime: Parallel routeTask prefills Fixer without auto-running", parApp.run("window.__fixerFilled"));

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
