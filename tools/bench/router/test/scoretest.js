/* The router's measuring stick proves itself, no model:   node tools/bench/router/test/scoretest.js
   1 cases.json's shape: at least 120 requests, at least 15 for each of the 8 routes, English and Croatian, no duplicates, the ambiguous
     ones name a second acceptable route that is a real route and not their own
   2 no held-out request is also one of the router's EXAMPLES (compared lower-cased, without punctuation) or a near copy
     of one (word overlap 0.4 or more), taken from MeridianDoor on Parallel's page, or said plainly when it is not there
   3 the scorer: the stand-in (chat for everything) gives the summary line this file implies; a perfect router gives
     N/N and no confusions; a router that throws or answers nonsense is counted wrong, never crashes the scorer;
     by rule/embed/model are counted from the answers
   Whole test at most 30 s (the owner's rule). */
"use strict";
const S = require("../score.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 600) : "")); if (!c) fails++; };
const deadline = setTimeout(() => { console.log("FAIL the score test took more than 30 s"); process.exit(1); }, 30000);
const ROUTES = ["codegen", "forge", "coder", "fixer", "lab", "media", "web", "chat"];
const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}~\/]+/gu, " ").trim();

(async function () {
  /* 1 shape */
  const d = S.cases(), C = d.cases;
  ok(JSON.stringify(d.routes) === JSON.stringify(ROUTES), "the 8 routes, in the router's order", d.routes);
  const N = C.length, per = (r) => C.filter((c) => c.route === r).length;
  ok(N >= 120 && ROUTES.every((r) => per(r) >= 15), N + " requests, at least 15 per route (" + ROUTES.map((r) => r + " " + per(r)).join(", ") + ")");
  ok(C.every((c) => typeof c.text === "string" && c.text.trim().length >= 3 && (c.lang === "en" || c.lang === "hr")), "every request has its text and its language");
  const hr = C.filter((c) => c.lang === "hr").length;
  ok(hr >= 40 && N - hr >= 40 && ROUTES.every((r) => C.some((c) => c.route === r && c.lang === "hr") && C.some((c) => c.route === r && c.lang === "en")), "English and Croatian in every route (" + (N - hr) + " en, " + hr + " hr)");
  ok(new Set(C.map((c) => norm(c.text))).size === N, "no request twice");
  const amb = C.filter((c) => c.also);
  ok(amb.length >= 5 && amb.every((c) => ROUTES.indexOf(c.also) >= 0 && c.also !== c.route), amb.length + " ambiguous requests, each with a second real route");
  ok(C.every((c) => !/\b(alen|požun|kukirin)\b/i.test(c.text)) && C.every((c) => !/https?:\/\/(?!([a-z]+\.)?example\.(com|org|net|dev|hr|de))/.test(c.text)), "no personal data; links only to example domains");

  /* 2 held out from the examples */
  let page = null;
  try { page = S.load(); } catch (e) { console.log("note Parallel's page did not start here: " + e.message); }
  const ex = page && page.examples;
  if (!ex) console.log("note MeridianDoor.EXAMPLES is not on Parallel's page yet: the held-out check runs when the router lands");
  else {
    const all = new Set(); Object.keys(ex).forEach((r) => (ex[r] || []).forEach((t) => all.add(norm(t))));
    const clash = C.filter((c) => all.has(norm(c.text)));
    ok(clash.length === 0, "no held-out request is also an example (" + all.size + " examples)", clash.map((c) => c.text));
    /* and none is a near copy: word overlap (Jaccard over words of 3+ letters) under 0.4 with every example, so the
       score measures meaning, not memory */
    const tok = (t) => new Set(String(t).toLowerCase().match(/[\p{L}\p{N}_~\/]{3,}/gu) || []);
    const exs = []; Object.keys(ex).forEach((r) => (ex[r] || []).forEach((t) => exs.push(tok(t))));
    const near = C.map((c) => { const a = tok(c.text); let best = 0; exs.forEach((b) => { let n = 0; a.forEach((w) => { if (b.has(w)) n++; }); best = Math.max(best, n / Math.max(1, a.size + b.size - n)); }); return { t: c.text, j: best }; }).filter((x) => x.j >= 0.4);
    ok(near.length === 0, "no held-out request is a near copy of an example (word overlap under 0.4)", near);
  }

  /* 3 the scorer */
  const stand = await S.score(S.STAND_IN, d);
  const want = (r) => C.filter((c) => c.route === r && (r === "chat" || c.also === "chat")).length;
  const total = ROUTES.reduce((n, r) => n + want(r), 0);
  const line = S.summary(stand, d.routes);
  const expect = "routed " + total + "/" + N + " (" + ROUTES.map((r) => r + " " + want(r) + "/" + per(r)).join(", ") + ") · by rule 0, embed 0, model 0 · median ";
  ok(line.indexOf(expect) === 0 && / median \d+ ms$/.test(line), "the stand-in's summary line: " + line, expect);
  const conf = S.confusions(stand), counts = conf.map((l) => Number(/  (\d+)  e\.g\. "/.exec(l)[1]));
  ok(conf.length === 7 && conf.every((l) => / → chat  \d+  e\.g\. "/.test(l)) && counts.every((c, i) => i === 0 || counts[i - 1] >= c) && counts.reduce((a, b) => a + b, 0) === N - total,
    "its confusions: one line per wrong pair, the biggest first, adding up to the misses", conf);

  const perfect = await S.score((t) => Promise.resolve({ route: C.find((c) => c.text === t).route, by: "embed", score: 0.9, margin: 0.2 }), d);
  const full = "routed " + N + "/" + N + " (" + ROUTES.map((r) => r + " " + per(r) + "/" + per(r)).join(", ") + ") · by rule 0, embed " + N + ", model 0 · median ";
  ok(S.summary(perfect, d.routes).indexOf(full) === 0 && / median \d+ ms$/.test(S.summary(perfect, d.routes)) && S.confusions(perfect).length === 0, "a perfect router: " + N + "/" + N + ", all by embed, no confusions", S.summary(perfect, d.routes));

  let n = 0;
  const odd = await S.score(() => { n++; if (n % 3 === 0) throw new Error("boom"); return n % 3 === 1 ? { route: 42 } : Promise.resolve(null); }, d);
  ok(odd.every((x) => !x.ok && x.got === "error") && odd.filter((x) => x.error === "boom").length === Math.floor(N / 3) && new RegExp("^routed 0/" + N + " ").test(S.summary(odd, d.routes)), "a router that throws or answers nonsense: counted wrong, the scorer goes on");

  const amb1 = await S.score((t) => { const c = C.find((x) => x.text === t); return { route: c.also || c.route, by: "model" }; }, d);
  ok(amb1.every((x) => x.ok) && new RegExp("by rule 0, embed 0, model " + N + " ").test(S.summary(amb1, d.routes)), "an ambiguous request's second route counts as right");

  const slow = await S.score(() => new Promise(() => { }), { routes: d.routes, cases: C.slice(0, 1) }, 0.2);
  ok(slow[0].got === "error" && /no answer in 0.2 s/.test(slow[0].error), "a router that never answers is stopped and counted wrong", slow[0]);

  clearTimeout(deadline);
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
