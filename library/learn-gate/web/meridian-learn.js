/* Meridian Family: what the models learned by themselves, kept in ICM layout (Jake Van Clief's Interpretable Context Methodology).
   Each card: Intent, Context, Method, sources, date, evidence grade. Tier "learned" sits between proven and method.
   Kept in the app (m-learned; Chat, Gaming, Parallel and NullCloud share it through Meridian Core) and, when Termux is linked, written as
   ~/meridian-library/learned/<category>/<slug>.md with one line per card in ~/meridian-library/learned/INDEX.md.
   Before saving, a close card is searched first: if one exists it is improved instead of adding a duplicate.
   2026-11-12: fromReply() reads a model's answer in any of the four model apps: a LEARN_CARD block becomes a learned card (ICM
   policy, fail closed: never proven, no secrets / personal data / prices, no copy of a card it was given, a source counts only
   when it was really in the conversation), and OPEN_APP: <app> (or "open Parallel" / "otvori Gaming") becomes a one-tap Open
   button for that Meridian app. Nothing opens without a tap.
   2026-11-12 (honesty pass): a block needs Title, Intent and Method and must be finished (END_CARD or Category); the template
   placeholders are refused; a source is evidence only for the exact URL the app used; "don't open X" gives no button; learned
   cards go to a model marked unreviewed with their evidence grade. The model can still ignore LEARN_CARD or OPEN_APP: then
   nothing is saved and no button appears (a save or a button only comes from a block or line really in the reply). */
/* 2026-11-16 (shared knowledge, standalone and linked): every app keeps its own full copy (m-learned) and works alone. With Core, each card
   is its own row in Core's shared data (namespace "learned.c", key = card id), with a version (rev, upd, by). sync() pulls the rows
   that changed since the last pull (Core's "since", in pages under Android's Binder limit) and pushes this app's changes with
   "putIf", which writes only when nobody wrote that card in between; on a conflict the two versions are merged and written again.
   So a stale copy never overwrites a newer one, a deleted card leaves a tombstone and does not come back, and no single call carries
   the whole library. Counters (uses, confirms, fails) are per app and merge by maximum, so two apps counting at once lose nothing.
   Duplicates: a card has a fingerprint (fp). The same fp is the same knowledge and is joined at once, the same way in every app
   (the oldest id stays, the other becomes a tombstone pointing to it). Cards that are only similar are never joined by themselves:
   duplicates() lists them for the Merge button, which joins (merge) or keeps both (keepBoth) on the owner's choice.
   Each app takes what it needs: Gaming keeps only gaming cards (APPS below); the others take all.
   Older Core without "since"/"putIf": the old way (one shared list), with the newer version of each card winning. */
