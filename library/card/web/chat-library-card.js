/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function brName(br) {
  const T = window.ONE_TREE || {}, top = String(br).split(".")[0];
  const b = (T.branches || []).find(function (x) { return String(x.n) === top; }); if (!b) return "Branch " + br;
  const sb = b.subs.find(function (x) { return x.id === br; }); return br + " " + (sb ? sb.name : b.name);
}
let CARDSUB = null;
/* ---------- 2.4.2 shared library: lessons by tree branch, kept lessons, dictionary ---------- */
let LES = { list: null, busy: "", msg: "", open: "" };
const LESSON_RE = /^[^\S\n]*(?:[-*][^\S\n]*)?\**LESSON\b[^:\n]{0,24}:\s*.+$/gmi;

function cardSub(id) {
  if (!CARDSUB) { CARDSUB = {}; ((window.ONE_TREE || {}).branches || []).forEach(function (b) { b.subs.forEach(function (sb) { sb.cards.forEach(function (c) { CARDSUB[c] = sb.id; }); }); }); }
  return CARDSUB[id] || "";
}
function lessonsHtml() {
  let h = '<p class="x-muted">What the models learn is saved here, sorted by the One Knowledge Tree. A lesson you keep is attached to future questions in the same branch, for every model.</p>';
  h += '<div class="x-card"><div class="x-cardh"><b>English dictionary</b><span>' + (X.dict ? "installed" : "not installed") + '</span></div>'
    + '<p class="x-muted">Open English WordNet (about 150,000 words, CC BY 4.0), offline in Termux. When you ask what a word means, how to spell it or for synonyms, the real entry is attached, so even a small model answers right.</p>'
    + '<div class="x-btns">' + (X.dict ? '<button type="button" class="x-btn ghost" data-xles="dtest">Look up a word</button>' : '<button type="button" class="x-btn" data-xles="dinstall"' + (LES.busy ? " disabled" : "") + '>' + (LES.busy === "dict" ? "Installing… (a few minutes)" : "Install (about 30 MB)") + '</button>') + '</div></div>';
  const kept = X.kept || [];
  h += '<p class="x-sec2">Kept lessons · ' + kept.length + '</p>';
  if (!kept.length) h += '<p class="x-muted">None yet. Keep a lesson below and it comes back in later answers.</p>';
  kept.forEach(function (k, i) { h += '<div class="x-memrow"><span><b>' + esc(brName(k.br)) + '</b><small>' + esc(k.text) + '</small></span><span class="x-mini"><button type="button" data-xles="unkeep|' + i + '">Remove</button></span></div>'; });
  h += '<p class="x-sec2">Lessons by branch</p><div class="x-btns"><button type="button" class="x-btn ghost" data-xles="load"' + (LES.busy ? " disabled" : "") + '>' + (LES.busy === "load" ? "Reading…" : LES.list ? "Read again" : "Read the library") + '</button></div>';
  if (LES.msg) h += '<p class="x-muted">' + esc(LES.msg) + '</p>';
  if (LES.list) {
    const by = {}; LES.list.forEach(function (l) { (by[l.br] = by[l.br] || []).push(l); });
    const keys = Object.keys(by).sort(function (a, b) { const pa = a.split(".").map(Number), pb = b.split(".").map(Number); return (pa[0] - pb[0]) || ((pa[1] || 0) - (pb[1] || 0)); });
    if (!keys.length) h += '<p class="x-muted">No lessons yet. Models write one when a skill card, a recipe, a web result or the dictionary taught them something.</p>';
    keys.forEach(function (br) {
      h += '<details class="x-mset"' + (LES.open === br ? " open" : "") + '><summary>' + esc(brName(br)) + ' · ' + by[br].length + '</summary>';
      by[br].forEach(function (l) { const kept2 = (X.kept || []).some(function (k) { return k.text === l.text; });
        h += '<div class="x-memrow"><span><small>' + esc(l.when) + '</small><b style="font-weight:500">' + esc(l.text) + '</b></span><span class="x-mini">' + (kept2 ? '<button type="button" disabled>Kept</button>' : '<button type="button" data-xles="keep|' + esc(l.path) + '">Keep</button>') + '<button type="button" data-xles="del|' + esc(l.path) + '">×</button></span></div>'; });
      h += '</details>';
    });
  }
  return h;
}
function lessonsLoad() {
  LES.busy = "load"; LES.msg = ""; paint();
  MeridianEngines.script('d=$HOME/meridian-library/lessons; [ -d "$d" ] || { echo NOLIB; exit 0; }\ncd "$d" && find . -name "*.md" | sort -r | head -n 300 | while IFS= read -r f; do echo "@@F $f"; grep -m3 -E "^(LESSON|- )" "$f"; done', 150, { from: "knowledge" }).then(function (r) {
    LES.busy = ""; const o = String(r.out || ""); const list = [];
    if (/NOLIB/.test(o)) { LES.list = []; paint(); return; }
    let cur = null;
    o.split("\n").forEach(function (l) {
      if (l.indexOf("@@F ") === 0) { const p = l.slice(4).replace(/^\.\//, ""); const parts = p.split("/"); cur = { path: p, br: parts.length > 1 ? parts[0] : "13", when: (parts[parts.length - 1].match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})/) || []).slice(1).join(" ").replace(/ (\d{2}) (\d{2})$/, " $1:$2") }; return; }
      if (cur && /LESSON|^- /.test(l)) { list.push({ path: cur.path, br: cur.br, when: cur.when, text: l.replace(/^-\s*/, "").replace(/^\**LESSON\b[^:]*:\s*/i, "").trim() }); }
    });
    LES.list = list; if (!r.ok) LES.msg = r.out || "Termux did not answer."; paint();
  });
}
function lessonBranch(line, ids) {
  const m = String(line).match(/LESSON\W{0,3}(?:branch\s*)?(\d{1,2}(?:\.\d{1,2})?)/i);
  if (m && Number(m[1].split(".")[0]) >= 1 && Number(m[1].split(".")[0]) <= 13) return m[1];
  for (let i = 0; i < (ids || []).length; i++) { const sb = cardSub(ids[i]); if (sb) return sb; }
  return "13";
}
/* ---------- knowledge.reply: what a model's reply asks to keep, taken out of its text ----------
   A LEARN_CARD block becomes a learned card (library/learn-gate: never proven); LESSON lines go to the shared library, sorted by
   tree branch, and to the learned cards. lessons: false only takes them out of the text (a failed or stopped answer teaches nothing). */
MeridianEngines.answer("knowledge", "reply", function (i) {
  const reply = String(i.reply || ""), ids = (i.used || []).map(String);
  const free = reply.replace(LESSON_RE, "").replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").trimEnd();   /* leading spaces stay: an indented block is no command */
  /* a reply that is nothing but a lesson is shown as its sentence */
  let clean = free || reply.replace(/^[^\S\n]*(?:[-*][^\S\n]*)?\**LESSON\b[^:\n]{0,24}:\s*/gmi, "").trim();
  const lr = i.cards === false ? null : learnFromReply(clean, { used: ids, read: i.read || [] }, i.model), open = lr && lr.open || [], saved = lr && lr.saved || [];
  if (open.length || saved.length) clean = lr.clean || clean;
  const lessons = i.lessons === false ? [] : (reply.match(LESSON_RE) || []).map(function (l) { return l.replace(/^\s*[-*]?\s*\**/, "").trim(); });
  if (lessons.length) setTimeout(function () { saveLessons(lessons, String(i.question || ""), ids); }, 300);   /* each is a file in Termux: the answer is not held for it */
  return { verdict: saved.length || lessons.length ? "kept" : "nothing", clean: clean, open: open.map(function (f) { return f.id; }), saved: saved.map(function (r) { return r.card.id; }), lessons: lessons.length };
});
function saveLessons(lessons, question, ids) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  let saved = 0, err = "";
  lessons.forEach(function (l, k) {
    const br = lessonBranch(l, ids), text = l.replace(/^LESSON\b[^:]*:\s*/i, "").trim();
    const body = "# Lesson " + stamp + "\n\nBranch: " + br + "\nCards: " + (ids.join(", ") || "none") + "\nQuestion: " + String(question).slice(0, 300).replace(/\n/g, " ") + "\n\nLESSON [" + br + "]: " + text + "\n";
    const dir = "$HOME/meridian-library/lessons/" + br;
    try { MeridianPhone.makeDir(dir); } catch (e) {}
    let r = ""; try { r = String(MeridianPhone.writeFile(dir + "/" + stamp + (k ? "-" + k : "") + ".md", body)); } catch (e) { r = String(e); }
    if (/exit [1-9]|refused|outside|too long/i.test(r)) err = r.split("\n")[0].slice(0, 80); else saved++;
    /* 2.4.5: the lesson is also a learned card, so every app's model gets it; no sources, so grade E0 */
    try {
      if (window.MeridianLearn && text) window.MeridianLearn.save({ title: text.slice(0, 120), intent: String(question).trim().slice(0, 600) || text,
        context: "LESSON written by the model in Meridian Chat. Branch " + br + "; cards: " + (ids.join(", ") || "none") + ".",
        method: text, sources: [], category: "branch-" + br, grade: "E0", from: "lesson",
        /* 2.6.58: a lesson is the same card whatever question brought it up: its branch and its text are its fingerprint
           (title + intent made every new question a duplicate of the same lesson) */
        fp: "lesson|" + br + "|" + text.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300) }, LEARN_IO);
    } catch (e) {}
  });
  if (err && !saved) toast("Lesson not saved: " + err);
  else toast(saved + (saved > 1 ? " lessons" : " lesson") + " saved to the shared library");
}
/* lessons you keep come back with future questions of the same branch or the same words */
function pickKept(text, used) {
  const kept = X.kept || []; if (!kept.length) return [];
  const q = toks(text), brs = {}; (used || []).forEach(function (id) { const sb = cardSub(id); if (sb) { brs[sb] = 1; brs[sb.split(".")[0]] = 1; } });
  return kept.map(function (k) {
    const kt = toks(k.text); let sc = 0; q.forEach(function (w) { if (kt.indexOf(w) >= 0) sc++; });
    if (brs[k.br] || brs[String(k.br).split(".")[0]]) sc += 2;
    return { k: k, sc: sc };
  }).filter(function (x) { return x.sc >= 2; }).sort(function (a, b) { return b.sc - a.sc; }).slice(0, 3).map(function (x) { return x.k; });
}
/* knowledge.own: what only this app has, for knowledge.find (library/pack): the recipes synced from the shared library, the
   branches the owner switched off, and beside the cards: the dictionary, kept lessons and the Knowledge Tree's questions */
