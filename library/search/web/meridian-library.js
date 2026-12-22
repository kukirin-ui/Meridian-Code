/* meridian-library.js: window.MeridianLibrary, the family's fix library (Chat, Parallel, NullCloud).
   The cards live in Meridian Core (FamilyDataProvider "lib.*" -> LibStore, SQLite with full-text search). This file is the
   app's side only: it reaches Core through the same native bridge every app already has (window.MeridianData, one method
   lib(op, json)), and Core decides everything else: what a valid card is, duplicates (same lang + error signature + fixed text
   -> merged, count + 1), size limits.
     put(card)                 -> Promise<{ ok, id, merged, retired? }>   (+ queued: true when Core was not reachable)
     search(q, { lang, limit, kind }) -> Promise<card[]>   kind: "fix" (the default) or "lesson".
     forError({ lang, error, slice, max, cards, lessons }) -> the proven fixes for one error (knowledge.find's "proven")
     get(id)                   -> Promise<card | null>
     stats()                   -> Promise<{ total, byLang, bySource }>
     queued(), flush()         the offline queue (cards waiting for Core)
   card = { id, kind: "fix", tier: "proven", lang, error: { signature, text }, wrong, fixed, file, line, lines,
            test: { cmd, hash }, tools: { name: version }, source: "generator"|"diagnose"|"code"|"user", app, at }
   2.6.31, lesson = { kind: "lesson", tier: "failed", lang, error, wrong, tried, file, line, outcome, by, view, source }: a change
   a model tried that the Sandbox refused. Core accepts or refuses it (a lesson never stands against a proven fix) and
   serves it back with search(q, { kind: "lesson" }), so no step tries the same change again.
   Standalone: without Core (not installed, not running, or older than the library) a card waits in localStorage and is sent
   the next time Core answers; search and stats then look at the waiting cards, so the app still finds what it just learned.
   One-time move: Parallel's Diagnose kept its verified repairs as learned cards (meridian-learn.js, tier "verified"); the first
   time Core answers, those go into the library too (once per phone, the mark is kept in Core). The learned cards stay where they
   are: memory, Merge review and Diagnose's own hints still use them. */
