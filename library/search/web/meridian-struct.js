/* Meridian structural retrieval — corpus-aware TF-IDF + BM25, deterministic and model-free.
   Similarity is ranked against the supplied card corpus; no fixed corpus statistics are assumed. */
"use strict";
(function (W) {
  var K1 = 1.2, B = 0.75, SHAPE_WEIGHT = 0.35, TFIDF_WEIGHT = 0.30, BM25_WEIGHT = 0.35;
  function abstract(t) {
    /* One lexer pass is essential: a second identifier pass must never rewrite the
       placeholder labels (<STR>, <PATH>, <NUM>, <VAR>) produced by an earlier pass. */
    return String(t || "").replace(
      /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`)|((?:~|\.{1,2})?\/[A-Za-z0-9_.~+@-]*[A-Za-z_~][^\s,;)\]}]*)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/g,
      function (match, quoted, path, number, identifier) {
        if (quoted) return " <STR> ";
        if (path) return " <PATH> ";
        if (number) return " <NUM> ";
        if (identifier) return " <VAR> ";
        return match;
      }
    ).replace(/\s+/g, " ").trim();
  }
  /* <...> is one sign only when nothing but a name is in it (<STR>, <stdio.h>): a < b && c > d is a comparison */
  function toks(s) { return String(s || "").toLowerCase().match(/[a-z_][a-z0-9_]*|<[a-z0-9_:.\/]+>|\d+(?:\.\d+)?|[^\s]/g) || []; }
  function counts(ts) { var o = Object.create(null); ts.forEach(function (t) { o[t] = (o[t] || 0) + 1; }); return o; }
  function normText(c) { return [c && c.wrong, c && c.fixed, c && c.error].filter(Boolean).join("\n"); }
  function corpusStats(docs) {
    var df = Object.create(null), total = 0, lengths = [];
    docs.forEach(function (d) { var ts = toks(d); lengths.push(ts.length); total += ts.length; var seen = Object.create(null); ts.forEach(function (t) { seen[t] = 1; }); Object.keys(seen).forEach(function (t) { df[t] = (df[t] || 0) + 1; }); });
    return { n: docs.length, avgdl: docs.length ? total / docs.length : 0, df: df, lengths: lengths };
  }
  function idf(term, stats) { var n = stats.n || 0, df = stats.df[term] || 0; return Math.log(1 + (n - df + 0.5) / (df + 0.5)); }
  function vector(ts, stats) {
    var tf = counts(ts), v = Object.create(null), n = ts.length || 1;
    Object.keys(tf).forEach(function (t) { v[t] = (tf[t] / n) * idf(t, stats); }); return v;
  }
  function cosine(a, b) {
    var dot = 0, aa = 0, bb = 0;
    Object.keys(a).forEach(function (k) { dot += a[k] * (b[k] || 0); aa += a[k] * a[k]; });
    Object.keys(b).forEach(function (k) { bb += b[k] * b[k]; });
    return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
  }
  function bm25Tokens(qt, dt, stats) {
    var tf = counts(dt), dl = dt.length, avg = stats.avgdl || dl || 1, score = 0;
    qt.forEach(function (term) { var f = tf[term] || 0; if (!f) return; var den = f + K1 * (1 - B + B * dl / avg); score += idf(term, stats) * (f * (K1 + 1)) / den; });
    return score;
  }
  function scorePair(query, doc, stats) {
    var qs = abstract(query), ds = abstract(doc), shape = qs && qs === ds ? 1 : 0;
    var qt = toks(query), dt = toks(doc), qv = vector(qt, stats), dv = vector(dt, stats);
    var c = cosine(qv, dv), bm = bm25Tokens(qt, dt, stats);
    /* BM25 is corpus-relative; squash only for a stable blend, retaining rank information. */
    var bmn = bm > 0 ? bm / (bm + 2) : 0;
    return { score: +(SHAPE_WEIGHT * shape + TFIDF_WEIGHT * c + BM25_WEIGHT * bmn).toFixed(6), shape: shape, tfidf: +c.toFixed(6), bm25: +bm.toFixed(6) };
  }
  function similarity(a, b) { var stats = corpusStats([String(a || ""), String(b || "")]); return scorePair(a, b, stats).score; }
  /* many templates begin alike: FNV-1a over the whole one tells them apart (native/retrieval has the same) */
  function mark(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ("0000000" + h.toString(16)).slice(-8); }
  function mineTemplates(cards) {
    var core = viaCore("fixer.mineTemplates", { cards: cards || [] }), g = Object.create(null);
    if (core && Array.isArray(core.templates)) {
      var mined = core.templates.map(function (t) { return { id: t.id, template: t.template, covered: t.covered, confidence: t.confidence, kind: "mined" }; });
      try { if (W.MeridianBus && W.MeridianBus.beat) W.MeridianBus.beat("parallel.mining", true, 0, mined.length + " templates from " + (cards || []).length + " cards (Core)"); } catch (e) { }
      return mined;
    }
    (cards || []).forEach(function (c) { if (!c || c.wrong == null || c.fixed == null || c.proven !== true) return; var k = abstract(c.wrong) + "=>" + abstract(c.fixed); (g[k] = g[k] || []).push(c); });
    var out = []; Object.keys(g).forEach(function (k) { if (g[k].length >= 2) out.push({ id: "tmpl-" + k.slice(0, 32).replace(/[^a-zA-Z0-9]/g, "") + "-" + mark(k), template: k, covered: g[k].map(function (c) { return c.id; }), confidence: Math.min(0.95, 0.55 + 0.08 * g[k].length), kind: "mined" }); });
    /* 3.0.32 the pulse (organism node parallel.mining): how many templates the proven fixes gave */
    try { if (W.MeridianBus && W.MeridianBus.beat) W.MeridianBus.beat("parallel.mining", true, 0, out.length + " templates from " + (cards || []).length + " cards"); } catch (e) { }
    return out;
  }
  function ochiai(lineFailed, linePassed, totalFailed) { if (!totalFailed || !lineFailed) return 0; return +(lineFailed / Math.sqrt(totalFailed * (lineFailed + (linePassed || 0)))).toFixed(4); }
  /* Core ranks and mines in Meridian's Rust core (fixer.rankCards, fixer.topSimilar, fixer.mineTemplates: native/retrieval
     structural, held to this file's own answers by fixer/struct's golden file). This copy runs only when Core cannot be
     reached (an app on its own) or the cards are too many for one call. */
  function viaCore(method, args) {
    try {
      var d = W.MeridianData || null;
      if (!d || typeof d.call !== "function") return null;
      var req = JSON.stringify(args);
      if (req.length > 300000 && unescape(encodeURIComponent(req)).length > 900000) return null;   /* bytes, as the bridge counts them */
      var o = JSON.parse(d.call(method, req) || "null");
      return o && o.ok === true ? o : null;
    } catch (e) { return null; }
  }
  function fromCore(o, cards) {
    return o && Array.isArray(o.ranked) ? o.ranked.filter(function (r) { return r && cards[r.i]; }).map(function (r) { return { card: cards[r.i], score: r.score, evidence: { shape: r.shape, tfidf: r.tfidf, bm25: r.bm25 } }; }) : null;
  }
  function rankCards(query, cards) {
    var core = fromCore(viaCore("fixer.rankCards", { query: String(query || ""), cards: cards || [] }), cards || []);
    if (core) return core;
    var eligible = (cards || []).filter(function (c) { return c && (c.wrong || c.fixed || c.error); });
    var docs = eligible.map(normText), stats = corpusStats([String(query || "")].concat(docs));
    return eligible.map(function (c, i) { var m = scorePair(query, docs[i], stats); return { card: c, score: m.score, evidence: { shape: m.shape, tfidf: m.tfidf, bm25: m.bm25 } }; })
      .filter(function (x) { return x.score > 0.05; }).sort(function (a, b) { return b.score - a.score; });
  }
  function topSimilar(query, cards, n) {
    var core = fromCore(viaCore("fixer.topSimilar", { query: String(query || ""), cards: cards || [], n: Math.max(1, Number(n) || 3) }), cards || []);
    return core || rankCards(query, cards).slice(0, Math.max(1, Number(n) || 3));
  }
  var API = { abstract: abstract, similarity: similarity, mineTemplates: mineTemplates, ochiai: ochiai, rankCards: rankCards, topSimilar: topSimilar, corpusStats: corpusStats };
  W.MeridianStruct = API; if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
