/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- skill retrieval: the right cards go with each message ---------- */

/* legacy card ID -> branch number of the One Knowledge Tree */
let CARDBR = null;

function cardBranch(id) {
  if (!CARDBR) { CARDBR = {}; ((window.ONE_TREE || {}).branches || []).forEach(function (b) { b.subs.forEach(function (sb) { sb.cards.forEach(function (c) { CARDBR[c] = String(b.n); }); }); }); }
  return CARDBR[id] || "13";
}

const STOP = new Set("the and for with that this from what how why who are you your can could would should will about into have has had was were not but all any its our out use using just like make made get got does did done want need please give tell show also than then them they there their here when where which while more most some such very only over under after before again been being one two bila bile bili bilo bio dok gdje jesam jesi jos kada kakav kako kakva kakvo koja koje koji kojima koju malo mnogo nego nisu opet sam samo smo sta ste sto tko vec vrlo zato".split(" "));
let SKIDX = null;
/* ---------- shared library: recipes made by the online builder ---------- */
let LIB = { manifest: null, items: [] }, LIBIDX = null, libBusy = "";

/* Croatian letters fold to their plain form first (č ć → c, š → s, ž → z, đ → d), so "računalo" and "racunalo" are one
   word; before, the letter itself was dropped and split the word in two (engineering/core-audit-completion) */