(function () {
  "use strict";
  if (window.MeridianLibrary) return;
  var W = window, QKEY = "m-library-queue", QMAX = 500, QCHARS = 2000000;
  var ME = String(W.MERIDIAN_APP || "");

  /* ---------- Core ---------- */
  function bridge() { try { return W.MeridianData && typeof W.MeridianData.lib === "function" ? W.MeridianData : null; } catch (e) { return null; } }
  /* null: Core did not answer (or is too old), so the caller keeps the card; otherwise Core's answer, ok or not */
  function core(op, arg) {
    var D = bridge(); if (!D) return null;
    var s = ""; try { s = String(D.lib(op, JSON.stringify(arg == null ? {} : arg)) || ""); } catch (e) { return null; }
    if (!s) return null;
    var r = null; try { r = JSON.parse(s); } catch (e) { r = null; }
    if (!r || typeof r !== "object" || r.old) return null;
    return r;
  }

  /* ---------- the queue ---------- */
  function queue() { try { var q = JSON.parse(localStorage.getItem(QKEY) || "[]"); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  /* the newest QMAX cards within QCHARS: localStorage is small and shared with the rest of the app */
  function saveQueue(q) {
    q = q.slice(-QMAX);
    var s = JSON.stringify(q);
    while (q.length && s.length > QCHARS) { q.shift(); s = JSON.stringify(q); }
    try { localStorage.setItem(QKEY, s); } catch (e) { }
  }
  var flushing = false;
  /* send the waiting cards in order; stop at the first one Core does not answer (it is still away). A card Core refused is
     dropped with a console note: it would be refused again. */
  function flush() {
    if (flushing) return 0;
    var q = queue(); if (!q.length || !bridge()) return 0;
    flushing = true; var sent = 0;
    try {
      while (q.length) {
        var r = core("put", q[0]);
        if (!r) break;
        if (!r.ok) { try { console.warn("MeridianLibrary: Core refused a waiting card: " + r.why); } catch (e) { } }
        q.shift(); sent++;
      }
      saveQueue(q);
    } finally { flushing = false; }
    return sent;
  }
  function soon() { setTimeout(function () { flush(); migrate(); }, 0); }

  /* ---------- the four operations ---------- */
  /* the light shape check: Core checks it fully, this only keeps obvious garbage out of the queue */
  function shape(card) {
    if (!card || typeof card !== "object" || Array.isArray(card)) return "a card is an object";
    if (!card.lang || typeof card.lang !== "string") return "lang is missing";
    if (!card.error || typeof card.error.signature !== "string" || !card.error.signature.trim()) return "error.signature is missing";
    var what = card.kind === "lesson" ? "tried" : "fixed";
    if (typeof card[what] !== "string" || !card[what].trim()) return what + " is missing";
    return "";
  }
  function put(card) {
    return new Promise(function (resolve) {
      var why = shape(card); if (why) { resolve({ ok: false, why: why }); return; }
      var c = {}; Object.keys(card).forEach(function (k) { c[k] = card[k]; });
      c.kind = c.kind || "fix"; c.tier = c.tier || (c.kind === "lesson" ? "failed" : "proven"); c.app = ME; c.at = c.at || Date.now();
      if (queue().length) flush();   /* older cards first, so Core sees them in the order they were found */
      var r = core("put", c);
      if (r) { resolve({ ok: !!r.ok, id: r.id || null, merged: !!r.merged, why: r.ok ? undefined : r.why }); return; }
      var q = queue(); q.push(c); saveQueue(q);
      resolve({ ok: true, id: null, merged: false, queued: true });
    });
  }
  function words(s) { return String(s || "").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []; }
  /* offline: the waiting cards that hold any of the words, best cover first (Core does the real search) */
  function searchQueue(q, lang, limit, kind) {
    var qs = words(q);
    return queue().filter(function (c) { return (c.kind || "fix") === kind && (!lang || String(c.lang).toLowerCase() === lang); })
      .map(function (c) {
        var hay = words([c.error && c.error.signature, c.error && c.error.text, c.file, c.fixed || c.tried].join(" ")).join(" "), hit = 0;
        qs.forEach(function (w) { if (hay.indexOf(w) >= 0) hit++; });
        return { c: c, s: qs.length ? hit / qs.length : 1 };
      })
      .filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; })
      .slice(0, limit).map(function (x) { var c = {}; Object.keys(x.c).forEach(function (k) { c[k] = x.c[k]; }); c.queued = true; return c; });
  }
  function search(q, opt) {
    opt = opt || {};
    var lang = opt.lang ? String(opt.lang).toLowerCase() : "", limit = Math.max(1, Math.min(50, Number(opt.limit) || 10)), kind = opt.kind === "lesson" ? "lesson" : "fix";
    return new Promise(function (resolve) {
      var a = { q: String(q == null ? "" : q).slice(0, 500), lang: lang, limit: limit }; if (kind !== "fix") a.kind = kind;
      var r = core("search", a);
      if (r && r.ok && Array.isArray(r.cards)) { if (queue().length) soon(); resolve(r.cards); return; }
      if (r && !r.ok) { try { console.warn("MeridianLibrary.search: " + r.why); } catch (e) { } resolve([]); return; }
      resolve(searchQueue(q, lang, limit, kind));
    });
  }
  /* ---------- the proven fixes for one error (knowledge.find, library/pack, asks here; nobody else searches for them) ----------
     o: { lang, error: { text, signature }, slice (the code a model is shown), max (how many a model may read, 0 = none),
          cards (whole cards for the fix templates, 0 = none), lessons (changes that failed for this error, 0 = none) }
     -> { fixes: [card], lessons: [card], picked: [{ id, title, text, card }] }
     A model gets only fixes whose error is this error: most of the card's signature has to be in it, a likeness of the code
     counts a little, the card's own wrong line in the code shown counts most. A fix for another error misleads. */
  var FIX_MIN = 0.6, PLAIN = " is not the of to in on at an and or for with was be has have this that from by it as no line file most recent call last ";
  var SAYS = /error|exception|panic|undefined|undeclared|cannot|can't|expected|mismatch|not found|no such|invalid|failed|fault|abort|assert/i;
  function errorLines(t) {
    var l = String(t || "").split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean), k = l.filter(function (x) { return SAYS.test(x); });
    return (k.length ? k.slice(0, 3) : l.slice(-2)).join("\n").replace(/(["'`])[^"'`\n]{1,80}\1/g, " ").slice(0, 600);
  }
  function errorWords(s) {
    return words(String(s || "").replace(/(\/[\w.-]+)+/g, " ")).filter(function (w, i, l) { return PLAIN.indexOf(" " + w + " ") < 0 && !/^\d/.test(w) && l.indexOf(w) === i; });
  }
  function sameError(c, qw, q, slice) {
    /* the language's name says nothing here (it is asked for already); one word would match every error of its kind */
    var sig = errorWords(c.error && c.error.signature).filter(function (w) { return w !== String(c.lang || "").toLowerCase(); }); if (sig.length < 2) return 0;
    var hit = sig.filter(function (w) { return qw.indexOf(w) >= 0; }).length, rk = W.MeridianStruct ? W.MeridianStruct.rankCards(q, [{ wrong: c.wrong, fixed: c.fixed, error: c.error.signature }]) : [];
    var wrong = String(c.wrong || "").split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return l.length >= 8; })[0];
    return 0.8 * (0.7 * hit / sig.length + 0.3 * hit / Math.max(1, qw.length)) + 0.2 * (rk.length ? Math.min(1, rk[0].score) : 0) + (wrong && String(slice || "").indexOf(wrong) >= 0 ? 0.3 : 0);
  }
  function fixText(c, id) {
    var w = String(c.wrong || "").split("\n").slice(0, 4).join("\n");
    return "--- PROVEN FIX " + id + " [" + (c.lang || "?") + ", Sandbox-tested" + (Number(c.count) > 1 ? ", found " + c.count + " times" : "") + "] ---\nerror: " + c.error.signature +
      (c.icm && c.icm.method ? "\nmethod: " + String(c.icm.method).slice(0, 300) : "") + (w ? "\nwrong:\n" + w : "") + "\nfixed:\n" + String(c.fixed).split("\n").slice(0, 10).join("\n");
  }
  function forError(o) {
    var err = o.error || {}, lang = String(o.lang || "").toLowerCase(), q = [err.signature || "", errorLines(err.text)].filter(Boolean).join("\n");
    var max = Math.max(0, Math.min(5, Number(o.max) || 0)), n = Math.max(Number(o.cards) || 0, max * 4), none = Promise.resolve([]);
    return Promise.all([n ? search(q, { lang: lang, limit: n }) : none, o.lessons > 0 ? search(q, { lang: lang, kind: "lesson", limit: o.lessons }) : none]).then(function (r) {
      /* an older Core that knows no kinds sends fixes for a lesson search, and the other way round */
      var fixes = r[0].filter(function (c) { return c && c.kind !== "lesson" && c.fixed; }), qw = errorWords(q);
      var picked = !max ? [] : fixes.map(function (c) { return { c: c, s: sameError(c, qw, q, o.slice) }; }).filter(function (x) { return x.s >= FIX_MIN; })
        .sort(function (a, b) { return b.s - a.s || (Number(b.c.count) || 1) - (Number(a.c.count) || 1); }).slice(0, max)
        .map(function (x, i) { var id = String(x.c.id || "queued-" + (i + 1)); return { id: id, title: x.c.error.signature, text: fixText(x.c, id), card: x.c }; });
      return { fixes: fixes.slice(0, Number(o.cards) || 0), lessons: r[1].filter(function (c) { return c && c.kind === "lesson"; }), picked: picked };
    });
  }
  function get(id) {
    return new Promise(function (resolve) {
      var r = core("get", { id: String(id || "") });
      resolve(r && r.ok && r.card ? r.card : null);
    });
  }
  function stats() {
    return new Promise(function (resolve) {
      var r = core("stats", {});
      if (r && r.ok) { resolve({ total: r.total || 0, byLang: r.byLang || {}, bySource: r.bySource || {} }); return; }
      var s = { total: 0, byLang: {}, bySource: {}, queued: true };
      queue().forEach(function (c) { s.total++; s.byLang[c.lang] = (s.byLang[c.lang] || 0) + 1; var so = c.source || "user"; s.bySource[so] = (s.bySource[so] || 0) + 1; });
      resolve(s);
    });
  }

  /* ---------- one-time move of Diagnose's verified repairs ---------- */
  var MIG_NS = "library", MIG_KEY = "migrated-learned";
  /* a learned card from Diagnose (meridian-learn.js mbLearnOutcome) as a library card: the parts that failed and the part that
     was the cause are its signature, the repair command is the fixed text, tier "verified" (a check passed on the phone; the
     Sandbox did not run it) */
  function fromLearned(c) {
    var m = c && c.mbd; if (!m || !Array.isArray(m.fail) || !m.fail.length || !m.comp || !String(m.cmd || "").trim()) return null;
    return { kind: "fix", tier: "verified", lang: "bash", error: { signature: ("mbd:" + m.fail.join(",") + "|" + m.comp).slice(0, 300), text: String(c.intent || c.title || "").slice(0, 4000) },
      wrong: "", fixed: String(m.cmd).slice(0, 16000), file: "", line: 0, lines: 0, test: { cmd: "", hash: "" }, tools: {}, source: "diagnose" };
  }
  var migrated = false;
  /* Parallel only: it wrote these cards, and learned cards reach it from every app through Core. The mark lives in Core
     (namespace "library"), so clearing an app's storage or a second app never moves them twice and counts stay true. */
  function migrate() {
    if (migrated || ME !== "parallel" || !bridge() || !W.MeridianLearn) return;
    var D = W.MeridianData;
    try { if (D.get(MIG_NS, MIG_KEY)) { migrated = true; return; } } catch (e) { return; }
    var list = []; try { list = W.MeridianLearn.all(); } catch (e) { list = []; }
    var cards = list.filter(function (c) { return c && c.tier === "verified" && !c.failed && !c.deleted; }).map(fromLearned).filter(Boolean);
    for (var i = 0; i < cards.length; i++) { cards[i].app = ME; cards[i].at = Date.now(); if (!core("put", cards[i])) return; }   /* Core went away: try again later */
    try { D.put(MIG_NS, MIG_KEY, JSON.stringify({ at: new Date().toISOString(), cards: cards.length })); } catch (e) { }
    migrated = true;
  }

  /* the queue goes out when the app starts and whenever it comes back to the front (Core may have started meanwhile) */
  setTimeout(soon, 1500);
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) soon(); }); } catch (e) { }

  W.MeridianLibrary = { put: put, search: search, forError: forError, get: get, stats: stats, queued: function () { return queue().length; }, flush: flush, fromLearned: fromLearned };
})();
