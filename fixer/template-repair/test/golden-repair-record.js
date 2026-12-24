/* Writes src/test/resources/golden-repair.json anew from the page's engine: the same 108 broken programs, each repair run for real in this
   machine's own tools where the recording does not have that program's result yet. Not a test: run it only when a change to the engine is meant
   to change its answers, read what it says changed, and give the reason in the commit.
     node fixer/template-repair/test/golden-repair-record.js [--write]      (needs python3, node, cc, c++, go, rustc, ruby, tsc, bash) */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto"), K = require("../../../tools/check/testkit.js");
const FILE = path.join(__dirname, "../src/test/resources/golden-repair.json"), g = JSON.parse(fs.readFileSync(FILE, "utf8"));
const Box = require(path.join(K.root, "fixer/autofeed/test/_localsandbox.js")), store = {};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const key = (files) => crypto.createHash("sha256").update(files.map((f) => f.path + "\u0000" + f.text).join("\u0001")).digest("hex").slice(0, 24);
let now = null, fresh = 0; const used = {};
async function one(files) {
  const k = key(files);
  if (!g.runs[k]) {
    const r = await Box.verify(now, files); fresh++;
    g.runs[k] = { pass: r.pass, out: r.out, err: r.err, exit: r.exit, timedOut: r.timedOut, phase: r.phase, diff: r.diff };
  }
  used[k] = 1; const r = g.runs[k]; return Object.assign({}, r, { why: r.diff });
}
MeridianEngines.answer("run", "code", async (q) => {
  if (!q.tries) { const r = await one(q.files); return Object.assign({ verdict: r.pass ? "pass" : "fail" }, r); }
  const tried = [];
  for (let n = 0; n < q.tries.length; n++) {
    const r = await one(q.files.map((f) => q.tries[n].filter((x) => x.path === f.path)[0] || f).map((f) => ({ path: f.path, text: f.text })));
    tried.push(Object.assign({ n }, r)); if (r.pass) break;
  }
  return { verdict: "read", tried };
});
require(K.web("meridian-struct.js")); require(K.web("meridian-repair.js"));
const R = globalThis.MeridianRepair, short = (v) => JSON.stringify(v);
(async () => {
  let changed = 0, fixedWas = 0, fixedIs = 0;
  for (let i = 0; i < g.cases.length; i++) {
    const rec = g.cases[i], c = rec.case, was = short(rec), like = Object.assign({}, c, { cards: rec.cards, lessons: rec.lessons });
    now = c;
    rec.localize = R.localize(c, c.error).map((h) => ({ file: h.file, line: h.line, w: h.w }));
    rec.errClass = R.errClass(c.error); rec.budget = R.budgetFor(c);
    const before = rec.candidates.length; rec.candidates = R.candidates(like, c.error).map((x) => [x.file, x.line, x.desc, x.pattern, key(x.files)]);
    let says = before !== rec.candidates.length ? "candidates " + before + " -> " + rec.candidates.length : "";
    if (rec.repair) {
      const tries = [], old = rec.repair.res;
      const r = await R.repair(c, Object.assign({}, rec.repair.opts, { onTry: (t) => { const x = Object.assign({}, t); delete x.ms; tries.push(x); } })); delete r.ms;
      fixedWas += old.ok ? 1 : 0; fixedIs += r.ok ? 1 : 0;
      if (old.ok !== r.ok || old.tries !== r.tries) says += (says ? "; " : "") + (old.ok ? "fixed" : "not fixed") + " in " + old.tries + " -> " + (r.ok ? "fixed" : "not fixed") + " in " + r.tries;
      rec.repair.tries = JSON.parse(short(tries)); rec.repair.res = JSON.parse(short(r));
    }
    rec.priors = JSON.parse(store["md-tpl-priors"] || Object.values(store)[0] || "{}");
    if (short(rec) !== was) { changed++; if (says) console.log(i + " " + c.id + ": " + says); }
  }
  Object.keys(g.runs).forEach((k) => { if (!used[k]) delete g.runs[k]; });
  console.log(changed + " of " + g.cases.length + " cases differ; fixed " + fixedWas + " -> " + fixedIs + "; " + fresh + " new runs");
  if (process.argv.includes("--write")) fs.writeFileSync(FILE, short(g) + "\n");
})().catch((e) => { console.error(e); process.exit(1); });
