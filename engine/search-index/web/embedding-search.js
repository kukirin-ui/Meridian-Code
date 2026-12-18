/* Meridian Chat: optional local semantic card search. Keyword search remains the fallback. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("search.embedding", function () { return window.MeridianEmbeddingSearch; });
(function (W) {
  "use strict";
  var KEY = "meridian-search-embeddings-enabled-v1", enabled = true, state = { ready: false, index: false, embedding: false, dim: 0, count: 0, pack: "", model: "", embeddingModel: "", reason: "" };
  var CACHE = new Map(), CACHE_MAX = 64, cacheIdentity = null;
  function cacheGet(q) { var k = String(q || "").trim().toLowerCase(); if (!k || !CACHE.has(k)) return null; var v = CACHE.get(k); CACHE.delete(k); CACHE.set(k, v); return v; }
  function cacheSet(q, v) { var k = String(q || "").trim().toLowerCase(); if (!k) return; if (CACHE.has(k)) CACHE.delete(k); CACHE.set(k, v); if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value); }
  try { var saved = W.localStorage.getItem(KEY); if (saved !== null) enabled = saved === "1"; } catch (e) {}
  function setEnabled(v) { enabled = !!v; try { W.localStorage.setItem(KEY, enabled ? "1" : "0"); } catch (e) {} apply(); return enabled; }
  function searchBase() {
    var p = W.MeridianBus && MeridianBus.model ? MeridianBus.model("search") : 0;
    return p > 0 ? "http://127.0.0.1:" + p : "";
  }
  function apply() {
    var K = W.MeridianKnowledge;
    if (!K || !K.setRemoteVectorSearch) return;
    if (!enabled || !state.ready) { K.setRemoteVectorSearch(null); return; }
    K.setRemoteVectorSearch(function (query, opt) {
      var signal = opt && opt.signal;
      var q = String(query || "").slice(0, 2000), hit = cacheGet(q);
      if (hit) return Promise.resolve(hit);
      var base = searchBase();
      if (!base) return Promise.reject(new Error("the port table has no search index"));
      return W.fetch(base + "/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q, limit: 10 }), signal: signal })
        .then(function (r) { if (!r.ok) throw new Error("semantic search HTTP " + r.status); return r.json(); })
        .then(function (d) { var res = Array.isArray(d.results) ? d.results : []; cacheSet(q, res); return res; });
    });
  }
  function refresh() {
    var base = searchBase();
    if (!base) { state.ready = false; state.index = false; state.embedding = false; state.reason = "Search services offline"; apply(); return Promise.resolve(state); }
    return W.fetch(base + "/health", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("search proxy offline"); return r.json(); })
      .then(function (d) { var model = d.model || "", embeddingModel = d.embedding_model || ""; var identity = [d.pack || "", model, embeddingModel, Number(d.dim) || 0, Number(d.count) || 0].join("|"); if (cacheIdentity !== null && identity !== cacheIdentity) CACHE.clear(); cacheIdentity = identity; state.ready = !!d.ready; state.index = !!d.index; state.embedding = !!d.embedding; state.dim = Number(d.dim) || 0; state.count = Number(d.count) || 0; state.pack = d.pack || ""; state.model = model; state.embeddingModel = embeddingModel; var bd = d.build || {}; state.rebuilding = !!d.rebuilding; state.build = bd; state.reason = state.ready ? "Ready" : bd.problem ? bd.problem + " Fix it in Core › Boot › Search index." : d.rebuilding ? "Index being built again for " + (d.embedding_model || "the new model") + (bd.total ? ": " + bd.done + " / " + bd.total + " cards" : "") + " (keyword search meanwhile)" : !state.index ? "Index missing" : !state.embedding ? "Embedding server offline" : "Not ready"; apply(); return state; })
      .catch(function () { state.ready = false; state.index = false; state.embedding = false; state.reason = "Search services offline"; apply(); return state; });
  }
  W.MeridianEmbeddingSearch = { enabled: function () { return enabled; }, setEnabled: setEnabled, state: function () { return Object.assign({}, state); }, refresh: refresh, apply: apply };
  // probe the local proxy only once it has answered before (Models › Refresh/Start marks it): a phone without the
  // search services gets no request every 30 s and no refused-connection errors in the console
  var SEEN = "meridian-search-proxy-seen-v1";
  function seen() { try { return W.localStorage.getItem(SEEN) === "1"; } catch (e) { return false; } }
  var refresh0 = refresh;
  refresh = function () { return refresh0().then(function (v) { if (v.ready || v.index || v.embedding) { try { W.localStorage.setItem(SEEN, "1"); } catch (e) {} } return v; }); };
  W.MeridianEmbeddingSearch.refresh = refresh;
  function boot() { apply(); if (seen()) refresh(); }
  if (W.MeridianKnowledge) boot(); else W.addEventListener("load", boot);
  W.setInterval(function () { if (enabled && seen()) refresh(); }, 30000);
})(window);
