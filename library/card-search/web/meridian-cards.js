/* MERIDIAN_CARDS  meridian-cards.js 3.0.00: the owner's edits of the knowledge pack, live in every app that has the pack.

   The built-in pack (meridian-knowledge.js) is read-only. The owner changes a card from the Deck's tree, and the change counts
   at once, in this app and in every other one, with no new pack build:
     correct(id, text, link)       what is wrong / what is right, with an optional source link
     addQA(id, q, a, link)         one more question and answer for the card (the tree's "3 questions, 3 answers")
     move(id, branch)              the card belongs on another branch of the One Knowledge Tree
     hide(id) / unhide(id)         the card stops being offered; undone at any time
     tested(id)                    "I tested it, it works": the card is PROVEN (the owner's own test)
     add(branch, title, answer, link)  a new card on a branch
   Each edit is an ICM card in the shared learned library (MeridianLearn: Intent = the card's question, Context = the card and
   its branch, Method = the owner's words, Sources = the link) with a fingerprint per card and edit, so the same edit twice is
   one card, and Core syncs it to every app (namespace learned.c). Nothing is deleted: a correction keeps the old answer as
   "Was", and hide is undone by unhide.
   apply() rewrites the loaded cards in memory from those edits (from the original each time, so it can be run again) and
   tells the knowledge engine to build its index again: the next search, the next answer and the Deck see the change.

   Trust, by itself, from what really happened on this phone; a link alone never makes a card PROVEN:
     PROVEN    the owner's tested(), or a Sandbox-proven fix that used the card (whoever ran the fix tells Core which cards
               its prompt held, knowledge.outcome { cards }; the Mind's arms "<app>:card-proven:<id>" carry them)
     VERIFIED  checkSource(id): the correction's link is opened (MeridianPhone.webGet, through the internet switch) and a passage
               that says what the owner wrote is found there; the passage is kept as the quote
     SOURCE    a correction with a link not checked yet (or the page did not say it: the reason is kept)
     OWNER     a correction with no link

   window.MeridianCards: find(q, n), card(id), cards(), branches(), edits(id), correct, addQA, move, hide, unhide, tested, add,
   apply(), trustOf(id), on(fn) */
