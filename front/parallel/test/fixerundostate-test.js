/* Regression coverage for Parallel Fixer rollback state (real K.app("parallel") click -> dgUndo execution & DOM render).
   node tools/check/test_stations.js front/parallel */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? "  | " + JSON.stringify(d).slice(0, 300) : "")); if (!c) fails++; };

const clicks = [];
const els = {};
let lastHtml = "";
const timers = [];
function mkStub(overrides) {
  const f = function () { return p; };
  const p = new Proxy(f, {
    get: (t, k) => k in overrides ? overrides[k] : k === "parentNode" || k === "parentElement" ? null : k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : k === "length" ? 0 : k === Symbol.iterator ? function* () {} : p,
    set: (t, k, v) => { overrides[k] = v; if (k === "innerHTML" && String(v).indexOf("dgsec") >= 0) lastHtml = String(v); return true; },
    apply: () => p, construct: () => p, has: () => true,
  });
  return p;
}
const doc = mkStub({
  getElementById(id) { return els[id] || (els[id] = mkStub({ id, innerHTML: "", value: "" })); },
  createElement(tag) { return mkStub({ tag, innerHTML: "" }); },
  addEventListener(ev, fn) { if (ev === "click") clicks.push(fn); },
});

const a = K.app("parallel", {
  window: {
    document: doc,
    setTimeout(fn) { timers.push(fn); return timers.length; },
  }
});
timers.length = 0;
a.run("view = 'diagnose';");
ok(a.run("typeof window.__dgShow === 'function'") && clicks.length > 0, "Parallel Fixer test hook and click listeners are active");

function flush() { while (timers.length) { const fn = timers.shift(); try { fn(); } catch (_) {} } }
function clickAttr(attr, val) {
  const btn = {
    id: "", disabled: false,
    hasAttribute(k) { return k === attr; },
    getAttribute(k) { return k === attr ? String(val) : null; },
    closest(sel) { return sel.indexOf("[" + attr + "]") >= 0 ? btn : null; },
  };
  const ev = { target: btn, preventDefault() {} };
  for (const fn of clicks) fn(ev);
}

function makeRec(status) {
  return {
    snapshot: { id: "s1", cmd: "pkg install x", out: "err\nexit 1", cwd: "", missing: [], at: "2026-12-22T00:00:00Z" },
    cls: { primary: "pkg", contributing: [] },
    checks: [],
    finding: { title: "Missing pkg", summary: "s", causes: [] },
    fixes: [{ title: "Install x", level: "repair", status, undoCmd: "pkg uninstall -y x", tail: "", note: "" }],
    verdict: { ok: true, text: "Fixed and verified: Install x." },
    cases: [],
  };
}

/* 1. Rendered Undo button offered for verified and ran, not undone */
lastHtml = ""; a.run("window.__dgShow(" + JSON.stringify(makeRec("verified")) + ");");
ok(/data-dgundo="0"/.test(lastHtml), "Undo button is rendered for verified fix");
lastHtml = ""; a.run("window.__dgShow(" + JSON.stringify(makeRec("ran")) + ");");
ok(/data-dgundo="0"/.test(lastHtml), "Undo button is rendered for ran fix");
lastHtml = ""; a.run("window.__dgShow(" + JSON.stringify(makeRec("undone")) + ");");
ok(!/data-dgundo="0"/.test(lastHtml), "Undo button is NOT rendered once fix is undone");

/* 2. Successful rollback (exit 0) -> status "undone", verdict cleared, Undo button removed */
lastHtml = "";
a.run("window.__ranCmd = null; busy = false; exec = function (t, cmd, cb) { window.__ranCmd = cmd; cb(0); }; window.__rec1 = " + JSON.stringify(makeRec("verified")) + "; window.__dgShow(window.__rec1);");
clickAttr("data-dgundo", 0); flush();
const rOk = JSON.parse(a.run("JSON.stringify({ cmd: window.__ranCmd, f: window.__rec1.fixes[0], verdict: window.__rec1.verdict })"));
ok(rOk.cmd === "pkg uninstall -y x", "clicking [data-dgundo] executes f.undoCmd via exec", rOk);
ok(rOk.f.status === "undone" && /Undone/.test(rOk.f.note), "successful rollback (exit 0) marks fix undone", rOk.f);
ok(rOk.verdict === null, "successful repair verdict is cleared only after successful rollback", rOk.verdict);
ok(!/data-dgundo="0"/.test(lastHtml), "after successful rollback, Undo button disappears from rendered DOM");

/* 3. Failed rollback (exit 2) -> status "failed", verdict kept, undoCmd kept, Retry Undo still rendered */
lastHtml = "";
a.run("busy = false; exec = function (t, cmd, cb) { cb(2); }; window.__rec2 = " + JSON.stringify(makeRec("verified")) + "; window.__dgShow(window.__rec2);");
clickAttr("data-dgundo", 0); flush();
const rFail = JSON.parse(a.run("JSON.stringify({ f: window.__rec2.fixes[0], verdict: window.__rec2.verdict })"));
ok(rFail.f.status === "failed", "rollback failure (exit 2) marks fix as failed", rFail.f);
ok(/Rollback failed \(exit 2\)/.test(rFail.f.note) && /still be applied/.test(rFail.f.note),
  "rollback failure explains that the repair may still be applied", rFail.f.note);
ok(rFail.verdict && rFail.verdict.ok === true, "rollback failure keeps the successful repair verdict intact", rFail.verdict);
ok(rFail.f.undoCmd === "pkg uninstall -y x", "rollback failure does not discard f.undoCmd", rFail.f);
ok(/data-dgundo="0"/.test(lastHtml), "failed rollback still renders the Undo retry action in DOM");

/* 4. Retrying the failed rollback once exit 0 succeeds */
a.run("exec = function (t, cmd, cb) { cb(0); };");
clickAttr("data-dgundo", 0); flush();
const rRetry = JSON.parse(a.run("JSON.stringify({ status: window.__rec2.fixes[0].status, verdict: window.__rec2.verdict })"));
ok(rRetry.status === "undone" && rRetry.verdict === null, "retrying rollback after failure succeeds and clears verdict", rRetry);

/* 5. Busy Console guard refuses rollback */
a.run("window.__busyCalls = 0; blocks.__job = { id: 'live' }; exec = function () { window.__busyCalls++; }; window.__rec3 = " + JSON.stringify(makeRec("verified")) + "; window.__dgShow(window.__rec3);");
clickAttr("data-dgundo", 0); flush();
ok(a.run("window.__busyCalls") === 0, "rollback refuses to run while the Console is busy");

/* 6. Concurrent Fixer action (in-flight rollback) disables Undo button and refuses second click */
lastHtml = "";
a.run("window.__inFlight = 0; window.__cb = null; blocks.__job = null; exec = function (t, cmd, cb) { window.__inFlight++; window.__cb = cb; }; window.__rec4 = " + JSON.stringify(makeRec("verified")) + "; window.__dgShow(window.__rec4);");
clickAttr("data-dgundo", 0);
const disHtml = lastHtml;
clickAttr("data-dgundo", 0);
ok(a.run("window.__inFlight") === 1 && /data-dgundo="0"[^>]*disabled/.test(disHtml),
  "concurrent rollback click is refused and Undo button is disabled while busyFix >= 0", { calls: a.run("window.__inFlight") });
a.run("window.__cb(0);"); flush();

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
