/* Meridian Family knowledge engine 2026-11-18: the search and the model context over the knowledge pack (3559 cards: 99 proven, 2927 verified, 394 inbox, 139 method). The pack itself is in Meridian Core only (knowledge-pack.json); this engine reads it from Core's mirror. Built by knowledge/pack/build_knowledge.py. Do not edit. */
/* Meridian knowledge engine (2026-11-12): search the proven cards first, then the inbox, then APEX method recipes, and build
   the text a local model gets with its question. One shared file for Chat, Gaming, Parallel and NullCloud.
   - Search: BM25 over title / problem / symptoms / body, English and Croatian words (diacritics folded, EN/HR synonyms for
     common Termux, Android, adb and llama.cpp terms), card ids ("t16", "M07") open that card.
   - App context: Gaming prefers Vulkan / GPU / game cards, Chat model cards, Parallel Termux cards, NullCloud reading cards.
     The boost only reorders cards that already pass the thresholds; it never lets a weak card in (fail closed).
   - forModel: prefix + at most 1..3 full cards sized to the model, or NO CARD. Never the whole library.
   - agent / turn: the Meridian agent layer (FAMILY_PREFIX.txt) every model gets in every model app, and one turn's context.
   - Helpers: Meridian, Termux, Local AI, Android, Windows, Methods route a question to its area of the library.
   - browse(): an offline library view (search, helper and status filters, one card at a time). No network. */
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
  var D = W.MERIDIAN_KNOWLEDGE_DATA && Array.isArray(W.MERIDIAN_KNOWLEDGE_DATA.cards) ? W.MERIDIAN_KNOWLEDGE_DATA : (fromCore() || EMPTY);
  W.MERIDIAN_KNOWLEDGE_DATA = D;
  /* a new pack from Core (Core came up after this app, or Core has a newer pack): take it, build the index again, tell the
     apps (meridian-cards.js applies the owner's edits to it again) */
  function look(force) {
    var now = Date.now(); if (!force && now - packAt < PACK_LOOK) return false; packAt = now;
    var o = fromCore(); if (!o) return false;
    D = o; W.MERIDIAN_KNOWLEDGE_DATA = D; AG = D.agent || {}; reindex();
    if (W.MeridianKnowledge) { W.MeridianKnowledge.version = D.version; W.MeridianKnowledge.prefixApex = D.prefixApex; W.MeridianKnowledge.prefixSmall = prefixFor(APP); }
    try { W.dispatchEvent(new CustomEvent("meridian-pack", { detail: { version: D.version, cards: D.cards.length } })); } catch (e) { }
    return true;
  }
  var W = window, doc = W.document;
  /* ---------- words ---------- */
  var STOP = {};
  ("a an and are as at be but by can do does for from get got have how i if in into is it its me my no not of on or our so than that the their them then there these this to too up use using was we what when where which who why will with you your just like want need make sure also still only very more most some any all one two new now out off over please help " +
   "i u na je se da za od do sa s a ali ili to ovo ono taj ta te ti mi me moj moja moje moji tvoj kako sto sta li jel jeli kad kada gdje zasto sam si smo ste su bi bih bismo biti ima imam imas mogu moze mozes treba trebam hocu zelim molim pomoc pomozi ne radi nece nije nisu vec jos samo bas evo eto kao koji koja koje sve svi neki nesto").split(" ").forEach(function (w) { if (w) STOP[w] = 1; });
  function fold(s) {
    s = String(s || "").toLowerCase();
    try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return s.replace(/\u0111/g, "d");
  }
  function stem(w) {
    if (w.length > 5) w = w.replace(/(ings|ing|edly|ed|ies|es)$/, "");
    if (w.length > 4) w = w.replace(/s$/, "");
    if (w.length > 5) w = w.replace(/e$/, "");
    return w;
  }
  /* 3.0.00: "Wi-Fi" and "wifi", "e-mail" and "email" are one word: a short hyphenated pair is joined (a query's "wifi"
     never reached the card "What can Termux do with Wi-Fi") */
  function words(s) {
    return fold(s).replace(/(^|[^a-z0-9])([a-z]{1,3})-([a-z]{1,3})(?![a-z0-9])/g, "$1$2$3").replace(/[^a-z0-9.+#_-]+/g, " ").split(/\s+/).map(function (w) { return w.replace(/^[.\-_]+|[.\-_]+$/g, ""); }).filter(function (w) { return w.length >= 2; });
  }
  function toks(s) { return words(s).filter(function (w) { return !STOP[w]; }).map(stem); }
  /* phrases first (on the folded text): each adds one word group */
  var PHRASES = [
    [/\bne (radi|rade|funkcionira|ide)\b|\bnot working\b|\bdoes ?n.?t work\b|\bstopped working\b/, ["fail", "error", "broken"]],
    [/\bne (pali|pokrece|pokrene|starta|otvara)\b|\bwo ?n.?t (start|open|launch)\b|\bdoes ?n.?t (start|open|launch)\b/, ["start", "fail", "running"]],
    [/\bnije instaliran\w*\b|\bnot installed\b|\bcommand not found\b|\bnema naredbe\b/, ["not", "installed", "found"]],
    [/\bout of memory\b|\bnema (dovoljno )?memorije\b|\bnema ram\w*\b/, ["memory", "ram", "oom"]],
    [/\bno space left\b|\bnema (vise )?mjesta\b|\bpun disk\b/, ["space", "disk", "storage"]],
    [/\btokens? (per|po) (second|sekundi)\b|\bt\/s\b|\btok\/s\b/, ["speed", "token", "bench"]],
    [/\bapp not installed\b|\baplikacija nije instalirana\b/, ["install", "signature", "apk"]],
    [/\bphantom\b|\bsignal 9\b|\bsigkill\b/, ["signal", "killed", "phantom"]],
    [/\bwireless debugging\b|\bbezicno (otklanjanje|debug)\w*\b/, ["wireless", "debugging", "adb"]]
  ];
  /* Croatian roots (folded, unstemmed word starts with the root) -> English card words */
  var HR = [
    ["pogresk", "error fail"], ["gresk", "error fail"], ["greska", "error fail"], ["kvar", "broken fail"], ["srus", "crash"], ["rusi", "crash"], ["zapel", "stuck hang"], ["zaglav", "stuck hang"], ["zamrz", "freeze stuck"], ["smrzn", "freeze stuck"], ["zablokira", "stuck hang"],
    ["deinstal", "uninstall"], ["instal", "install"], ["azurir", "update upgrade"], ["nadogra", "upgrade update"], ["preuzm", "download"], ["preuzim", "download"], ["skinu", "download"],
    ["mobitel", "phone android"], ["telefon", "phone android"], ["baterij", "battery"], ["punjen", "charge battery"], ["punjac", "charge battery"],
    ["pregrij", "overheat heat thermal"], ["grije", "overheat heat"], ["vruc", "hot heat"], ["temperatur", "temperature thermal heat"], ["sporo", "slow"], ["spori", "slow"], ["spora", "slow"], ["sporij", "slow"], ["brzin", "speed"],
    ["memorij", "memory ram"], ["pohran", "storage"], ["dozvol", "permission"], ["dopust", "permission allow"], ["odbij", "denied"], ["zabran", "denied blocked"], ["blokir", "blocked"],
    ["datotek", "file"], ["mapa", "folder directory"], ["mape", "folder directory"], ["mapu", "folder directory"], ["lozink", "password"], ["kljuc", "key"], ["potpis", "sign signature"],
    ["aplikacij", "app"], ["postavk", "settings"], ["tema", "theme"], ["teme", "theme"], ["temu", "theme"], ["pozadin", "background"], ["ikon", "icon launcher"], ["bakr", "copper"], ["bakar", "copper"], ["izvorn", "original"], ["boj", "colour color"], ["promijen", "change"], ["promjen", "change"],
    ["spava", "asleep sleep"], ["uspav", "asleep sleep"], ["budn", "awake wake"], ["ubij", "killed kill"], ["ubija", "killed kill"],
    ["pokren", "run start"], ["pokrec", "run start"], ["pokret", "run start"], ["zaustav", "stop"], ["upravljack", "driver"], ["drajver", "driver"], ["grafick", "gpu graphics"], ["grafik", "gpu graphics"], ["procesor", "cpu"],
    ["igric", "game"], ["igra", "game"], ["igre", "game"], ["mrez", "network"], ["veza", "connection"], ["vezu", "connection"], ["veze", "connection"], ["spoj", "connect"], ["prikljuc", "connect"], ["upar", "pair"], ["sparivan", "pair"],
    ["popravi", "fix"], ["popravak", "fix"], ["ispravi", "fix"], ["naredb", "command"], ["skript", "script"], ["paket", "package"], ["verzij", "version"], ["modul", "module"],
    ["kompajl", "compile build"], ["prevod", "compile build"], ["izgrad", "build"], ["gradnj", "build"], ["kvantiz", "quant quantization"], ["zaslon", "screen"], ["tipkovnic", "keyboard"], ["snimk", "screenshot"],
    ["rutanj", "root"], ["rutat", "root"], ["oporav", "recovery"], ["petlj", "loop bootloop"], ["kartic", "card"], ["recept", "recipe card"], ["kontekst", "context"], ["model", "model"], ["sifr", "password"], ["dijelj", "share"],
    ["kamer", "camera"], ["zvuk", "audio sound"], ["obavijest", "notification"], ["ekran", "screen"], ["kabel", "cable usb"], ["racunal", "pc computer windows"]
  ];
  /* English synonyms (stemmed word -> more card words) */
  var EN = {
    oom: "memory ram", ram: "memory", memory: "ram", slow: "speed performance", speed: "slow performance", lag: "slow fps",
    crash: "killed fail", crashe: "crash killed", killed: "signal kill crash", kill: "killed signal", freeze: "stuck hang", hang: "stuck",
    hot: "overheat heat thermal", heat: "overheat thermal", overheat: "thermal heat", thermal: "overheat heat", throttl: "thermal heat",
    gpu: "vulkan opencl offload", vulkan: "gpu driver", offload: "gpu ngl", ngl: "offload gpu", opencl: "gpu", icd: "vulkan driver",
    "llama.cpp": "llama", llamacpp: "llama", "llama-cpp": "llama", "llama-server": "llama server", "llama-cli": "llama", "llama-bench": "llama bench benchmark",
    gguf: "model", model: "gguf", llm: "model llama", benchmark: "bench", bench: "benchmark",
    phone: "android", mobile: "phone android", android: "phone", apk: "app install", app: "apk",
    install: "setup", setup: "install", asleep: "sleep doze wake", sleep: "asleep doze", doze: "sleep battery", wakelock: "wake lock",
    permission: "denied access", denied: "permission", storage: "sdcard shared", sdcard: "storage", ssh: "sshd", sshd: "ssh",
    github: "git", fps: "frame game", game: "gaming", gaming: "game", adb: "debugging wireless", debugging: "adb",
    theme: "copper original background", copper: "theme", sign: "signature key", signature: "sign key", signing: "sign signature",
    error: "fail", fail: "error", broken: "fail error", unauthorized: "unauthorized adb", root: "magisk", magisk: "root",
    kv: "cache", ctx: "context", context: "ctx", ollama: "llama model", webui: "open webui", tok: "token"
  };
  var HAS_EN = {}; Object.keys(EN).forEach(function (k) { HAS_EN[k] = EN[k].split(" ").map(stem); });
  /* the query as word groups: each group is hit when any of its words is in a card (first word weight 1, synonyms 0.7) */
  function groups(q) {
    ensure();
    var f = fold(q), out = [], seen = {};
    function add(list, k0, kAlt) {
      var key = list.join(" "); if (seen[key]) return; seen[key] = 1;
      out.push(list.map(function (w, i) { return { w: w, k: i === 0 ? k0 : kAlt }; }));
    }
    PHRASES.forEach(function (p) { if (p[0].test(f)) add(p[1].map(stem), 0.9, 0.9); });
    words(f).forEach(function (raw) {
      if (STOP[raw]) return;
      var w = stem(raw);
      /* 3.0.00: a Croatian case ending on a word the library knows ("termuxu", "pythona", "llamom") is that word */
      if (!df[w]) { var m0 = raw.match(/^(.{3,}?)(u|a|e|i|om|em|ima|ovi|ove|ova)$/); if (m0 && df[stem(m0[1])]) w = stem(m0[1]); }
      /* a Croatian word: its own form (a few cards are Croatian) and the English card words */
      for (var i = 0; i < HR.length; i++) if (raw.length >= HR[i][0].length && raw.indexOf(HR[i][0]) === 0) { add([w].concat(HR[i][1].split(" ").map(stem)), 1, 0.9); return; }
      var alt = HAS_EN[w] || HAS_EN[raw] || [];
      add([w].concat(alt.filter(function (a) { return a !== w; })), 1, 0.7);
    });
    return out;
  }
  /* ---------- index ---------- */
  var F = [["title", 3], ["problem", 2.2], ["symptoms", 1.5], ["asked", 0.6], ["body", 0.35]];   /* asked (3.0.00): the verified questions a card answers */
  var docs = [], df = {}, avg = {}, byId = {}, shortId = {}, N = 0, built = false;
  /* 3.0.00: the owner's card edits (meridian-cards.js: corrections, Q&A, moves, hidden cards) change the loaded cards in place;
     reindex() lets the next search build the index again, so an edit counts at once, not after the next pack build */
  function reindex() { docs = []; df = {}; avg = {}; byId = {}; shortId = {}; N = 0; built = false; }
  /* the index is built on the first search, not while the app starts */
  function ensure() {
    look(false);
    if (built) return; built = true;
    F.forEach(function (f) { avg[f[0]] = 0; });
    D.cards.forEach(function (c, i) {
      var d = { i: i, tf: {}, len: {}, head: {} };
      F.forEach(function (f) {
        var t = toks(c[f[0]]); d.len[f[0]] = t.length; avg[f[0]] += t.length;
        var m = {}; t.forEach(function (w) { m[w] = (m[w] || 0) + 1; }); d.tf[f[0]] = m;
      });
      toks(c.title + " " + c.problem).forEach(function (w) { d.head[w] = 1; });
      var seen = {};
      F.forEach(function (f) { Object.keys(d.tf[f[0]]).forEach(function (w) { if (!seen[w]) { seen[w] = 1; df[w] = (df[w] || 0) + 1; } }); });
      docs.push(d);
      byId[fold(c.id)] = c;
      var s = fold(c.id).split("-")[0]; if (c.kind === "fix" && /^[a-z]+\d+$/.test(s) && !shortId[s]) shortId[s] = c;
    });
    F.forEach(function (f) { avg[f[0]] = avg[f[0]] / Math.max(1, docs.length) || 1; });
    N = docs.length;
  }
  var TRUST = { proven: 1.25, verified: 1.15, inbox: 1.0, method: 0.8 };   /* verified (3.0.00): a source-checked Q&A card */
  /* ---------- app context and helpers ---------- */
  var APPS = {
    gaming: { areas: ["localai"], terms: "vulkan gpu driver icd game gaming fps thermal heat overheat throttl bench benchmark cpu governor adreno mali xclipse opencl frame performance isolate", ids: "m05 m06 m07 m14 m18" },
    chat: { areas: ["localai"], terms: "llama gguf model kv cache context token server ollama quant offload ngl prompt webui", ids: "m04 m08 m16 m19" },
    parallel: { areas: ["termux", "coding"], terms: "termux pkg pip npm git ssh build compile cmake proot shell script python node console", ids: "m02 m03 m09 t16" },
    nullcloud: { areas: ["localai"], terms: "pdf page read summary summar ocr file webui embedding document", ids: "m10" }
  };
  Object.keys(APPS).forEach(function (k) { var a = APPS[k], t = {}; toks(a.terms).forEach(function (w) { t[w] = 1; }); a.t = t; a.idl = a.ids.split(" "); });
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
  function boost(c, d, app, helper) {
    var b = 1, a = APPS[app];
    if (a) {
      if (a.areas.indexOf(c.area) >= 0) b += 0.15;
      for (var w in d.head) if (a.t[w]) { b += 0.25; break; }
      if (a.idl.indexOf(fold(c.id).split("-")[0]) >= 0) b += 0.2;
    }
    if (helper) { var h = helperOf(helper); if (h && h.areas.indexOf(c.area) >= 0) b += 0.3; }
    return Math.min(b, 1.6);
  }
  function helperOf(id) { for (var i = 0; i < HELPERS.length; i++) if (HELPERS[i].id === id) return HELPERS[i]; return null; }
  /* a card id in the question ("t16", "M07", "r19-confirm-...", "05.C.TERMUX") */
  function idRef(q) {
    ensure();
    var ws = fold(q).replace(/[^a-z0-9._-]+/g, " ").split(/\s+/);
    for (var i = 0; i < ws.length; i++) { var w = ws[i]; if (!w) continue; if (byId[w]) return byId[w]; if (/^[a-z]\d{1,2}$/.test(w) && shortId[w]) return shortId[w]; }
    return null;
  }
  /* ---------- search ---------- */
  function search(q, opt) {
    opt = opt || {}; ensure();
    var gs = groups(q); if (!gs.length && !idRef(q)) return [];
    var app = opt.app === undefined ? APP : opt.app, res = [];
    var ref = opt.ids !== false ? idRef(q) : null;
    /* the rarest group: the one whose first word has the smallest df among words the library has (none when under 3 groups) */
    /* a group's rarity is its most common word: a Croatian word ("ubija") is rare as a word but its meaning ("kill") is not;
       a bare number (an exit code, a version) is never the question's specific word */
    var known = gs.map(function (g, gi) { var n = 0; g.forEach(function (m) { n = Math.max(n, df[m.w] || 0); }); return { gi: gi, n: /[a-z]/.test(g[0].w) ? n : 0 }; }).filter(function (x) { return x.n; }).sort(function (a, b) { return a.n - b.n; });
    var need = gs.length >= 3 ? known.slice(0, 1) : [];
    docs.forEach(function (d) {
      var c = D.cards[d.i];
      if (opt.kinds && opt.kinds.indexOf(c.kind) < 0) return;
      if (opt.status && opt.status.indexOf(c.status) < 0) return;
      if (opt.area && opt.area !== c.area) return;
      if (ref === c) { res.push({ card: c, score: 999, cover: 1, rank: 999, ref: true }); return; }
      var s = 0, hit = 0, hitG = {};
      gs.forEach(function (g, gi) {
        var best = 0;
        g.forEach(function (m) {
          if (!df[m.w]) return;
          var idf = Math.log(1 + (N - df[m.w] + 0.5) / (df[m.w] + 0.5)), v = 0;
          F.forEach(function (f) {
            var tf = d.tf[f[0]][m.w]; if (!tf) return;
            v += f[1] * idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * d.len[f[0]] / avg[f[0]]));
          });
          if (v * m.k > best) best = v * m.k;
        });
        if (best > 0) { s += best; hit++; hitG[gi] = 1; }
      });
      if (!hit) return;
      /* 3.0.00: the query's most specific word (the rarest the library knows) must be in the card when it has 3 or more word
         groups ("reverse a string in python" got a card about Python variables on "python" + "string" alone); a long question
         (5+ groups) may miss it when the card covers 85% of it (a long error report names a word the right card lacks) */
      var cover = hit / gs.length;
      if (need.some(function (x) { return !hitG[x.gi]; }) && !(gs.length >= 5 && cover >= 0.85)) return;
      s = s * (0.45 + 0.55 * cover) * (TRUST[c.status] || 1);
      res.push({ card: c, score: s, cover: cover, rank: s * boost(c, d, app, opt.helper) });
    });
    res.sort(function (a, b) { return b.score - a.score; });
    var min = opt.minScore != null ? opt.minScore : 6;
    var top = res.length ? res[0].score : 0;
    /* thresholds on the plain score (fail closed); the app / helper boost only orders the cards that pass */
    var keep = res.filter(function (r) { return r.ref || (r.score >= min && r.cover >= (opt.minCover || 0.34) && r.score >= top * (opt.rel || 0.45)); });
    keep.sort(function (a, b) { return b.rank - a.rank; });
    return keep.slice(0, opt.k || 3);
  }
  /* the part of a card a model needs: what, steps, verify. Sources and Used stay in the file. */
  var CARD_CHARS = 3600;   /* the room one card gets in a model's prompt, for every model size */
  function compact(c, maxChars) {
    var b = String(c.body || "");
    if (c.kind === "fix") {
      var out = [], skip = false;
      b.split("\n").forEach(function (l) { if (/^- \*\*(Sources|Fixed by|Used):/.test(l)) skip = true; else if (/^- \*\*/.test(l)) skip = false; if (!skip) out.push(l); });
      b = out.join("\n");
    } else {
      /* method recipes: purpose, method, verification, output contract */
      var parts = b.split(/\n(?=## )/), pick = [];
      parts.forEach(function (p, i) { if (i === 0 || /^## (Question|Answer|How we know|Purpose|Application Method|Verification|Output Contract|Safety)/.test(p)) pick.push(p); });
      b = pick.join("\n");
    }
    b = b.replace(/\n{3,}/g, "\n\n").trim();
    /* too long for this model: the card's ICM form (intent, context, method with verify) instead of a cut-off card,
       so a small model still gets every step and how to check it */
    if (maxChars && b.length > maxChars && c.icm && c.icm.method) b = icmText(c);
    /* still too long: cut at the end of a line, never inside a command, and say so */
    if (maxChars && b.length > maxChars) b = b.slice(0, b.lastIndexOf("\n", maxChars - 40) > 0 ? b.lastIndexOf("\n", maxChars - 40) : maxChars - 40) + "\n(card cut here: ask for the rest)";
    return b;
  }
  /* 3.0.00: the card's verified answers (qa: question, answer, source; checked against a quote from the source) that fit the
     question best, n at most, within chars; "" when none shares enough words with it */
  function qaFor(c, query, n, chars) {
    if (!c.qa || !c.qa.length) return "";
    var qw = {}; toks(query).forEach(function (w) { qw[w] = 1; });
    var ranked = c.qa.map(function (x) { var t = toks(x.q), hit = 0; t.forEach(function (w) { if (qw[w]) hit++; }); return { x: x, s: t.length ? hit / t.length : 0 }; })
      .filter(function (r) { return r.s >= 0.34; }).sort(function (a, b) { return b.s - a.s; }).slice(0, n || 1);
    var out = "";
    ranked.forEach(function (r) { var t = "\nVerified answer (checked against its source):\nQ: " + r.x.q + "\nA: " + r.x.a + (r.x.src ? "\nSource: " + r.x.src : ""); if (!chars || out.length + t.length <= chars) out += t; });
    return out;
  }
  function icmText(c) { var i = c.icm || {}; return "# " + c.title + "\nIntent: " + (i.intent || c.problem || "") + (i.context ? "\nContext: " + i.context : "") + "\nMethod: " + i.method; }
  function label(c) { return c.status === "proven" ? "PROVEN " + c.cat : c.status === "verified" ? "VERIFIED (source-checked)" : c.status === "inbox" ? "INBOX (unreviewed)" : "APEX method"; }
  /* which helper a question belongs to: the area of its best card, else none */
  function route(q, opt) {
    var r = search(q, { kinds: ["fix"], k: 1, minScore: 8, minCover: 0.4, app: (opt && opt.app) });
    var a = r.length ? r[0].card.area : "";
    for (var i = 0; i < HELPERS.length; i++) if (HELPERS[i].areas.indexOf(a) >= 0) return HELPERS[i].id;
    return "";
  }
  /* ---------- the Meridian agent layer (knowledge/pack/FAMILY_PREFIX.txt): the same setup for any model in any of the four
     model apps. agent({app, size}) = who and where the model is, how it talks (Croatian or English, as the user writes), the
     library and card rules, memory and the LEARN_CARD save (ICM, learned only), the five apps and OPEN_APP handoff, and what
     this app can do. size: full (4B and more, or unknown), small (under 4B), mini (one line: tiny contexts, one-command prompts). */
  var FAMILY = [
    { id: "core", name: "Meridian Core", pkg: "com.meridian.core", model: false },
    { id: "chat", name: "Meridian Chat", pkg: "com.meridian.chat", model: true },
    { id: "gaming", name: "Meridian Gaming", pkg: "com.meridian.shell.gaming", model: true },
    { id: "parallel", name: "Parallel", pkg: "com.meridian.parallel", model: true },
    { id: "nullcloud", name: "NullCloud", pkg: "com.meridian.nullcloud", model: true }
  ];
  var AG = D.agent || {};
  function famOf(a) { a = String(a || "").toLowerCase(); for (var i = 0; i < FAMILY.length; i++) if (FAMILY[i].id === a || FAMILY[i].pkg === a) return FAMILY[i]; return null; }
  function fill(t, app) { app = app || APP || "chat"; var f = famOf(app); return String(t || "").replace(/\{APP\}/g, f ? f.name : "Meridian").replace(/\{TOOLS\}/g, (AG.tools || {})[app] || ""); }
  function sizeFor(b, tiny) { b = Number(b) || 0; return tiny || (b && b < 2) ? "mini" : b && b < 4 ? "small" : "full"; }
  function agent(opt) { opt = opt || {}; var z = opt.size || "full"; return fill(AG[z] || AG.small || D.prefixSmall, opt.app || APP); }
  function prefixFor(app) { return fill(D.prefixSmall, app || APP); }
  /* one turn for any model: { system: the agent layer, context: 1..3 pack cards or NO CARD, then learned cards (memory), used, noCard }.
     The pack is searched only for a task; learned cards for any real message. NO CARD only when neither matched (fail closed). */
  function turn(q, opt) {
    opt = opt || {};
    var app = opt.app || APP, b = Number(opt.modelB) || 0, size = opt.size || sizeFor(b, opt.tiny), parts = [], used = [], kNo = "", ML = W.MeridianLearn;
    if (isTask(q)) {
      var f = forModel(q, size === "mini" ? 1 : b, { app: app, brief: false, k: size === "mini" ? 1 : opt.k, methods: size === "full" && opt.methods !== false });
      if (f.used.length) { parts.push(f.text); used = used.concat(f.used); } else kNo = f.text;
    }
    if (ML && String(q || "").trim().length > 3) {
      try { var lc = ML.forModel(q, size === "mini" ? 500 : size === "small" ? 1200 : 2400); if (lc.used.length) { parts.push(lc.text); used = used.concat(lc.used); } } catch (e) {}
    }
    if (!used.length && kNo) parts.push(kNo);
    /* the pack had no card but a learned card matched: say so, so the model does not take a learned card for a library card */
    else if (kNo) parts.unshift("INDEX SEARCH: NO CARD in the recipe library for this question; only the learned (unreviewed) card(s) below.");
    return { system: agent({ app: app, size: size }), context: parts.join("\n\n"), used: used, noCard: !used.length, size: size };
  }
  /* text for a local model: prefix + 1..3 cards, sized to the model (b = size in billions; 0 = unknown).
     opt.brief === false leaves the prefix out (the caller already sent the agent layer as the system message). */
  /* the parts of a question that asks two or three things; [] for one question. Only clear boundaries: a second question
     after "?", "also / and also / plus / i još / također", "; ", numbered lines; never a plain "and" ("adb and fastboot" is one
     question). Each part needs two word groups of its own. */
  function splitQuery(q) {
    var t = String(q || "").replace(/\r/g, "");
    var bits = t.split(/\n\s*(?:\d+[.)]|[-*•])\s+|\?\s+(?=\S)|;\s+|[,.]?\s+(?:and also|also|plus|i još|također|isto tako)\s+(?=\w)/i)
      .map(function (x) { return String(x || "").replace(/^\s*(?:\d+[.)]|[-*•])\s+/, "").trim(); })
      .filter(function (x) { return x && groups(x).length >= 2; });
    return bits.length > 1 ? bits.slice(0, 3) : [];
  }
  var VECTOR_INDEX = null, VECTOR_REMOTE = null;
  /* Optional vector sidecar: absent or invalid means the keyword engine is unchanged. */
  function setRemoteVectorSearch(fn) { VECTOR_REMOTE = typeof fn === "function" ? fn : null; return !!VECTOR_REMOTE; }
  function setVectors(v) {
    if (!v || !Number.isInteger(v.dim) || v.dim < 1 || v.dim > 4096 || !Array.isArray(v.ids) ||
        !(v.vec instanceof Int8Array) || !(v.scale instanceof Float32Array) || typeof v.embed !== "function") { VECTOR_INDEX = null; return false; }
    if (!v.ids.length || v.ids.length !== v.scale.length || v.vec.length !== v.ids.length * v.dim) { VECTOR_INDEX = null; return false; }
    var seen = Object.create(null);
    for (var i = 0; i < v.ids.length; i++) {
      var id = String(v.ids[i] || "");
      if (!id || seen[id] || !card(id) || !Number.isFinite(v.scale[i]) || v.scale[i] <= 0) { VECTOR_INDEX = null; return false; }
      seen[id] = true;
    }
    VECTOR_INDEX = { dim: v.dim, ids: v.ids.map(String), vec: v.vec, scale: v.scale, embed: v.embed };
    return true;
  }
  function vectorSearch(q, limit, signal) {
    if (!VECTOR_INDEX) return Promise.resolve([]);
    var v = VECTOR_INDEX;
    return Promise.resolve().then(function () { return v.embed(String(q || ""), { signal: signal }); }).then(function (queryVec) {
      if (!queryVec || queryVec.length !== v.dim) return [];
      var norm = 0;
      for (var z = 0; z < v.dim; z++) { var qn = Number(queryVec[z]); if (!Number.isFinite(qn)) return []; norm += qn * qn; }
      norm = Math.sqrt(norm); if (!norm) return [];
      var out = [];
      v.ids.forEach(function (id, i) {
        var c = card(id); if (!c || c.kind !== "fix") return;
        var dot = 0, off = i * v.dim, scale = v.scale[i];
        for (var j = 0; j < v.dim; j++) dot += Number(queryVec[j]) * Number(v.vec[off + j]) * scale;
        var cosine = dot / norm;
        if (Number.isFinite(cosine) && cosine >= 0.55) out.push({ card: c, cosine: Math.min(1, cosine), score: Math.min(1, cosine), cover: 1, rank: cosine });
      });
      out.sort(function (a, b) { return b.cosine - a.cosine; }); return out.slice(0, limit || 10);
    }).catch(function () { return []; });
  }
  function encodeVectors(model, dim, ids, vec, scale, pack) {
    if (!model || !pack || !Number.isInteger(dim) || dim < 1 || dim > 4096 || !Array.isArray(ids) ||
        !(vec instanceof Int8Array) || !(scale instanceof Float32Array) || ids.length !== scale.length || vec.length !== ids.length * dim)
      throw new Error("invalid vector store");
    var seen = Object.create(null), lines = [JSON.stringify({ model: model, dim: dim, n: ids.length, pack: pack })];
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i] || ""), sc = Number(scale[i]);
      if (!id || seen[id] || !Number.isFinite(sc) || sc <= 0) throw new Error("invalid vector row " + i);
      seen[id] = true;
      var bytes = new Uint8Array(dim), off = i * dim;
      for (var j = 0; j < dim; j++) bytes[j] = vec[off + j] & 255;
      var bin = "";
      for (var k = 0; k < bytes.length; k++) bin += String.fromCharCode(bytes[k]);
      lines.push(id + "\t" + sc + "\t" + btoa(bin));
    }
    return lines.join("\n") + "\n";
  }
  function decodeVectors(text) {
    var lines = String(text || "").replace(/\r/g, "").split("\n");
    if (lines[lines.length - 1] === "") lines.pop();
    var h = JSON.parse(lines.shift() || "{}");
    if (!h.model || !h.pack || !Number.isInteger(h.dim) || h.dim < 1 || h.dim > 4096 || !Number.isInteger(h.n) || h.n < 1 || h.n !== lines.length)
      throw new Error("vector store header mismatch");
    var ids = [], seen = Object.create(null), scales = new Float32Array(h.n), vec = new Int8Array(h.n * h.dim);
    lines.forEach(function (line, i) {
      var p = line.split("\t");
      if (p.length !== 3 || !p[0] || seen[p[0]] || !/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(p[1])) throw new Error("invalid vector row " + i);
      seen[p[0]] = true;
      var sc = Number(p[1]); if (!Number.isFinite(sc) || sc <= 0) throw new Error("invalid vector scale " + i);
      var b64 = p[2]; if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b64)) throw new Error("invalid base64 row " + i);
      var bin = atob(b64); if (bin.length !== h.dim) throw new Error("vector row dimension mismatch");
      ids.push(p[0]); scales[i] = sc;
      for (var j = 0; j < h.dim; j++) { var b = bin.charCodeAt(j); vec[i * h.dim + j] = b > 127 ? b - 256 : b; }
    });
    return { model: h.model, dim: h.dim, n: h.n, pack: h.pack, ids: ids, vec: vec, scale: scales };
  }
  function forModelAsync(query, modelB, opt) {
    opt = opt || {}; if (!VECTOR_INDEX && !VECTOR_REMOTE) return Promise.resolve(forModel(query, modelB, opt));
    var b = Number(modelB) || 0, planK = b && b < 4 ? 1 : b && b < 9 ? 2 : 3;
    if (opt.k) planK = Math.min(3, opt.k);
    var so = { kinds: ["fix"], k: 10, minScore: opt.minScore || 14, minCover: opt.minCover || 0.55, app: opt.app, helper: opt.helper };
    var kw = search(query, so), controller = typeof AbortController === "function" ? new AbortController() : null, timer;
    var timeout = new Promise(function (resolve) { timer = setTimeout(function () { if (controller) controller.abort(); resolve(null); }, 1500); });
    var vectorPromise = VECTOR_REMOTE ? Promise.resolve().then(function () { return VECTOR_REMOTE(String(query || ""), { signal: controller && controller.signal }); }).then(function (raw) {
      if (!Array.isArray(raw)) return [];
      return raw.map(function (h) { var c = card(h && h.id); var cos = Number(h && h.cosine); return c && c.kind === "fix" && Number.isFinite(cos) && cos >= 0.55 ? { card: c, cosine: Math.min(1, cos), score: Math.min(1, cos), cover: 1, rank: cos } : null; }).filter(Boolean).slice(0, 10);
    }).catch(function () { return []; }) : vectorSearch(query, 10, controller && controller.signal);
    return Promise.race([vectorPromise, timeout]).then(function (vv) {
      clearTimeout(timer);
      if (vv === null) return forModel(query, modelB, opt);
      var combined = {};
      kw.forEach(function (h, i) { combined[h.card.id] = { card: h.card, score: h.score, cover: h.cover, keyword: i + 1, vector: 0 }; });
      vv.forEach(function (h, i) { var x = combined[h.card.id] || (combined[h.card.id] = { card: h.card, score: h.cosine, cover: 1, keyword: 0, vector: 0, cosine: h.cosine }); x.vector = i + 1; x.cosine = h.cosine; });
      var list = Object.keys(combined).map(function (id) { var h = combined[id]; h.rrf = (h.keyword ? 1 / (60 + h.keyword) : 0) + (h.vector ? 1 / (60 + h.vector) : 0); return h; });
      list.sort(function (a, b) { return b.rrf - a.rrf; });
      /* family diversity: prefer different families when scores are close */
      var fused = [], seenFam = Object.create(null);
      for (var i = 0; i < list.length && fused.length < planK; i++) {
        var h = list[i], fam = (h.card && h.card.family) || "";
        if (fam && seenFam[fam] && fused.length + 1 < planK) continue;
        if (fam) seenFam[fam] = 1;
        h.rank = h.rrf; h.score = h.keyword ? h.score : h.cosine; fused.push(h);
      }
      return forModel(query, modelB, Object.assign({}, opt, { split: false, _hits: fused }));
    }).finally(function () { clearTimeout(timer); });
  }
  function forModel(query, modelB, opt) {
    opt = opt || {};
    var b = Number(modelB) || 0;
    /* every model gets whole cards: CARD_CHARS each (the largest card is well under it); bigger models get more of them */
    var plan = { k: b && b < 4 ? 1 : b && b < 9 ? 2 : 3, chars: CARD_CHARS };
    if (opt.k) plan.k = Math.min(3, opt.k);
    if (opt.chars) plan.chars = Math.min(plan.chars, opt.chars);
    var so = { kinds: ["fix"], k: plan.k, minScore: opt.minScore || 14, minCover: opt.minCover || 0.55, app: opt.app, helper: opt.helper };
    /* a wrong card misleads a small model more than no card: right matches cover most of the question */
    var hits = opt._hits || search(query, so);
    /* an APEX method card fills a free slot only when no fix card matched, or when it matches strongly itself */
    if (hits.length < plan.k && (!b || b >= 4) && opt.methods !== false) hits = hits.concat(search(query, { kinds: ["method"], k: 1, minScore: hits.length ? 22 : 12, minCover: hits.length ? 0.6 : 0.5, app: opt.app, ids: false }));
    /* 3.0.00 query decomposition (RAG technique 8): a question in two or three parts ("...? Also, how do I ...", numbered
       lines, "; ") searches each part, so a small model given one card no longer loses the second half. Each part's best card
       first, then the whole question's; the room is shared between the cards, never grown. */
    var parts = opt.split === false ? [] : splitQuery(query);
    if (parts.length > 1) {
      var seen = {}, merged = [];
      parts.forEach(function (pq) { var h = search(pq, { kinds: ["fix"], k: 1, minScore: so.minScore, minCover: so.minCover, app: opt.app, helper: opt.helper })[0]; if (h && !seen[h.card.id]) { seen[h.card.id] = 1; merged.push(h); } });
      hits.forEach(function (h) { if (!seen[h.card.id]) { seen[h.card.id] = 1; merged.push(h); } });
      if (merged.length > 1) { var n = Math.min(3, Math.max(plan.k, Math.min(parts.length, merged.length))); if (opt.chars) plan.chars = Math.floor(opt.chars / n); plan.k = n; }
      hits = merged;
    }
    hits = hits.slice(0, plan.k);
    var prefix = opt.brief === false ? "" : prefixFor(opt.app);
    var helper = hits.length && hits[0].card.kind === "fix" ? route(hits[0].card.title + " " + hits[0].card.problem, { app: opt.app }) : "";
    if (!hits.length) return { used: [], statuses: [], noCard: true, helper: "", text: (prefix ? prefix + "\n\n" : "") + "INDEX SEARCH: NO CARD in the library for this question. Answer from your own knowledge when it is code, maths, an explanation or a general fact. Only for a phone fix, command, flag or package you are not sure exists: say NO CARD and give the discovery step (command -v, --help, pkg search) instead of a guess." };
    var txt = prefix + "\n\nINDEX SEARCH found " + hits.length + " card" + (hits.length > 1 ? "s" : "") + ". Name the card id you use.\n";
    /* 3.0.00: the verified answer for this question goes with its card (it is not cut: it is short and it is the checked fact) */
    hits.forEach(function (h) {
      var why = "";
      if (h.keyword || h.vector) why = " via" + (h.keyword ? " keyword #" + h.keyword : "") + (h.vector ? " vector #" + h.vector : "");
      txt += "\n--- CARD " + h.card.id + " [" + label(h.card) + "]" + why + " ---\n" + compact(h.card, plan.chars) + qaFor(h.card, query, 1, 1000) + "\n";
    });
    return { used: hits.map(function (h) { return h.card.id; }), statuses: hits.map(function (h) { return h.card.status; }), noCard: false, helper: helper, text: txt.trim() };
  }
  /* is this a task the cards are for (a fix, a command, a build), or small talk / a word question? English and Croatian */
  function isTask(q) {
    var t = String(q || "").trim();
    if (/\b(card|kartic|recipe|recept)\w*/i.test(t) && idRef(t)) return true;
    if (t.length < 12) return false;
    if (/^(hi|hello|hey|thanks|thank you|bok|hvala|ok|okay|pozdrav|cao|zdravo)\b/i.test(t) && t.length < 40) return false;
    if (/\b(error|fail|failed|fails|not working|doesn'?t work|crash|broken|stuck|slow|fix|install|build|compile|termux|adb|llama|gguf|vulkan|opencl|gpu|root|magisk|twrp|rom|flash|bootloop|fastboot|windows|bsod|driver|ssh|server|ollama|webui|pkg|apt|pip|npm|git|python|kernel|battery|overheat|hot|wifi|dns|vpn|permission|denied|how (do|can|to)|why does|command|script|apk|signing|theme|benchmark)\b/i.test(t)) return true;
    /* 3.0.00: what the datagen trial showed never reached the cards: failures said another way, step-by-step asks, phones and firmware */
    if (/\b(stops?|stopped|missing|killed|kills|dies|died|lost|losing|drops?|dropped|vanish\w*|won'?t|can'?t|cannot|isn'?t|no result|not (receiving|attaching|loading|starting|booting|showing)|exact (command|sequence|steps)|sequence of|walk me through|verify|check whether|udp|broadcast|multicast|sideload|lineage|maskrom|loader|lsposed|hooks?|xposed|bootloader|xbl|firmware|recovery|upgrade)\b/i.test(t)) return true;
    var f = fold(t);
    return /\b(ne radi|ne pali|ne pokrece|ne ide|nije instaliran|kako (da|mogu|se|instal|pokren|popravi)|zasto (mi )?(ne|se|je)|popravi|instaliraj|pokreni)\b/.test(f)
      || /\b(gresk|greska|pogresk|srus|zapel|zaglav|instal|pregrij|grije|baterij|dozvol|upravljack|naredb|skript|paket|potpis|rutanj)\w*/.test(f);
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
          var lq = toks(st.q), ls = learned.filter(function (l) { var tt = toks(l.title + " " + l.problem); return lq.some(function (w) { return tt.indexOf(w) >= 0; }); });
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
  W.MeridianKnowledge = { reindex: reindex, pack: function () { look(true); return { version: D.version, cards: D.cards.length, fromCore: packV !== null }; }, search: search, forModel: forModel, forModelAsync: forModelAsync, setVectors: setVectors, setRemoteVectorSearch: setRemoteVectorSearch, vectorSearch: vectorSearch, encodeVectors: encodeVectors, decodeVectors: decodeVectors, agent: agent, turn: turn, prefixFor: prefixFor, sizeFor: sizeFor, family: FAMILY, familyOf: famOf, compact: compact, card: card, isTask: isTask, stats: stats, label: label, route: route,
    groups: groups, commands: commands, browse: browse, close: close, isOpen: function () { return !!UI; }, helpers: HELPERS, app: APP,
    setApp: function (a) { APP = a || ""; W.MeridianKnowledge.app = APP; W.MeridianKnowledge.prefixSmall = prefixFor(APP); }, version: D.version, prefixApex: D.prefixApex, prefixSmall: prefixFor(APP) };
})();
