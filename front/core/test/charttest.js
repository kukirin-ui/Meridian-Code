/* Core's charts run like a tape: the head glides between readings that come unevenly, never jumps, never runs back, never
   leaves the values that were read, and a time without readings is a gap (the owner, S26, 26 December: "no life in the
   timing", one step a second and a straight stroke over the minutes the page was away).   node front/core/test/charttest.js */
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "../web/core-page.js"), "utf8");
const part = src.slice(src.indexOf("  var TAPE = "), src.indexOf("  function lines(cv, series, span) {"));
let clock = 0; const T = new Function("Date", part + "; return { behind: behind, runsAt: runsAt, HOLE: HOLE };")({ now: () => clock });
const at = [], v = [], all = []; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
let next = 0, value = 40, jump = 0, back = 0, out = 0, last = null, lastT = -1, step = 0, holds = 0, seen = 0;
for (clock = 0; clock < 60000; clock += 16) {
  if (clock >= next) { const w = Math.round((value + (rnd() - .5) * 16) * 10) / 10; step = Math.max(step, Math.abs(w - value)); value = w; at.push(clock); v.push(value); all.push([clock, value]); next = clock + 1000 + rnd() * 600; }
  const t = clock - T.behind(at), runs = T.runsAt(at, v, t); if (clock < 8000 || !runs.length) continue;
  const run = runs[runs.length - 1], h = run[run.length - 1]; seen++;
  if (h[0] < t - 1) holds++;
  if (last != null) jump = Math.max(jump, Math.abs(h[1] - last)); if (t < lastT) back++; last = h[1]; lastT = t;
  let k = 0; while (k < at.length - 2 && at[k + 1] <= t) k++;
  if (h[1] < Math.min(v[k], v[k + 1]) - 1e-6 || h[1] > Math.max(v[k], v[k + 1]) + 1e-6) out++;
}
ok(seen > 3000, "the head is there on every frame", seen);
ok(jump < step * 0.03, "no frame moves the head by more than 3 % of the largest step between two readings", { jump: jump, step: step });
ok(back === 0, "the tape never runs back", back); ok(holds === 0, "the head is always at the edge, it never waits for a reading", holds);
ok(out === 0, "the curve never leaves the two readings it runs between", out);
const g = T.runsAt([0, 1000, 2000, 20000, 21000, 22000], [40, 41, 42, 60, 61, 62], 21500);
ok(g.length === 2 && g[0][g[0].length - 1][0] === 2000 && g[1][0][0] === 20000, "a time without readings is a gap, not a stroke", g.map((r) => [r[0][0], r[r.length - 1][0]]));
ok(/mode === "ez" \|\| \(mode === "adv" && panel === "monitor"\)\) && !quiet\(\)/.test(src), "EZ runs its charts too, and they rest when motion is off");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
