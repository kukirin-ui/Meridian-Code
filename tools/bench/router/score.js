#!/usr/bin/env node
/* tools/bench/router/score.js: the router's measuring stick (CLAUDE2-TASKS-2 step 2).
   Loads Parallel's page the way tools/check/testkit.js K.app does, sends each held-out request of cases.json to
   MeridianDoor.pick(text) (voice/aurora/web/meridian-door.js) and prints

     routed X/120 (codegen a/15, forge b/15, ...) · by rule r, embed e, model m · median N ms

   then the confusions (right route → what the router said, how often, with an example). A request counts as routed
   when the router's route is its route, or its second acceptable route ("also") for the ambiguous ones.
   Until MeridianDoor.pick is on the page, a stand-in that answers chat for everything is scored instead, and the
   output says so.

     node tools/bench/router/score.js [--stand-in] [--out results.json] [--timeout-s 30] [--embed-url URL [--sweep]]

   --embed-url http://127.0.0.1:8084 points the door's "embed" job at a running embedding server (the phone's 8084,
   Qwen3-Embedding) instead of Core, so meaning is measured for real; the model job is not reachable that way, so an
   unsure request keeps its closest meaning. --sweep then scores every threshold and margin pair (each request is
   embedded once) and prints the best, for MeridianDoor.tune (docs/history/reviews/ROUTER-REVIEW.md 8).

   On the phone the router reaches Core's embedding model (8084, reranker 8085) and a chat model; here the page's
   stand-in browser has whatever the router falls back to without them. */
"use strict";
const fs = require("fs"), path = require("path");
const CASES = path.join(__dirname, "cases.json");

function cases() { return JSON.parse(fs.readFileSync(CASES, "utf8")); }

/* the stand-in: every request to chat, as the task says, until the router exists */
const STAND_IN = (text) => Promise.resolve({ route: "chat", score: 0, by: "stand-in", margin: 0 });

/* Parallel's page, as testkit's K.app starts it; its MeridianRoute.pick, or null */
function load(embedUrl) {
  const K = require(path.join(__dirname, "..", "..", "check", "testkit.js"));
  const app = K.app("parallel");
  if (embedUrl) app.ctx.MeridianJobs = embedJobs(embedUrl);
  const R = app.ctx.MeridianDoor || app.ctx.MeridianRoute;   /* voice/aurora/web/meridian-door.js */
  return { pick: R && typeof R.pick === "function" ? R.pick.bind(R) : null, examples: R && R.EXAMPLES || null, ctx: app.ctx };
}

