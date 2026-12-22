/* kernel/clock's one beat, with a stand-in time and timer: jobs run on their seconds, spread by name, stop, change
   their period, wait while the page is hidden and catch up once when it shows; a hidden page with no job that wants to
   run keeps no timer; a job's error is kept, not thrown.   node tools/check/test_stations.js kernel/clock */
"use strict";
const fs = require("fs"), vm = require("vm"), K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };

function world() {
  let now = 1000000 * 1000 + 250, seq = 0, listeners = {};
  const timers = new Map();
  const FakeDate = { now() { return now; } };
  const document = { hidden: false, addEventListener(t, f) { listeners[t] = f; } };
  const c = { console, document, Date: FakeDate, Math, Number, String, Error, isFinite,
    setTimeout(f, ms) { const id = ++seq; timers.set(id, { f, at: now + ms }); return id; },
    clearTimeout(id) { timers.delete(id); } };
  c.window = c; vm.createContext(c);
  vm.runInContext(fs.readFileSync(K.web("meridian-clock.js"), "utf8"), c, { filename: "meridian-clock.js" });
  /* move time forward ms, firing each timer when its time comes */
  c.pass = function (ms) {
    const end = now + ms;
    for (;;) {
      let next = null;
      for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
      if (!next) break;
      now = next[1].at; timers.delete(next[0]); next[1].f();
    }
    now = end;
  };
  c.timers = () => timers.size;
  c.hide = function (h) { document.hidden = h; if (listeners.visibilitychange) listeners.visibilitychange(); };
  c.now = () => now;
  return c;
}

{
  const w = world(), C = w.MeridianClock, seen = [];
  C.every(1, function (t) { seen.push(t); }, { name: "clock" });
  ok(w.timers() === 1, "one job sets the one timer");
  w.pass(750);
  ok(seen.length === 1 && seen[0] % 1000 === 0, "the first beat lands on the wall clock's second", seen);
  w.pass(5000);
  ok(seen.length === 6 && seen.every(t => t % 1000 === 0), "then every second, on the second", seen);
  ok(new Set(seen).size === seen.length, "never twice in one second");
}
{
  const w = world(), C = w.MeridianClock; let a = 0, b = 0;
  C.every(1, () => a++, { name: "a" });
  C.every(5, () => b++, { name: "b" });
  w.pass(20000);
  ok(a === 20 && b === 4, "a 5-second job runs on every fifth beat of the same clock", [a, b]);
  ok(w.timers() === 1, "two jobs, still one timer");
}
{
  const w = world(), C = w.MeridianClock, firsts = {};
  ["core.health", "core.ports", "deck.pulse", "chat.speak", "gaming.load", "aurora.idle", "watch.pull", "labs.poll"].forEach(function (n) {
    C.every(10, function (t) { if (!firsts[n]) firsts[n] = Math.floor(t / 1000) % 10; }, { name: n });
  });
  w.pass(12000);
  ok(new Set(Object.values(firsts)).size > 3, "jobs of the same period are spread over the seconds by their name", JSON.stringify(firsts));
}
{
  const w = world(), C = w.MeridianClock; let n = 0;
  const j = C.every(1, () => n++, { name: "x" });
  w.pass(3000); j.stop(); w.pass(5000);
  ok(n === 3 && w.timers() === 0, "a stopped job stops, and with no job left no timer is set", [n, w.timers()]);
}
{
  const w = world(), C = w.MeridianClock; let n = 0;
  const j = C.every(1, () => n++, { name: "x" });
  w.pass(4000); j.setEvery(2); n = 0; w.pass(10000);
  ok(n === 5, "a job can change how often it runs", n);
}
{
  const w = world(), C = w.MeridianClock; let shown = 0, always = 0;
  C.every(1, () => shown++, { name: "shown" });
  C.every(1, () => always++, { name: "always", hidden: true });
  w.pass(2000); w.hide(true); const s0 = shown; w.pass(10000);
  ok(shown === s0 && always === 12, "a hidden page runs only what asked to run while hidden", [shown, always]);
}
{
  const w = world(), C = w.MeridianClock; let n = 0;
  C.every(10, () => n++, { name: "health" });
  w.pass(11000); const n0 = n; w.hide(true);
  ok(w.timers() === 0, "a hidden page with no job that wants it keeps no timer at all");
  w.pass(60000); w.hide(false);
  ok(n === n0 + 1, "back on screen, a job whose turn passed runs once at once", [n0, n]);
  ok(w.timers() === 1, "and the beat goes on");
}
{
  const w = world(), C = w.MeridianClock; let n = 0;
  C.after(3, () => n++, { name: "once" });
  w.pass(10000);
  ok(n === 1 && C.roster().length === 0, "after(): once, then gone from the roster", [n, C.roster().length]);
}
{
  const w = world(), C = w.MeridianClock; let later = 0;
  C.every(1, () => { throw new Error("broken"); }, { name: "bad" });
  C.every(1, () => later++, { name: "good" });
  w.pass(3000);
  const r = C.roster().find(x => x.name === "bad");
  ok(r.errors === 3 && r.lastError === "broken" && later === 3, "a job's error is kept on the roster and does not stop the others", JSON.stringify(r));
}
{
  const w = world(), C = w.MeridianClock; let n = 0;
  C.every(5, () => n++, { name: "now", now: true });
  ok(n === 1, "now: runs once at once");
  let threw = 0;
  try { C.every(0.2, () => 0, { name: "fast" }); } catch (e) { threw++; }
  try { C.every(1, () => 0, {}); } catch (e) { threw++; }
  ok(threw === 1 && C.roster().some(x => x.name === "fast" && x.every === 1), "a period is rounded up to whole seconds; a job without a name is refused", threw);
}

{
  /* the callers: a job without a name is refused with an exception, so a page that forgets it stops right there. Until 4.0.8
     three did (Connect Termux in every app, and Start, Stop and Build index of the search in Chat) */
  const path = require("path"), root = path.resolve(__dirname, "..", "..", ".."), bad = []; let calls = 0;
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (/^(found|node_modules|build|test|third)$/.test(e.name) || e.name.startsWith(".")) continue; const p = path.join(d, e.name);
    if (e.isDirectory()) { walk(p); continue; } if (!/\.(js|html)$/.test(e.name) || !/[\\/]web[\\/]/.test(p) || e.name === "meridian-clock.js") continue;
    const t = fs.readFileSync(p, "utf8"), rx = /Clock\.(every|after)\(/g; let m;
    while ((m = rx.exec(t))) {
      let i = m.index + m[0].length, deep = 1, q = ""; const from = i;
      for (; i < t.length && deep > 0; i++) { const c = t[i]; if (q) { if (c === "\\") i++; else if (c === q) q = ""; } else if (c === '"' || c === "'" || c === "`") q = c; else if (c === "/" && t[i + 1] === "*") i = t.indexOf("*/", i) + 1; else if ("([{".includes(c)) deep++; else if (")]}".includes(c)) deep--; }
      calls++; if (!/\bname\s*:/.test(t.slice(Math.max(from, i - 220), i))) bad.push(path.relative(root, p) + ":" + t.slice(0, m.index).split("\n").length);
    } } })(root);
  ok(calls > 20 && !bad.length, calls + " jobs on the pages have a name", bad.join(", "));
}

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