(function (W) {
  "use strict";
  if (W.MeridianCards) return;
  var ORIG = {}, HIDDEN = {}, subs = [], lastSig = "";
  var MAX_TEXT = 4000, MAX_LINE = 600;

  function K() { return W.MERIDIAN_KNOWLEDGE_DATA && Array.isArray(W.MERIDIAN_KNOWLEDGE_DATA.cards) ? W.MERIDIAN_KNOWLEDGE_DATA : null; }
  function L() { return W.MeridianLearn || null; }
  function now() { return Date.now(); }
  function hash(t) { var h = 5381, s = String(t); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function clean(t, max) { return String(t == null ? "" : t).replace(/\r/g, "").replace(/(?<![ \t])[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max || MAX_TEXT); }
  function line(t) { return clean(t, MAX_LINE).replace(/(?<!\s)\s*\n\s*/g, " "); }

  /* ---------------------------------------------------------------- the pack */
  function all() { var k = K(); return k ? k.cards : []; }
  function card(id) {
    var cs = all(); for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i];
    return HIDDEN[id] || null;
  }
  function field(body, name) { var m = String(body || "").match(new RegExp("^- \\*\\*" + name + ":\\*\\*\\s*(.*)$", "m")); return m ? m[1].trim() : ""; }
  function question(c) { return field(c.body, "Question") || c.title || c.id; }
  function branchOf(c) { var m = String(c && c.body || "").match(/^- \*\*Branch:\*\*\s*([0-9]+\.[0-9]+)\s*(.*)$/m); return m ? { id: m[1], name: (m[1] + " " + m[2]).trim() } : null; }
  /* the One Knowledge Tree's branches, from the cards that carry them, in order */
  function branches() {
    var seen = {}, out = [];
    all().concat(Object.keys(HIDDEN).map(function (k) { return HIDDEN[k]; })).forEach(function (c) {
      var b = branchOf(c); if (!b) return;
      if (!seen[b.id]) { seen[b.id] = { id: b.id, name: b.name, top: b.id.split(".")[0], cards: 0 }; out.push(seen[b.id]); }
      if (!HIDDEN[c.id]) seen[b.id].cards++;
    });
    return out.sort(function (a, b) { var x = a.id.split(".").map(Number), y = b.id.split(".").map(Number); return x[0] - y[0] || x[1] - y[1]; });
  }

  /* ---------------------------------------------------------------- finding a card by what it is about */
  /* the owner describes the card in his own words, in Croatian or English: the engine's BM25 over title, problem, symptoms,
     the verified questions (asked) and the body finds it; without the engine, a plain word match */
  function find(q, n) {
    q = String(q || "").trim(); n = n || 12; if (!q) return [];
    var MK = W.MeridianKnowledge, out = [];
    try {
      if (MK && MK.search) {
        var r = MK.search(q, { limit: n, all: true }) || [];
        (Array.isArray(r) ? r : r.hits || r.cards || []).forEach(function (h) { var c = h.card || h; if (c && c.id && card(c.id)) out.push(c); });
      }
    } catch (e) { out = []; }
    if (out.length) return out.slice(0, n);
    var w = q.toLowerCase().split(/\s+/).filter(function (x) { return x.length > 2; });
    return all().map(function (c) {
      var t = (c.title + " " + (c.problem || "") + " " + (c.asked || "") + " " + field(c.body, "Also asked as")).toLowerCase(), s = 0;
      w.forEach(function (x) { if (t.indexOf(x) >= 0) s++; });
      return { c: c, s: s };
    }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, n).map(function (x) { return x.c; });
  }

  /* ---------------------------------------------------------------- edits (ICM cards in the learned library) */
  function edits(id) {
    var l = L(); if (!l) return [];
    return l.all().filter(function (e) { return e && e.target && !e.deleted && (!id || e.target === id); })
      .sort(function (a, b) { return (a.upd || 0) - (b.upd || 0); });
  }
  function okLink(u) {
    u = String(u || "").trim(); if (!u) return "";
    if (!/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(u) || u.length > 600) return null;
    return u;
  }
  function refuse(why) { return { ok: false, why: why }; }
  /* one rule for every edit: real words, nothing personal (keys, tokens, home paths), a link that is a web address */
  function check(texts, link) {
    var l = L();
    for (var i = 0; i < texts.length; i++) {
      if (String(texts[i] || "").replace(/\W/g, "").length < 3) return "Write a few words";
      if (l && l.personal && l.personal(texts[i])) return "That looks like a key, a token or a personal path: it is not saved";
    }
    if (okLink(link) === null) return "The link must be a web address (https://…)";
    return "";
  }
  function save(c, edit, fields, fpExtra) {
    var l = L(); if (!l || !l.save) return refuse("The learned library is not in this app");
    var b = branchOf(c), link = okLink(fields.link) || "";
    var r = l.save({
      title: (fields.title || ({ correct: "Correction", qa: "Q&A", move: "Moved", hide: "Hidden", tested: "Tested" })[edit] + " · " + (c.title || c.id)).slice(0, 120),
      intent: question(c), context: "Card " + c.id + (b ? " · branch " + b.name : "") + " · " + (c.status || ""),
      method: fields.method, sources: link ? [link] : [], category: c.area || c.cat || "general",
      grade: edit === "tested" ? "PROVEN (owner)" : link ? "SOURCE" : "OWNER", from: "owner",
      target: c.id, edit: edit, fp: "e:" + c.id + ":" + edit + (fpExtra ? ":" + fpExtra : ""), confirm: edit === "tested"
    });
    if (!r) return refuse("Not saved");
    apply(true);
    return { ok: true, card: r.card, merged: !!r.merged };
  }
  function correct(id, text, link) {
    var c = card(id); if (!c) return refuse("No such card");
    text = clean(text); var bad = check([text], link); if (bad) return refuse(bad);
    return save(c, "correct", { method: text, link: link }, hash(text + "|" + (link || "")));
  }
  function addQA(id, q, a, link) {
    var c = card(id); if (!c) return refuse("No such card");
    q = line(q); a = clean(a, 2000); var bad = check([q, a], link); if (bad) return refuse(bad);
    return save(c, "qa", { method: "Q: " + q + "\nA: " + a.replace(/\n/g, " "), link: link }, hash(q.toLowerCase()));
  }
  function move(id, branch) {
    var c = card(id); if (!c) return refuse("No such card");
    var b = branches().filter(function (x) { return x.id === branch || x.name === branch; })[0];
    if (!b) return refuse("No such branch");
    return save(c, "move", { method: "Branch: " + b.name + " · at " + now() });
  }
  function hide(id) { var c = card(id); if (!c) return refuse("No such card"); return save(c, "hide", { method: "Hidden by the owner" }); }
  function unhide(id) {
    var l = L(); if (!l) return refuse("The learned library is not in this app");
    var n = 0; edits(id).forEach(function (e) { if (e.edit === "hide" && l.remove(e.id)) n++; });
    apply(true); return { ok: n > 0 };
  }
  function tested(id) { var c = card(id); if (!c) return refuse("No such card"); return save(c, "tested", { method: "Tested by the owner on this phone: it works" }); }
  /* a new card on a branch: an ordinary learned card (the engine serves learned cards), with its branch in the context */
  function add(branch, title, answer, link) {
    var l = L(); if (!l || !l.save) return refuse("The learned library is not in this app");
    var b = branches().filter(function (x) { return x.id === branch || x.name === branch; })[0];
    title = line(title); answer = clean(answer); var bad = check([title, answer], link); if (bad) return refuse(bad);
    var u = okLink(link) || "";
    var r = l.save({ title: title, intent: title, context: b ? "Branch " + b.name : "", method: answer, sources: u ? [u] : [], category: "general",
      grade: u ? "SOURCE" : "OWNER", from: "owner" });
    return r ? { ok: true, card: r.card, merged: !!r.merged } : refuse("Not saved");
  }

  /* ---------------------------------------------------------------- apply: the loaded cards follow the edits */
  function keep(c) { if (!ORIG[c.id]) ORIG[c.id] = { body: c.body, asked: c.asked, qa: (c.qa || []).slice(), status: c.status }; }
  function restore(c) { var o = ORIG[c.id]; if (!o) return; c.body = o.body; c.asked = o.asked; c.qa = o.qa.slice(); c.status = o.status; delete c.edited; delete c.corrected; }
  function setField(body, name, value) {
    var rx = new RegExp("^- \\*\\*" + name + ":\\*\\*.*$", "m"), ln = "- **" + name + ":** " + value;
    return rx.test(body) ? body.replace(rx, function () { return ln; }) : String(body || "").trimEnd() + "\n" + ln;
  }
  /* cards a Sandbox-proven fix used, from the Mind's arms: {id: {n, mean}} */
  function provenRuns() {
    var out = {};
    try {
      var m = W.MeridianMind && MeridianMind.mirror ? MeridianMind.mirror() : null;
      ((m && m.arms) || []).forEach(function (a) {
        var x = /^[a-z]+:card-proven:(.+?)\|/.exec(String(a.key || "")); if (!x) return;
        var o = out[x[1]] = out[x[1]] || { n: 0, mean: 0 }; o.mean = (o.mean * o.n + (a.mean || 0) * (a.n || 0)) / Math.max(1, o.n + (a.n || 0)); o.n += a.n || 0;
      });
    } catch (e) { }
    return out;
  }
  function apply(force) {
    var k = K(); if (!k) return 0;
    var runs = provenRuns(), es = edits(), sig = es.map(function (e) { return e.id + ":" + (e.rev || 0) + ":" + (e.grade || ""); }).join(",") + "|" + JSON.stringify(runs);
    if (!force && sig === lastSig) return 0;
    lastSig = sig;
    /* back to the original first: an edit that was taken back (unhide, a merged duplicate) is gone from the cards too */
    Object.keys(ORIG).forEach(function (id) { var c = card(id); if (c) restore(c); });
    Object.keys(HIDDEN).forEach(function (id) { k.cards.push(HIDDEN[id]); delete HIDDEN[id]; });
    var hide = {};
    es.forEach(function (e) {
      var c = card(e.target); if (!c) return;
      keep(c); c.edited = (c.edited || 0) + 1;
      var src = (e.sources || [])[0] || "";
      if (e.edit === "correct") {
        var was = field(ORIG[c.id].body, "Answer");
        c.body = setField(c.body, "Answer", String(e.method).replace(/\n+/g, " ") + " (corrected by the owner" + (src ? "; source: " + src : "") + ")");
        if (was && !field(c.body, "Was")) c.body = setField(c.body, "Was", was);
        var ver = /^VERIFIED/.test(String(e.grade || ""));
        c.corrected = { text: e.method, link: src, at: e.upd || 0, trust: ver ? "VERIFIED" : src ? "SOURCE" : "OWNER", quote: quoteOf(e), edit: e.id };
        if (ver && (c.status === "inbox" || c.status === "method")) c.status = "verified";
        c.asked = (c.asked || "") + " " + e.method;
      } else if (e.edit === "qa") {
        var m = String(e.method).match(/^Q:\s*(.*)\nA:\s*([\s\S]*)$/); if (!m) return;
        c.qa = (c.qa || []).concat([{ id: "o-" + e.id, q: m[1], a: m[2], src: src || "owner", by: "owner" }]);
        c.asked = (c.asked || "") + " " + m[1];
      } else if (e.edit === "move") {
        var lines = String(e.method).split("\n").filter(function (x) { return /^Branch: /.test(x); }), last = lines[lines.length - 1];
        if (last) c.body = setField(c.body, "Branch", last.replace(/^Branch: /, "").replace(/ · at \d+$/, ""));
      } else if (e.edit === "tested") {
        c.status = "proven"; c.body = setField(c.body, "How we know", "Proven: tested by the owner on this phone (" + new Date(e.upd || now()).toISOString().slice(0, 10) + ")");
      } else if (e.edit === "hide") hide[c.id] = 1;
    });
    Object.keys(runs).forEach(function (id) {
      /* a fix names a card as "card:<id>" cut to 64 characters (MeridianRouter.toolsOf): a long id arrives as its start */
      var c = card(id), r = runs[id];
      if (!c && id.length >= 50) { var cs = all(); for (var j = 0; j < cs.length && !c; j++) if (cs[j].id.indexOf(id) === 0) c = cs[j]; }
      if (!c || !r.n || r.mean < 0.5) return;
      keep(c); c.status = "proven"; c.provenRuns = r.n;
      c.body = setField(c.body, "How we know", "Proven: " + r.n + " Sandbox-proven fix" + (r.n > 1 ? "es" : "") + " on this phone used this card");
    });
    for (var i = k.cards.length - 1; i >= 0; i--) if (hide[k.cards[i].id]) { HIDDEN[k.cards[i].id] = k.cards[i]; k.cards.splice(i, 1); }
    try { if (W.MeridianKnowledge && W.MeridianKnowledge.reindex) W.MeridianKnowledge.reindex(); } catch (e) { }
    subs.forEach(function (f) { try { f(es.length); } catch (x) { } });
    return es.length;
  }
  function on(fn) { if (typeof fn === "function") subs.push(fn); }

  /* ---------------------------------------------------------------- trust */
  /* what a card's trust rests on: PROVEN by the owner's test or by passing work on this phone (Core's episodes: a Sandbox-proven
     fix or a passed Verify that used the card), else its pack status; an owner's correction with a link is SOURCE until checked */
  function trustOf(id) {
    var c = card(id); if (!c) return null;
    var why = [], level = String(c.status || "inbox").toUpperCase(), how = field(c.body, "How we know");
    if (/tested by the owner/.test(how)) why.push("tested by you");
    if (c.provenRuns) why.push(c.provenRuns + " Sandbox-proven fix" + (c.provenRuns > 1 ? "es" : "") + " used it");
    if (c.status === "proven" && !why.length) why.push("proven in the pack");
    if (c.status === "verified" && !c.corrected) why.push("its answer was checked against its source");
    if (c.corrected) why.push(c.corrected.trust === "VERIFIED" ? "your correction: the source says it" : c.corrected.link ? "your correction: source not checked yet" : "your correction, no source");
    return { level: level, why: why };
  }
  function quoteOf(e) { var m = String(e.context || "").match(/Quote: "([^"]*)"/); return m ? m[1] : ""; }

  /* ---------------------------------------------------------------- the source check (VERIFIED) */
  var STOPW = /^(the|and|for|with|that|this|from|what|when|then|than|into|your|have|will|must|should|until|only|also|just|kada|koji|koja|koje|nije|samo|ako|ili|ali|kako|zato|jer|treba)$/;
  function cwords(t) { return (String(t || "").toLowerCase().match(/[a-z0-9čćžšđ_.+-]{4,}/g) || []).filter(function (w) { return !STOPW.test(w); }); }
  function pageText(html) {
    return String(html || "").replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^<>]+>/g, " ")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ");
  }
  /* the passage of the page (a window of 40 words) that holds most of what the owner wrote; it says it when it holds at
     least 60% of the owner's distinct content words and at least 4 of them */
  function passage(text, claim) {
    var want = {}, nw = 0; cwords(claim).forEach(function (w) { if (!want[w]) { want[w] = 1; nw++; } });
    if (nw < 3) return null;
    var ws = text.split(" "), best = { hit: 0, at: 0 }, step = 10, span = 40;
    for (var i = 0; i < ws.length; i += step) {
      var seen = {}, hit = 0, win = ws.slice(i, i + span);
      win.forEach(function (w) { w = w.toLowerCase().replace(/^[^a-z0-9čćžšđ]+|[^a-z0-9čćžšđ_.+-]+$/g, ""); if (want[w] && !seen[w]) { seen[w] = 1; hit++; } });
      if (hit > best.hit) best = { hit: hit, at: i };
    }
    var share = best.hit / nw;
    return { ok: best.hit >= Math.min(4, nw) && share >= 0.6, share: Math.round(share * 100) / 100, hit: best.hit, of: nw, quote: ws.slice(best.at, best.at + 25).join(" ") };
  }
  /* opens the link of the card's latest correction and keeps the verdict on that correction (VERIFIED with the quote, or the
     reason it is not) */
  function checkSource(id, get) {
    var c = card(id); if (!c) return refuse("No such card");
    var e = edits(id).filter(function (x) { return x.edit === "correct" && (x.sources || []).length; }).pop();
    if (!e) return refuse("This card has no correction with a source link");
    var url = e.sources[0], off = MeridianPage.need("net.offline") ? MeridianPage.need("net.offline")(url) : "";
    if (off) return refuse("Not checked: " + off);
    /* 3.0.30: an app without its own page reader (Parallel, NullCloud) opens the page through Core's WorkService; the
       answer then comes as a Promise of the same result */
    if (!get && !(W.MeridianPhone && MeridianPhone.webGet) && W.MeridianJobs && MeridianJobs.available())
      return MeridianJobs.http({ url: url, body: null }, { timeoutMs: 60000, prefix: "cardcheck" }).then(function (r) {
        return judge(e, r.ok ? r.text : "ERR " + (r.err || "HTTP " + r.code));
      });
    var html = "";
    try { html = get ? get(url) : W.MeridianPhone && MeridianPhone.webGet ? String(MeridianPhone.webGet(url, "", "")) : "ERR this app cannot open web pages"; } catch (x) { html = "ERR " + (x.message || x); }
    return judge(e, html);
  }
  function judge(e, html) {
    if (/^ERR/.test(html)) return refuse("Not checked: the page did not open (" + html.slice(4, 120) + ")");
    var p = passage(pageText(html), e.method);
    if (!p) return refuse("Write a few more words of what is right, so the page can be checked against them");
    var l = L(), grade = p.ok ? "VERIFIED" : "SOURCE (not confirmed: the page holds " + p.hit + " of " + p.of + " of your key words)";
    var r = l.save({ title: e.title, intent: e.intent, context: p.ok ? 'Quote: "' + p.quote.replace(/"/g, "'") + '"' : "", method: e.method, sources: e.sources,
      category: e.category, grade: grade, from: "owner", target: e.target, edit: "correct", fp: e.fp });
    apply(true);
    return { ok: p.ok, verified: p.ok, why: p.ok ? "" : grade, quote: p.quote, share: p.share, saved: !!r };
  }

  /* ---------------------------------------------------------------- start: apply what is already known, then follow changes */
  function start() {
    if (W.MeridianPage && MeridianPage.afterPaint) MeridianPage.afterPaint(function () { apply(true); }); else apply(true);
    /* a new pack from Core's mirror (meridian-knowledge.js): new card objects, so the originals and hidden cards kept for the
       old pack are dropped and the owner's edits are applied to the new one */
    try { W.addEventListener("meridian-pack", function () { ORIG = {}; HIDDEN = {}; lastSig = ""; apply(true); }); } catch (e) { }
    /* another app (or Core's sync) changed the learned library: the cards follow within a few seconds */
    W.MeridianClock.every(4, function () { apply(false); }, { name: "library.cards" });
    try { if (W.MeridianMind && MeridianMind.onChange) MeridianMind.onChange(function () { apply(false); }); } catch (e) { }
  }
  if (W.document && W.document.readyState === "loading") W.document.addEventListener("DOMContentLoaded", start); else start();

  W.MeridianCards = { find: find, card: card, cards: all, branches: branches, branchOf: branchOf, question: question, field: field, edits: edits,
    correct: correct, addQA: addQA, move: move, hide: hide, unhide: unhide, tested: tested, add: add, apply: apply, trustOf: trustOf, checkSource: checkSource, okLink: function (u) { return !!okLink(u); }, provenRuns: provenRuns, on: on,
    hidden: function () { return Object.keys(HIDDEN).map(function (k) { return HIDDEN[k]; }); } };
})(window);