/* the door's jobs, with "embed" sent to a running OpenAI-style embedding server; every text is embedded once */
function embedJobs(url) {
  const memo = new Map(), base = String(url).replace(/\/+$/, "");
  const one = (texts) => fetch(base + "/v1/embeddings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: texts }) })
    .then((r) => r.json()).then((j) => j.data.map((x) => x.embedding));
  return {
    available: () => true, words: (t) => t,
    model: (job, p, body) => {
      if (job !== "embed") return Promise.resolve({ ok: false, text: "" });
      const miss = body.input.filter((t) => !memo.has(t));
      return (miss.length ? one(miss).then((v) => { miss.forEach((t, i) => memo.set(t, v[i])); }) : Promise.resolve())
        .then(() => ({ ok: true, text: JSON.stringify({ data: body.input.map((t) => ({ embedding: memo.get(t) })) }) }), (e) => ({ ok: false, text: String(e && e.message || e) }));
    }
  };
}

function median(xs) {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/* score(pick, data) -> results, one per case: { text, route, also, got, by, score, margin, ok, ms, error } */
async function score(pick, data, timeoutS) {
  const out = [];
  for (const c of data.cases) {
    const t0 = process.hrtime.bigint();
    let r, error = "";
    try {
      r = await Promise.race([Promise.resolve().then(() => pick(c.text)), new Promise((_, no) => setTimeout(() => no(new Error("no answer in " + (timeoutS || 30) + " s")), (timeoutS || 30) * 1000).unref())]);
    } catch (e) { error = String(e && e.message || e); r = null; }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const got = r && typeof r.route === "string" ? r.route : "error";
    out.push({ text: c.text, lang: c.lang, route: c.route, also: c.also || "", got: got, by: r && r.by || "", why: r && r.why || "", score: r && r.score, margin: r && r.margin,
      ok: got === c.route || (!!c.also && got === c.also), ms: Math.round(ms * 10) / 10, error: error });
  }
  return out;
}

function summary(results, routes) {
  const per = routes.map((r) => { const mine = results.filter((x) => x.route === r); return r + " " + mine.filter((x) => x.ok).length + "/" + mine.length; });
  const by = (k) => results.filter((x) => x.by === k).length;
  return "routed " + results.filter((x) => x.ok).length + "/" + results.length + " (" + per.join(", ") + ")" +
    " · by rule " + by("rule") + ", embed " + by("embed") + ", model " + by("model") +
    ["verb", "words", "default"].filter((k) => by(k)).map((k) => ", " + k + " " + by(k)).join("") +
    " · median " + Math.round(median(results.map((x) => x.ms))) + " ms";
}

/* the wrong answers, grouped: "coder → codegen  3  e.g. "add a --verbose flag ..."" */
function confusions(results) {
  const g = {};
  results.filter((x) => !x.ok).forEach((x) => { const k = x.route + " → " + x.got; (g[k] = g[k] || []).push(x); });
  return Object.keys(g).sort((a, b) => g[b].length - g[a].length || (a < b ? -1 : 1))
    .map((k) => k + "  " + g[k].length + "  e.g. \"" + g[k][0].text.replace(/\s+/g, " ").slice(0, 70) + "\"" + (g[k][0].error ? " (" + g[k][0].error + ")" : ""));
}

async function main() {
  const a = process.argv.slice(2), opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : ""; };
  const data = cases();
  let pick = null, note = "";
  const embedUrl = opt("--embed-url");
  let door = null;
  if (a.indexOf("--stand-in") < 0) { door = load(embedUrl); pick = door.pick; }
  if (!pick) { pick = STAND_IN; note = a.indexOf("--stand-in") >= 0 ? "stand-in (asked for): every request goes to chat" : "stand-in: MeridianDoor.pick is not on Parallel's page yet, so every request goes to chat"; }
  if (note) console.log(note);
  const res = await score(pick, data, Number(opt("--timeout-s")) || 30);
  const line = summary(res, data.routes);
  console.log(line);
  const conf = confusions(res);
  if (conf.length) { console.log("confusions (right → said):"); conf.forEach((c) => console.log("  " + c)); }
  if (embedUrl && a.indexOf("--sweep") >= 0 && door && door.ctx.MeridianDoor) {
    /* without a model here the route of an unsure request is its closest meaning at any threshold; what the operating point
       decides is which answers are trusted and which are asked of the model. A wrong trusted answer costs more than a model
       call, so the cost is wrong + unsure / 4 */
    const D = door.ctx.MeridianDoor, keep = D.tune(), rows = [];
    for (const th of [0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]) for (const mg of [0, 0.01, 0.02, 0.03, 0.05, 0.08]) {
      D.tune(th, mg); const r = await score(pick, data, 30), sure = r.filter((x) => x.by === "embed" && !/not by much/.test(x.why));
      rows.push({ th, mg, sure: sure.length, wrong: sure.filter((x) => !x.ok).length, unsure: r.filter((x) => x.by === "embed" && /not by much/.test(x.why)).length });
    }
    D.tune(keep.threshold, keep.margin);
    rows.sort((x, y) => (x.wrong + x.unsure / 4) - (y.wrong + y.unsure / 4));
    console.log("sweep (threshold margin → trusted, of them wrong, unsure ones that would ask the model):");
    rows.slice(0, 8).forEach((r) => console.log("  " + r.th.toFixed(2) + " " + r.mg.toFixed(2) + " → trusted " + r.sure + ", wrong " + r.wrong + ", ask the model " + r.unsure));
    console.log("set the best with MeridianDoor.tune(threshold, margin) in voice/aurora/web/meridian-door.js (CFG)");
  }
  const out = opt("--out");
  if (out) fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), standIn: !!note, summary: line, results: res }, null, 1) + "\n");
}

module.exports = { cases, score, summary, confusions, load, STAND_IN };
if (require.main === module) main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
