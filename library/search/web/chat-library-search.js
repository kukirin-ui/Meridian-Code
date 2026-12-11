/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- skill retrieval: the right cards go with each message ---------- */

/* legacy card ID -> branch number of the One Knowledge Tree */
let CARDBR = null;

function cardBranch(id) {
  if (!CARDBR) { CARDBR = {}; ((window.ONE_TREE || {}).branches || []).forEach(function (b) { b.subs.forEach(function (sb) { sb.cards.forEach(function (c) { CARDBR[c] = String(b.n); }); }); }); }
  return CARDBR[id] || "13";
}

const STOP = new Set("the and for with that this from what how why who are you your can could would should will about into have has had was were not but all any its our out use using just like make made get got does did done want need please give tell show also than then them they there their here when where which while more most some such very only over under after before again been being one two".split(" "));
let SKIDX = null;
/* ---------- shared library: recipes made by the online builder ---------- */
let LIB = { manifest: null, items: [] }, LIBIDX = null, libBusy = "";

function toks(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9+#\- ]+/g, " ").split(/\s+/).filter(function (w) { return w.length > 2 && !STOP.has(w); }).map(function (w) { return w.length > 5 ? w.replace(/(ing|ies|es|s)$/, "") : w; }); }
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
