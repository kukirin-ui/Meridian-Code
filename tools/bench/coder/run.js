#!/usr/bin/env node
/* tools/bench/coder/run.js: the Coder bench. Each case's project is copied to a fresh temporary home, the Coder
   (agent/coder/web/meridian-coder.js) works on it with mode "all", a real shell and an OpenAI-compatible model
   (llama-server), and then the case's hidden verify.sh judges the result. The Coder never sees verify.sh.

     node tools/bench/coder/run.js [--case <id>[,<id>...]] [--url http://127.0.0.1:8080] [--judge-url <url>]
                                   [--model <name>] [--out <file.json>] [--case-minutes 20] [--keep]
                                   [--career-context off|on] [--career-context-file <file>]
     node tools/bench/coder/run.js --compare <off.json> <on.json>

   --url         the model that plans and edits (the router's agent job); default http://127.0.0.1:8080
   --judge-url   the model that reviews the diff (judge job); default the same as --url (the phone's 8082 when it runs)
   --out         default ~/.meridian/state/bench-coder/<yyyymmdd-hhmm>.json; results never go into the repository
   --career-context       default off; on adds the exact Career text from --career-context-file to the Coder's cards
   --career-context-file  a UTF-8 snapshot of the Career Library context; required with --career-context on
   --compare              compare two result files (OFF first, ON second); refuses them unless the run conditions and cases match
   A case whose language tool is missing (python3, node, sh, javac and java, cc), or a tool it names in case.json's
   needs (radare2, jadx, java…), is skipped and said ("skipped: needs radare2"), never failed. A case with a setup
   (the reverse-engineering cases re01-re06) builds its compiled files into the project copy first, from its hidden/
   folder that the Coder never sees.

   Used by tools/bench/coder/test/benchtest.js through run(opts) with a scripted ask, the way codertest.js drives a
   session. Node and python3 only, plus javac or cc when a case needs them: runs in Termux. */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");

const REPO = path.resolve(__dirname, "..", "..", "..");
const CASES = path.join(__dirname, "cases");
const LANGS = ["python", "javascript", "shell", "java", "c"];
const SHORT = { python: "python", javascript: "js", shell: "shell", java: "java", c: "c" };
const NEEDS = { python: ["python3"], javascript: ["node"], shell: ["sh"], java: ["javac", "java"], c: ["cc"] };

function load() {
  if (globalThis.MeridianCoder) return globalThis.MeridianCoder;
  globalThis.window = globalThis;
  /* what Parallel's page has when the Coder runs there: the page registry, the family's Ochiai, fixer/code's repo map
     (the ranked MAP) and fixer/template-repair (the learned fixes tried before a model edits); then the Coder */
  ["kernel/page/web/meridian-page.js", "library/search/web/meridian-struct.js", "fixer/code/web/meridian-code-engine.js",
    "fixer/template-repair/web/meridian-repair.js", "kernel/model-tools/web/meridian-tools.js", "agent/coder/web/meridian-coder.js"].forEach((f) => require(path.join(REPO, f)));
  return globalThis.MeridianCoder;
}

function args(argv) {
  const o = { url: "http://127.0.0.1:8080", judgeUrl: "", model: "", cases: null, out: "", minutes: 20, keep: false, careerContext: "off", careerContextFile: "", compare: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => { if (i + 1 >= argv.length) throw new Error(a + " needs a value"); return argv[++i]; };
    if (a === "--case") o.cases = v().split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--url") o.url = v();
    else if (a === "--judge-url") o.judgeUrl = v();
    else if (a === "--model") o.model = v();
    else if (a === "--out") o.out = v();
    else if (a === "--case-minutes") o.minutes = Number(v()) || 20;
    else if (a === "--keep") o.keep = true;
    else if (a === "--career-context") { o.careerContext = v(); if (["off", "on"].indexOf(o.careerContext) < 0) throw new Error("--career-context must be off or on"); }
    else if (a === "--career-context-file") o.careerContextFile = v();
    else if (a === "--compare") o.compare = [v(), v()];
    else if (a === "-h" || a === "--help") o.help = true;
    else throw new Error("unknown option " + a);
  }
  return o;
}

