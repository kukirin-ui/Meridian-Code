/* Chat, Parallel and Core: optional local semantic card search. Keyword search remains the fallback. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("search.embedding", function () { return window.MeridianEmbeddingSearch; });
(function (W) {
  "use strict";
  var KEY = "meridian-search-embeddings-enabled-v1", enabled = true, state = { ready: false, index: false, embedding: false, dim: 0, count: 0, pack: "", reason: "" };
  var CACHE = new Map(), CACHE_MAX = 64, cacheIdentity = null;
  /* the cached answers belong to one pack, index model, embedding model, vector size and card count: when Core's search
     service says any of them changed, or the service went away, they are dropped (engineering/core-audit-completion) */
  function clearCache() { CACHE.clear(); cacheIdentity = null; }
  function syncCacheIdentity(d) {
    var identity = [d.pack || "", d.model || "", d.embedding_model || "", Number(d.dim) || 0, Number(d.count) || 0].join("|");
    if (cacheIdentity !== identity) CACHE.clear();
    cacheIdentity = identity;
  }
  function cacheGet(q, kind) { var k = String(kind || "all") + ":" + String(q || "").trim().toLowerCase(); if (!k || !CACHE.has(k)) return null; var v = CACHE.get(k); CACHE.delete(k); CACHE.set(k, v); return v; }
  function cacheSet(q, v, kind) { var k = String(kind || "all") + ":" + String(q || "").trim().toLowerCase(); if (!k) return; if (CACHE.has(k)) CACHE.delete(k); CACHE.set(k, v); if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value); }
  try { var saved = W.localStorage.getItem(KEY); if (saved !== null) enabled = saved === "1"; } catch (e) {}
  function setEnabled(v) { enabled = !!v; try { W.localStorage.setItem(KEY, enabled ? "1" : "0"); } catch (e) {} apply(); return enabled; }
  function searchBase() {
    var p = W.MeridianBus && MeridianBus.model ? MeridianBus.model("search") : 0;
    return p > 0 ? "http://127.0.0.1:" + p : "";
  }
  /* Search is exposed through MeridianPage's capability; the lower library never needs this station's global. */
  function apply() { return !!(enabled && state.ready); }
  function search(query, opt) {
    opt = opt || {};
    if (!enabled || !state.ready) return Promise.resolve([]);
    var signal = opt.signal;
    var q = String(query || "").slice(0, 2000), kind = opt.kind === "fix" || opt.kind === "skill" ? opt.kind : "all";
    var hit = cacheGet(q, kind);
    if (hit) return Promise.resolve(hit);
    var base = searchBase();
    if (!base) return Promise.reject(new Error("the port table has no search index"));
    return W.fetch(base + "/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q, limit: 10, kind: kind === "all" ? undefined : kind, budget_ms: opt.budgetMs > 0 ? Math.round(opt.budgetMs) : undefined, also: opt.also && opt.also.length ? opt.also : undefined }), signal: signal })
      .then(function (r) { if (!r.ok) throw new Error("semantic search HTTP " + r.status); return r.json(); })
      .then(function (d) { var res = Array.isArray(d.results) ? d.results : []; cacheSet(q, res, kind); return res; });
  }
  function refresh() {
    var base = searchBase();
    if (!base) { clearCache(); state.ready = false; state.index = false; state.embedding = false; state.reason = "Search services offline"; apply(); return Promise.resolve(state); }
    return W.fetch(base + "/health", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("search proxy offline"); return r.json(); })
      .then(function (d) { syncCacheIdentity(d); state.ready = !!d.ready; state.index = !!d.index; state.embedding = !!d.embedding; state.dim = Number(d.dim) || 0; state.count = Number(d.count) || 0; state.pack = d.pack || ""; var bd = d.build || {}; state.rebuilding = !!d.rebuilding; state.build = bd; state.reason = state.ready ? "Ready" : bd.problem ? bd.problem + " Fix it in Core › Models › Search index." : d.rebuilding ? "Index being built again for " + (d.embedding_model || "the new model") + (bd.total ? ": " + bd.done + " / " + bd.total + " cards" : "") + " (keyword search meanwhile)" : !state.index ? "Index missing" : !state.embedding ? "Embedding server offline" : "Not ready"; apply(); return state; })
      .catch(function () { clearCache(); state.ready = false; state.index = false; state.embedding = false; state.reason = "Search services offline"; apply(); return state; });
  }
  W.MeridianEmbeddingSearch = { enabled: function () { return enabled; }, setEnabled: setEnabled, state: function () { return Object.assign({}, state); }, refresh: refresh, apply: apply, search: search };
  // probe the local proxy only once it has answered before (Models › Refresh/Start marks it): a phone without the
  // search services gets no request every 30 s and no refused-connection errors in the console
  var SEEN = "meridian-search-proxy-seen-v1";
  function seen() { try { return W.localStorage.getItem(SEEN) === "1"; } catch (e) { return false; } }
  var refresh0 = refresh;
  refresh = function () { return refresh0().then(function (v) { if (v.ready || v.index || v.embedding) { try { W.localStorage.setItem(SEEN, "1"); } catch (e) {} } return v; }); };
  W.MeridianEmbeddingSearch.refresh = refresh;
  function boot() { apply(); if (seen()) refresh(); }
  boot();
  W.MeridianClock.every(30, function () { if (enabled && seen()) refresh(); }, { name: "engine.search" });
})(window);
