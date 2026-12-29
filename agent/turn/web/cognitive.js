/* Meridian Chat · Cognitive Engine (3.0.00). Chat's own learner on the suite's Learning Kernel; no model needed.

   Intelligence Router: every message is classified (conversation, question, research, code, diagnosis, task, writing) by an
   online naive Bayes over words and the message's shape (a question mark, code, an error, a link, an order, its length).
   It starts from a small seed in English and Croatian and learns from you: tap the route chip under an answer to correct it.
   Each correction is also an outcome for Core (learner "chat"), so the suite's Mind knows how well Chat routes.

   The route decides a plan: how much of Core's knowledge to bring, whether to search the web, which model slots fit
   (1, 1+2, 1+2+3). The slots are only a suggestion: you choose models.

   Context Engine: brings Core's knowledge into the prompt inside a budget. Cards come from the mirror (in-process, no wait);
   documents and passages come from Core's full-text search when the route needs them. Each line carries its trust label, so
   the model weighs a tested fix above a guess. Duplicates of what the prompt already holds are left out.

   window.ChatMind: route(text), context(text, route, budgetChars, already), chips(message, index), ask(message, index), correct(index, intent),
   INTENTS, LABEL. */
(function () {
  "use strict";
  if (window.ChatMind) return;
  var W = window, KEY = "chatMind.nb.v1";
  var INTENTS = ["chat", "question", "research", "code", "diagnose", "task", "write"];
  var LABEL = { chat: "Conversation", question: "Question", research: "Research", code: "Code", diagnose: "Diagnosis", task: "Task", write: "Writing" };
  var PLAN = {
    chat:     { slots: "1",     mind: 0, docs: false, web: false },
    question: { slots: "1",     mind: 4, docs: false, web: null },
    research: { slots: "1+2",   mind: 5, docs: true,  web: true },
    code:     { slots: "1+2",   mind: 4, docs: false, web: null },
    diagnose: { slots: "1+2+3", mind: 6, docs: true,  web: null },
    task:     { slots: "1+2",   mind: 4, docs: false, web: null },
    write:    { slots: "1+3",   mind: 3, docs: true,  web: null }
  };
  var SEED = {
    chat: ["hi how are you", "thanks that was great", "good morning", "bok kako si", "hvala puno", "lol nice", "what's up", "laku noć"],
    question: ["what is a gguf file?", "how does thermal throttling work?", "why is my battery draining?", "što je kontekst modela?", "koliko ram treba za 7b model?", "explain kv cache", "is snapdragon faster than exynos?"],
    research: ["research the best llama.cpp settings for android", "compare local llm architectures with sources", "find the latest news about android 17", "istraži najbolje postavke za lokalne modele", "look up benchmarks for exynos gpu", "what are the newest papers on speculative decoding"],
    code: ["write a python function that parses json", "```js\nconst x = 1;\n``` why does this fail", "refactor this kotlin class", "napiši bash skriptu za backup", "fix this code: def f(x) return x", "add a unit test for this function"],
    diagnose: ["termux says permission denied when i run pkg install", "parallel ne sprema python datoteke", "my game stutters after 10 minutes", "error: cannot find module express", "app crashes on start traceback", "zašto mi se mobitel grije", "build failed with exit code 1"],
    task: ["install python in termux", "set up a cron job for backups", "napravi novi projekt u parallelu", "run the benchmark on my phone", "clean the cache", "pokreni server na portu 8083"],
    write: ["write a blog post about local ai on phones", "draft an email to my team", "napiši članak o meridianu", "make a readme for this repo", "write a short story", "summarise this into a report"]
  };
  var GREET = /^(hi|hello|hey|yo|bok|hej|ej|hvala|thanks|thank you|ok|okay|lol|good (morning|night|evening))\b[\s!.,]*$/i;
  var IMPER = /^(make|build|create|install|set ?up|run|start|stop|clean|delete|add|configure|napravi|instaliraj|pokreni|zaustavi|očisti|obriši|dodaj|postavi)\b/i;
  var ERR = /(error|exception|traceback|failed|failure|exit code|segfault|crash|denied|not found|cannot|can't|ne radi|ne štima|greška|pada|ruši|grije|stutter|lag)/i;
  var CODE = /```|\b(def|function|class|import|const|let|var|return|#include|public static)\b|[{};]\s*$/m;
  var WRITE = /\b(write|draft|compose|blog|article|essay|story|email|report|readme|napiši|članak|blog|esej|priču|izvještaj)\b/i;
  var RESEARCH = /\b(research|compare|sources|papers|latest|newest|benchmark|istraži|usporedi|izvori|najnovij)/i;

  function toks(s) { return W.MeridianMind ? MeridianMind.tokens(s) : (String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []); }
  function features(text) {
    var t = String(text || ""), w = toks(t), f = [];
    var seen = {};
    w.slice(0, 60).forEach(function (x) { if (x.length > 1 && !seen[x]) { seen[x] = 1; f.push("w:" + x); } });
    var n = w.length;
    f.push(n < 6 ? "s:short" : n < 25 ? "s:mid" : "s:long");
    if (/\?\s*$|\?\s/.test(t)) f.push("s:q");
    if (CODE.test(t)) f.push("s:code");
    if (ERR.test(t)) f.push("s:err");
    if (/https?:\/\//.test(t)) f.push("s:url");
    if (IMPER.test(t.trim())) f.push("s:imp");
    if (GREET.test(t.trim())) f.push("s:greet");
    if (WRITE.test(t)) f.push("s:write");
    if (RESEARCH.test(t)) f.push("s:research");
    return f;
  }

  /* the model: per intent, a document count and a count per feature (multinomial naive Bayes, Laplace smoothing) */
  var M = null;
  function fresh() {
    var m = { v: 1, docs: {}, feat: {}, total: {}, vocab: {} };
    INTENTS.forEach(function (k) { m.docs[k] = 0; m.feat[k] = {}; m.total[k] = 0; });
    Object.keys(SEED).forEach(function (k) { SEED[k].forEach(function (s) { learn(m, s, k, 1); }); });
    return m;
  }
  function learn(m, text, intent, weight) {
    if (INTENTS.indexOf(intent) < 0) return;
    m.docs[intent] += weight;
    features(text).forEach(function (x) { m.feat[intent][x] = (m.feat[intent][x] || 0) + weight; m.total[intent] += weight; m.vocab[x] = 1; });
  }
  function model() {
    if (M) return M;
    try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.v === 1 && s.docs) M = s; } catch (e) { /* stored notes may be unreadable: start empty */ }
    if (!M) { M = fresh(); save(); }
    return M;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) { /* no storage: the lesson stays for this page only */ } }

  /** {intent, conf, plan, alt}: the most likely intent, its posterior, the plan, and the runner-up. */
  function route(text) {
    var m = model(), f = features(text), V = Object.keys(m.vocab).length + 1, all = 0, lp = {};
    INTENTS.forEach(function (k) { all += m.docs[k]; });
    INTENTS.forEach(function (k) {
      var s = Math.log((m.docs[k] + 1) / (all + INTENTS.length));
      f.forEach(function (x) { s += Math.log(((m.feat[k][x] || 0) + 1) / (m.total[k] + V)); });
      lp[k] = s;
    });
    var top = Math.max.apply(null, INTENTS.map(function (k) { return lp[k]; })), z = 0, p = {};
    INTENTS.forEach(function (k) { p[k] = Math.exp(lp[k] - top); z += p[k]; });
    var order = INTENTS.slice().sort(function (a, b) { return p[b] - p[a]; });
    var best = order[0];
    return { intent: best, conf: Math.round(p[best] / z * 100) / 100, alt: order[1], plan: PLAN[best], at: Date.now() };
  }

  /* 3.0.00 an exact calculator: arithmetic in the message is worked out here, not by the model (a 0.8B got 2+2+1-8x1x0+2
     wrong). Only digits, + - * / x × ÷ ^ % ( ) and spaces; no eval. Returns {expr, value} or null. */
  function calc(text) {
    var t = String(text || "").replace(/[×xX](?=\s*[\d(])/g, "*").replace(/÷/g, "/").replace(/,(?=\d{3}\b)/g, "").replace(/(\d),(\d)/g, "$1.$2");
    /* 3.0.00 "15% of 240", "15 % od 240", "15 posto od 240", "15 percent of 240": a share, not a remainder */
    t = t.replace(/(?<!\d)(\d+(?:\.\d+)?)\s*(?:%|posto|percent|per cent)\s*(?:od|of)\s*(\d+(?:\.\d+)?)/gi, "($1*$2/100)");
    var m = t.match(/(?<![\d-(])[-(]*\d(?:[\d.]| (?=\d))*(?:\s*[-+*\/^%]\s*[-(]*\d(?:[\d.]| (?=\d))*\)*)+/g); if (!m) return null;
    var e = m.sort(function (a, b) { return b.length - a.length; })[0].replace(/\s+/g, "");
    /* a date (2026-11-25), a range (1-2 days) or a lone dash is not a sum: two operators, or a * / ^ */
    var few = (t.replace(m.sort(function (a, b) { return b.length - a.length; })[0], " ").match(/\p{L}+/gu) || []).length <= 3;
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(e) || !(few || /[*\/^]/.test(e) || (e.replace(/^-/, "").match(/[-+%]/g) || []).length >= 2)) return null;
    var i = 0;
    function num() { var s = e.slice(i).match(/^\d+(\.\d+)?/); if (!s) throw 0; i += s[0].length; return Number(s[0]); }
    function atom() { if (e[i] === "-") { i++; return -atom(); } if (e[i] === "(") { i++; var v = add(); if (e[i] !== ")") throw 0; i++; return v; } return num(); }
    function pow() { var v = atom(); if (e[i] === "^") { i++; return Math.pow(v, pow()); } return v; }
    function mul() { var v = pow(); while (e[i] === "*" || e[i] === "/" || e[i] === "%") { var o = e[i++], r = pow(); v = o === "*" ? v * r : o === "/" ? v / r : v % r; } return v; }
    function add() { var v = mul(); while (e[i] === "+" || e[i] === "-") { var o = e[i++], r = mul(); v = o === "+" ? v + r : v - r; } return v; }
    try { var v = add(); if (i !== e.length || !isFinite(v)) return null; return { expr: e, value: Math.round(v * 1e10) / 1e10 }; } catch (x) { return null; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /** The chips under an answer: the route (tap to correct) and the Core knowledge that went into it. */
  function chips(m, i) {
    if (!m || !m.route) return "";
    var r = m.route;
    var h = '<button type="button" class="x-chip p" data-xroute="' + i + '" title="Tap if Chat understood this message wrong"><i></i>' + esc(LABEL[r.intent] || r.intent) + (r.corrected ? " ✓" : " · " + Math.round((r.conf || 0) * 100) + "%") + (r.plan && r.plan.slots ? " · suggested models " + esc(r.plan.slots) : "") + '</button>';
    (m.mind || []).slice(0, 6).forEach(function (u) { h += '<span class="x-chip s"><i></i>' + esc(String(u.title).slice(0, 60) + trust(u.trust)) + '</span>'; });
    return h;
  }
  /* how sure the library is of a card, in words (the card's own: VERIFIED, SOURCED, UNVERIFIED) */
  function trust(t) { t = String(t || ""); return /^VERIF/.test(t) ? " · checked" : /^SOURC/.test(t) ? " · from a source" : t ? " · not checked" : ""; }
  /** The library answered by itself: a model can be asked too. An action, so it stands in the open. */
  function ask(m, i) { return m && m.kanswer && !m.kanswerDone ? '<button type="button" class="x-chip p" data-xkmodel="' + i + '"><i></i>Ask a model</button>' : ""; }

  /**
   * You said the route was wrong: learn it (three times the weight of a seed example) and tell Core, so the suite knows how
   * well Chat routes. text: the user message the route was for.
   */
  function outcome(o) { MeridianEngines.ask("knowledge", "outcome", o, { from: "chat" }); }
  function correct(text, from, to) {
    if (INTENTS.indexOf(to) < 0 || from === to) return;
    var m = model();
    learn(m, text, to, 3);
    save();
    try {
      outcome({ action: "route:" + from, ctx: "router", reward: 0, evidence: "user correction" });
      outcome({ action: "route:" + to, ctx: "router", reward: 1, evidence: "user correction" });
    } catch (e) { /* Core may not record it: the route is still learned */ }
  }

  /** A route nobody corrected by the next message counts as half a confirmation (no evidence: it never raises trust). */
  function settled(r) {
    try { if (r && r.intent && !r.corrected) outcome({ action: "route:" + r.intent, ctx: "router", reward: 0.75 }); } catch (e) { /* Core may not record a quiet confirmation */ }
  }

  /* ---------- 3.0.00 the Concierge: when no model is needed ----------
     A question or a diagnosis this phone already has a tested answer for (a VERIFIED or OBSERVED record that covers the
     question's words) is answered from Core's knowledge, and no model loads. Whether that was right is learned, per kind of
     message, how well the record covers it and its trust: one Beta arm each in Core, Core's Thompson sampling decides, the prior is
     sceptical (Beta(1,2)), so it starts by trying rarely. Reward 1: the owner moved on. Reward 0: the owner tapped
     "Ask a model" or asked the same thing again. The answer always offers "Ask a model". Switched off in Core's Helpers:
     every message goes to a model, as before. */
  var KA_INTENTS = { question: 1, diagnose: 1 };
  function coverage(q, card) {
    var want = toks(q).filter(function (w) { return w.length > 2; }), have = {};
    toks(String(card.title || "") + " " + String(card.body || "")).forEach(function (w) { have[w] = 1; });
    if (!want.length) return 0;
    return want.filter(function (w) { return have[w]; }).length / want.length;
  }
  function answerFromKnowledge(text) {
    var Mm = W.MeridianMind;
    if (!Mm || (Mm.helperOn && !Mm.helperOn("chat"))) return null;
    var r = route(text);
    if (!KA_INTENTS[r.intent] || r.conf < 0.5) return null;
    var hits = []; try { hits = Mm.search(text, 3); } catch (e) { hits = []; }
    var top = hits[0] && hits[0].card;
    if (!top || (top.trust !== "VERIFIED" && top.trust !== "OBSERVED")) return null;
    var cov = coverage(text, top);
    if (cov < 0.6) return null;
    /* Core samples the arm (mind.rank, kernel/bandit); the outcomes below teach it (mind.outcome chat:kanswer|key) */
    var key = r.intent + "|" + (cov >= 0.8 ? "hi" : "mid") + "|" + top.trust, rk = null;
    try { rk = Mm.rank ? Mm.rank(["kanswer"], key, [1, 2]) : null; } catch (e) { rk = null; }
    if (!rk || !rk[0] || !(rk[0].p > 0.5)) return null;
    var body = String(top.body || "").trim();
    return {
      key: key, route: r, used: [{ id: top.id, title: top.title || top.id, trust: top.trust }],
      text: "From Meridian's knowledge [" + top.trust + "] " + (top.title || top.id) + ":\n\n" + (body.length > 1500 ? body.slice(0, 1500) + "…" : body)
        + "\n\nNo model was needed for this. If it does not answer your question, tap Ask a model."
    };
  }
  /** what the owner did after a knowledge answer: 1 moved on, 0 asked a model or asked again */
  function knowledgeResult(key, reward) {
    if (!key) return;
    try { outcome({ action: "kanswer", ctx: key, reward: reward }); } catch (e) { /* Core may not record the answer: the card stays */ }
  }
  /** the same question again (most of its words): the knowledge answer did not answer it */
  function sameQuestion(a, b) {
    var x = toks(a).filter(function (w) { return w.length > 2; }), y = {}, n = 0;
    toks(b).forEach(function (w) { y[w] = 1; });
    x.forEach(function (w) { if (y[w]) n++; });
    return x.length > 0 && n / x.length >= 0.6;
  }

  W.ChatMind = { calc: calc, route: route, chips: chips, ask: ask, correct: correct, settled: settled, features: features, INTENTS: INTENTS, LABEL: LABEL, PLAN: PLAN, reset: function () { M = fresh(); save(); },
    answerFromKnowledge: answerFromKnowledge, knowledgeResult: knowledgeResult, sameQuestion: sameQuestion };
})();
