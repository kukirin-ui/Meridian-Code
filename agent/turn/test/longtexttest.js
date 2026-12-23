/* a long text must not hold the page: every expression of Chat's turn, the lesson reader, the Fixer, and every file repaired for
   slow expressions, taken from the source, on long runs of one thing: a reply of 8,000 blank lines once stopped Chat for
   seconds. Four times the text may take sixteen times as long (its square) only while that is still short, 400 ms; faster
   growth, or more time, is a fault. Until 2026-12-23 the limit stood exactly at the square, so the same expression passed on
   one machine and failed on the phone. A slow phone is slow for the short text too, so the two are compared.
   node agent/turn/test/longtexttest.js */
"use strict";
const fs = require("fs"), path = require("path"), ROOT = path.resolve(__dirname, "../../..");
const acorn = require(path.join(ROOT, "tools/node_modules/acorn"));
let fails = 0; const ok = (c, n) => { if (!c) { fails++; console.log("FAIL " + n); } };
const runs = (n) => ["\n", " ", "\t", "a", "a.", "/a", "1", "-", "*", "f(", "iVBORw0KGgoAAA", "ab ", "<", "`", "["].map((s) => s.repeat(Math.ceil(n / s.length)) + "x");
const short = runs(1500), long = runs(6000);
const took = (x, t) => { let best = 1e9; for (let i = 0; i < 2; i++) { const a = process.cpuUsage().user; x.test(t); best = Math.min(best, (process.cpuUsage().user - a) / 1000); } return best; };
const FILES = [
  "agent/actions/web/chat-agent-actions.js",
  "agent/coder/web/meridian-coder.js",
  "agent/turn/web/chat-agent-turn.js",
  "agent/turn/web/cognitive.js",
  "engine/adapter-manager/web/meridian-adapters.js",
  "engine/bench-runner/web/model-lab.js",
  "engine/model-catalog/web/chat-engine-model-catalog.js",
  "engine/port-preset/web/ports-page.js",
  "engine/router/web/chat-engine-router.js",
  "fetch/fetch-page/web/chat-fetch-fetch-page.js",
  "fetch/fetch-page/web/meridian-research.js",
  "fixer/code/web/meridian-codegen.js",
  "fixer/code/web/meridian-forge.js",
  "fixer/error-facts/web/meridian-error-facts.js",
  "fixer/flow/web/meridian-diag-code.js",
  "fixer/flow/web/meridian-diag-fix.js",
  "fixer/flow/web/meridian-diag-methods.js",
  "fixer/repro/web/meridian-repro.js",
  "fixer/template-repair/web/meridian-repair.js",
  "fixer/trace-debug/web/meridian-debug.js",
  "front/nullcloud/web/nullcloud-studio.js",
  "front/shell/web/meridian-deck.js",
  "front/steps/web/meridian-steps.js",
  "lab/android/web/modules/android-lab/meridian-android-eng.js",
  "lab/android/web/modules/android-lab/meridian-android-lab.js",
  "lab/lab/web/meridian-android-gen.js",
  "lab/lab/web/meridian-labs-knowledge.js",
  "lab/lab/web/meridian-labs-runner.js",
  "library/card-search/web/meridian-cards.js",
  "library/card/web/chat-library-card.js",
  "library/learn-gate/web/meridian-learn.js",
  "media/diagram/web/meridian-diagram.js",
  "media/diagram/web/meridian-mermaid.js",
  "media/render/web/meridian-render.js",
  "voice/aurora/web/meridian-door.js",
  "voice/aurora/web/meridian-plan.js",
  "voice/speak/web/meridian-voice.js"
];
let n = 0;
const seen = new Set();
for (const f of FILES) {
  const s = fs.readFileSync(path.join(ROOT, f), "utf8");
  (function walk(o) {
    if (!o || typeof o !== "object") return; if (Array.isArray(o)) return o.forEach(walk);
    if (o.type === "Literal" && o.regex) {
      n++;
      const key = o.regex.pattern + "/" + o.regex.flags;
      if (seen.has(key)) return;
      seen.add(key);
      const x = new RegExp(o.regex.pattern, o.regex.flags.replace(/[gy]/g, ""));
      for (let i = 0; i < long.length; i++) {
        const a0 = process.cpuUsage().user; x.test(long[i]); const ms0 = (process.cpuUsage().user - a0) / 1000;
        if (ms0 <= 45) continue;
        const a = took(x, short[i]), b = took(x, long[i]);
        if (b > Math.max(a, 3) * 24 || b > 400) { ok(false, f + ":" + s.slice(0, o.start).split("\n").length + " " + JSON.stringify(short[i].slice(0, 6)) + " " + a.toFixed(1) + " ms, four times as long " + b.toFixed(1) + " ms: " + o.regex.pattern.slice(0, 80)); break; }
      }
    }
    for (const k in o) if (k !== "regex") walk(o[k]);
  })(acorn.parse(s, { ecmaVersion: 2022 }));
}
ok(n > 1000, "only " + n + " expressions were read");
const L = new RegExp(/const LESSON_RE = \/(.+)\/gmi;/.exec(fs.readFileSync(path.join(ROOT, "library/card/web/chat-library-card.js"), "utf8"))[1], "gmi");
ok(("ok\n\n - **LESSON (termux): use pkg\nLESSON:\n next line\nno lesson here".match(L) || []).length === 2, "lessons are still found, with a mark, a branch, or their words on the next line");
console.log(fails ? fails + " failed" : "all passed: " + n + " expressions"); process.exit(fails ? 1 : 0);
