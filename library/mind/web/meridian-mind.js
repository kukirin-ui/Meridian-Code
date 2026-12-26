/* MERIDIAN_MIND  meridian-mind.js: Core's Mind for every family app (3.0.00, pinned per app).

   The hall of mirrors: the suite has one library, in Core. Its hot knowledge (cards, skills and context, proven fixes, lessons,
   learned cards, sources, the learners' arms, the Trust Ledger head, the Caretaker's plan) sits in one read-only shared memory
   region, in sections. MeridianData.mirrorIndex() gives each section's version; this file reads again only the sections that
   moved. Core announces each new version on the tlm.mind port, so every app sees the same
   knowledge at the same moment and nothing drifts: there is no copy to go stale.

   Cold knowledge (every stored document and passage) stays in Core's FTS5 database: query() asks Core.
   Writes go to Core only: put() for knowledge, outcome() for what a learner tried and what the check measured.
   With no Core (standalone), everything answers empty and the app keeps working on its own.

   MeridianMind.available()            Core's Mind answers
   MeridianMind.mirror()               the current mirror {version, cards, fixes, lessons, learned, docs, arms, trust, care} or null
   MeridianMind.search(q, n)           Core's one search over the hot knowledge (cards, fixes, lessons, learned; no documents):
                                       [{card, score, hit}] (2026-12-13: the page keeps no search index of its own)
   MeridianMind.query(q, opts)         Core's full-text search over everything {ok, hits}
   MeridianMind.put(rec)               store knowledge {kind, title, body|text, url?, trust?}
   MeridianMind.outcome(o)             a learner result {learner, action, ctx?, reward 0..1, evidence?, card?}
   MeridianMind.rank(actions, ctx, prior)  Core's Thompson sampling (kernel/bandit) over this app's arms: [{action, p, mean, n}],
                                       the highest sample first; null without Core (2026-12-13: no page samples on its own)
   MeridianMind.episode(e)             one piece of work {slot, prompt, reply, model?, teacher?, reward?, evidence?} -> {ok, id, trust}
                                       or its result later {id, reward, evidence}; reward 1 with evidence = VERIFIED in Core
   MeridianMind.episodes(o)            {q, slot?} the most similar work (verified first), or {since, slot?, minReward?} for the
                                       training export -> {ok, rows, next, more}. Every app's work, one store: Core's.
   MeridianMind.trust() / stats()      the ledger (recent + verify), counts
   MeridianMind.onChange(fn)           fn(mirror) on every new version

   3.0.00 the family's settings and the Core Reasoner:
   MeridianMind.suite()                the owner's settings {helpers:{core,chat,parallel,gaming,nullcloud}, heat, safe, at} (prm.suite; no IPC)
   MeridianMind.helperOn(app)          is that app's model-free helper on (true without Core: a standalone app keeps its helper)
   MeridianMind.setSuite(change)       {helpers?:{gaming:false}, heat?:{on?, cpu?...}, safe?:{...}} through Core -> the settings or {ok:false, why}
   MeridianMind.onSuite(fn)            fn(settings) whenever the owner changes them in any app
   MeridianMind.reason(c)              Core's Reasoner {family, text?, conflicts?, checks?, attempts?, visited?, hops?}
                                       -> {status, top:[{kind, what, p, check, why, strategy, key}], next?, visited, hops}; {off:true} when switched off
   MeridianMind.reasonLearn(o)         the verdict {family, strategy, ok, fault?, normal?, evidence?}

   3.0.15 the app's Basic Maintainer (its link to Core's registry; Core judges, the app only reports):
   MeridianMind.checkIn(force)         tlm.app.<app>: {app, at, miss (3.0.30: scripts that failed to start), topo (the port topology this copy was built with), helper (the
                                       switch it applies, only once it has seen prm.suite), active (in front)}. Sent 1.5 s after
                                       the page opens, when it comes to the front or goes to the back, and when the owner's
                                       settings change; otherwise at most once a minute. Never from Core's own page.
   MeridianMind.roster()               Core's verdict on every app (tlm.roster): {at, topo, core, apps:{chat:{status, synced,
                                       why, seen, version}}}; status MISSING, REGISTERED, STALE, DEGRADED, ACTIVE or IDLE.
                                       null without Core. The app's own link being down is "DISCONNECTED" (Core cannot see it). */