function fold(t) { var s = String(t || "").toLowerCase(); try { s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { } return s.replace(/đ/g, "d"); }
function toks(t) { return fold(t).replace(/[^a-z0-9+#\- ]+/g, " ").split(/\s+/).filter(function (w) { return w.length > 2 && !STOP.has(w); }).map(function (w) { return w.length > 5 ? w.replace(/(ing|ies|es|s)$/, "") : w; }); }
function skillIndex() {
  if (SKIDX) return SKIDX;
  const cards = window.SKILL_CARDS || {}; const docs = []; const df = {};
  Object.keys(cards).forEach(function (id) {
    const c = cards[id]; const tf = {};
    toks(c.title).forEach(function (w) { tf[w] = (tf[w] || 0) + 4; });
    toks(c.body).forEach(function (w) { tf[w] = (tf[w] || 0) + 1; });
    Object.keys(tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; });
    docs.push({ id: id, tree: c.t, title: c.title, tf: tf });
  });
  SKIDX = { docs: docs, df: df, n: docs.length || 1 };
  return SKIDX;
}
function pickSkills(text, max) {
  const ix = skillIndex(); const q = toks(text);
  const ids = (String(text).match(/\b[LGURMN]-\d{2}\b/gi) || []).map(function (x) { return x.toUpperCase(); });
  if (!q.length && !ids.length) return [];
  const scored = ix.docs.filter(function (d) { return X.skills[cardBranch(d.id)] !== false; }).map(function (d) {
    let sc = ids.indexOf(d.id) >= 0 ? 100 : 0;
    q.forEach(function (w) { const f = d.tf[w]; if (f) sc += Math.min(f, 6) * Math.log(1 + ix.n / ix.df[w]); });
    return { d: d, sc: sc };
  }).filter(function (x) { return x.sc >= 9; }).sort(function (a, b) { return b.sc - a.sc; });
  const top = scored.length ? scored[0].sc : 0;
  return scored.filter(function (x) { return x.sc >= top * 0.5; }).slice(0, max || 2).map(function (x) { return x.d.id; });
}
/* ---------- the Knowledge Tree's questions and answers (kt-qa.js, loaded on first need) ----------
   Every parent card has 5 sub-cards with 3 questions each. None of it is cut: all of it is searched, and only the few best
   questions go into the prompt, each with its parent and both trust labels (the parent's evidence letter, and that an
   answer here is authored and not assessed). No match, no kt-qa.js, or a tiny model: nothing is added and the page works as before. */
let KTP = null, KTIDX = null;
function ensureKT() {
  if (window.KT_QA) return Promise.resolve(true);
  if (KTP) return KTP;
  KTP = new Promise(function (res) {
    let done = false; const end = function () { if (!done) { done = true; if (!window.KT_QA) KTP = null; res(!!window.KT_QA); } };
    try { const sc = document.createElement("script"); sc.src = "kt-qa.js"; sc.onload = end; sc.onerror = end; setTimeout(end, 4000); document.head.appendChild(sc); } catch (e) { end(); }
  });
  return KTP;
}
function ktIndex() {
  if (KTIDX && KTIDX.src === window.KT_QA) return KTIDX;
  const docs = [], df = {}, cards = window.SKILL_CARDS || {};
  Object.keys(window.KT_QA || {}).forEach(function (pid) {
    const pt = (cards[pid] || {}).title || "";
    window.KT_QA[pid].forEach(function (sub) {
      sub[2].forEach(function (it) {
        const tf = {};
        toks(it[0]).forEach(function (w) { tf[w] = (tf[w] || 0) + 4; });
        toks(sub[1] + " " + pt).forEach(function (w) { tf[w] = (tf[w] || 0) + 2; });
        toks(it[1]).forEach(function (w) { tf[w] = (tf[w] || 0) + 1; });
        Object.keys(tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; });
        docs.push({ pid: pid, sid: sub[0], st: sub[1], q: it[0], a: it[1], tf: tf });
      });
    });
  });
  KTIDX = { src: window.KT_QA, docs: docs, df: df, n: docs.length || 1 };
  return KTIDX;
}
/* the best questions for a message: the same scoring as pickSkills, a bonus when the parent is a card already chosen, and
   nothing whose answer is already in the prompt (have = the text of the prompt so far) */
function pickTreeQA(text, max, chosen, have) {
  if (!window.KT_QA) return [];
  const ix = ktIndex(), q = toks(text), ask = String(text).toUpperCase(), uq = q.filter(function (w, i) { return q.indexOf(w) === i; }).length;
  if (!q.length) return [];
  const scored = ix.docs.filter(function (d) { return X.skills[cardBranch(d.pid)] !== false; }).map(function (d) {
    let sc = (chosen || []).indexOf(d.pid) >= 0 ? 6 : 0;
    const named = new RegExp("\\b" + d.sid.replace(/\./g, "\\.") + "\\b").test(ask);   /* a sub-card named by its id (N-08.2) is asked for */
    if (named || ask.indexOf(d.pid) >= 0) sc += 30;
    let hit = 0, rare = 0, qs = {};
    q.forEach(function (w) { const f = d.tf[w]; if (f && !qs[w]) { qs[w] = 1; hit++; if (ix.df[w] <= ix.n * 0.03) rare++; } if (f) sc += Math.min(f, 6) * Math.log(1 + ix.n / ix.df[w]); });
    /* one common word is not a match: two different words of the message must be in it, and one of them a rare one */
    if (!named && (hit < Math.min(2, uq) || !rare)) sc = 0;
    return { d: d, sc: sc };
  }).filter(function (x) { return x.sc >= 8 && String(have || "").indexOf(x.d.a.slice(0, 60)) < 0; }).sort(function (a, b) { return b.sc - a.sc; });
  const top = scored.length ? scored[0].sc : 0;
  return scored.filter(function (x) { return x.sc >= top * 0.6; }).slice(0, max || 3).map(function (x) { return x.d; });
}
function treeQAText(items, cap) {
  const cards = window.SKILL_CARDS || {}; let left = cap || 1500, out = [];
  items.forEach(function (d) {
    const ev = (/\*\*Evidence ([A-Z]):\s*([^*]+)\*\*/.exec((cards[d.pid] || {}).body || "") || [])[0];
    const t = "- [" + d.sid + " " + d.st + "; parent " + d.pid + (ev ? ", " + ev.replace(/\*/g, "") : "") + "; this answer: authored, not assessed] Q: " + d.q + " A: " + d.a;
    if (t.length <= left) { out.push(t); left -= t.length; }
  });
  return out.join("\n");
}
function libIndex() {
  if (LIBIDX) return LIBIDX;
  const docs = []; const df = {};
  LIB.items.forEach(function (r) {
    const tf = {};
    toks(r.title).forEach(function (w) { tf[w] = (tf[w] || 0) + 4; });
    (r.keywords || []).forEach(function (k) { toks(k).forEach(function (w) { tf[w] = (tf[w] || 0) + 5; }); });
    toks(r.body).forEach(function (w) { tf[w] = (tf[w] || 0) + 1; });
    Object.keys(tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; });
    docs.push({ r: r, tf: tf });
  });
  LIBIDX = { docs: docs, df: df, n: docs.length || 1 };
  return LIBIDX;
}
function pickRecipes(text, max) {
  if (!LIB.items.length) return [];
  const ix = libIndex(); const q = toks(text);
  const ids = (String(text).match(/\b[LGURMN]-\d{2}\b/gi) || []).map(function (x) { return x.toUpperCase(); });
  return ix.docs.map(function (d) {
    let sc = ids.indexOf(d.r.id) >= 0 ? 100 : 0;
    q.forEach(function (w) { const f = d.tf[w]; if (f) sc += Math.min(f, 8) * Math.log(1 + ix.n / ix.df[w]); });
    return { r: d.r, sc: sc };
  }).filter(function (x) { return x.sc >= 9; }).sort(function (a, b) { return b.sc - a.sc; }).slice(0, max || 1).map(function (x) { return x.r; });
}
function syncLibrary() {
  if (libBusy) return;
  libBusy = "Reading the manifest…"; paint();
  setTimeout(function () {
    let man = null;
    try { man = JSON.parse(termuxText("$HOME/meridian-library/manifest.json")); } catch (e) { man = null; }
    if (!man || !Array.isArray(man.packs)) { libBusy = ""; toast("No library yet. Run the recipe builder in Termux first."); paint(); return; }
    const items = []; let i = 0;
    const next = function () {
      if (i >= man.packs.length) {
        LIB = { manifest: man, items: items, synced: Date.now() }; LIBIDX = null; fput("__library__", LIB);
        libBusy = ""; toast("Library synced: " + items.length + " recipes"); paint(); return;
      }
      libBusy = "Reading pack " + (i + 1) + " of " + man.packs.length + "…"; paint();
      setTimeout(function () {
        try { JSON.parse(termuxText("$HOME/meridian-library/packs/" + man.packs[i])).forEach(function (r) { if (r && r.id && r.body) items.push(r); }); } catch (e) {}
        i++; next();
      }, 30);
    };
    next();
  }, 30);
}