function listCases(only) {
  const all = fs.readdirSync(CASES).filter((d) => fs.existsSync(path.join(CASES, d, "case.json"))).sort();
  if (!only) return all;
  only.forEach((c) => { if (all.indexOf(c) < 0) throw new Error("no case " + c); });
  return all.filter((c) => only.indexOf(c) >= 0);
}

const hasTool = {};
function have(tool) {
  if (!(tool in hasTool)) hasTool[tool] = cp.spawnSync("sh", ["-c", "command -v " + tool], { stdio: "ignore" }).status === 0;
  return hasTool[tool];
}

/* a shell command with HOME set to the case's temporary home; never throws */
function sh(cmd, home, cwd, maxMs) {
  return new Promise(function (res) {
    cp.exec(cmd, { shell: "/bin/sh", cwd: cwd || home, env: Object.assign({}, process.env, { HOME: home }), timeout: maxMs || 120000, maxBuffer: 16 << 20, encoding: "utf8" },
      function (err, out, errOut) { res({ out: String(out || "") + String(errOut || ""), code: err ? (typeof err.code === "number" ? err.code : 124) : 0 }); });
  });
}

/* an OpenAI-compatible model: POST /v1/chat/completions; the Coder's own failure shape { ok:false, why } */
function httpAsk(url, model, minutes) {
  return function (job, body) {
    const b = Object.assign({}, body, model ? { model: model } : {});
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), minutes * 60000);
    return fetch(url.replace(/\/+$/, "") + "/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b), signal: ctl.signal })
      .then((r) => r.text().then((t2) => ({ r: r, t: t2 })))
      .then(function (x) {
        if (!x.r.ok) return { ok: false, why: "HTTP " + x.r.status + ": " + x.t.slice(0, 300) };
        let j; try { j = JSON.parse(x.t); } catch (e) { return { ok: false, why: "not JSON: " + x.t.slice(0, 200) }; }
        const m = j.choices && j.choices[0] && j.choices[0].message;
        return m ? { ok: true, text: String(m.content || m.reasoning_content || "") } : { ok: false, why: "no choices in the answer" };
      })
      .catch((e) => ({ ok: false, why: String(e && e.message || e) }))
      .finally(() => clearTimeout(t));
  };
}

/* the model's context, from llama-server's /props; 8192 when it does not say */
function contextOf(url) {
  return fetch(url.replace(/\/+$/, "") + "/props").then((r) => r.json()).then(function (j) {
    const n = Number((j.default_generation_settings && j.default_generation_settings.n_ctx) || j.n_ctx);
    return n > 0 ? n : 8192;
  }).catch(() => 8192);
}