MeridianPage.provide("knowledge.own", function () {
  return {
    recipes: function () { return LIB.items; },
    on: function (id) { return X.skills[cardBranch(id)] !== false; },
    more: async function (q, o) {
      const out = [], small = o.room !== "full", DICT = MeridianPage.need("knowledge.dictionary");
      if (DICT) { const d = await DICT(q); if (d) out.push({ text: d, from: "dictionary", cards: [{ id: "dictionary", title: "Open English WordNet", status: "source" }] }); }
      if (o.room === "tiny") return out;
      const kept = pickKept(q, o.used);
      if (kept.length) out.push({ text: "Lessons kept by the user (follow them):\n" + kept.map(function (k) { return "- [" + k.br + "] " + k.text; }).join("\n"), from: "lesson", cards: [{ id: "kept-lessons", title: "Lessons you kept", status: "kept" }] });
      if (await ensureKT()) {
        const t = treeQAText(pickTreeQA(q, small ? 2 : 3, o.used, o.have), small ? 800 : 1500);
        if (t) out.push({ text: "Knowledge Tree answers (each shows its parent card and its trust; use only if it fits):\n" + t, from: "tree", cards: [{ id: "kt-qa", title: "Knowledge Tree questions", status: "authored" }] });
      }
      return out;
    }
  };
});