window.MeridianLearn = (function () {
  var KEY = "m-learned", MAX = 3000, SYNC_KEY = "m-learned-sync", NS = "learned.c", TOMB_DAYS = 120;
  var STOP = /^(the|and|for|with|that|this|from|what|how|why|when|where|which|your|you|are|was|can|does|kako|sto|što|koji|koja|koje|zašto|gdje|kada|ili|ali|the)$/;
  function app() { return String((typeof window !== "undefined" && window.MERIDIAN_APP) || "app"); }
  /* what each app keeps: Gaming has no use for the others' knowledge, only its own kind */
  var APPS = { gaming: function (c) { return c.category === "gaming" || c.from === "gaming" || c.from === "model:gaming"; } };
  function accepts(c) { var f = APPS[app()]; return !f || !!f(c); }
  function now() { return Date.now(); }
  function local() { try { var v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.filter(function (c) { return c && c.id; }) : []; } catch (e) { return []; } }
  function writeLocal(list) {
    var cut = now() - TOMB_DAYS * 864e5;
    list = list.filter(function (c) { return !c.deleted || (c.upd || 0) > cut; });
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch (e) {}
  }
  function cnt(c, f) { var m = c && c[f]; if (typeof m === "number") return m; if (!m || typeof m !== "object") return 0; var n = 0; Object.keys(m).forEach(function (k) { n += Number(m[k]) || 0; }); return n; }
  function joinCounts(a, b) { var o = {}; [a || {}, b || {}].forEach(function (m) { if (typeof m === "number") m = { old: m }; if (typeof m !== "object") return; Object.keys(m).forEach(function (k) { o[k] = Math.max(o[k] || 0, Number(m[k]) || 0); }); }); return o; }
  function union(a, b, n) { var out = (a || []).slice(); (b || []).forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); }); return out.slice(0, n || 12); }
  /* the newer version of one card: higher rev, then later change, then app name (the same answer in every app) */
  function newer(a, b) {
    if ((a.rev || 0) !== (b.rev || 0)) return (a.rev || 0) > (b.rev || 0) ? a : b;
    if ((a.upd || 0) !== (b.upd || 0)) return (a.upd || 0) > (b.upd || 0) ? a : b;
    if (!!a.deleted !== !!b.deleted) return a.deleted ? a : b;
    return String(a.by || "") >= String(b.by || "") ? a : b;
  }
  function same(a, b) { return (a.rev || 0) === (b.rev || 0) && (a.upd || 0) === (b.upd || 0) && String(a.by || "") === String(b.by || "") && !!a.deleted === !!b.deleted; }
  /* one card from two versions: the newer wins; counters, sources and "keep both" choices from both stay */
  function pick(a, b) {
    if (!a) return b; if (!b) return a;
    var w = newer(a, b), o = w === a ? b : a, c = JSON.parse(JSON.stringify(w));
    if (c.deleted) return c;
    ["uses", "confirms", "fails"].forEach(function (f) { var j = joinCounts(a[f], b[f]); if (Object.keys(j).length) c[f] = j; });
    if (!o.deleted) { c.sources = union(w.sources, o.sources); c.distinct = union(w.distinct, o.distinct, 200); }
    return c;
  }
  /* the same content in the same text, whatever order the fields were set in */
  function canon(v) { if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]"; if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}"; return JSON.stringify(v === undefined ? null : v); }
  function body(c) { return canon(strip(c)); }
  function strip(c) { var o = {}; Object.keys(c).forEach(function (k) { if (k !== "dirty" && k !== "ct" && k !== "held") o[k] = c[k]; }); return o; }
  /* 3.0.15: no secret enters the shared knowledge. Every text of a card is masked with the family's one sanitizer
     (meridian-secrets.js) before it is kept, given to a model, written to Termux or sent to Core; -1 when the sanitizer
     is not in the page (then nothing is saved or pushed: fail closed). Core refuses a card with a secret anyway
     (Library.gateLearn, the same rules), and a card Core refused is held here with Core's reason, not retried until it
     changes. Returns how many secrets were masked. */
  function clean(c) {
    var S = typeof window !== "undefined" ? MeridianPage.need("secrets") : null;
    if (!S || typeof S.count !== "function") return -1;
    var n = 0;
    ["title", "intent", "context", "method"].forEach(function (f) { if (typeof c[f] === "string") { var r = S.count(c[f]); n += r.masked; c[f] = r.text; } });
    ["sources", "keys"].forEach(function (f) {
      if (Array.isArray(c[f])) c[f] = c[f].map(function (x) { if (typeof x !== "string") return x; var r = S.count(x); n += r.masked; return r.text; });
    });
    if (Array.isArray(c.qa)) c.qa = c.qa.map(function (x) { var q = S.count(String(x && x.q || "")), a = S.count(String(x && x.a || "")); n += q.masked + a.masked; return { q: q.text, a: a.text }; });
    return n;
  }
  function touch(c) { c.rev = (c.rev || 0) + 1; c.upd = Math.max(now(), (c.upd || 0) + 1); c.by = app(); c.dirty = true; c.at = new Date(c.upd).toISOString(); return c; }
  function hash(t) { var h = 5381, s = String(t); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
  /* the same text (title and intent, word by word) is the same card; a caller with a stronger identity passes its own fp */
  function textFp(title, intent) { return "t:" + hash(words(title).join(" ") + "|" + words(intent || title).join(" ")); }
  function fpOf(c) { return c.fp || textFp(c.title, c.intent); }

  /* ---------- Core ---------- */
  var mode = "", lastSync = 0, syncing = false;
  function D() { return typeof window !== "undefined" ? window.MeridianData : null; }
  /* "rows": Core keeps each card as its own row; "list": an older Core (one shared list); "": no Core, this app alone */
  function coreMode() {
    var d = D(); if (!d) return "";
    if (mode) return mode;
    try {
      if (typeof d.since === "function" && typeof d.putIf === "function") { var r = JSON.parse(d.since(NS, "9000000000000000") || "null"); if (r && Array.isArray(r.rows)) return (mode = "rows"); }
    } catch (e) { }
    try { if (typeof d.available === "function" && d.available() !== "1") return ""; } catch (e) { return ""; }
    return (mode = "list");
  }
  function legacyCards() { try { var d = D(); if (!d) return []; var v = JSON.parse(d.get("learned", "cards") || "[]"); return Array.isArray(v) ? v.filter(function (c) { return c && c.id; }) : []; } catch (e) { return []; } }
  function syncState() { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function saveSyncState(st) { try { localStorage.setItem(SYNC_KEY, JSON.stringify(st)); } catch (e) {} }
  function index(list) { var m = {}; list.forEach(function (c, i) { m[c.id] = i; }); return m; }
  /* the same fingerprint twice (two apps learned the same thing apart): the oldest id stays, the other points to it. Every app
     reaches the same result, so the tombstones agree. */
  function joinSameFp(list) {
    var by = {}, changed = false;
    list.forEach(function (c) { if (!c.deleted) { var f = fpOf(c); (by[f] = by[f] || []).push(c); } });
    Object.keys(by).forEach(function (f) {
      var g = by[f]; if (g.length < 2) return;
      g.sort(function (a, b) { return String(a.id) < String(b.id) ? -1 : 1; });
      var keep = g[0];
      g.slice(1).forEach(function (o) { absorb(keep, o, false); bury(o, keep.id); });
      touch(keep); changed = true;
    });
    return changed;
  }
  /* keep takes o's knowledge: new method lines (when asked), sources, context, and o's counters under o's own name */
  function absorb(keep, o, lines) {
    if (lines) {
      var have = String(keep.method || "");
      String(o.method || "").split("\n").forEach(function (l) { if (l.trim() && have.indexOf(l.trim()) < 0) have += "\n" + l; });
      keep.method = have.slice(0, 6000);
    }
    keep.sources = union(keep.sources, o.sources);
    if (o.context && String(keep.context || "").indexOf(o.context) < 0) keep.context = ((keep.context ? keep.context + "\n" : "") + o.context).slice(0, 2400);
    ["uses", "confirms", "fails"].forEach(function (f) { var n = cnt(o, f); if (n) { keep[f] = keep[f] || {}; keep[f]["from:" + o.id] = Math.max(keep[f]["from:" + o.id] || 0, n); } });
    keep.distinct = union(keep.distinct, o.distinct, 200);
    if (o.mbd && !keep.mbd) keep.mbd = o.mbd;
  }
  function bury(c, into) { c.deleted = true; if (into) c.mergedInto = into; touch(c); }
  /* pull what changed in Core, join the same fingerprints, push this app's changes. Returns false when Core has no rows. */
  function sync() {
    var d = D(); if (syncing || coreMode() !== "rows") return false;
    syncing = true;
    try {
      var list = local(), at = index(list), st = syncState(), changed = false;
      function take(card, t) {
        if (!card || !card.id) return;
        var i = at[card.id];
        if (i === undefined) { if (!card.deleted && !accepts(card)) return; card.ct = t; card.dirty = false; at[card.id] = list.length; list.push(card); changed = true; return; }
        var mine = list[i], m = pick(mine, card), win = newer(mine, card), was = JSON.stringify(mine);
        if (body(m) === body(card)) m.dirty = false;            /* Core already holds exactly this */
        else if (win === card || same(win, card)) touch(m);     /* Core's version is newer, but this copy adds counts or sources: a new version */
        else m.dirty = true;                                    /* this copy is newer: it goes to Core */
        m.ct = t; list[i] = m; if (JSON.stringify(m) !== was) changed = true;
      }
      /* once: the cards of the old shared list come along, nothing is lost */
      if (!st.legacy) {
        list.forEach(function (c) { if (c.ct === undefined) c.dirty = true; });   /* this app's own cards from before go to Core too */
        legacyCards().forEach(function (c) { var i = at[c.id]; if (i === undefined) { if (accepts(c)) { c.dirty = true; at[c.id] = list.length; list.push(c); } } else { var m = pick(list[i], c); m.dirty = true; list[i] = m; } });
        st.legacy = 1; changed = true;
      }
      for (var page = 0; page < 200; page++) {
        var r = null; try { r = JSON.parse(d.since(NS, st.cursor || "") || "null"); } catch (e) { r = null; }
        if (!r || !Array.isArray(r.rows)) break;
        r.rows.forEach(function (row) { var c = null; try { c = JSON.parse(row.v); } catch (e) { } take(c, Number(row.t) || 0); });
        if (r.next) st.cursor = r.next;
        if (!r.more) break;
      }
      if (joinSameFp(list)) changed = true;
      list.forEach(function (c) {
        if (!c.dirty) return;
        /* an older card may still hold a secret: masked here first (a new version), never pushed without the sanitizer */
        var masked = clean(c); if (masked < 0) return;
        if (masked > 0) { touch(c); changed = true; }
        for (var tries = 0; tries < 4; tries++) {
          var res = null; try { res = JSON.parse(d.putIf(NS, c.id, JSON.stringify(strip(c)), String(c.ct || 0)) || "null"); } catch (e) { res = null; }
          if (!res) return;
          if (res.ok) { c.ct = Number(res.t) || 0; c.dirty = false; delete c.held; changed = true; return; }
          /* Core's gate refused it: held with the reason, kept, not sent again until the card changes (save touches it) */
          if (!res.conflict) { if (res.err) { c.held = String(res.err).slice(0, 300); c.dirty = false; changed = true; } return; }
          var other = null; try { other = res.v ? JSON.parse(res.v) : null; } catch (e) { }
          var m = other ? pick(c, other) : c;
          Object.keys(c).forEach(function (k) { delete c[k]; }); Object.keys(m).forEach(function (k) { c[k] = m[k]; });
          c.ct = Number(res.t) || 0; changed = true;
          if (other && body(c) === body(other)) { c.dirty = false; return; }   /* the other version already says all of it */
          touch(c);
        }
      });
      if (changed) writeLocal(list);
      saveSyncState(st); lastSync = now();
      return true;
    } finally { syncing = false; }
  }
  function all() {
    var m = coreMode(), list;
    if (m === "rows") { if (now() - lastSync > 2000) { try { sync(); } catch (e) { } } list = local(); }
    else if (m === "list") {   /* older Core: one shared list; the newer version of each card wins */
      list = local(); var at = index(list);
      legacyCards().forEach(function (c) { var i = at[c.id]; if (i === undefined) { at[c.id] = list.length; list.push(c); } else list[i] = pick(list[i], c); });
    } else list = local();
    return list.filter(function (c) { return !c.deleted && accepts(c); });
  }
  /* changed cards: into this app's copy, and to Core (rows: sync; older Core: the whole list, as before) */
  function commit(list) {
    writeLocal(list);
    var m = coreMode();
    if (m === "rows") { lastSync = 0; try { sync(); } catch (e) { } }
    else if (m === "list") { try { D().put("learned", "cards", JSON.stringify(list.filter(function (c) { return !c.deleted; }).map(strip).slice(0, MAX))); } catch (e) { } }
  }
  /* this app's copy with Core's list joined in (older Core), so a change never drops a card that came from Core */
  function working() {
    var list = local(), at = index(list);
    if (coreMode() === "list") legacyCards().forEach(function (c) { var i = at[c.id]; if (i === undefined) { at[c.id] = list.length; list.push(c); } else list[i] = pick(list[i], c); });
    else if (coreMode() === "rows" && now() - lastSync > 2000) { try { sync(); } catch (e) { } list = local(); }
    return list;
  }
  function words(s) { return (String(s || "").toLowerCase().match(/[a-z0-9čćžšđ_.+-]{3,}/g) || []).filter(function (w) { return !STOP.test(w); }); }
  function bag(s) { var o = {}; words(s).forEach(function (w) { o[w] = 1; }); return o; }
  /* share of the question's words found in the card's title, intent and keywords */
  function cover(card, q) {
    var qs = Object.keys(bag(q)); if (!qs.length) return 0;
    var cb = bag(card.title + " " + card.intent + " " + (card.keys || []).join(" ")), hit = 0;
    qs.forEach(function (w) { if (cb[w]) hit++; });
    return hit / qs.length;
  }
  function search(q, n, min) {
    return all().filter(function (c) { return !c.failed; })
      .map(function (c) { return { c: c, s: cover(c, q) }; })
      .filter(function (x) { return x.s >= (min || 0.5); })
      .sort(function (a, b) { return b.s - a.s || cnt(b.c, "uses") - cnt(a.c, "uses"); })
      .slice(0, n || 3).map(function (x) { return x.c; });
  }
  function slug(s) { return String(s || "card").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "card"; }
  function category(c) { return slug(c.category || "general").slice(0, 32); }
  function toMd(c) {
    return "# " + c.title + "\n\n"
      + "- **Tier:** learned (" + (c.from || "model") + ")\n- **Category:** " + category(c) + "\n- **Date:** " + String(c.at || "").slice(0, 10)
      + "\n- **Evidence:** " + (c.grade || "UNFILLED") + "\n- **Card:** " + c.id + (c.failed ? "\n- **Failed:** " + c.failed : "") + "\n\n"
      + "## Intent\n" + c.intent + "\n\n## Context\n" + (c.context || "UNFILLED") + "\n\n## Method\n" + (c.method || "UNFILLED") + "\n\n"
      + "## Sources\n" + ((c.sources || []).length ? c.sources.map(function (u) { return "- " + u; }).join("\n") : "- UNFILLED") + "\n";
  }
  function fileOf(c) { return slug(c.title) + "-" + c.id + ".md"; }
  function indexMd() {
    return "# Learned cards (ICM index)\n\n" + all().map(function (c) { return c.id + " | " + category(c) + "/" + fileOf(c) + " | " + c.title + (c.failed ? " | FAILED" : ""); }).join("\n") + "\n";
  }
  /* write the card and the thin INDEX.md: io is a shell runner function(script), or { makeDir, writeFile } (Chat's native file bridge) */
  function writeOut(c, io) {
    if (!io) return;
    var base = "$HOME/meridian-library/learned", dir = base + "/" + category(c), f = dir + "/" + fileOf(c);
    function q(t) { return "'" + String(t).replace(/'/g, "'\\''") + "'"; }
    try {
      if (typeof io === "function") io("mkdir -p \"" + dir + "\" && printf '%s' " + q(toMd(c)) + " > \"" + f + "\" && printf '%s' " + q(indexMd()) + " > \"" + base + "/INDEX.md\" && echo LEARN_SAVED");
      else if (io.writeFile) { if (io.makeDir) io.makeDir(dir); io.writeFile(f, toMd(c)); io.writeFile(base + "/INDEX.md", indexMd()); }
    } catch (e) {}
  }
  /* save: { title, intent, context, method, sources[], category, grade, from, keys[], fp?, tier?, mbd?, confirm? } → { card, merged }
     The same fingerprint (fp, or the same title and intent) is the same card: it is improved (new method lines, sources, context) and
     counted (uses; confirms when confirm is set). A card that is only similar is a new card; duplicates() shows the pair. */
  function save(card, run) {
    if (!card || !String(card.title || card.intent || "").trim() || !String(card.method || "").trim()) return null;
    card = Object.assign({}, card);
    var masked = clean(card); if (masked < 0) return null;
    var list = working(), fp = card.fp || textFp(card.title || card.intent, card.intent || card.title), me = app();
    var c = null; list.forEach(function (x) { if (!c && !x.deleted && fpOf(x) === fp) c = x; });
    var merged = !!c;
    if (merged) {
      var have = String(c.method || ""), added = 0;
      String(card.method || "").split("\n").forEach(function (l) { if (l.trim() && have.indexOf(l.trim()) < 0) { have += "\n" + l; added++; } });
      c.method = have.slice(0, 6000);
      c.sources = union(c.sources, card.sources);
      if (card.context && String(c.context || "").indexOf(card.context) < 0) c.context = ((c.context ? c.context + "\n" : "") + card.context).slice(0, 2400);
      c.grade = card.grade || c.grade;
      if (card.tier) c.tier = card.tier;
      if (card.mbd) c.mbd = card.mbd;
      if (Array.isArray(card.qa) && card.qa.length) c.qa = card.qa.slice(0, 5);
      /* a card that failed in real use stays marked until a save really adds a new method line, or a check confirms it again */
      if (added || card.confirm) delete c.failed;
    } else {
      c = { id: "L-" + now().toString(36) + Math.floor(Math.random() * 1296).toString(36), title: String(card.title || card.intent).slice(0, 120), intent: String(card.intent || card.title).slice(0, 600),
        context: String(card.context || "").slice(0, 1200), method: String(card.method).slice(0, 6000), sources: (card.sources || []).slice(0, 12),
        category: card.category || "general", grade: card.grade || "", from: card.from || "model", keys: card.keys || [], fp: fp };
      if (card.tier) c.tier = card.tier;
      if (card.mbd) c.mbd = card.mbd;
      if (Array.isArray(card.qa) && card.qa.length) c.qa = card.qa.slice(0, 5);
      /* 3.0.00: an owner's edit of a pack card (meridian-cards.js) names the card it changes and how */
      if (card.target) { c.target = String(card.target).slice(0, 160); c.edit = String(card.edit || "correct").slice(0, 16); }
      list.unshift(c);
    }
    c.uses = c.uses && typeof c.uses === "object" ? c.uses : (c.uses ? { old: Number(c.uses) || 0 } : {});
    c.uses[me] = (c.uses[me] || 0) + 1;
    if (masked > 0) c.masked = (c.masked || 0) + masked;
    delete c.held;
    if (card.confirm) { c.confirms = c.confirms || {}; c.confirms[me] = (c.confirms[me] || 0) + 1; }
    touch(c);
    commit(list); writeOut(c, run);
    return { card: c, merged: merged };
  }
  /* 3.0.30 a card of 3 to 5 questions and answers, made without a model from a source's own sentences (NullCloud's reading and
     Learn; any app can use it). Each answer is the source's sentence word for word; its question is built from that
     sentence. The card names its source and says how it was made, and carries the excerpt the answers come from, so
     Core's learn gate (CoreLearnGate) can check every answer against it before it keeps the card. Never VERIFIED.
     o: { topic, title, sentences: [string], sources: [url], from, how }   -> card for save(), or null (fewer than 3 answers) */
  var QSTOP = /^(the|a|an|and|or|but|of|to|in|on|at|for|with|by|from|as|is|are|was|were|be|been|it|its|this|that|these|those|which|who|whom|whose|what|when|where|why|how|than|then|there|their|they|them|he|she|his|her|we|our|you|your|i|not|no|can|could|will|would|should|may|might|has|have|had|do|does|did|also|more|most|such|very|into|about|over|after|before|between|during|while)$/i;
  function qWords(t) { return (String(t || "").match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) || []); }
  /* a question from one sentence, without a model: "What is X?" when the sentence defines X ("X is a/the/about ..."), else a
     cloze (the classic model-free question): the sentence with its number, or its most telling word, left out */
  function question(sent, topic, keys) {
    var t = String(sent || "").trim().replace(/[.!?]+$/, "");
    var m = t.match(/^([A-Z\p{Lu}][^,.;:!?]{2,70}?)\s+(is|are|was|were)\s+((?:a|an|the|one|about|around|roughly|over|under|\d)[^]{4,})$/u);
    if (m && qWords(m[1]).length <= 8) return "What " + m[2] + " " + m[1].replace(/^(The|A|An)\s+/, function (x) { return x.toLowerCase(); }) + "?";
    var num = t.match(/\b\d+(?:[.,]\d+)?\b/);
    if (num) return "Complete from the source: " + t.slice(0, num.index) + "___" + t.slice(num.index + num[0].length) + "?";
    var ws = qWords(t), pick = "";
    (keys || []).some(function (k) { var w = ws.filter(function (x) { return x.toLowerCase() === k; })[0]; if (w) { pick = w; return true; } return false; });
    if (!pick) pick = ws.filter(function (w) { return w.length > 4 && !QSTOP.test(w); }).sort(function (x, y) { return y.length - x.length; })[0] || "";
    if (!pick) return "What does the source say about " + (topic || "this") + "?";
    var i = t.indexOf(pick);
    return "Complete from the source: " + t.slice(0, i) + "___" + t.slice(i + pick.length) + "?";
  }
  function qaCard(o) {
    o = o || {};
    var seen = {}, sents = (o.sentences || []).map(function (x) { return String(x || "").replace(/\s+/g, " ").trim(); })
      .filter(function (x) { var k = x.toLowerCase(); if (x.length < 25 || x.length > 600 || seen[k]) return false; seen[k] = 1; return true; }).slice(0, 5);
    if (sents.length < 3) return null;
    var tf = {}; sents.join(" ").split(/\s+/).forEach(function (w) { w = w.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, ""); if (w.length > 4 && !QSTOP.test(w)) tf[w] = (tf[w] || 0) + 1; });
    var keys = qWords(o.topic || "").map(function (w) { return w.toLowerCase(); }).concat(Object.keys(tf).sort(function (x, y) { return tf[y] - tf[x]; }));
    var qa = sents.map(function (a) { return { q: question(a, o.topic || "", keys), a: a }; });
    var srcs = (o.sources || []).filter(function (u) { return /^https?:\/\//.test(String(u || "")); }).slice(0, 12);
    var title = String(o.title || o.topic || "Reading").slice(0, 80);
    return {
      title: (o.topic ? o.topic + ": " : "") + title.slice(0, 110),
      intent: "Answer " + qa.length + " questions about " + (o.topic || title) + " from the source's own sentences.",
      context: "Source excerpt (the answers are its sentences, word for word):\n" + sents.join("\n"),
      method: "How it was made: " + (o.how || "model-free; sentences scored by how many of the page's main words they carry, the best kept in page order") + ".\n"
        + qa.map(function (x, i) { return (i + 1) + ". Q: " + x.q + "\n   A: " + x.a; }).join("\n")
        + "\nSource: " + (srcs.length ? srcs.join(" ") : "text the owner pasted") + ". Not VERIFIED: a check against the real world is still open.",
      sources: srcs, category: "reading", grade: srcs.length >= 2 ? "E2" : "E1", from: o.from || "nullcloud:read",
      keys: qWords(o.topic || title).map(function (w) { return w.toLowerCase(); }).filter(function (w) { return w.length > 2 && !QSTOP.test(w); }).slice(0, 12),
      qa: qa
    };
  }
  /* the sentences that carry a text, without a model: each sentence scored by how many of the text's most frequent content
     words it holds (a number makes it a checkable claim), the best n kept in the text's own order; q (a question) weighs its words */
  function keySentences(text, n, q) {
    var sents = String(text || "").replace(/\n#+ [^\n]*/g, "\n").split(/(?<=[.!?])\s+|\n+/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= 40 && x.length <= 600; });
    var tf = {}; qWords(text).forEach(function (w) { w = w.toLowerCase(); if (w.length > 3 && !QSTOP.test(w)) tf[w] = (tf[w] || 0) + 1; });
    var top = Object.keys(tf).sort(function (a, b) { return tf[b] - tf[a]; }).slice(0, 25), qw = qWords(q).map(function (w) { return w.toLowerCase(); }).filter(function (w) { return w.length > 2 && !QSTOP.test(w); });
    var scored = sents.map(function (x, i) {
      var ws = qWords(x).map(function (w) { return w.toLowerCase(); });
      var v = top.filter(function (w) { return ws.indexOf(w) >= 0; }).length + 3 * qw.filter(function (w) { return ws.indexOf(w) >= 0; }).length;
      return { s: x, i: i, v: (/\d/.test(x) ? 1.2 : 1) * v / Math.sqrt(Math.max(8, ws.length)) };
    });
    return scored.sort(function (a, b) { return b.v - a.v; }).slice(0, n || 5).sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.s; });
  }
  /* a learned card that failed in real use is marked with the reason, never silently kept */
  function fail(id, why, run) {
    var list = working(), c = list.filter(function (x) { return x.id === id && !x.deleted; })[0]; if (!c) return;
    c.failed = String(why || "failed").slice(0, 300); c.fails = c.fails && typeof c.fails === "object" ? c.fails : {}; c.fails[app()] = (c.fails[app()] || 0) + 1;
    touch(c); commit(list); writeOut(c, run);
  }
  function remove(id) { var list = working(), c = list.filter(function (x) { return x.id === id && !x.deleted; })[0]; if (!c) return false; bury(c, ""); commit(list); return true; }
  function byFp(fp) { return all().filter(function (c) { return fpOf(c) === fp; })[0] || null; }
  /* pairs that look alike but are not the same card (different fingerprints), for the owner's Merge button; a pair the owner kept
     apart (keepBoth) is not shown again */
  function duplicates(min) {
    var list = all(), out = [];
    for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++) {
      var a = list[i], b = list[j];
      if (fpOf(a) === fpOf(b) || (a.distinct || []).indexOf(b.id) >= 0 || (b.distinct || []).indexOf(a.id) >= 0) continue;
      var sc = Math.max(cover(a, b.title), cover(b, a.title), cover(a, b.intent || b.title), cover(b, a.intent || a.title));
      if (sc >= (min || 0.75)) out.push({ a: a.id, b: b.id, score: Math.round(sc * 100) / 100, titles: [a.title, b.title] });
      if (out.length >= 200) return out;
    }
    return out.sort(function (x, y) { return y.score - x.score; });
  }
  /* the owner's choice: join b into a (a stays, b points to it) */
  function merge(aId, bId) {
    var list = working(), at = index(list), a = list[at[aId]], b = list[at[bId]];
    if (!a || !b || a.deleted || b.deleted || aId === bId) return null;
    absorb(a, b, true); if (b.failed && !a.failed) a.failed = b.failed;
    bury(b, a.id); touch(a); commit(list); return a;
  }
  /* 3.0.00: Undo of a merge: the cards are put back exactly as they were before it (each one a new version, so the sync
     carries the restore to every app and nothing older can win) */
  function restore(cards) {
    var list = working(), at = index(list), n = 0;
    (cards || []).forEach(function (c) {
      if (!c || !c.id) return;
      var copy = JSON.parse(JSON.stringify(c)); delete copy.dirty;
      var had = list[at[c.id]]; if (had) { copy.rev = Math.max(copy.rev || 0, had.rev || 0); copy.upd = Math.max(copy.upd || 0, had.upd || 0); list[at[c.id]] = copy; } else list.unshift(copy);
      touch(copy); n++;
    });
    if (n) commit(list);
    return n;
  }
  /* the owner's choice: they are different, keep both and do not ask again */
  function keepBoth(aId, bId) {
    var list = working(), at = index(list), a = list[at[aId]], b = list[at[bId]];
    if (!a || !b || a.deleted || b.deleted) return false;
    a.distinct = union(a.distinct, [bId], 200); b.distinct = union(b.distinct, [aId], 200); touch(a); touch(b); commit(list); return true;
  }
  /* text that would go into a card, without what is personal: home and storage paths, the Android user, addresses, keys and tokens */
  function scrub(t) {
    return String(t == null ? "" : t)
      .replace(/\/data\/(?:data|user\/\d+)\/com\.termux\/files\/home/g, "~").replace(/\/data\/(?:data|user\/\d+)\/com\.termux\/files\/usr/g, "$PREFIX")
      .replace(/\/(?:storage\/emulated\/\d+|sdcard)\/[^\s'"]*/g, "/sdcard/…").replace(/\bu\d+_a\d+\b/g, "<user>")
      .replace(/(?<![A-Za-z0-9._%+-])\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}\b/g, "<address>")
      .replace(/\b(?:sk-|gh[pousr]_|hf_|xox[abprs]-|AKIA|AIza)[A-Za-z0-9_-]{8,}/g, "<key>").replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}[A-Za-z0-9._-]*/g, "<key>")
      .replace(/\b(pass(?:word|wd)?|token|secret|api[_-]?key|authorization|bearer)(\s*[:=]\s*|\s+)["']?[^\s"']{4,}/gi, "$1$2<hidden>")
      .replace(/\b[0-9a-f]{32,}\b/gi, "<hex>");
  }
  /* true when text still holds something a card must never carry */
  function personal(t) { var s2 = String(t || ""); for (var i = 0; i < 3; i++) if (SECRET_RX[i].test(s2)) return true; return false; }
  /* text for a model: the matching learned cards, inside a character budget */
  function forModel(q, budget) {
    var hits = search(q, 3, 0.5); if (!hits.length) return { text: "", used: [] };
    var room = budget || 3000, fits = [], out = "Learned cards (saved by the models or Doctor from earlier work in Meridian; NOT reviewed: say it is a learned card when you use one, and a PROVEN card above wins):";
    hits.forEach(function (c) {
      var t = "\n\n" + c.id + " · " + c.title + (c.from === "owner" ? " [from the owner: his own experience, trust it unless a tested card says otherwise]" : " [learned, evidence " + (c.grade || "UNFILLED") + "]") + "\nIntent: " + c.intent + "\nMethod:\n" + c.method + (c.sources && c.sources.length ? "\nSources: " + c.sources.slice(0, 3).join(" , ") : "");
      if (out.length + t.length <= room) { out += t; fits.push(c); }
    });
    if (!fits.length) return { text: "", used: [] };
    /* "used" is what the text really holds: a card that did not fit is not praised or blamed for the result */
    var titles = {}; fits.forEach(function (c) { titles[c.id] = c.title; });
    return { text: out, used: fits.map(function (c) { return c.id; }), titles: titles };
  }
  /* ---------- LEARN_CARD and OPEN_APP in a model's reply ---------- */
  var FAMILY = [
    { id: "core", name: "Meridian Core", pkg: "com.meridian.core" }, { id: "chat", name: "Meridian Chat", pkg: "com.meridian.chat" },
    { id: "gaming", name: "Meridian Gaming", pkg: "com.meridian.shell.gaming" }, { id: "parallel", name: "Parallel", pkg: "com.meridian.parallel" },
    { id: "nullcloud", name: "NullCloud", pkg: "com.meridian.nullcloud" }];
  function fam(a) { a = String(a || "").toLowerCase().replace(/^meridian\s+/, "").replace(/[^a-z.]/g, ""); for (var i = 0; i < FAMILY.length; i++) if (FAMILY[i].id === a || FAMILY[i].pkg === a) return FAMILY[i]; return null; }
  var KEY_RX = /^[^\S\n]*(?:[-*>]+[^\S\n]+|[->]+)?[*_]*(title|naslov|intent|namjera|context|kontekst|method|metoda|steps|koraci|sources?|izvori|category|kategorija)[*_]*[^\S\n]*:[*_]*[^\S\n]?(.*)$/i;
  var KEYS = { title: "title", naslov: "title", intent: "intent", namjera: "intent", context: "context", kontekst: "context", method: "method", metoda: "method",
    steps: "method", koraci: "method", source: "sources", sources: "sources", izvori: "sources", category: "category", kategorija: "category" };
  var START = /^[ \t>*_`#-]*LEARN_CARD\b[*_`: \t]*$/i, END = /^[ \t>*_`#-]*END_CARD\b[*_` \t]*$/i, FENCE = /^\s*```\s*[a-z]*\s*$/i;
  var OPEN_RX = /^[ \t>*_`-]*OPEN_APP[*_`]*\s*:\s*[*_`]*\s*(?:meridian\s+)?([a-z.]+)[*_`]*\s*$/i;
  var SAY_RX = /\b(?:open|otvori|go to|switch to|continue in|nastavi u|idi u|prebaci se u)\s+(?:the\s+)?(?:app\s+|aplikaciju\s+)?(?:meridian\s+)?(core|chat|gaming|parallel|nullcloud)\b/gi;
  /* "don't open Gaming" / "ne idi u Parallel" is not a handoff: no button for a negated phrase */
  var NEG_RX = /(?:\b(?:don'?t|do not|never|no need to|not|nemoj|ne|nemojte)\s+(?:\w+\s+)?)$/i;
  /* parse(text) → { blocks: [{ title, intent, context, method, sources, category, ended }], open: [ids], clean: text without them } */
  function parse(text) {
    var lines = String(text || "").split("\n"), keep = [], blocks = [], open = [], cur = null, key = "", ended = false;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i], m;
      if (cur) {
        if (END.test(l)) { cur.ended = true; blocks.push(cur); cur = null; ended = true; continue; }
        if (FENCE.test(l)) continue;
        if ((m = l.match(KEY_RX))) { key = KEYS[m[1].toLowerCase()]; cur[key] = (cur[key] ? cur[key] + "\n" : "") + m[2].trim(); continue; }
        /* no END_CARD: the block ends at the first plain line after Category (or a blank line after it) */
        if (key === "category" || (!l.trim() && cur.category)) { blocks.push(cur); cur = null; keep.push(l); continue; }
        if (key && l.trim()) cur[key] = (cur[key] ? cur[key] + "\n" : "") + l.replace(/^\s+/, "");
        continue;
      }
      if (START.test(l)) { cur = {}; key = ""; while (keep.length && FENCE.test(keep[keep.length - 1])) keep.pop(); continue; }
      if ((m = l.match(OPEN_RX))) { if (fam(m[1])) open.push(fam(m[1]).id); continue; }
      if (ended && l.trim()) { ended = false; if (FENCE.test(l)) continue; }   /* the closing fence of a fenced card */
      keep.push(l);
    }
    if (cur) blocks.push(cur);
    var clean = keep.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    var said; SAY_RX.lastIndex = 0;
    while ((said = SAY_RX.exec(clean))) {
      if (NEG_RX.test(clean.slice(Math.max(0, said.index - 24), said.index))) continue;
      if (open.indexOf(said[1].toLowerCase()) < 0) open.push(said[1].toLowerCase());
    }
    return { blocks: blocks, open: open, clean: clean };
  }
  var SECRET_RX = [
    /\b(pass(word|wd|phrase)?|lozink\w*|secret|api[ _-]?key|access[ _-]?token|auth[ _-]?token|token|pin)\s*[:=]\s*["']?[^\s"'<>]{4,}/i,
    /-----BEGIN [A-Z ]*PRIVATE KEY|\bssh-(rsa|ed25519) AAAA|\bAKIA[0-9A-Z]{12,}|\bsk-[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bxox[abprs]-[A-Za-z0-9-]{8,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|\bAIza[0-9A-Za-z_-]{20,}/,
    /(?<![A-Za-z0-9._%+-])\b(?!git@)[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}\b/, /\+\d{2,3}[\s-]?\d{2,3}[\s-]?\d{3}[\s-]?\d{3,4}\b/, /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/,
    /[€£]\s?\d|\$\d+[.,]\d{2}\b|\b\d+(?:[.,]\d+)?\s?(€|eur|euro|eura|usd|dollars?|kn|kuna|hrk)\b/i];
  var CATS = { termux: 1, "local-ai": 1, android: 1, meridian: 1, gaming: 1, reading: 1, windows: 1, general: 1 };
  function words4(s) { return (String(s || "").toLowerCase().match(/[a-z0-9čćžšđ_.+-]{4,}/g) || []); }
  /* the placeholder lines of the LEARN_CARD template in FAMILY_PREFIX.txt: a model that echoes them has learned nothing */
  var TEMPLATE_RX = /^(short title|what it is for|the steps, one per line|phone, app, versions, when it applies)\.?$/i;
  /* why a block must not be saved, or "": Title, Intent and Method are required, and the block must be finished (END_CARD or a
     Category line); a reply cut off in the middle of the Method is not a card */
  function check(f, opt) {
    var title = String(f.title || "").trim(), intent = String(f.intent || "").trim(), method = String(f.method || "").trim();
    if (title.length < 3 || intent.length < 4 || method.length < 12) return "incomplete";
    if (!f.ended && !String(f.category || "").trim()) return "incomplete";
    if (TEMPLATE_RX.test(title) || TEMPLATE_RX.test(intent) || TEMPLATE_RX.test(method)) return "template";
    var all = [title, intent, f.context, method, f.sources].join("\n");
    for (var i = 0; i < SECRET_RX.length; i++) if (SECRET_RX[i].test(all)) return i < 2 ? "secret" : i < 5 ? "personal data" : "price";
    /* a copy of a card the model was given this turn is not new knowledge */
    var card = MeridianPage.need("knowledge.card"), mw = {}, n = 0; words4(method).forEach(function (w) { if (!mw[w]) { mw[w] = 1; n++; } });
    var given = (opt && opt.injected) || [];
    for (var j = 0; j < given.length && n >= 4; j++) {
      var c = null; try { c = card ? card(given[j]) : null; } catch (e) {}
      if (!c) c = all_().filter(function (x) { return x.id === given[j]; })[0];
      if (!c) continue;
      var body = " " + (c.body || (c.title + " " + c.intent + " " + c.method)).toLowerCase() + " ", hit = 0;
      Object.keys(mw).forEach(function (w) { if (body.indexOf(w) >= 0) hit++; });
      if (hit / n >= 0.85) return "copy of " + String(c.id).split("-")[0].toUpperCase();
    }
    return "";
  }
  function all_() { return all(); }
  function sourcesOf(s, verified) {
    var raw = String(s || "").trim(); if (!raw || /^(unfilled|none|n\/a|nema|-)\.?$/i.test(raw)) return { list: [], real: 0 };
    /* evidence only for the exact URL the app used this turn (a page on the same site, or a longer path, does not count) */
    var norm = function (u) { return String(u || "").trim().replace(/#.*$/, "").replace(/[\/?.,]+$/, "").replace(/^(https?:\/\/[^\/]+)/i, function (h) { return h.toLowerCase(); }); };
    var ok = (verified || []).map(norm).filter(Boolean), real = 0;
    var list = raw.split(/\n|,\s+|;\s*/).map(function (x) { return x.replace(/^[-*\s]+|\s+$/g, ""); }).filter(Boolean).slice(0, 12).map(function (x) {
      var u = (x.match(/https?:\/\/[^\s)>\]]+/) || [])[0];
      if (u && ok.indexOf(norm(u)) >= 0) { real++; return u; }
      return "unverified: " + x;   /* kept for review, never counted as evidence */
    });
    return { list: list, real: real };
  }
  /* fromReply(text, { app, model, io, injected: [card ids given this turn], verified: [URLs really in this turn], lang })
     → { clean, saved: [{ card, merged }], rejected: [{ title, why }], open: [family entries, not this app] } */
  function fromReply(text, opt) {
    opt = opt || {};
    var p = parse(text), me = fam(opt.app), res = { clean: p.clean, saved: [], rejected: [], open: [] };
    p.blocks.forEach(function (f) {
      var why = check(f, opt);
      if (why) { res.rejected.push({ title: String(f.title || f.intent || "").slice(0, 80), why: why }); return; }
      var src = sourcesOf(f.sources, opt.verified), cat = String(f.category || "general").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
      if (cat === "local-ai" || cat === "localai" || cat === "ai") cat = "local-ai";
      var ctx = String(f.context || "").trim(), where = "Saved by the model in " + (me ? me.name : "Meridian") + (opt.model ? " (" + opt.model + ")" : "") + ", " + new Date().toISOString().slice(0, 10) + ". Not reviewed.";
      var r = null;
      try {
        r = save({ title: String(f.title || f.intent).trim(), intent: String(f.intent || f.title).trim(), context: (ctx ? ctx + "\n" : "") + where,
          method: String(f.method).trim(), sources: src.list, category: CATS[cat] ? cat : "general", grade: src.real ? "E" + Math.min(3, src.real) : "UNFILLED",
          from: "model:" + (me ? me.id : "app"), keys: words4(f.title).slice(0, 8) }, opt.io);
      } catch (e) { r = null; }
      if (r) res.saved.push(r); else res.rejected.push({ title: String(f.title || "").slice(0, 80), why: "not saved" });
    });
    p.open.forEach(function (id) { var f = fam(id); if (f && (!me || f.id !== me.id) && res.open.indexOf(f) < 0) res.open.push(f); });
    return res;
  }
  /* one line for a toast: "Learned card saved: L-…" / "not saved (secret)" */
  function note(res, lang) {
    var out = [];
    (res.saved || []).forEach(function (r) { out.push((r.merged ? ("Learned card updated: ") : ("Learned card saved: ")) + r.card.id); });
    (res.rejected || []).forEach(function (r) { out.push(("Card not saved (") + r.why + ")"); });
    return out.join(" · ");
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /* Open buttons for the apps a reply hands off to: opt { lang, cls (button class), wrap (row class) }. A tap opens the app. */
  function chipsHtml(open, opt) {
    opt = opt || {}; var list = (open || []).map(function (x) { return typeof x === "string" ? fam(x) : x; }).filter(Boolean);
    if (!list.length) return "";
    return '<div class="ml-open' + (opt.wrap ? " " + opt.wrap : "") + '">' + list.map(function (f) {
      return '<button type="button" class="ml-openbtn' + (opt.cls ? " " + opt.cls : "") + '" data-ml-open="' + esc(f.pkg) + '">' + esc(("Open ") + f.name) + "</button>";
    }).join("") + "</div>";
  }
  function openApp(pkg) {
    if (!fam(pkg)) return false;
    try { if (window.MeridianPhone && MeridianPhone.openApp) { MeridianPhone.openApp(pkg); return true; } } catch (e) {}
    try { if (window.NC && NC.openApp) { NC.openApp(pkg, ""); return true; } } catch (e) {}
    return false;
  }
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("[data-ml-open]"); if (!b) return;
    ev.preventDefault(); ev.stopPropagation(); openApp(b.getAttribute("data-ml-open"));
  }, true);
  return { all: all, search: search, save: save, fail: fail, remove: remove, forModel: forModel, toMd: toMd, parse: parse, check: check, fromReply: fromReply, note: note,
    chipsHtml: chipsHtml, openApp: openApp, family: FAMILY, sync: sync, qaCard: qaCard, keySentences: keySentences, question: question, duplicates: duplicates, merge: merge, keepBoth: keepBoth, restore: restore, byFp: byFp, fingerprint: textFp,
    scrub: scrub, personal: personal, counts: cnt, mode: function () { return coreMode(); }, _reset: function () { mode = ""; lastSync = 0; } };
})();