function median(xs) {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function why(r) { return r.setupFailed ? "its setup did not build" : "needs " + r.missing; }

function summary(results) {
  const ran = results.filter((r) => !r.skipped), by = {};
  ran.forEach((r) => { const b = by[r.lang] || (by[r.lang] = { n: 0, ok: 0 }); b.n++; if (r.resolved) b.ok++; });
  const parts = LANGS.filter((l) => by[l]).map((l) => SHORT[l] + " " + by[l].ok + "/" + by[l].n);
  const skipped = results.filter((r) => r.skipped);
  return "resolved " + ran.filter((r) => r.resolved).length + "/" + ran.length + " (" + parts.join(", ") + ")" +
    " · reproduced " + ran.filter((r) => r.reproduced).length +
    " · median turns " + median(ran.map((r) => r.turns)) +
    " · median " + Math.round(median(ran.map((r) => r.seconds))) + " s" +
    (skipped.length ? " · skipped " + skipped.length + " (" + skipped.map((r) => r.id + ": " + why(r)).join(", ") + ")" : "");
}

/* one case: a fresh home, the session, then the hidden judge */
async function runCase(id, o) {
  const C = load(), dir = path.join(CASES, id), meta = JSON.parse(fs.readFileSync(path.join(dir, "case.json"), "utf8"));
  const task = fs.readFileSync(path.join(dir, "task.txt"), "utf8").trim();
  /* the language's own tools, then what the case names (needs: ["radare2"], ["javac", "java"], …): one missing is a skip */
  const hasT = o.have || have;
  const missing = (NEEDS[meta.lang] || []).concat(meta.needs || []).filter((t, i, a) => a.indexOf(t) === i && !hasT(t));
  const rec = { id: id, lang: meta.lang, kind: meta.kind, check: meta.check };
  if (missing.length) return Object.assign(rec, { skipped: true, missing: missing.join(" ") });

  const home = fs.mkdtempSync(path.join(os.tmpdir(), "bench-coder-")), proj = path.join(home, "projects", id);
  fs.mkdirSync(proj, { recursive: true });
  fs.cpSync(path.join(dir, "project"), proj, { recursive: true });
  /* setup (the reverse-engineering cases): the compiled evidence is built here from the case's hidden/ folder, which the
     Coder never sees; nothing compiled is kept in the repository */
  if (meta.setup) {
    const b = await sh("sh " + JSON.stringify(path.join(dir, meta.setup)) + " " + JSON.stringify(path.join(dir, "hidden")), home, proj, 300000);
    if (b.code !== 0) { fs.rmSync(home, { recursive: true, force: true }); return Object.assign(rec, { skipped: true, missing: "", setupFailed: b.out.slice(-600) }); }
  }
  let calls = 0;
  const ask = o.ask, judge = o.judgeAsk || o.ask;
  const env = {
    job: (cmd, maxMs) => sh(cmd, home, home, maxMs),
    ask: function (job, body, x) {
      calls++;
      return (job === "judge" ? judge : ask)(job, body, x);
    },
    cards: () => Promise.resolve(o.careerContext === "on" && o.careerText
      ? "Career Library — profession-specific competency guidance (source status retained):\n" + String(o.careerText) : ""),
    ctx: () => o.ctx || 8192,
    answer: (n) => Math.min(Math.max(1, n), 65536),
    rank: (f, p, t) => globalThis.MeridianStruct.ochiai(f, p, t),
    outcome: function () { },
    learn: function () { return { card: { id: "bench" } }; }
  };
  const t0 = Date.now();
  const s = C.session({ root: "~/projects/" + id, task: task, mode: "all" }, env);
  let st, timer;
  try {
    st = await Promise.race([s.start(), new Promise((res) => { timer = setTimeout(() => { s.stop(); res(null); }, o.minutes * 60000); })]);
  } catch (e) { st = { status: "error", note: String(e && e.stack || e) }; }
  clearTimeout(timer);
  if (!st) st = Object.assign({}, s.state, { status: "timeout", note: "stopped after " + o.minutes + " minutes" });
  const seconds = (Date.now() - t0) / 1000;

  /* the hidden judge, next to the project (never inside it while the Coder works) */
  const judgeFile = path.join(home, "projects", id + ".verify.sh");
  fs.copyFileSync(path.join(dir, "verify.sh"), judgeFile);
  const v = await sh("sh " + JSON.stringify(judgeFile), home, proj, 120000);
  const repro = st.repro || null;
  const reproduced = !!(repro && (repro.state === "passes" || (repro.by === "check" && st.lastCheck && st.lastCheck.ok)));
  Object.assign(rec, {
    resolved: v.code === 0, status: st.status, turns: Number(st.steps) || 0, calls: calls, seconds: Math.round(seconds * 10) / 10,
    reproduced: reproduced, repro: repro ? (repro.by === "check" ? "check" : repro.none ? "none: " + repro.none : repro.state) : "off",
    learned: (st.tries || []).filter((t) => t.ok).map((t) => t.desc)[0] || "", mapRanked: !!st.mapRanked,
    note: String(st.note || "").slice(0, 600), changed: Object.keys(st.changed || {}), verify: v.out.slice(-600)
  });
  if (!o.keep) fs.rmSync(home, { recursive: true, force: true }); else rec.home = home;
  return rec;
}

/* run(opts): { cases, ask, judgeAsk, ctx, minutes, keep, log, have, careerContext, careerText } -> results (have(tool): the bench test's stand-in) */
async function run(o) {
  const results = [];
  for (const id of listCases(o.cases)) {
    const r = await runCase(id, o);
    results.push(r);
    if (o.log) o.log(r.skipped ? id + "  skipped: " + why(r) : id + "  " + (r.resolved ? "RESOLVED" : "not resolved") + "  " + r.status + "  turns " + r.turns + "  calls " + r.calls + "  " + r.seconds + " s  repro " + r.repro + (r.learned ? "  learned fix: " + r.learned : ""));
  }
  return results;
}

function stamp(d) { const p = (n) => String(n).padStart(2, "0"); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()); }