(function () {
  "use strict";
  if (window.MeridianMind) return;
  var W = window, cache = null, fns = [];

  function D() { try { return W.MeridianData && typeof MeridianData.mind === "function" ? MeridianData : null; } catch (e) { return null; } }
  function ask(op, args) {
    var d = D(); if (!d) return { ok: false, why: "Meridian Core is not installed" };
    var s = ""; try { s = d.mind(op, JSON.stringify(args || {})); } catch (e) { s = ""; }
    if (!s) return { ok: false, why: "Meridian Core did not answer (is it 3.0.00 or newer?)" };
    try { return JSON.parse(s); } catch (e) { return { ok: false, why: "bad answer from Core" }; }
  }
  function announced() {
    try { var env = W.MeridianBus && MeridianBus.read("tlm.mind"); return env && env.data ? Number(env.data.version) || 0 : 0; } catch (e) { return 0; }
  }

  /* the hall of mirrors: the table says each section's version; only a section whose version moved is read again */
  var SECS = ["cards", "fixes", "lessons", "learned", "docs", "arms", "trust", "care"], secV = {}, secs = {}, last = 0;
  function mirror() {
    var d = D(); if (!d || typeof d.mirrorIndex !== "function") return null;
    if (W.MeridianPage && MeridianPage.painted && !MeridianPage.painted()) return cache;   /* not before the first frame */
    var want = announced();
    if (cache && (!want || cache.version >= want)) return cache;
    var ix = null; try { ix = JSON.parse(d.mirrorIndex(String(want)) || "null"); } catch (e) { ix = null; }
    if (!ix || !ix.sections) return cache;
    if (cache && ix.version === cache.version) return cache;
    SECS.forEach(function (n) {
      var v = ix.sections[n]; if (v == null || v === secV[n]) return;
      var t = ""; try { t = d.mirrorSection(n); } catch (e) { t = ""; }
      if (!t) return;
      try { secs[n] = JSON.parse(t); secV[n] = v; } catch (e) { }
    });
    cache = { version: ix.version, sections: Object.assign({}, secV) };
    SECS.forEach(function (n) { cache[n] = secs[n] || (n === "trust" || n === "care" ? {} : []); });
    return cache;
  }

  function toks(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[\p{L}\p{N}]+/gu) || []; }

  /* 2026-12-13 one search for the whole system: Core's (mind.query: its FTS5 BM25 with trust and use, plus the fix library
     and the learned cards). The page only adds "hit", the share of the message's distinct words a card contains (numbers
     alone are not words), so a caller can drop a card that shares only a digit or one common word with the message.
     Each hit is shown as the mirror's own card when the mirror has it. */
  function search(q, n) {
    n = n || 8;
    var r = ask("query", { q: String(q || "").slice(0, 2000), limit: n * 2 });
    var hits = r && r.ok && Array.isArray(r.hits) ? r.hits.filter(function (h) { return h && h.kind !== "doc"; }) : [];
    if (!hits.length) return [];
    var m = mirror(), byId = {};
    if (m) ["cards", "fixes", "lessons", "learned"].forEach(function (k) { (m[k] || []).forEach(function (c) { if (c && c.id != null) byId[c.id] = c; }); });
    var qt = toks(q), qw = qt.filter(function (w, i) { return qt.indexOf(w) === i && /\p{L}/u.test(w) && w.length > 2; });
    return hits.slice(0, n).map(function (h) {
      var c = byId[h.id] || { id: h.id, kind: h.kind, title: h.title, body: h.text, trust: h.trust, url: h.url, scope: h.scope };
      var words = toks((c.title || "") + " " + (c.body || h.text || "")), hw = 0;
      qw.forEach(function (w) { if (words.indexOf(w) >= 0) hw++; });
      return { card: c, score: +h.score || 0, hit: qw.length ? hw / qw.length : 0 };
    });
  }

  function changed() {
    var m = mirror();
    if (m) fns.slice().forEach(function (f) { try { f(m); } catch (e) { } });
  }
  try { if (W.MeridianBus) MeridianBus.subscribe("tlm.mind", function () { changed(); }); } catch (e) { }

  /* the owner's family settings, as Core published them; absent = every helper on, Chat's own limits until Core has some */
  var suiteFns = [];
  function suite() {
    try { var env = W.MeridianBus && MeridianBus.read("prm.suite"); if (env && env.data && env.data.helpers) return env.data; } catch (e) { }
    return null;
  }
  try { if (W.MeridianBus) MeridianBus.subscribe("prm.suite", function () { var s = suite(); if (s) suiteFns.slice().forEach(function (f) { try { f(s); } catch (e) { } }); }); } catch (e) { }

  /* 3.0.15 the check-in (bus/ports/conf/ports.json tlm.app.{app}); PortRules in Core lets only this app write it */
  var lastCheck = 0, CHECK_EVERY = 60000;
  function checkIn(force) {
    var app = String(W.MERIDIAN_APP || "");
    if (!app || app === "core") return { ok: false, why: "Core does not check in with itself" };
    if (!W.MeridianBus || typeof MeridianBus.publish !== "function") return { ok: false, why: "no port bus in this page" };
    if (!D()) return { ok: false, why: "DISCONNECTED: Meridian Core is not installed or not reachable" };
    var now = Date.now();
    if (!force && now - lastCheck < CHECK_EVERY) return { ok: true, skipped: true };
    var rec = { app: app, at: now, topo: typeof MeridianBus.topo === "function" ? MeridianBus.topo() : "",
      active: !W.document || W.document.visibilityState !== "hidden" };
    var s = suite(); if (s && s.helpers) rec.helper = s.helpers[app] !== false;
    /* 3.0.15 (Android Lab, Stage 2): the modules this page carries (window.MeridianModules: id -> version), so Core knows
       which tools are registered and on which version; registration is not health (Core's roster judges that) */
    var mods = mods_(); if (mods.length) rec.mods = mods;
    /* 3.0.30 the scripts this page could not load or that stopped while it was starting (the start watch tools/build/assemble_chat.py
       puts first in every page); Core's roster shows the app DEGRADED and names them. Always sent, also when empty, so Core
       can tell "nothing failed" from a page built before the watch. */
    var st = W.MeridianStart;
    if (st && Array.isArray(st.failed)) rec.miss = st.failed.slice(0, 8).map(function (x) { return String(x).slice(0, 120); });
    var r = MeridianBus.publish("tlm.app." + app, rec);
    if (r && r.ok) lastCheck = now;
    else { try { console.warn("MeridianMind check-in refused: " + (r && (r.why || r.err))); } catch (e) { } }
    return r || { ok: false, why: "no answer" };
  }
  function mods_() {
    var M = MeridianPage.need("lab.modules"), out = [];
    if (!M || typeof M !== "object") return out;
    Object.keys(M).sort().forEach(function (id) { var v = String(M[id] || ""); if (/^[a-z0-9-]{1,32}$/.test(id) && /^[0-9][0-9A-Za-z.-]{0,15}$/.test(v) && out.length < 8) out.push(id + "@" + v); });
    return out;
  }
  function roster() {
    try { var env = W.MeridianBus && MeridianBus.read("tlm.roster"); return env && env.data ? env.data : null; } catch (e) { return null; }
  }
  if (W.MERIDIAN_APP && W.MERIDIAN_APP !== "core") {
    setTimeout(function () { checkIn(true); }, 1500);
    suiteFns.push(function () { checkIn(true); });
    try { W.document.addEventListener("visibilitychange", function () { checkIn(true); }); } catch (e) { }
  }

  /* ---------- knowledge.outcome: the one place a finished job tells how it ended (MeridianEngines, meridian-page.js) ----------
     input { action, ctx?, reward 0..1, evidence?, card?, scope? }. Core takes an app's outcomes only under the app's own name,
     which Core knows by itself; no name is sent (Labs sent one of its own, and Core refused every outcome). One that Core could not take
     now (not reachable, Survival Mode) waits on the phone and goes with the next one; one that Core refuses is an error.
     input { cards [ids], ctx, reward 1 | 0, evidence }: whether the knowledge in one prompt helped. The caller sends exactly
     the ids that were in it (knowledge.find's "used"), once per prompt, and only when the Sandbox or the project's own tests
     judged the answer. A pass counts for every card (scope "sandbox": OBSERVED at most; use in real work verifies). A fail is
     weak evidence, a small model fails with the right card too: it counts as MISSED and goes without evidence, which would
     take the card's trust at once. So the card ranks lower, but this alone never gets it under the 35 % where Core holds one back. */
  var MISSED = 0.4;
  var WAITQ = "meridian-outcomes-waiting-v1", WAIT_MAX = 200, LATER = /Survival Mode|did not answer|not installed|DISCONNECTED/i;
  function waiting(q) {
    try { if (!q) return JSON.parse(W.localStorage.getItem(WAITQ) || "[]") || []; W.localStorage.setItem(WAITQ, JSON.stringify(q.slice(-WAIT_MAX))); } catch (e) { }
    return q || [];
  }
  function tell(o) {
    var r = null; try { r = ask("outcome", o); } catch (e) { }
    return r && r.ok ? { kept: true, r: r } : { kept: false, later: !r || LATER.test(String(r.why || "")), why: String((r && r.why) || "Core did not answer") };
  }
  function outcome(input) {
    if (input.answer || input.closed) {
      var T = MeridianPage.need("learn.train"), c = input.closed; if (!T) throw new Error("this app keeps no record of answers");
      if (input.answer) { T.log(input.answer); return { verdict: "kept", evidence: String(input.answer.ev || "") }; }
      var row = T.closed(c.pass === true, String(c.err || ""), String(c.hint || ""), String(input.evidence || ""));
      return { verdict: row ? "kept" : "nothing", evidence: String(input.evidence || ""), row: row };
    }
    if (!Array.isArray(input.cards)) return one(input);
    if (input.reward !== 0 && input.reward !== 1) throw new Error("reward 1 (it passed) or 0 (it did not) is required");
    var pass = input.reward === 1, told = 0, r = null, why = "";
    input.cards.forEach(function (id) {
      try { r = one({ action: (pass ? "card-proven:" : "card-tried:") + id, ctx: input.ctx, reward: pass ? 1 : MISSED, evidence: pass ? input.evidence : undefined, card: String(id), scope: "sandbox" }); told++; }
      catch (e) { why = String(e && e.message || e); }
    });
    if (!told && why) throw new Error(why);
    return { verdict: r ? r.verdict : "nothing", evidence: String(input.evidence || ""), told: told };
  }
  function one(input) {
    var o = {}; ["action", "ctx", "reward", "evidence", "card", "scope"].forEach(function (k) { if (input[k] !== undefined) o[k] = input[k]; });
    var q = waiting(), t = tell(o);
    if (!t.kept && !t.later) throw new Error(t.why);
    if (!t.kept) { q.push(o); waiting(q); return { verdict: "waiting", evidence: t.why, waiting: q.length }; }
    if (q.length) { while (q.length && !tell(q[0]).later) q.shift(); waiting(q); }
    return { verdict: "kept", evidence: String(o.evidence || ""), trust: t.r.trust, was: t.r.was, mean: t.r.mean, waiting: q.length };
  }
  MeridianEngines.answer("knowledge", "outcome", outcome);

  /* ---------- knowledge.choose: settings that tune themselves ----------
     No temperature, and neither a fresh try nor a repair of the last one, is best for every model (measured on local 4-bit
     models too: arXiv 2611.00707; 2401.07994), so the order is learned here, on this phone, per model, from what really
     passed. Until LEARN results are in, the given order stands; then Core samples it (Thompson, kernel/bandit): what passed
     more often comes first more often, and the others still get a turn now and then. */
  var LEARN = 6;
  function choose(input) {
    var what = String(input.what || ""), opts = (input.options || []).map(String), ctx = String(input.ctx || "").slice(0, 64);
    if (!what || !opts.length) throw new Error("choose needs what and options");
    var rk = W.MeridianMind.rank(opts.map(function (o) { return what + ":" + o; }), ctx, [1, 1]), n = 0, rows = {};
    (rk || []).forEach(function (r) { n += Number(r.n) || 0; rows[String(r.action).slice(what.length + 1)] = { n: Number(r.n) || 0, mean: Number(r.mean) || 0 }; });
    if (n < LEARN) return { verdict: "defaults", order: opts, results: n, rows: rows, evidence: n + " of " + LEARN + " results with this model" };
    var order = rk.map(function (r) { return String(r.action).slice(what.length + 1); }).filter(function (o) { return opts.indexOf(o) >= 0; });
    opts.forEach(function (o) { if (order.indexOf(o) < 0) order.push(o); });
    return { verdict: "learned", order: order, results: n, rows: rows, evidence: n + " results with this model" };
  }
  MeridianEngines.answer("knowledge", "choose", choose);

  W.MeridianMind = {
    available: function () { return !!D() && ask("stats").ok === true; },
    mirror: mirror,
    search: search,
    rank: function (actions, ctx, prior) {
      var r = ask("rank", { actions: (actions || []).slice(0, 32), ctx: String(ctx || ""), prior: prior || undefined });
      return r && r.ok && Array.isArray(r.ranked) ? r.ranked : null;
    },
    query: function (q, o) { o = o || {}; return ask("query", { q: String(q || "").slice(0, 2000), limit: o.limit || 8, kinds: o.kinds }); },
    put: function (rec) { return ask("put", rec || {}); },
    outcome: function (o) { return ask("outcome", o || {}); },
    /* a card family by the start of its ids, newest first (Core's mind.cards; read only): {ok, cards: [{id, title, body, trust, at}]} */
    cards: function (prefix, limit) { return ask("cards", { prefix: String(prefix || ""), limit: limit || 50 }); },
    episode: function (e) { return ask("episode", e || {}); },
    episodes: function (o) { return ask("episodes", o || {}); },
    /* 3.0.00 worked examples for any model before a task (ExpeL's recall of successful trajectories): the most similar work
       this phone ran and verified (Core's VERIFIED episodes), that slot's first, then any. o: {slot, n (2), chars (3000)}.
       An answer longer than the room left is skipped, never cut (a cut program teaches the wrong thing). -> {text, used} */
    examples: function (q, o) {
      o = o || {}; q = String(q || "").trim();
      var n = Math.max(1, o.n || 2), left = Math.max(300, o.chars || 3000), out = [], used = [];
      if (!q || !D()) return { text: "", used: [] };
      var pick = function (slot) { var r = ask("episodes", { q: q.slice(0, 2000), slot: slot || "", minTrust: "VERIFIED", limit: n * 3 }); return r && r.ok && Array.isArray(r.rows) ? r.rows : []; };
      var rows = o.slot ? pick(o.slot) : [];
      if (rows.length < n) rows = rows.concat(pick("").filter(function (x) { return rows.every(function (y) { return y.id !== x.id; }); }));
      rows.forEach(function (e) {
        if (used.length >= n) return;
        var ask0 = String(e.prompt || ""), ans = String(e.reply || "");
        var task = ask0.length > 600 ? ask0.slice(0, 600) + " …" : ask0;
        var one = "Task:\n" + task + "\n\nAnswer that passed" + (e.evidence ? " (" + String(e.evidence).slice(0, 80) + ")" : "") + ":\n" + ans;
        if (one.length > left) return;
        out.push(one); used.push(e.id); left -= one.length;
      });
      return { text: out.length ? "Worked examples from Core: the same kind of task, run on this phone and verified. Do it the way they did:\n\n" + out.join("\n\n---\n\n") : "", used: used };
    },
    trust: function (n) { return ask("trust", { limit: n || 20 }); },
    stats: function () { return ask("stats"); },
    onChange: function (fn) { if (typeof fn === "function") fns.push(fn); },
    /* Survival Mode, as Core published it: {state, reasons, constitution}; {state: "OFFLINE"} with no Core (the app runs standalone) */
    health: function () {
      try { var env = W.MeridianBus && MeridianBus.read("tlm.health"); if (env && env.data) return env.data; } catch (e) { }
      return { state: D() ? "UNKNOWN" : "OFFLINE", reasons: [] };
    },
    /* a document of any size, in parts under Binder's per-call size: {ok, id, parts} or the first refusal */
    putDoc: function (rec) {
      var text = String((rec && rec.text) || ""), size = 400000, id = rec && rec.id ? String(rec.id) : "", parts = 0, r = null;
      for (var at = 0, part = 1; at < text.length || part === 1; at += size, part++) {
        r = ask("put", Object.assign({}, rec, { kind: "doc", text: text.slice(at, at + size), part: part, id: id }));
        if (!r || !r.ok) return r || { ok: false, why: "Core did not answer" };
        id = r.id; parts++;
        if (at + size >= text.length) break;
      }
      return { ok: true, id: id, parts: parts };
    },
    suite: suite,
    helperOn: function (app) { var s = suite(); return !s || !s.helpers || s.helpers[app] !== false; },
    setSuite: function (change) { var r = ask("suite", { set: change || {} }); if (r && r.ok) suiteFns.slice().forEach(function (f) { try { f(r); } catch (e) { } }); return r; },
    onSuite: function (fn) { if (typeof fn === "function") suiteFns.push(fn); },
    reason: function (c) { return ask("reason", Object.assign({ op: "solve" }, c || {})); },
    reasonLearn: function (o) { return ask("reason", Object.assign({}, o || {}, { op: "learn" })); },
    proof: function (action, p) { return ask("proof", { action: action, proof: p || {} }); },
    verify: function (id, ok, result) { return ask("verify", { id: id, ok: !!ok, result: String(result || "") }); },
    tokens: toks,
    checkIn: checkIn,
    roster: roster
  };
})();
