/* The knowledge screen: the pack from Core's mirror, the library view, and the vector sidecar.
   Search, the cards a model is given, the agent layer, the size and whether a message is a task are Core's (engine.pack).
   This file asks and shows. It does not rank. */
(function () {
  "use strict";
  /* 3.0.00: the pack is in Meridian Core only. Core's Mind serves it in the mirror's "pack" section (the same read-only memory
     for every app, MeridianData.mirrorSection), so no app carries a copy and all of them read the same knowledge. Without
     Core the pack is empty and the app works on its own (meridian-mind.js: standalone, everything answers empty). The
     engine looks at the section's version at most every few seconds and reads it again only when Core changed it. */
  var W = window, EMPTY = { version: "", cards: [] }, packV = null, packAt = 0, PACK_LOOK = 3000;
  function fromCore() {
    var d = W.MeridianData; if (!d || typeof d.mirrorSection !== "function") return null;
    try {
      var ix = typeof d.mirrorIndex === "function" ? JSON.parse(d.mirrorIndex("0") || "null") : null;
      var v = ix && ix.sections ? ix.sections.pack : undefined;
      if (v === undefined) return null;
      if (v === packV && D && D.cards.length) return null;
      var t = d.mirrorSection("pack"); if (!t) return null;
      var o = JSON.parse(t); if (!o || !Array.isArray(o.cards)) return null;
      packV = v; return o;
    } catch (e) { return null; }
  }
  var D = W.MERIDIAN_KNOWLEDGE_DATA && Array.isArray(W.MERIDIAN_KNOWLEDGE_DATA.cards) ? W.MERIDIAN_KNOWLEDGE_DATA : EMPTY;   /* Core's pack comes after the first frame */
  W.MERIDIAN_KNOWLEDGE_DATA = D;
  /* a new pack from Core (Core came up after this app, or Core has a newer pack): take it, build the index again, tell the
     apps (meridian-cards.js applies the owner's edits to it again) */
  function look(force) {
    var now = Date.now(); if (!force && now - packAt < PACK_LOOK) return false; packAt = now;
    var o = fromCore(); if (!o) return false;
    D = o; W.MERIDIAN_KNOWLEDGE_DATA = D; reindex();
    if (W.MeridianKnowledge) { W.MeridianKnowledge.version = D.version; W.MeridianKnowledge.prefixApex = D.prefixApex; small = null; }
    try { W.dispatchEvent(new CustomEvent("meridian-pack", { detail: { version: D.version, cards: D.cards.length } })); } catch (e) { }
    return true;
  }
  var W = window, doc = W.document;
  var HELPERS = [
    { id: "meridian", en: "Meridian",  areas: ["meridian"] },
    { id: "termux", en: "Termux",  areas: ["termux"] },
    { id: "localai", en: "Local AI",  areas: ["localai"] },
    { id: "android", en: "Android",  areas: ["android"] },
    { id: "windows", en: "Windows",  areas: ["windows"] },
    { id: "coding", en: "Coding",  areas: ["coding"] },
    { id: "reference", en: "Reference",  areas: ["reference"] },
    { id: "method", en: "Methods",  areas: ["method"] }
  ];
  function scriptApp() {
    try {
      var s = doc && (doc.currentScript || doc.querySelector('script[src$="meridian-knowledge.js"]'));
      var a = s && s.getAttribute("data-app"); if (a) return a;
    } catch (e) {}
    var p = String((W.location && W.location.pathname) || "");
    return W.MERIDIAN_APP || (/www_gaming\//.test(p) ? "gaming" : /www_parallel\//.test(p) ? "parallel" : /www_nullcloud\//.test(p) ? "nullcloud" : /\/www\//.test(p) ? "chat" : "");
  }
  var APP = scriptApp();

  var byId = {}, built = false;
  function reindex() { byId = {}; built = false; }
  function fold(s) {
    s = String(s || "").toLowerCase();
    try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return s.replace(/\u0111/g, "d");
  }
  try { W.addEventListener("meridian-mirror-ready", function () { look(true); }); W.addEventListener("meridian-pack-ready", function () { look(true); }); } catch (e) {}

  function ensure() {
    look(false);
    if (built) return; built = true;
    (D.cards || []).forEach(function (c) { if (c && c.id) byId[fold(c.id)] = c; });
  }
  function plainWords(s) { return String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 2; }); }
  function helperOf(id) { for (var i = 0; i < HELPERS.length; i++) if (HELPERS[i].id === id) return HELPERS[i]; return null; }
  var FAMILY = [
    { id: "core", name: "Meridian Core", pkg: "com.meridian.core", model: false },
    { id: "chat", name: "Meridian Chat", pkg: "com.meridian.chat", model: true },
    { id: "gaming", name: "Meridian Gaming", pkg: "com.meridian.shell.gaming", model: true },
    { id: "parallel", name: "Parallel", pkg: "com.meridian.parallel", model: true },
    { id: "nullcloud", name: "NullCloud", pkg: "com.meridian.nullcloud", model: true }
  ];
  function famOf(a) { a = String(a || "").toLowerCase(); for (var i = 0; i < FAMILY.length; i++) if (FAMILY[i].id === a || FAMILY[i].pkg === a) return FAMILY[i]; return null; }
  function coreAsk(method, body) {
    try {
      var d = W.MeridianData;
      if (!d || typeof d.call !== "function") return null;
      var s = d.call(method, JSON.stringify(body || {}));
      if (!s) return null;
      var o = JSON.parse(s);
      return o && o.ok === false ? null : o;
    } catch (e) { return null; }
  }
  function packAsk(body) { return coreAsk("engine.pack", body); }
  function optOf(opt) {
    opt = opt || {}; var o = {};
    ["app", "helper", "k", "chars", "minScore", "minCover", "rel", "kinds", "area", "status"].forEach(function (k) { if (opt[k] != null && opt[k] !== "") o[k] = opt[k]; });
    if (opt.ids === false) o.ids = false;
    if (opt.methods === false) o.methods = false;
    if (opt.split === false) o.split = false;
    if (opt.brief === false) o.brief = false;
    return o;
  }
  function search(q, opt) {
    opt = opt || {};
    var body = optOf(opt); body.op = "search"; body.q = q;
    if (opt.app === undefined) body.app = APP;
    var r = packAsk(body);
    if (!r || !r.hits) return [];
    ensure();
    var out = [];
    r.hits.forEach(function (h) {
      var c = byId[fold(h.id)]; if (!c) return;
      if (opt.area && opt.area !== c.area) return;
      if (opt.status && opt.status.indexOf(c.status) < 0) return;
      out.push({ card: c, score: h.score, cover: h.cover, rank: h.rank, ref: !!h.ref });
    });
    return out;
  }
  function sizeFor(b, tiny) { var r = packAsk({ op: "size", b: Number(b) || 0, tiny: !!tiny }); return r && r.size ? r.size : ""; }
  function agent(opt) { opt = opt || {}; var r = packAsk({ op: "agent", app: opt.app || APP, size: opt.size || "full" }); return r && typeof r.text === "string" ? r.text : ""; }
  var small = null;
  function prefixFor(app) { var r = packAsk({ op: "prefix", app: app || APP }); return r && typeof r.text === "string" ? r.text : ""; }
  function isTask(q) { var r = packAsk({ op: "task", q: q || "" }); return !!(r && r.task); }
  function compact(c, maxChars) { var r = packAsk({ op: "compact", card: c || {}, chars: maxChars || 0 }); return r && typeof r.text === "string" ? r.text : ""; }
  function label(c) { var r = packAsk({ op: "label", card: c || {} }); return r && typeof r.text === "string" ? r.text : ""; }
  function route(q, opt) { var r = packAsk({ op: "route", q: q || "", app: opt && opt.app }); return r && typeof r.helper === "string" ? r.helper : ""; }
  function answered(r) {
    if (!r || r.ok === false) return { used: [], statuses: [], noCard: true, helper: "", text: "" };
    return { used: r.used || [], statuses: r.statuses || [], noCard: !!r.noCard, helper: r.helper || "", text: r.text || "" };
  }
  /* ---------- knowledge.find: the one way a question gets the library's knowledge (MeridianEngines, meridian-page.js) ----------
     Chat, Aurora, the Coder, Media, the Fixer, NullCloud and the rescue ask here; none of them searches on its own.
     input  { q, task (true: it is about work for sure, an error for one), modelB (billions, 0 = unknown), room ("tiny" | "small" | "full"; else from modelB), app, brief, methods,
              learned (false = none), career (how many competencies, 0 = none), chars (at most so much text in all),
              skills [ids] (these skill cards' working rules), lang (the skill card of that language: its types, interfaces and errors),
              library (false = nothing from the pack), notes (how many of Core's Mind: skills, contexts, lessons, documents, each with its trust; docs: false = no documents),
              guide (true: the skill cards about this subject too, by words and by meaning), own (true: what only this app has: its
              synced recipes, the lessons its owner kept, the dictionary, the Knowledge Tree's questions), work (how many whole programs this phone proved for such a request, with slot),
              proven { lang, error { text, signature }, slice, max, cards, lessons } (the fixes the Sandbox proved for this error: max for the
              text; cards and lessons whole, for the fix templates),
              judged (how many earlier messages like this one, with the model and whether its answer held),
              examples (how many tasks this phone did and verified, 0 = none; slot = that model slot's first). Without a q only what is named here is looked up. }
     output { text (what the model gets, "" when nothing fits), note (the NO CARD line, for a question about work only),
              used (ids: exactly what is in the text), cards [{ id, title, status, version, source ("web", "nullcloud:…": its text once came from a page, so it may ask for nothing on its own), from: "proven" | "library" | "learned" | "note" | "skill" | "recipe" | "lesson" | "dictionary" | "tree" | "examples" | "career" }], task (it is about work),
              fixes, lessons, work (the whole cards and programs asked for), verdict "found" | "nothing",
              evidence { cards: "words" | "words and meaning" | "words, meaning and a second reading" (the reranker), why } }
     Croatian is searched as it is written (Core's word table); it waits for no translation. A message that asks for no work is
     searched by its words only: a card near in meaning alone would answer small talk with a repair.
     The room (ROOMS.all, or chars) is for everything together, filled in the order of trust: proven fixes, the library, learned,
     skills, examples, competencies. What does not fit is left out whole and is not in "used". More is not better: added context helps a
     repair only when it is about that very task, a near miss from the same project makes it worse, and one prompt with every
     source joined did no better than the best single source (arxiv.org/abs/2603.29067; big models, a small one has less room). */
  var SMALL_B = 8, MEANING_S = 1.5, SPARE_S = 0.2, lookedAt = 0;
  var ROOMS = {
    tiny: { b: 1, k: 1, chars: 700, methods: false, learned: 500, guide: 0, note: 300, examples: 700, all: 1500 },
    small: { k: 1, chars: 1800, methods: false, learned: 1200, guide: 900, note: 500, examples: 1500, all: 6400 },
    full: { k: 0, chars: 0, methods: true, learned: 3000, guide: 2400, note: 700, examples: 3000, all: 0 }
  };
  /* the version of a card's text (FNV-1a, as MeridianRouter counts it), so a proven program can be run again when a card changes */
  function versionOf(t) { var h = 0x811c9dc5; t = String(t == null ? "" : t); for (var i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0; return ("0000000" + h.toString(16)).slice(-8); }
  /* a skill card's working rules: without where they come from and how they are learned */
  function rulesOf(c) { return String(c.body || "").split(/\n(?=## )/).filter(function (p, i) { return i > 0 && !/^## (Sources|How it is learned)/.test(p); }).map(function (p) { return p.trim(); }).join("\n"); }
  function near(q, app, seconds, signal) {
    var bridge = embeddingBridge(), end = Date.now() + seconds * 1000;
    if (!bridge) return Promise.resolve({ hits: null, why: "this app has no search by meaning" });
    function left() { return end - Date.now(); }
    function state() { return bridge.state() || {}; }
    function go() {
      if (!state().ready) return { hits: null, why: state().reason || "the search by meaning is not running" };
      /* the reranker reads what the words found too, also below the words' own bar */
      var w = packAsk({ op: "also", q: q, app: app }), also = w && w.ids ? w.ids : [];
      return bridge.search(q, { signal: signal, kind: "fix", budgetMs: Math.max(200, left() - 100), also: also }).then(function (raw) {
        /* which of them are near enough is Core's to say, by the bars measured on this phone (library/model-context FindTune) */
        return { hits: (raw || []).filter(function (h) { return h && h.id; }).map(function (h) { return { id: h.id, cosine: Number(h.cosine), rerank: h.rerank !== undefined ? Number(h.rerank) : undefined }; }), why: "" };
      });
    }
    /* not known to run: look once a minute, when somebody asks */
    var first = !state().ready && Date.now() - lookedAt > 60000 ? (lookedAt = Date.now(), bridge.refresh()) : null;
    var timer, late = new Promise(function (resolve) { timer = setTimeout(function () { resolve({ hits: null, why: "the search by meaning took over " + seconds.toFixed(1) + " s" }); }, seconds * 1000); });
    return Promise.race([Promise.resolve(first).then(go).catch(function (e) { return { hits: null, why: String(e && e.message || e) }; }), late]).then(function (r) { clearTimeout(timer); return r; });
  }
  var LANG_CARD = { python: "L-11", c: "L-12", cpp: "L-12", javascript: "L-13", typescript: "L-13", web: "L-13", rust: "L-14", go: "L-14", bash: "L-05", java: "L-25", kotlin: "L-25", lua: "L-10", ruby: "L-10" };
  /* what Core's Mind holds about a question. Its scores have no fixed scale, so a hit must reach half of the best one's score and
     half of the question's words: a card that shares one common word with a message is noise in a small prompt. Fixes come only
     through "proven", where the error itself has to match. */
  var NOTE_CUT = 0.5;
  function noted(M, q, input) {
    var out = [], n = input.notes, hits = [], top;
    function add(id, title, trust, text, url, scope, doc) { out.push({ id: id, title: String(title || id), trust: trust || "UNVERIFIED", text: String(text || "").replace(/\s+/g, " ").trim(), url: url || "", scope: scope || "", source: doc ? "web" : "" }); }
    try { hits = M.search(q, n * 2).filter(function (h) { return h.card.kind !== "fix"; }); } catch (e) { }
    top = hits.length ? hits[0].score : 0;
    hits.filter(function (h) { return h.score >= top * NOTE_CUT && h.hit >= NOTE_CUT; }).slice(0, n).forEach(function (h) { var c = h.card; add(c.id, c.title, c.trust, c.body, "", c.scope); });
    if (input.docs !== false) try { var d = M.query(q, { limit: n, kinds: ["doc"] }); (d && d.ok ? d.hits || [] : []).forEach(function (h) { if (h && h.kind === "doc" && out.length < n + 2) add(h.id, h.title, h.trust, h.text, h.url, h.scope, true); }); } catch (e) { }
    return out;
  }
  function find(input, ctx) {
    var q = String(input.q || "").trim(), b = Number(input.modelB) || 0, room = ROOMS[input.room] ? input.room : b > 0 && b <= SMALL_B ? "small" : "full", R = ROOMS[room];
    var P = input.proven && typeof input.proven === "object" ? input.proven : null, SK = Array.isArray(input.skills) ? input.skills.slice() : [], L = W.MeridianLibrary;
    if (LANG_CARD[input.lang] && SK.indexOf(LANG_CARD[input.lang]) < 0) SK.push(LANG_CARD[input.lang]);
    if (!q && !P && !SK.length) return { verdict: "nothing", text: "", note: "", used: [], cards: [], evidence: { cards: "words", why: "no question" } };
    var task = !!q && (input.task === true || isTask(q)), s = Math.min(MEANING_S, ctx.left() - SPARE_S);
    return Promise.all([
      task && input.library !== false && s > 0.2 ? near(q, input.app || APP, s, ctx.signal) : { hits: null, why: task ? "no time for the search by meaning" : "" },
      P && L ? Promise.resolve(L.forError(P)).catch(function () { return null; }) : null
    ]).then(function (got) {
      var v = got[0], fx = got[1] || { fixes: [], lessons: [], picked: [] }, parts = [], used = [], cards = [], ML = W.MeridianLearn, M = W.MeridianMind, f = { text: "", used: [] }, x;
      var left = Number(input.chars) > 0 ? Number(input.chars) : R.all || Infinity;
      function put(text, from, list) {
        if (!list.length || !text || text.length + 2 > left) return;
        left -= text.length + 2; parts.push(text);
        list.forEach(function (c) { used.push(c.id); cards.push({ id: c.id, title: c.title || c.id, status: c.status || "", version: c.version || "", category: c.category || "", source: c.source || "", from: c.from || from }); });
      }
      function has(id) { return used.indexOf(id) >= 0; }
      fx.picked.forEach(function (c) { put(c.text, "proven", [{ id: c.id, title: c.title, status: "proven", version: versionOf(c.card.fixed) }]); });
      if (q && input.library !== false) {
        var body = optOf({ app: input.app || APP, k: R.k || null, chars: R.chars || null, methods: input.methods == null ? R.methods : input.methods === true, brief: input.brief === true });
        body.op = v.hits ? "fused" : "formodel"; body.q = q; body.modelB = R.b || b; if (v.hits) body.vector = v.hits;
        f = answered(packAsk(body));
        put(f.text, "library", f.used.map(function (id, i) { var c = card(id) || {}; return { id: id, title: c.title, status: f.statuses[i] || c.status, category: c.cat || "", version: c.body ? versionOf(c.body) : "" }; }));
      }
      if (ML && input.learned !== false && q.length > 3) try {
        x = ML.forModel(q, Math.min(R.learned, left - 2));
        var own = {}; if (x.used.length && ML.all) ML.all().forEach(function (c) { own[c.id] = c; });
        put(x.text, "learned", x.used.map(function (id) { var c = own[id]; return { id: id, title: (x.titles || {})[id], status: "learned", source: c ? String(c.from || "") : "", version: c ? versionOf(String(c.intent || "") + "\n" + String(c.method || "")) : "" }; }));
      } catch (e) { }
      var own = input.own === true && q ? MeridianPage.need("knowledge.own") : null, RT = input.guide === true && R.guide && q && !(room === "small" && f.used.length) ? MeridianPage.need("router") : null;
      return Promise.resolve(RT ? RT.route(q, { kind: "chat", pool: own ? own.recipes() : null, filter: own ? own.on : null, budgetTokens: Math.min(R.guide, Math.floor(left / 4)) }).catch(function () { return null; }) : null).then(function (g) {
        if (g && !g.empty) put(g.text, "skill", g.used.map(function (u) { var c = g.skills.concat(g.recipes).filter(function (k) { return k.id === u.id; })[0] || {}; return { id: u.id, title: c.title, status: u.src === "pool" ? "recipe" : "skill", version: u.version, from: u.src === "pool" ? "recipe" : "skill" }; }));
        return own ? own.more(q, { used: used.slice(), have: parts.join("\n"), room: room, left: ctx.left }).catch(function () { return []; }) : [];
      }).then(function (more) {
      more.forEach(function (m) { put(m.text, m.from, m.cards); });
      if (M && q && input.notes > 0) noted(M, q, input).forEach(function (h) {
        if (has(h.id) || parts.some(function (p) { return h.title && p.indexOf(h.title) >= 0; })) return;
        /* the trust as it holds here: a record verified on another phone or Android says so (Constitution C8) */
        put("--- NOTE " + h.id + " [" + h.trust + (h.scope ? ": " + h.scope : "") + "] ---\n" + h.title + (h.url ? " (" + h.url + ")" : "") + ": " + h.text.slice(0, R.note), "note", [{ id: h.id, title: h.title, status: h.trust, source: h.source }]);
      });
      SK.forEach(function (id) {
        var c = (W.SKILL_CARDS || {})[id];
        if (c) put("--- SKILL " + id + " (" + c.title + ") ---\n" + rulesOf(c), "skill", [{ id: id, title: c.title, status: "skill", version: versionOf(c.body) }]);
      });
      if (M && q && input.examples > 0) try {
        x = M.examples(q, { slot: input.slot || "", n: input.examples, chars: Math.min(Number(input.chars) > 0 ? left : R.examples, left - 2) });
        put(x.text, "examples", x.used.map(function (id) { return { id: id, title: "A task this phone did and verified", status: "verified" }; }));
      } catch (e) { }
      var HEAD = "Career Library: relevant professional competencies (source status retained; guidance only, never above a proven fix or the run's own evidence):\n";
      /* the professions' competencies are cards of the same library (area career): the best ones that the search above did not bring already */
      if (q && input.career > 0 && left > HEAD.length + 200) search(q, { app: input.app || APP, k: input.career, area: "career" }).forEach(function (h) {
        var c = h.card; if (has(c.id)) return;
        put(HEAD + "--- COMPETENCY " + c.id + " [" + c.status + "] ---\n" + c.body, "career", [{ id: c.id, title: c.title, status: c.status, category: c.cat, version: versionOf(c.body) }]);
        if (has(c.id)) HEAD = "";
      });
      var work = []; if (M && q && input.work > 0) try { x = M.episodes({ q: q.slice(0, 1500), slot: input.slot || "" }); work = (x && x.ok ? x.rows || [] : []).filter(function (r) { return r && r.reply && (r.trust === "VERIFIED" || Number(r.reward) >= 1); }).slice(0, input.work); } catch (e) { }
      /* how earlier answers to messages like this one ended, and which model gave them (the router reads it: engine/answer) */
      var judged = []; if (M && q && input.judged > 0) try { x = M.episodes({ q: q.slice(0, 1500), limit: input.judged }); judged = (x && x.ok ? x.rows || [] : []).filter(function (r) { return r && r.model && r.prompt && (Number(r.reward) === 1 || r.reward === 0); }).map(function (r) { return { text: String(r.prompt).slice(0, 600), model: r.model, pass: Number(r.reward) === 1 }; }); } catch (e) { }
      return { judged: judged, work: work, verdict: used.length || fx.fixes.length || fx.lessons.length || work.length ? "found" : "nothing", text: parts.join("\n\n"), note: !used.length && task ? (room === "tiny" ? f.text.slice(0, 300) : f.text) : "", used: used, cards: cards,
        fixes: fx.fixes, lessons: fx.lessons, task: task,
        evidence: { cards: !v.hits ? "words" : v.hits.some(function (h) { return h.rerank !== undefined; }) ? "words, meaning and a second reading" : "words and meaning", why: v.why } };
      });
    });
  }
  MeridianEngines.answer("knowledge", "find", find);
  /* knowledge.brief: who the model is and what it has here, sized for it; method: the long way of working (for a big model) */
  MeridianEngines.answer("knowledge", "brief", function (i) {
    var size = i.size === "mini" || i.size === "small" ? i.size : "full", t = agent({ app: i.app || APP, size: size });
    /* what he said he is (the guide's "What are you?"): the answer fits his work */
    var is = ""; try { is = String(W.MeridianData && W.MeridianData.get("aurora", "worksAs") || "").replace(/[^\p{L}\p{N} \/-]/gu, "").slice(0, 60); } catch (e) { is = ""; }
    if (t && is && is !== "null") t += "\nThe user said he is: " + is + ". Pick examples and words that fit; do not mention it.";
    return { verdict: t ? "found" : "nothing", text: t || "You are Meridian, the user's assistant on this phone. Reply in the language of the user's last message (Croatian or English).", method: i.method === true ? String(W.APEX_PROMPT || "") : "" };
  });
  /* Search-index is a higher engine station: the library receives its implementation through the declared page capability. */
  function embeddingBridge() {
    if (typeof MeridianPage === "undefined" || !MeridianPage.need) return null;
    return MeridianPage.need("search.embedding") || null;
  }
  function remoteSearch() {
    var bridge = embeddingBridge(), state = bridge ? bridge.state() : null;
    return state && state.ready ? bridge.search : null;
  }
  /* Typed semantic sidecar results. Recipe fusion remains fix-only; ICM consumes skill IDs separately. */
  function semanticSearchWith(remote, query, opt) {
    opt = opt || {};
    var controller = typeof AbortController === "function" ? new AbortController() : null, timer;
    var timeout = new Promise(function (resolve) { timer = setTimeout(function () { if (controller) controller.abort(); resolve(null); }, 1500); });
    var request = Promise.resolve().then(function () {
      return remote(String(query || ""), { signal: controller && controller.signal, kind: "skill" });
    }).then(function (raw) {
      if (!Array.isArray(raw)) return [];
      return raw.map(function (h) {
        var id = String(h && h.id || ""), cosine = Number(h && h.cosine), kind = String(h && h.kind || "");
        if (kind !== "skill" || id.indexOf("skill:") !== 0 || !Number.isFinite(cosine) || cosine < 0.55) return null;
        return { id: id.slice(6), cosine: Math.min(1, cosine), kind: kind };
      }).filter(Boolean).slice(0, Math.max(1, Math.min(10, Number(opt.limit) || 10)));
    }).catch(function () { return []; });
    return Promise.race([request, timeout]).then(function (hits) { return hits === null ? [] : hits; })
      .finally(function () { clearTimeout(timer); });
  }
  function semanticSearch(query, opt) {
    var remote = remoteSearch();
    if (remote) return semanticSearchWith(remote, query, opt);
    var bridge = embeddingBridge();
    if (bridge && typeof bridge.refresh === "function") {
      return Promise.resolve().then(function () { return bridge.refresh(); }).then(function () {
        var refreshed = remoteSearch();
        return refreshed ? semanticSearchWith(refreshed, query, opt) : [];
      }).catch(function () { return []; });
    }
    return Promise.resolve([]);
  }
  function card(id) { ensure(); return byId[fold(id)] || null; }
  function stats() { var s = { total: D.cards.length }; D.cards.forEach(function (c) { s[c.status] = (s[c.status] || 0) + 1; }); return s; }

  /* ---------- library view: browse(opt) ----------
     opt: { lang: "en"|"hr", app, helper, query, cardId, copy(text), onAsk(text, card), onRun(cmd, card), onClose() }. Offline. */
  var UI = null;
  var TX = {
    en: { title: "Recipe library", ph: "Search: error, command, card id…", all: "All", proven: "Proven", verified: "Verified", inbox: "Inbox", method: "Method", learned: "Learned",
      close: "Close", back: "Back", copy: "Copy card", copied: "Card copied", ask: "Ask with this card", run: "Run", more: "Show more",
      none: "NO CARD for this search. Try the exact error line, fewer words, or another helper.", inboxNote: "Inbox: unreviewed. Follow its Verify step before you trust it.", verifiedNote: "Verified: the answer was checked against a quote from its source.",
      methodNote: "APEX method recipe: a way of working, not a device fix.", count: "{n} cards · {p} proven · {v} verified · {i} inbox · {m} method", hits: "{n} found", helper: "Helper" }
  };
  var CSS = "#mkb{position:fixed;inset:0;z-index:2147483000;background:rgba(7,8,12,.97);color:#e9e7f2;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 10px) 12px calc(env(safe-area-inset-bottom,0px) + 10px);box-sizing:border-box}"
    + "#mkb *{box-sizing:border-box}#mkb .mkh{display:flex;align-items:center;gap:8px}#mkb .mkh b{flex:1;font-size:17px;letter-spacing:.02em}"
    + "#mkb button{font:inherit;color:inherit;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:6px 12px;min-height:34px;cursor:pointer}"
    + "#mkb button.on{background:#e9e7f2;color:#111;border-color:#e9e7f2}#mkb input{width:100%;font:inherit;color:inherit;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:10px 12px;margin:10px 0 8px;outline:none}"
    + "#mkb .mkchips{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;flex:none;scrollbar-width:none}#mkb .mkchips button{flex:none;padding:4px 10px;min-height:30px;font-size:13px}"
    + "#mkb .mkmeta{font-size:12px;opacity:.65;margin:2px 0 6px}#mkb .mklist{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch}"
    + "#mkb .mkit{display:block;width:100%;text-align:left;border-radius:14px;padding:10px 12px;margin:0 0 8px;min-height:0}#mkb .mkit b{display:block;font-size:14px}#mkb .mkit span{display:block;font-size:12px;opacity:.72;margin-top:2px}"
    + "#mkb .mkid{font:12px ui-monospace,monospace;opacity:.8;margin-right:6px}#mkb .mkbadge{display:inline-block;font-size:11px;border-radius:999px;padding:1px 8px;margin-right:6px;border:1px solid}"
    + "#mkb .mkbadge.proven{color:#7fe3a8;border-color:#7fe3a8}#mkb .mkbadge.inbox{color:#ffcf6e;border-color:#ffcf6e}#mkb .mkbadge.verified{color:#6fd3ff;border-color:#6fd3ff}#mkb .mkbadge.method{color:#a9b8ff;border-color:#a9b8ff}#mkb .mkbadge.learned{color:#22d3ee;border-color:#22d3ee}"
    + "#mkb .mkcard{flex:1;overflow-y:auto;padding:4px 2px}#mkb .mkcard h3{font-size:16px;margin:8px 0}#mkb .mkcard h4{font-size:14px;margin:12px 0 4px}#mkb .mkcard p{margin:6px 0}#mkb .mkcard ol,#mkb .mkcard ul{margin:4px 0 6px 20px;padding:0}"
    + "#mkb code{font:12.5px ui-monospace,monospace;background:rgba(255,255,255,.08);border-radius:6px;padding:1px 5px;word-break:break-word}#mkb pre{white-space:pre-wrap;word-break:break-word;background:rgba(255,255,255,.06);border-radius:10px;padding:8px;font:12.5px ui-monospace,monospace}"
    + "#mkb .mknote{font-size:12px;border-radius:10px;padding:6px 10px;background:rgba(255,207,110,.1);margin:6px 0}#mkb .mkrow{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}"
    + "#mkb .mkcmd{display:flex;gap:8px;align-items:center;margin:4px 0}#mkb .mkcmd code{flex:1}#mkb .mkempty{opacity:.8;padding:14px 4px}";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function inl(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>"); }
  function mdHtml(md) {
    var lines = String(md || "").replace(/\r/g, "").split("\n"), h = "", list = "", pre = null;
    function endList() { if (list) { h += "</" + list + ">"; list = ""; } }
    lines.forEach(function (l) {
      if (pre !== null) { if (/^\s*```/.test(l)) { h += "<pre>" + esc(pre.join("\n")) + "</pre>"; pre = null; } else pre.push(l); return; }
      if (/^\s*```/.test(l)) { endList(); pre = []; return; }
      var m;
      if ((m = l.match(/^#\s+(.*)/))) { endList(); h += "<h3>" + inl(m[1]) + "</h3>"; }
      else if ((m = l.match(/^#{2,4}\s+(.*)/))) { endList(); h += "<h4>" + inl(m[1]) + "</h4>"; }
      else if ((m = l.match(/^\s+(\d+)\.\s+(.*)/))) { if (list !== "ol") { endList(); h += "<ol>"; list = "ol"; } h += "<li>" + inl(m[2]) + "</li>"; }
      else if ((m = l.match(/^- \*\*([^*]+):\*\*\s*(.*)/))) { endList(); h += "<p><b>" + esc(m[1]) + ":</b> " + inl(m[2]) + "</p>"; }
      else if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (list !== "ul") { endList(); h += "<ul>"; list = "ul"; } h += "<li>" + inl(m[1]) + "</li>"; }
      else if (l.trim()) { endList(); h += "<p>" + inl(l) + "</p>"; }
    });
    if (pre !== null) h += "<pre>" + esc(pre.join("\n")) + "</pre>";
    endList();
    return h;
  }
  var CMD0 = /^(pkg|apt|apt-get|dpkg|pip|pip3|python3?|npm|node|git|curl|wget|ls|cat|head|grep|echo|mkdir|cd|export|nproc|free|df|du|uname|getprop|settings|cmd|pm|am|adb|fastboot|llama-[a-z]+|termux-[a-z-]+|proot-distro|sshd?|ssh-keygen|chmod|ln|cp|tar|unzip|sed|find|command|vulkaninfo|clinfo|sh|bash)\b/;
  /* the commands of a fix card's Steps (not its Symptoms: those are error lines) */
  function commands(c) {
    var out = [], seen = {}, body = String(c.body || ""), m = body.match(/\*\*Steps:\*\*\s*\n([\s\S]*?)(?=\n- \*\*|$)/);
    if (m) body = m[1];
    body.replace(/```(?:[a-z]*)\n([\s\S]*?)```/g, function (_m, blk) { blk.split("\n").forEach(function (l) { l = l.trim(); if (l && !/^#/.test(l) && CMD0.test(l) && !seen[l]) { seen[l] = 1; out.push(l); } }); return ""; })
      .replace(/`([^`\n]{3,220})`/g, function (_m, s) { s = s.trim(); if (CMD0.test(s) && (/\s/.test(s) || /^(termux-[a-z-]+|nproc|free|df|uname|getprop|vulkaninfo|clinfo)$/.test(s)) && !seen[s] && !/^[\w.-]+:\s/.test(s) && !/[A-Z]{4,}|\.\.\.|…/.test(s)) { seen[s] = 1; out.push(s); } return ""; });
    return out.slice(0, 8);
  }
  function learnedCards() {
    try { return (W.MeridianLearn ? W.MeridianLearn.all() : []).filter(function (l) { return !l.target; }).map(function (l) { return { id: l.id, kind: "learned", status: "learned", area: "", title: l.title || l.intent || l.id, problem: l.intent || "", body: "# " + (l.title || l.id) + "\n- **Problem:** " + (l.intent || "") + "\n- **Method:** " + (l.method || "") + (l.sources && l.sources.length ? "\n- **Sources:** " + l.sources.join(" ") : "") }; }); } catch (e) { return []; }
  }
  function browse(opt) {
    opt = opt || {};
    if (!doc || !doc.body) return null;
    close();
    var lang = "en", t = TX.en;
    var st = { q: opt.query || "", helper: opt.helper || "", status: "", n: 40, open: null };
    if (!doc.getElementById("mkb-css")) { var s = doc.createElement("style"); s.id = "mkb-css"; s.textContent = CSS; (doc.head || doc.body).appendChild(s); }
    var el = doc.createElement("div"); el.id = "mkb"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", t.title);
    doc.body.appendChild(el);
    UI = { el: el, opt: opt };
    var S = stats(), learned = learnedCards();
    function list() {
      var pool;
      if (st.q.trim()) {
        pool = search(st.q, { k: 60, minScore: 3, minCover: 0.3, rel: 0.12, area: st.helper ? (helperOf(st.helper) || {}).areas[0] : "", status: st.status && st.status !== "learned" ? [st.status] : null, app: opt.app }).map(function (r) { return r.card; });
        if (!st.status || st.status === "learned") {
          var lq = plainWords(st.q), ls = learned.filter(function (l) { var tt = plainWords(l.title + " " + l.problem); return lq.some(function (w) { return tt.indexOf(w) >= 0; }); });
          pool = st.status === "learned" ? ls : pool.concat(ls);
        }
      } else {
        var order = { proven: 0, verified: 1, inbox: 2, method: 3 };
        pool = st.status === "learned" ? learned : D.cards.filter(function (c) { return (!st.status || c.status === st.status) && (!st.helper || (helperOf(st.helper) || {}).areas.indexOf(c.area) >= 0); })
          .slice().sort(function (a, b) { return (order[a.status] - order[b.status]) || String(a.id).localeCompare(String(b.id), "en", { numeric: true }); });
      }
      return pool;
    }
    function chip(k, v, on, txt) { return '<button type="button" data-mk' + k + '="' + esc(v) + '"' + (on ? ' class="on"' : "") + ">" + esc(txt) + "</button>"; }
    function paintList() {
      var pool = list(), h = "";
      pool.slice(0, st.n).forEach(function (c, i) {
        h += '<button type="button" class="mkit" data-mkopen="' + i + '"><b><span class="mkbadge ' + esc(c.status) + '">' + esc(t[c.status] || c.status) + '</span><span class="mkid">' + esc(c.id) + "</span></b><b>" + inl(c.title) + "</b>" + (c.problem ? "<span>" + inl(String(c.problem).slice(0, 180)) + "</span>" : "") + "</button>";
      });
      if (!pool.length) h = '<p class="mkempty">' + esc(t.none) + "</p>";
      if (pool.length > st.n) h += '<button type="button" data-mkmore="1">' + esc(t.more) + "</button>";
      var L = el.querySelector(".mklist"); L.innerHTML = h; L.scrollTop = 0;
      el.querySelector(".mkmeta").textContent = st.q.trim() || st.status || st.helper ? t.hits.replace("{n}", pool.length) : t.count.replace("{n}", S.total).replace("{p}", S.proven || 0).replace("{v}", S.verified || 0).replace("{i}", S.inbox || 0).replace("{m}", S.method || 0);
      UI.pool = pool;
    }
    function paintChips() {
      var h = chip("h", "", !st.helper, t.all);
      HELPERS.forEach(function (x) { h += chip("h", x.id, st.helper === x.id, x[lang] || x.en); });
      el.querySelector(".mkhelp").innerHTML = h;
      var s2 = chip("s", "", !st.status, t.all) + chip("s", "proven", st.status === "proven", t.proven) + chip("s", "verified", st.status === "verified", t.verified) + chip("s", "inbox", st.status === "inbox", t.inbox) + chip("s", "method", st.status === "method", t.method) + (learned.length ? chip("s", "learned", st.status === "learned", t.learned) : "");
      el.querySelector(".mkstat").innerHTML = s2;
    }
    function openCard(c) {
      st.open = c;
      var cmds = opt.onRun && c.kind === "fix" ? commands(c) : [];
      var h = '<div class="mkh"><button type="button" data-mkback="1">' + esc(t.back) + "</button><b></b>" + '<button type="button" data-mkclose="1">' + esc(t.close) + "</button></div>"
        + '<div class="mkcard"><p><span class="mkbadge ' + esc(c.status) + '">' + esc(t[c.status] || c.status) + '</span><span class="mkid">' + esc(c.id) + "</span></p>"
        + (c.status === "inbox" ? '<p class="mknote">' + esc(t.inboxNote) + "</p>" : c.status === "verified" ? '<p class="mknote">' + esc(t.verifiedNote) + "</p>" : c.status === "method" ? '<p class="mknote">' + esc(t.methodNote) + "</p>" : "")
        + mdHtml(String(c.body).replace(/^- \*\*Used:\*\* *UNFILLED *\n?/m, ""))   /* an empty form line is not shown */
        + (c.qa && c.qa.length ? mdHtml("- **Verified Q&A** (checked against their sources):\n" + c.qa.map(function (x) { return "  - **Q:** " + x.q + "\n    **A:** " + x.a + (x.src ? "\n    Source: " + x.src : ""); }).join("\n")) : "")
        + (cmds.length ? cmds.map(function (x, j) { return '<div class="mkcmd"><code>' + esc(x) + '</code><button type="button" data-mkrun="' + j + '">' + esc(t.run) + "</button></div>"; }).join("") : "")
        + '<div class="mkrow"><button type="button" data-mkcopy="1">' + esc(t.copy) + "</button>" + (opt.onAsk ? '<button type="button" data-mkask="1">' + esc(t.ask) + "</button>" : "") + "</div></div>";
      el.innerHTML = h; UI.cmds = cmds;
    }
    function paintHome() {
      st.open = null;
      el.innerHTML = '<div class="mkh"><b>' + esc(t.title) + '</b><button type="button" data-mkclose="1">' + esc(t.close) + "</button></div>"
        + '<input type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="' + esc(t.ph) + '">'
        + '<div class="mkchips mkhelp" aria-label="' + esc(t.helper) + '"></div><div class="mkchips mkstat"></div><div class="mkmeta"></div><div class="mklist"></div>';
      var inp = el.querySelector("input"); inp.value = st.q;
      var tm = 0; inp.oninput = function () { clearTimeout(tm); tm = setTimeout(function () { st.q = inp.value; st.n = 40; paintList(); }, 120); };
      paintChips(); paintList();
    }
    el.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("button") : null; if (!b || !el.contains(b)) return;
      var a = b.attributes, v;
      if (b.hasAttribute("data-mkclose")) return close();
      if (b.hasAttribute("data-mkback")) return paintHome();
      if ((v = b.getAttribute("data-mkh")) !== null) { st.helper = v; st.n = 40; paintChips(); return paintList(); }
      if ((v = b.getAttribute("data-mks")) !== null) { st.status = v; st.n = 40; paintChips(); return paintList(); }
      if (b.hasAttribute("data-mkmore")) { st.n += 40; return paintList(); }
      if ((v = b.getAttribute("data-mkopen")) !== null) return openCard(UI.pool[Number(v)]);
      if (b.hasAttribute("data-mkcopy") && st.open) {
        /* each app passes its own clipboard bridge (opt.copy); without one, the web clipboard */
        var txt = st.open.body; try { if (opt.copy) opt.copy(txt); else if (navigator.clipboard) navigator.clipboard.writeText(txt); } catch (e) {}
        b.textContent = t.copied; return;
      }
      if (b.hasAttribute("data-mkask") && st.open && opt.onAsk) { var c = st.open; close(); return opt.onAsk(("Card ") + c.id + ": " + c.title, c); }
      if ((v = b.getAttribute("data-mkrun")) !== null && st.open && opt.onRun) { var c2 = st.open, x = UI.cmds[Number(v)]; return opt.onRun(x, c2); }
      void a;
    });
    if (opt.cardId && card(opt.cardId)) openCard(card(opt.cardId)); else paintHome();
    return el;
  }
  function close() {
    if (UI && UI.el && UI.el.parentNode) UI.el.parentNode.removeChild(UI.el);
    var cb = UI && UI.opt && UI.opt.onClose; UI = null;
    if (cb) try { cb(); } catch (e) {}
  }
  window.MeridianKnowledge = { reindex: reindex, pack: function () { look(true); return { version: D.version, cards: D.cards.length, fromCore: packV !== null }; }, search: search, semanticSearch: semanticSearch, agent: agent, prefixFor: prefixFor, sizeFor: sizeFor, family: FAMILY, familyOf: famOf, compact: compact, card: card, isTask: isTask, stats: stats, label: label, route: route,
    commands: commands, browse: browse, close: close, isOpen: function () { return !!UI; }, helpers: HELPERS, app: APP,
    setApp: function (a) { APP = a || ""; W.MeridianKnowledge.app = APP; small = null; }, version: D.version, prefixApex: D.prefixApex, get prefixSmall() { return small || (small = prefixFor(APP)); } };   /* asked of Core when somebody wants it: it was asked at the page's first line, before anything was on the screen */
  if (W.MeridianPage && MeridianPage.afterPaint) MeridianPage.afterPaint(function () { look(true); }); else look(true);
  /* the Learn gate asks for one card by id (is a "new" learned card only a copy of one the model was given?) */
  MeridianPage.provide("knowledge.card", function () { return card; });
})();