/* compare(off, on): the Career A/B. Same model, judge, context, minutes and cases, or it refuses. */
function compare(off, on) {
  if (!off || !on || off.careerContext !== "off" || on.careerContext !== "on") throw new Error("comparison requires OFF JSON first and ON JSON second");
  ["url", "judge", "model", "context", "caseMinutes", "caseIds"].forEach(function (k) {
    if (JSON.stringify(off[k]) !== JSON.stringify(on[k])) throw new Error("A/B conditions differ: " + k);
  });
  const a = off.results || [], b = on.results || [];
  if (JSON.stringify(a.map((x) => x.id)) !== JSON.stringify(b.map((x) => x.id))) throw new Error("A/B case result order differs");
  const ran = (xs) => xs.filter((x) => !x.skipped);
  const sum = (xs, key) => ran(xs).reduce((n, x) => n + (Number(x[key]) || 0), 0);
  const resolved = (xs) => ran(xs).filter((x) => x.resolved).length;
  const side = (xs) => ({ resolved: resolved(xs), modelCalls: sum(xs, "calls"), seconds: Math.round(sum(xs, "seconds") * 10) / 10 });
  const A = side(a), B = side(b);
  return { cases: a.length, off: A, on: B, delta: { resolved: B.resolved - A.resolved, modelCalls: B.modelCalls - A.modelCalls, seconds: Math.round((B.seconds - A.seconds) * 10) / 10 } };
}

async function main() {
  let o;
  try { o = args(process.argv.slice(2)); listCases(o.cases); } catch (e) { console.error(e.message); process.exit(2); }
  if (o.help) { console.log(fs.readFileSync(__filename, "utf8").split("*/")[0]); return; }
  if (o.compare) {
    let r; try { r = compare(JSON.parse(fs.readFileSync(o.compare[0], "utf8")), JSON.parse(fs.readFileSync(o.compare[1], "utf8"))); } catch (e) { console.error(e.message); process.exit(2); }
    const sg = (n) => (n >= 0 ? "+" : "") + n;
    console.log("Career A/B: resolved " + r.off.resolved + " -> " + r.on.resolved + " (" + sg(r.delta.resolved) + "), model calls " + r.off.modelCalls + " -> " + r.on.modelCalls +
      " (" + sg(r.delta.modelCalls) + "), time " + r.off.seconds + " -> " + r.on.seconds + " s (" + sg(r.delta.seconds) + " s)");
    return;
  }
  if (o.careerContext === "on" && !o.careerContextFile) { console.error("--career-context on needs --career-context-file with a captured Career Library context"); process.exit(2); }
  if (o.careerContext === "off" && o.careerContextFile) { console.error("--career-context-file is only used with --career-context on"); process.exit(2); }
  const careerText = o.careerContext === "on" ? fs.readFileSync(o.careerContextFile, "utf8").trim() : "";
  if (o.careerContext === "on" && !careerText) { console.error("the Career context file is empty"); process.exit(2); }
  const ctx = await contextOf(o.url);
  const out = o.out || path.join(os.homedir(), ".meridian", "state", "bench-coder", stamp(new Date()) + ".json");
  console.log("Coder bench: model " + o.url + " (context " + ctx + "), judge " + (o.judgeUrl || o.url) + ", " + listCases(o.cases).length + " cases");
  const results = await run({ cases: o.cases, ask: httpAsk(o.url, o.model, o.minutes), judgeAsk: httpAsk(o.judgeUrl || o.url, o.model, o.minutes), ctx: ctx, minutes: o.minutes, keep: o.keep, careerContext: o.careerContext, careerText: careerText, log: console.log });
  const line = summary(results);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), url: o.url, judge: o.judgeUrl || o.url, model: o.model, context: ctx,
    caseMinutes: o.minutes, caseIds: listCases(o.cases), careerContext: o.careerContext, careerContextBytes: Buffer.byteLength(careerText, "utf8"), summary: line, results: results }, null, 1) + "\n");
  console.log(line);
  console.log("results: " + out);
}

module.exports = { run: run, summary: summary, listCases: listCases, args: args, compare: compare };
if (require.main === module) main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
