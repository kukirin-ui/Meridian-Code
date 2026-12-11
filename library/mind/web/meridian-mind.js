/* MERIDIAN_MIND  meridian-mind.js: Core's Mind for every family app (3.0.00, pinned per app).

   The hall of mirrors: the suite has one library, in Core. Its hot knowledge (cards, skills and context, proven fixes, lessons,
   learned cards, sources, the learners' arms, the Trust Ledger head, the Caretaker's plan) sits in one read-only shared memory
   region, in sections. MeridianData.mirrorIndex() gives each section's version; this file reads again only the sections that
   moved, and keeps one small index for in-app search. Core announces each new version on the tlm.mind port, so every app sees the same
   knowledge at the same moment and nothing drifts: there is no copy to go stale.

   Cold knowledge (every stored document and passage) stays in Core's FTS5 database: query() asks Core.
   Writes go to Core only: put() for knowledge, outcome() for what a learner tried and what the check measured.
   With no Core (standalone), everything answers empty and the app keeps working on its own.

   MeridianMind.available()            Core's Mind answers
   MeridianMind.mirror()               the current mirror {version, cards, fixes, lessons, learned, docs, arms, trust, care} or null
   MeridianMind.search(q, n)           in-process BM25 over every knowledge section (no IPC): [{card, score}]
   MeridianMind.query(q, opts)         Core's full-text search over everything {ok, hits}
   MeridianMind.put(rec)               store knowledge {kind, title, body|text, url?, trust?}
   MeridianMind.outcome(o)             a learner result {learner, action, ctx?, reward 0..1, evidence?, card?}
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
  var W = window, cache = null, index = null, fns = [];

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
    var want = announced();
    if (cache && (!want || cache.version >= want)) return cache;
    var ix = null; try { ix = JSON.parse(d.mirrorIndex(String(want)) || "null"); } catch (e) { ix = null; }
    if (!ix || !ix.sections) return cache;
    if (cache && ix.version === cache.version) return cache;
    var moved = false;
    SECS.forEach(function (n) {
      var v = ix.sections[n]; if (v == null || v === secV[n]) return;
      var t = ""; try { t = d.mirrorSection(n); } catch (e) { t = ""; }
      if (!t) return;
      try { secs[n] = JSON.parse(t); secV[n] = v; moved = true; } catch (e) { }
    });
    cache = { version: ix.version, sections: Object.assign({}, secV) };
    SECS.forEach(function (n) { cache[n] = secs[n] || (n === "trust" || n === "care" ? {} : []); });
    if (moved) index = null;
    return cache;
  }

  function toks(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[\p{L}\p{N}]+/gu) || []; }

  /* one BM25 index per mirror version: title words weigh three times body words (the same weighting Core's FTS5 uses) */
  function build(m) {
    var docs = [], df = {}, total = 0;
    ["cards", "fixes", "lessons", "learned"].reduce(function (all, n) { return all.concat(m[n] || []); }, []).forEach(function (c) {
      var tf = {}, len = 0;
      toks(c.title).forEach(function (w) { tf[w] = (tf[w] || 0) + 3; len += 3; });
      toks(c.body).forEach(function (w) { tf[w] = (tf[w] || 0) + 1; len++; });
      Object.keys(tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; });
      docs.push({ c: c, tf: tf, len: len }); total += len;
    });
    return { docs: docs, df: df, n: docs.length || 1, avg: docs.length ? total / docs.length : 1, version: m.version };
  }
  var TW = { VERIFIED: 1.6, OBSERVED: 1.45, SOURCE: 1.3, INFERRED: 1.15, UNVERIFIED: 1 };
  function search(q, n) {
    var m = mirror(); if (!m) return [];
    if (!index || index.version !== m.version) index = build(m);
    var qt = toks(q); if (!qt.length) return [];
    var k1 = 1.2, b = 0.75, out = [];
    /* 3.0.00: hit = the share of the message's distinct words this card contains (numbers alone do not count as words), so a
       caller can drop a card that only shares a digit or one common word with the message */
    var qw = qt.filter(function (w, i) { return qt.indexOf(w) === i && /\p{L}/u.test(w) && w.length > 2; });
    index.docs.forEach(function (d) {
      var s = 0, hw = 0;
      qw.forEach(function (w) { if (d.tf[w]) hw++; });
      qt.forEach(function (w) {
        var f = d.tf[w]; if (!f) return;
        var nq = index.df[w] || 0, idf = Math.log(1 + (index.n - nq + 0.5) / (nq + 0.5));
        s += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * d.len / index.avg));
      });
      if (s > 0) out.push({ card: d.c, score: s * (TW[d.c.trust] || 1), hit: qw.length ? hw / qw.length : 0 });
    });
    out.sort(function (a, b2) { return b2.score - a.score; });
    return out.slice(0, n || 8);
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

  /* 3.0.15 the check-in (docs/ports.json tlm.app.{app}); PortRules in Core lets only this app write it */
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
    /* 3.0.30 the scripts this page could not load or that stopped while it was starting (the start watch tools/assemble.py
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

  W.MeridianMind = {
    available: function () { return !!D() && ask("stats").ok === true; },
    mirror: mirror,
    search: search,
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
