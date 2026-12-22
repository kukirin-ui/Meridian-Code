/* a long text must not hold the page: every expression of Chat's turn, the lesson reader and the Fixer's language guess, taken from
   the source, on long runs of one thing. The time may grow with the text, never with its cube or worse: a reply of 8,000 blank
   lines once stopped Chat for seconds. A slow phone is slow for the short text too, so the two are compared.
   node agent/turn/test/longtexttest.js */
"use strict";
const fs = require("fs"), path = require("path"), ROOT = path.resolve(__dirname, "../../..");
const acorn = require(path.join(ROOT, "tools/node_modules/acorn"));
let fails = 0; const ok = (c, n) => { if (!c) { fails++; console.log("FAIL " + n); } };
const runs = (n) => ["\n", " ", "\t", "a", "a.", "/a", "1", "-", "*", "f(", "iVBORw0KGgoAAA", "ab "].map((s) => s.repeat(Math.ceil(n / s.length)) + "x");
const took = (x, t) => { let best = 1e9; for (let i = 0; i < 2; i++) { const a = process.cpuUsage().user; x.test(t); best = Math.min(best, (process.cpuUsage().user - a) / 1000); } return best; };
let n = 0;
for (const f of ["agent/turn/web/chat-agent-turn.js", "library/card/web/chat-library-card.js", "fixer/flow/web/meridian-diag-code.js", "voice/aurora/web/meridian-door.js"]) {
  const s = fs.readFileSync(path.join(ROOT, f), "utf8");
  (function walk(o) {
    if (!o || typeof o !== "object") return; if (Array.isArray(o)) return o.forEach(walk);
    if (o.type === "Literal" && o.regex) {
      const x = new RegExp(o.regex.pattern, o.regex.flags.replace(/[gy]/g, "")), short = runs(1500), long = runs(6000); n++;
      for (let i = 0; i < short.length; i++) { const a = took(x, short[i]), b = took(x, long[i]); if (b > Math.max(a, 3) * 30) { ok(false, f + ":" + s.slice(0, o.start).split("\n").length + " " + JSON.stringify(short[i].slice(0, 6)) + " " + a.toFixed(1) + " ms, four times as long " + b.toFixed(1) + " ms: " + o.regex.pattern.slice(0, 80)); break; } }
    }
    for (const k in o) if (k !== "regex") walk(o[k]);
  })(acorn.parse(s, { ecmaVersion: 2022 }));
}
ok(n > 200, "only " + n + " expressions were read");
const L = new RegExp(/const LESSON_RE = \/(.+)\/gmi;/.exec(fs.readFileSync(path.join(ROOT, "library/card/web/chat-library-card.js"), "utf8"))[1], "gmi");
ok(("ok\n\n - **LESSON (termux): use pkg\nLESSON:\n next line\nno lesson here".match(L) || []).length === 2, "lessons are still found, with a mark, a branch, or their words on the next line");
console.log(fails ? fails + " failed" : "all passed: " + n + " expressions"); process.exit(fails ? 1 : 0);
