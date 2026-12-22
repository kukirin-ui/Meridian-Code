/* NULLCLOUD_STUDIO  nullcloud-studio.js: "What should we write, learn or scrape today?" (3.0.00, NullCloud's own file).

   Learn   model-free. A topic goes through the search chain; every result is fetched, its text extracted with the rule this
           phone learned for that site, and stored in Core's Mind as a SOURCE document. The sentences that carry the topic
           become fact cards with their source and how many independent sites said the same thing.
   Scrape  model-free. One page, or a site followed link by link to the depth you choose (robots.txt respected); each page
           goes to the Mind the same way. Extraction rules are learned: per site, each candidate rule is an arm (Beta-
           Bernoulli in Core), rewarded by how clean the text it gave was. The best rule wins next time; a weak result explores.
   Write   needs a model. Sources from the Mind and your research list are numbered; the model proposes a plan, you approve
           or edit it, then every section is written from the sources only, with [n] after each claim. A model-free check
           lists every sentence with no source and every [n] that points nowhere.

   Search  a chain of providers ranked by what they measurably delivered on this phone (Thompson sampling over Core's arms,
           kept locally too when Core is absent): DuckDuckGo Lite, Brave Search (with your key), SearXNG (your instance).
   Modes   ACTIVE: unfinished Learn and Scrape work resumes by itself while NullCloud is open. IDLE (the default): only what
           you start. OFF: the Studio makes no network request. No mode touches Chat's model servers.
   Limits  none of its own (Constitution C7): no cap on results, pages, depth or size. You can stop any run; the fetcher
           stops only when storage reaches the floor Android needs. */
(function () {
  "use strict";
  if (window.NcStudio) return;
  var W = window, KEY = "nc-studio", seq = 0, waiting = {}, inflight = {};
  /* Studio Stop/OFF cancel Studio work only; Read has a separate fetch and a separate Stop path. */
  function cancelAll(reason, readerOnly) {
    Object.keys(inflight).forEach(function (id) {
      if (readerOnly !== undefined && !!(inflight[id] && inflight[id].reader) !== readerOnly) return;
      delete inflight[id];
      var settle = waiting[id]; delete waiting[id];
      try { if (W.MeridianStudio && MeridianStudio.cancel) MeridianStudio.cancel(id); } catch (e) { }
      try { if (W.MeridianStudio && MeridianStudio.drop) MeridianStudio.drop(id); } catch (e) { }
      if (settle) settle({ status: 0, error: reason || "Stopped.", cancelled: true, parts: 0 });
    });
  }
  function stopCurrent(reason) {
    if (run.on) run.stop = true;
    cancelAll(reason || "Stopped.", false);
    try { if (typeof W.stopRun === "function" && typeof state !== "undefined" && state.liveId) W.stopRun(); } catch (e) { }
  }

  /* ---------------------------------------------------------------- settings and records */
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; } }
  var S = load();
  S.mode = S.mode || "IDLE";
  S.brave = S.brave || ""; S.searx = S.searx || "";
  S.topics = S.topics || []; S.research = S.research || []; delete S.arms;   /* the arms live in Core (2026-12-13) */
  /* a run that was still going when NullCloud closed was interrupted, not stopped by you: ACTIVE may continue it */
  S.topics.forEach(function (t) { if (t.status === "running") t.status = "interrupted"; });
  var texts = {};   /* this session's extracted text by URL, for Write when Core is absent (the list itself keeps no text) */
  /* the real capacity of localStorage decides: when a save no longer fits, the oldest finished topic goes, never a running one */
  function save() {
    for (;;) {
      try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
      catch (e) {
        if (!full(e)) return false;   /* only a full storage drops anything */
        var i = -1; for (var k = S.topics.length - 1; k >= 0; k--) if (S.topics[k].status !== "running") { i = k; break; }
        if (i < 0) return false;
        S.topics.splice(i, 1);
      }
    }
  }
  function full(e) { return e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22); }
  var run = { on: false, id: 0, what: "", log: [], stop: false };

  function Mind() { try { return W.MeridianMind && MeridianMind.available() ? MeridianMind : null; } catch (e) { return null; } }
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /* every line of the Studio's work is also a step on the work steps (front/steps), so its diagram shows what was read,
     what was left out and why */
  function note(s) {
    run.log.push(s); paint();
    if (!run.steps) return;
    var bad = /^(Skipped|Incomplete|Thin page|The model did not answer)/.test(s), kind = /^(Kept|Already stored|Skipped|Incomplete|Thin page|Scraping)/.test(s) ? "file" : /^Learning|^Search/.test(s) ? "search" : /model|Planning|Writ/.test(s) ? "model" : "note", at = s.indexOf(" · ");
    try { run.steps.note(at > 0 ? s.slice(0, at) : s.slice(0, 160), at > 0 ? s.slice(at + 3) : s, !bad, kind); } catch (e) { }
  }
  function paint() { var el = document.getElementById("studiolog"); if (el) el.innerHTML = logHtml(); }
  function logHtml() { return run.log.slice(-400).map(function (l) { return "<div>" + E(l) + "</div>"; }).join(""); }

  /* ---------------------------------------------------------------- fetch: any size, in parts */
  W.ncStudioGot = function (id, o) {
    var p = waiting[id]; delete inflight[id];
    if (!p) { try { if (W.MeridianStudio && MeridianStudio.drop) MeridianStudio.drop(id); } catch (e) { } return; }
    delete waiting[id];
    var text = "";
    try { for (var k = 0; k < (o.parts || 0); k++) text += MeridianStudio.part(id, k); MeridianStudio.drop(id); } catch (e) { }
    o.text = text; p(o);
  };
  function get(url, headers, reader) {
    if (run.stop && !reader) return Promise.resolve({ status: 0, error: "Stopped.", cancelled: true });
    if (S.mode === "OFF" && !reader) return Promise.resolve({ status: 0, error: "The Studio is OFF: no network requests." });
    if (W.MeridianStudio && MeridianStudio.get) return new Promise(function (resolve) {
      var id = "s" + (++seq) + "_" + Date.now(); waiting[id] = resolve; inflight[id] = { reader: !!reader };
      try { MeridianStudio.get(id, url, JSON.stringify(headers || {})); }
      catch (e) { delete waiting[id]; delete inflight[id]; resolve({ status: 0, error: String(e && e.message || e) }); }
    });
    /* an older NullCloud build: the reader's fetcher (HTML only, no headers) */
    if (typeof W.fetchPage === "function" && !headers) return W.fetchPage(url).then(function (r) { return { status: r.status, url: r.url, type: r.kind === "pdf" ? "application/pdf" : "text/html", text: r.html || r.text || "", error: r.error, truncated: !!r.truncated }; });
    return Promise.resolve({ status: 0, error: "This NullCloud build cannot fetch for the Studio." });
  }

  /* ---------------------------------------------------------------- learners: Core's arms (2026-12-13)
     Core keeps every arm and samples them (mind.rank, kernel/bandit); mind.outcome teaches them. The page keeps no arm
     and draws nothing itself: it reads the arms from the mirror to show them, and asks Core to order a choice. */
  /* 3.0.00: the Librarian's switch (Core > Helpers): off, it neither learns nor advises; Learn and Scrape still run, with every
     rule and provider in its plain order, and every source counts the same */
  function libOn() { try { return !W.MeridianMind || !MeridianMind.helperOn || MeridianMind.helperOn("nullcloud"); } catch (e) { return true; } }
  function coreArms() { try { var m = W.MeridianMind && MeridianMind.mirror(); return m && m.arms || []; } catch (e) { return []; } }
  function armOf(key) {
    var best = { mean: 0.5, n: 0 };
    coreArms().forEach(function (x) { if (x.key === "nullcloud:" + key + "|") best = { mean: +x.mean || 0.5, n: +x.n || 0 }; });
    return best;
  }
  /* the keys in Core's draw order, best first; without Core or with the Librarian off, in the order given */
  function order(keys) {
    if (!keys.length || !libOn() || !W.MeridianMind || !MeridianMind.rank) return keys.slice();
    var r = null; try { r = MeridianMind.rank(keys); } catch (e) { r = null; }
    if (!r) return keys.slice();
    var out = r.map(function (x) { return x.action; }).filter(function (k) { return keys.indexOf(k) >= 0; });
    keys.forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    return out;
  }
  function reward(key, r, evidence) {
    if (!libOn()) return;
    var M = Mind(); if (M) try { M.outcome({ learner: "nullcloud", action: key, reward: r, evidence: String(evidence || "").slice(0, 200) }); } catch (e) { }
  }
  function mean(key) { return armOf(key).mean; }

  /* ---------------------------------------------------------------- search providers */
  var PROVIDERS = {
    ddg: { name: "DuckDuckGo Lite", ready: function () { return true; },
      url: function (q) { return "https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(q); },
      parse: function (r) {
        var doc = new DOMParser().parseFromString(r.text || "", "text/html"), out = [];
        doc.querySelectorAll("a.result-link, a[rel=nofollow]").forEach(function (a) {
          var href = a.getAttribute("href") || "", m = href.match(/[?&]uddg=([^&]+)/);
          if (m) href = decodeURIComponent(m[1]);
          if (href.indexOf("//") === 0) href = "https:" + href;
          if (!/^https?:\/\//.test(href) || /duckduckgo\.com/.test(href)) return;
          var row = a.closest("tr"), snip = "";
          for (var n = row && row.nextElementSibling, i = 0; n && i < 2; n = n.nextElementSibling, i++) { var s = n.querySelector(".result-snippet"); if (s) { snip = s.textContent.trim(); break; } }
          out.push({ url: href, title: a.textContent.trim(), snippet: snip });
        });
        return out;
      } },
    brave: { name: "Brave Search", ready: function () { return !!S.brave; },
      url: function (q) { return "https://api.search.brave.com/res/v1/web/search?q=" + encodeURIComponent(q); },
      headers: function () { return { "Accept": "application/json", "X-Subscription-Token": S.brave }; },
      parse: function (r) { var j = JSON.parse(r.text || "{}"); return ((j.web && j.web.results) || []).map(function (x) { return { url: x.url, title: x.title, snippet: String(x.description || "").replace(/<[^<>]+>/g, "") }; }); } },
    searx: { name: "SearXNG", ready: function () { return /^https?:\/\//.test(S.searx); },
      url: function (q) { return S.searx.replace(/\/+$/, "") + "/search?format=json&q=" + encodeURIComponent(q); },
      parse: function (r) { var j = JSON.parse(r.text || "{}"); return (j.results || []).map(function (x) { return { url: x.url, title: x.title, snippet: x.content || "" }; }); } }
  };
  /* the chain, best first: Core draws from each ready provider's arm; the draw orders them */
  function chain() {
    return order(Object.keys(PROVIDERS).filter(function (k) { return PROVIDERS[k].ready(); }).map(function (k) { return "search:" + k; }))
      .map(function (a) { return a.slice(7); });
  }
  function search(q) {
    var order = chain(), i = 0;
    function next() {
      if (run.stop) return Promise.resolve({ ok: false, results: [], why: "Stopped." });
      if (S.mode === "OFF") return Promise.resolve({ ok: false, results: [], why: "The Studio is OFF." });
      if (i >= order.length) return Promise.resolve({ ok: false, results: [], why: "No provider answered." });
      var k = order[i++], P = PROVIDERS[k];
      note("Searching with " + P.name + "…");
      return get(P.url(q), P.headers ? P.headers() : null).then(function (r) {
        var list = [];
        if (r.status >= 200 && r.status < 300) try { list = P.parse(r); } catch (e) { list = []; }
        var seen = {}; list = list.filter(function (x) { var u = canon(x.url); if (!u || seen[u]) return false; x.url = u; seen[u] = 1; return true; });
        reward("search:" + k, list.length ? 1 : 0, list.length + " results, HTTP " + r.status);
        if (!list.length) { note(P.name + ": nothing (" + (r.error || "HTTP " + r.status) + ")."); return next(); }
        note(P.name + ": " + list.length + " results.");
        return { ok: true, provider: k, results: list };
      });
    }
    return next();
  }

  /* ---------------------------------------------------------------- extraction rules, learned per site */
  var RULES = ["article", "main", "[itemprop=articleBody]", "[role=main]", ".post-content", ".entry-content", ".article-body", "#content", "#mw-content-text", "densest"];
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } }
  /* RFC 3986 does not define one equality. Syntax-based steps that do not merge different resources: the fragment is
     not part of the request, the scheme and host are case-insensitive, and the default port is optional. The query and
     a trailing slash stay. www is not removed: it can be a different host until a redirect says otherwise. */
  function canon(u) {
    try {
      var x = new URL(u);
      if (x.protocol !== "http:" && x.protocol !== "https:") return "";
      x.hash = "";
      if ((x.protocol === "http:" && x.port === "80") || (x.protocol === "https:" && x.port === "443")) x.port = "";
      return x.toString();
    } catch (e) { return ""; }
  }
  function densest(doc) {   /* the block with the most paragraph text: the rule that needs no knowledge of the site */
    var best = null, bs = 0;
    doc.querySelectorAll("div,section,td").forEach(function (d) {
      var s = 0; d.querySelectorAll(":scope > p").forEach(function (p) { s += p.textContent.trim().length; });
      if (s > bs) { bs = s; best = d; }
    });
    return best;
  }
  function textOf(node) {
    var out = [];
    node.querySelectorAll("h1,h2,h3,h4,p,li,pre,blockquote,td,th,dt,dd,figcaption").forEach(function (n) {
      if (n.closest("li") !== n && n.closest("li") && n.tagName !== "LI") return;
      var s = n.textContent.replace(/\s+/g, " ").trim(); if (s.length > 1) out.push(/^H\d/.test(n.tagName) ? "## " + s : s);
    });
    return out.join("\n");
  }
  /* how clean a result is, 0..1, measured: enough words, prose in paragraphs, little of it link text */
  function quality(node, text) {
    var words = (text.match(/\S+/g) || []).length; if (!words) return 0;
    var linkWords = 0; node.querySelectorAll("a").forEach(function (a) { linkWords += (a.textContent.match(/\S+/g) || []).length; });
    var paras = text.split("\n").filter(function (l) { return l.length > 80; }).length;
    return Math.min(1, words / 350) * Math.max(0, 1 - linkWords / words) * (paras >= 3 ? 1 : paras ? 0.7 : 0.4);
  }
  function extract(html, url) {
    var doc = new DOMParser().parseFromString(html || "", "text/html"), h = host(url);
    doc.querySelectorAll("script,style,noscript,svg,iframe,form,nav,footer,aside,header,button,template,[aria-hidden=true]").forEach(function (n) { n.remove(); });
    var title = (doc.querySelector("meta[property='og:title']") || {}).content || (doc.title || "").trim() || url;
    /* rules that match this page, ordered by a draw from this site's arms; try until one is clean, report every try */
    var found = RULES.map(function (r) { return { r: r, node: r === "densest" ? densest(doc) : doc.querySelector(r) }; })
      .filter(function (x) { return x.node; });
    var tries = order(found.map(function (x) { return "extract:" + x.r + "@" + h; })).map(function (k) { return found.filter(function (x) { return "extract:" + x.r + "@" + h === k; })[0]; });
    var best = { text: "", q: 0, rule: "" };
    for (var i = 0; i < tries.length; i++) {
      var t = textOf(tries[i].node), q = quality(tries[i].node, t);
      reward("extract:" + tries[i].r + "@" + h, q, (t.match(/\S+/g) || []).length + " words");
      if (q > best.q) best = { text: t, q: q, rule: tries[i].r };
      if (q >= 0.6) break;
    }
    if (!best.text && doc.body) best = { text: textOf(doc.body), q: 0.2, rule: "body" };
    return { title: String(title).trim(), text: best.text, quality: best.q, rule: best.rule, links: links(doc, url) };
  }
  function links(doc, base) {
    var out = [], seen = {};
    doc.querySelectorAll("a[href]").forEach(function (a) {
      try { var u = new URL(a.getAttribute("href"), base); var s = canon(u.toString()); if (s && !seen[s]) { seen[s] = 1; out.push(s); } } catch (e) { }
    });
    return out;
  }
  function rules() {   /* what this phone learned: per site, the rule with the best mean */
    var by = {};
    coreArms().forEach(function (x) {
      var k = String(x.key || "").replace(/^nullcloud:/, "").replace(/\|$/, ""), m = k.match(/^extract:(.+)@(.+)$/); if (!m || k === x.key) return;
      var v = mean(k); if (!by[m[2]] || v > by[m[2]].mean) by[m[2]] = { site: m[2], rule: m[1], mean: v, n: armOf(k).n };
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n; });
  }

  /* ---------------------------------------------------------------- facts: the sentences that carry the topic */
  function toks(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[\p{L}\p{N}]+/gu) || []; }
  var STOP = /^(the|a|an|and|or|of|to|in|on|for|is|are|was|were|be|by|with|as|at|it|this|that|from|i|je|i|u|na|za|od|da|se|su|što|koji|kako)$/;
  function facts(text, topic) {
    var qt = toks(topic).filter(function (w) { return !STOP.test(w); }); if (!qt.length) return [];
    var sents = String(text).replace(/\n## [^\n]*/g, "\n").split(/(?<=[.!?])\s+|\n+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 40 && s.length <= 600; });
    var scored = sents.map(function (s) {
      var st = toks(s), hit = qt.filter(function (w) { return st.indexOf(w) >= 0; }).length;
      var specific = /\d/.test(s) ? 1.3 : 1;   /* a number makes a sentence a claim that can be checked */
      return { s: s, v: hit / qt.length * specific };
    }).filter(function (x) { return x.v >= 0.5; });
    var top = scored.reduce(function (m, x) { return Math.max(m, x.v); }, 0);
    return scored.filter(function (x) { return x.v >= top * 0.6; }).map(function (x) { return x.s; });
  }
  function sig(s) { return toks(s).filter(function (w) { return !STOP.test(w); }).sort().join(" "); }

  /* ---------------------------------------------------------------- what never leaves for Core: secrets and personal contacts
     Public pages still carry them by accident (a pasted key, a contact block). Replaced with a marker, never sent. */
  var SECRET = [
    [/\b(sk|pk|rk)[-_](live|test|proj)?[-_]?[A-Za-z0-9]{16,}\b/g, "[key removed]"],
    [/\bAKIA[0-9A-Z]{16}\b/g, "[key removed]"],
    [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, "[token removed]"],
    [/\bxox[abpr]-[A-Za-z0-9-]{10,}\b/g, "[token removed]"],
    [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[token removed]"],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[private key removed]"],
    [/(?<![A-Za-z0-9._%+-])\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[email removed]"],
    [/(?:\+|00)\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,4}/g, "[phone removed]"]
  ];
  function scrub(t) { var s = String(t || ""); SECRET.forEach(function (r) { s = s.replace(r[0], r[1]); }); return s; }

  /* ---------------------------------------------------------------- storing: Core's Mind, or the research list alone */
  function keep(page, url, topic, factSeen) {
    var M = Mind(), out = { doc: "", facts: 0 };
    if (!page || page.incomplete) { note("Incomplete download, not kept: " + url); return out; }
    page = { title: scrub(page.title), text: scrub(page.text), rule: page.rule, quality: page.quality };
    var id = canon(url) || url;
    var prev = null;
    S.research.forEach(function (r) { if (r && (canon(r.url) || r.url) === id && r.doc && !r.incomplete) prev = r; });
    if (prev) { out.doc = prev.doc; out.dup = true; return out; }
    if (M) {
      var r = M.putDoc({ title: page.title, url: url, text: page.text, trust: "SOURCE", tags: topic ? ["topic:" + topic] : [] });
      out.doc = r && r.ok ? r.id : "";
      if (r && r.ok === false) { note("Core's Mind did not keep " + url + (r.why ? ": " + r.why : "")); return out; }
    }
    facts(page.text, topic).forEach(function (f) {
      var k = sig(f), seen = factSeen[k] || (factSeen[k] = { text: f, hosts: {} });
      seen.hosts[host(url)] = url;
      out.facts++;
    });
    texts[url] = page.text;
    S.research = S.research.filter(function (r) { return (canon(r.url) || r.url) !== id; });
    S.research.unshift({ url: url, title: page.title, at: Date.now(), topic: topic || "", chars: page.text.length, doc: out.doc });
    save();
    return out;
  }
  /* ---------------------------------------------------------------- 3.0.00: how reliable each source is
     A site earns trust when an independent site states the same fact (reward 1 on "source:<site>"). Two sites that state the
     same fact with different numbers contradict each other: Core's Reasoner says which one is more likely wrong (from what
     this phone learned about both) and what would settle it; a third site that sides with one settles it, and both sites
     learn from that. More reliable sites are read first next time. */
  function numbersOf(t) { return String(t).match(/\d+(?:[.,]\d+)?/g) || []; }
  function frame(t) { return sig(String(t).replace(/\d+(?:[.,]\d+)?/g, " ")); }
  function contradictions(factSeen) {
    var byFrame = {};
    Object.keys(factSeen).forEach(function (k) {
      var f = factSeen[k], nums = numbersOf(f.text).join("|"), fr = frame(f.text); if (!nums || fr.split(" ").length < 4) return;
      (byFrame[fr] = byFrame[fr] || []).push({ nums: nums, hosts: Object.keys(f.hosts), text: f.text });
    });
    var out = [];
    Object.keys(byFrame).forEach(function (fr) {
      var v = byFrame[fr]; if (v.length < 2) return;
      for (var i = 0; i < v.length; i++) for (var j = i + 1; j < v.length; j++) if (v[i].nums !== v[j].nums) out.push({ a: v[i], b: v[j] });
    });
    return out;
  }
  function judgeSources(topic, factSeen) {
    if (!libOn()) return [];
    var notes = [];
    Object.keys(factSeen).forEach(function (k) {
      var hosts = Object.keys(factSeen[k].hosts);
      if (hosts.length >= 2) hosts.forEach(function (h) { reward("source:" + h, 1, "confirmed by " + (hosts.length - 1) + " other site(s)"); });
    });
    var MM = W.MeridianMind;
    contradictions(factSeen).forEach(function (c) {
      var A = c.a.hosts, B = c.b.hosts;
      /* a side two or more sites agree on outweighs a single site: that settles it now */
      if (A.length !== B.length && (A.length >= 2 || B.length >= 2)) {
        var right = A.length > B.length ? A : B, wrong = right === A ? B : A;
        wrong.forEach(function (h) { reward("source:" + h, 0, "contradicted by " + right.join(", ")); });
        if (MM && MM.reasonLearn) try { MM.reasonLearn({ family: "nullcloud:contradiction", strategy: "diagnose", ok: true, fault: wrong, normal: right, evidence: "settled by agreement" }); } catch (e) { }
        notes.push("Settled: " + right.join(", ") + " agree; " + wrong.join(", ") + " said otherwise.");
        return;
      }
      var r = null;
      if (MM && MM.reason) try { r = MM.reason({ family: "nullcloud:contradiction", conflicts: [A.concat(B)], checks: [{ id: "a third site on: " + c.a.text.slice(0, 80), component: A[0], cost: 1 }] }); } catch (e) { r = null; }
      var lead = r && r.ok && !r.off && r.top && r.top[0] ? " Likely wrong: " + r.top[0].what.join(", ") + " (" + Math.round(r.top[0].p * 100) + "%)." : "";
      notes.push("Contradiction on " + topic + ": " + A.join(", ") + " vs " + B.join(", ") + "." + lead + " A third source will settle it.");
    });
    return notes;
  }

  /* only independently corroborated facts can become cards (3.0.30: cards of 3 to 5 questions and answers). A fact one
     site states stays in Core as a SOURCE document. The corroborated facts of a topic go into cards of up to 5: each answer
     is a site's own sentence (MeridianLearn.qaCard), the card names every site behind it and how it was made, and Core's
     learn gate keeps it only with two independent domains and every answer in its excerpt. Never VERIFIED. */
  function keepFacts(topic, factSeen) {
    var M = Mind(), L = W.MeridianLearn, n = 0;
    judgeSources(topic, factSeen).forEach(function (t) { note(t); });
    var good = [], single = [];
    Object.keys(factSeen).forEach(function (k) {
      var f = factSeen[k], hosts = Object.keys(f.hosts).filter(function (h) { return !!h; }), urls = hosts.map(function (h) { return f.hosts[h]; });
      if (hosts.length < 2) { note("Held as SOURCE only: " + host(urls[0] || "") + " · needs 2 independent sites."); if (hosts.length === 1) single.push({ text: scrub(f.text), host: hosts[0] }); return; }
      good.push({ text: scrub(f.text), hosts: hosts, urls: urls });
    });
    if (!L || typeof L.save !== "function" || typeof L.personal !== "function" || typeof L.qaCard !== "function") { if (good.length) note("Cards withheld: the shared card saver is not in this build."); return 0; }
    var groups = [];
    for (var i = 0; i < good.length; i += 5) groups.push(good.slice(i, i + 5));
    if (groups.length > 1 && groups[groups.length - 1].length < 3) {   /* a short last group joins the one before when it fits, else waits */
      var last = groups.pop(), prev = groups[groups.length - 1];
      while (last.length && prev.length < 5) prev.push(last.shift());
      if (last.length) groups.push(last);
    }
    groups.forEach(function (g) {
      /* fewer than 3 corroborated facts: the card is still about them, and the rest of its 3 answers are sentences that one
         of the same corroborating sites states (each answer is in the card's excerpt; how it was made says which is which) */
      var gh = {}; g.forEach(function (x) { x.hosts.forEach(function (h) { gh[h] = 1; }); });
      var extra = 0;
      while (g.length < 3) {
        var j = -1; for (var q = 0; q < single.length; q++) if (gh[single[q].host]) { j = q; break; }
        if (j < 0) break;
        g = g.concat([{ text: single[j].text, hosts: [], urls: [], one: single[j].host }]); single.splice(j, 1); extra++;
      }
      if (g.length < 3) { note("Waiting for more: " + g.length + " corroborated fact" + (g.length === 1 ? "" : "s") + " on " + (topic || "this topic") + " (a card holds 3 to 5)."); return; }
      var hosts = {}, urls = [];
      g.forEach(function (x) { x.hosts.forEach(function (h, j) { if (!hosts[h]) { hosts[h] = 1; urls.push(x.urls[j]); } }); });
      var card = L.qaCard({ topic: topic || "Research", title: topic || "Research", sentences: g.map(function (x) { return x.text; }), sources: urls.slice(0, 12), from: "nullcloud:learn",
        how: "model-free (NullCloud Learn): " + (extra ? (g.length - extra) + " answer" + (g.length - extra === 1 ? " is a sentence" : "s are sentences") + " that at least two independent sites state, " + extra + " stated by one of those same sites" : "each answer is a sentence that at least two independent sites state") + " (" + Object.keys(hosts).slice(0, 12).join(", ") + ")" });
      if (!card) { note("Card withheld: fewer than 3 usable answers."); return; }
      card.context += "\nCorroboration: " + Object.keys(hosts).length + " independent domains. This is source-supported, not independently verified.";
      card.grade = "E" + Math.min(3, Object.keys(hosts).length);
      var combined = [card.title, card.intent, card.context, card.method, card.sources.join("\n")].join("\n");
      if (L.personal(combined)) { note("Card withheld: the privacy check failed."); return; }
      var saved = null;
      try { saved = L.save(card); } catch (e) { saved = null; }
      if (!saved || !saved.card || !saved.card.id) { note("Card withheld: the shared card saver refused it."); return; }
      /* Trust Ledger evidence records the gate decision, not a claim that the facts are true. */
      if (M) try { M.outcome({ learner: "nullcloud", action: "corroborated-card:" + saved.card.id, reward: 1,
        evidence: Object.keys(hosts).length + " independent domains; " + card.qa.length + " questions and answers; privacy gate passed; not VERIFIED" }); } catch (e) {}
      note("Card of " + card.qa.length + " questions and answers sent to Core: " + saved.card.id + " · " + Object.keys(hosts).length + " independent domains.");
      n++;
    });
    return n;
  }

  /* ---------------------------------------------------------------- robots.txt (one read per site per run) */
  function robots(u, cache) {
    var h; try { h = new URL(u); } catch (e) { return Promise.resolve(false); }
    var key = h.origin; if (cache[key]) return cache[key].then(function (rs) { return allowed(rs, h.pathname); });
    cache[key] = get(key + "/robots.txt").then(function (r) { return r.status >= 200 && r.status < 300 ? parseRobots(r.text) : []; });
    return cache[key].then(function (rs) { return allowed(rs, h.pathname); });
  }
  function parseRobots(t) {
    var rs = [], mine = false;
    String(t || "").split(/\r?\n/).forEach(function (l) {
      var m = l.replace(/#.*/, "").trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) return;
      var k = m[1].toLowerCase(), v = m[2].trim();
      if (k === "user-agent") mine = v === "*";
      else if (mine && (k === "disallow" || k === "allow") && v) rs.push({ allow: k === "allow", path: v });
    });
    return rs;
  }
  function allowed(rs, path) {   /* the longest matching rule wins, as RFC 9309 says */
    var best = null;
    rs.forEach(function (r) {
      var re = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
      if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
    });
    return !best || best.allow;
  }

  /* ---------------------------------------------------------------- the three runs */
  function topicRec(kind, topic, extra) {
    var t = Object.assign({ id: "t" + Date.now().toString(36), kind: kind, topic: topic, status: "running", at: Date.now(), done: [], sources: 0, facts: 0 }, extra || {});
    S.topics.unshift(t); save(); return t;
  }
  function begin(what, about) {
    if (run.on) return false; run = { on: true, id: run.id + 1, what: what, log: [], stop: false };
    try { run.steps = W.MeridianSteps ? W.MeridianSteps.begin("Studio", ({ learn: "Learn: ", scrape: "Read a site: ", plan: "Plan: ", write: "Write: " }[what] || "") + String(about || "")) : null; if (run.steps) run.steps.onStop(function () { stopCurrent("Stopped."); }); } catch (e) { run.steps = null; }
    if (what === "plan") run.what = "write";
    rerender(); return true;
  }
  function end(t, status) {
    if (run.steps) { try { run.steps.end(status ? status === "done" : !run.failed && !run.stop, run.stop ? "Stopped" : run.failed || run.log[run.log.length - 1] || ""); } catch (e) { } run.steps = null; }
    run.on = false; if (t) { t.status = status; t.end = Date.now(); save(); } rerender(); }
  function rerender() { if (typeof state !== "undefined" && state.view === "studio" && typeof W.render === "function") W.render(); else paint(); }

  /* Learn: search, then every result, three at a time. A stop, a short download or nothing kept is not a finished topic. */
  function learn(topic, resume) {
    topic = String(topic || "").trim(); if (!topic) return Promise.resolve({ ok: false, why: "Write a topic first." });
    if (!begin("learn", topic)) return Promise.resolve({ ok: false, why: "Something is already running." });
    var t = resume || topicRec("learn", topic), seen = {}, kept = {}, factSeen = {};
    (t.done || []).forEach(function (u) { var c = canon(u); if (c) { seen[c] = 1; kept[c] = 1; } });
    (t.missed || []).forEach(function (u) { var c = canon(u); if (c) seen[c] = 1; });
    S.research.forEach(function (r) { if (r && !r.incomplete && r.url) { var c = canon(r.url); if (c) kept[c] = r.doc || 1; } });
    note("Learning: " + topic);
    return search(topic).then(function (s) {
      if (run.stop) { note("Stopped."); end(t, "stopped"); return { ok: false, why: "Stopped.", sources: 0, facts: t.facts || 0 }; }
      if (!s.ok) { note(s.why); end(t, "stopped"); return { ok: false, why: s.why }; }
      var queue = [];
      (t.retry || []).concat(s.results || []).forEach(function (r) {
        var u = canon(r.url || r); if (!u || seen[u]) return; seen[u] = 1; queue.push({ url: u, title: r.title || u });
      });
      var useful = 0, fetched = 0, retry = [];
      /* 3.0.00: the sites this phone found reliable first (a new site counts as even; with the Librarian off the order stays) */
      if (libOn()) queue = queue.map(function (r, i) { return { r: r, i: i, m: mean("source:" + host(r.url)) }; }).sort(function (a, b) { return b.m - a.m || a.i - b.i; }).map(function (x) { return x.r; });
      function miss(u) { var c = canon(u); if (!c) return; t.missed = t.missed || []; if (t.missed.every(function (d) { return canon(d) !== c; })) t.missed.push(c); seen[c] = 1; }
      function worker() {
        if (run.stop || !queue.length) return Promise.resolve();
        var r = queue.shift();
        if (kept[canon(r.url)]) { note("Already stored, not fetched again: " + r.url); t.done.push(r.url); return worker(); }
        return get(r.url).then(function (p) {
          fetched++;
          if (run.stop || (p && p.error === "Stopped.")) { retry.push(r); note("Stopped before keeping " + r.url); return; }
          var kind = !p ? "retry" : p.truncated ? "retry" : (p.status >= 400 ? "miss" : (!(p.status >= 200 && p.status < 300) ? "retry" : (p.error ? "retry" : "ok")));
          if (p && p.status === 0 && p.error && /not on the public web|Only http/.test(p.error)) kind = "miss";
          if (/pdf/.test((p && p.type) || "")) kind = "miss";
          if (kind === "retry") { retry.push(r); note("Incomplete download, not kept: " + r.url + (p && p.error ? " (" + p.error + ")" : "")); return; }
          if (kind === "miss") { miss(p && (p.url || r.url)); note("Skipped " + host(r.url) + " (" + (p && /pdf/.test(p.type || "") ? "PDF: use Read" : (p && (p.error || "HTTP " + p.status))) + ")."); return; }
          var finalUrl = canon(p.url || r.url) || r.url;
          seen[canon(r.url)] = 1; seen[finalUrl] = 1;
          if (kept[finalUrl]) { note("Already stored, not indexed again: " + finalUrl); t.done.push(finalUrl); return; }
          var page = extract(p.text, finalUrl);
          if (page.quality < 0.3) { miss(finalUrl); note("Thin page: " + host(finalUrl) + " (" + Math.round(page.quality * 100) + "%)."); return; }
          var k = keep(page, finalUrl, topic, factSeen);
          if (k.dup) { note("Already stored, not indexed again: " + finalUrl); t.done.push(finalUrl); return; }
          if (!k.doc && Mind()) { retry.push(r); return; }
          kept[finalUrl] = k.doc || 1; useful++; t.sources++; t.done.push(finalUrl); save();
          note("Kept " + page.title + " · " + page.text.length + " chars · rule " + page.rule + " · " + k.facts + " facts");
        }).then(worker);
      }
      return Promise.all([worker(), worker(), worker()]).then(function () {
        if (fetched) reward("yield:" + s.provider, useful / fetched, useful + "/" + fetched + " usable");
        t.facts += keepFacts(topic, factSeen);
        t.retry = retry.map(function (r) { return r.url; });
        var open = !!run.stop || retry.length > 0 || (useful === 0 && !(t.done && t.done.length));
        note((open ? "Stopped. " : "Done. ") + useful + " sources, " + t.facts + " facts" + (Mind() ? " in Core's Mind." : " (Core is not here: kept in the research list)."));
        end(t, open ? "stopped" : "done");
        return { ok: !open, sources: useful, facts: t.facts, why: open ? (run.stop ? "Stopped." : "Nothing usable was kept.") : "" };
      });
    });
  }

  /* Scrape: one page, or a site to the depth you choose (same site only). An unfinished crawl is not a finished topic. */
  function scrape(url, depth, resume) {
    url = canon(url) || String(url || "").trim(); depth = Math.max(0, Number(depth) || 0);
    if (!/^https?:\/\//.test(url)) return Promise.resolve({ ok: false, why: "Give a link that starts with http." });
    if (!begin("scrape", url)) return Promise.resolve({ ok: false, why: "Something is already running." });
    var t = resume || topicRec("scrape", url, { depth: depth }), site = host(url), seen = {}, kept = {}, rb = {}, pages = 0, factSeen = {}, retry = [];
    var queue = resume && resume.queue && resume.queue.length ? resume.queue.map(function (x) { return { u: canon(x.u || x) || (x.u || x), d: x.d || 0 }; }) : [{ u: url, d: 0 }];
    (t.done || []).forEach(function (u) { var c = canon(u); if (c) { seen[c] = 1; kept[c] = 1; } });
    (t.missed || []).forEach(function (u) { var c = canon(u); if (c) seen[c] = 1; });
    S.research.forEach(function (r) { if (r && !r.incomplete && r.url) { var c = canon(r.url); if (c) kept[c] = r.doc || 1; } });
    queue.forEach(function (x) { var c = canon(x.u); if (c) seen[c] = 1; });
    note("Scraping " + url + (depth ? " to depth " + depth : ""));
    function miss(u) { var c = canon(u); if (!c) return; t.missed = t.missed || []; if (t.missed.every(function (d) { return canon(d) !== c; })) t.missed.push(c); seen[c] = 1; }
    function step() {
      if (run.stop || !queue.length) {
        var left = [];
        retry.concat(queue).forEach(function (x) { var c = canon(x.u); if (!c || left.some(function (y) { return canon(y.u) === c; })) return; left.push(x); });
        t.queue = left; t.retry = retry.map(function (x) { return x.u; }); t.facts += keepFacts(site, factSeen);
        var open = !!run.stop || left.length > 0 || (pages === 0 && !(t.done && t.done.length));
        note((open ? "Stopped. " : "Done. ") + pages + " pages kept.");
        end(t, open ? "stopped" : "done");
        return Promise.resolve({ ok: !open, pages: pages, why: open ? (run.stop ? "Stopped." : "Nothing usable was kept.") : "" });
      }
      var x = queue.shift();
      if (kept[canon(x.u)]) { note("Already stored, not fetched again: " + x.u); t.done.push(x.u); return step(); }
      return robots(x.u, rb).then(function (ok) {
        if (!ok) { miss(x.u); note("robots.txt asks not to: " + x.u); return; }
        return get(x.u).then(function (p) {
          if (run.stop || (p && p.error === "Stopped.")) { retry.push(x); note("Stopped before keeping " + x.u); return; }
          var kind = !p ? "retry" : p.truncated ? "retry" : (p.status >= 400 ? "miss" : (!(p.status >= 200 && p.status < 300) ? "retry" : (p.error ? "retry" : "ok")));
          if (p && p.status === 0 && p.error && /not on the public web|Only http/.test(p.error)) kind = "miss";
          if (kind === "retry") { retry.push(x); note("Incomplete download, not kept: " + x.u); return; }
          if (kind === "miss") { miss(p && (p.url || x.u)); note("HTTP " + (p && p.status) + ": " + x.u); return; }
          var finalUrl = canon(p.url || x.u) || x.u;
          seen[canon(x.u)] = 1; seen[finalUrl] = 1;
          if (kept[finalUrl]) { note("Already stored, not indexed again: " + finalUrl); t.done.push(finalUrl); return; }
          var page = extract(p.text, finalUrl);
          if (!(page.text && page.text.length > 40)) { miss(finalUrl); note("No usable text: " + finalUrl); return; }
          var k = keep(page, finalUrl, site, factSeen);
          if (k.dup) { note("Already stored, not indexed again: " + finalUrl); t.done.push(finalUrl); return; }
          if (!k.doc && Mind()) { retry.push(x); return; }
          kept[finalUrl] = k.doc || 1; pages++; t.sources++; t.done.push(finalUrl);
          note("Kept " + page.title + " · rule " + page.rule + " · " + Math.round(page.quality * 100) + "%");
          if (x.d < depth) (page.links || []).forEach(function (l) { var c = canon(l); if (c && !seen[c] && host(c) === site) { seen[c] = 1; queue.push({ u: c, d: x.d + 1 }); } });
          t.queue = queue; save();
        });
      }).then(step);
    }
    return step();
  }

  /* Write: sources numbered, a plan you approve, sections written from the sources only, then the check */
  function sourcesFor(topic) {
    var out = [], seen = {}, M = Mind();
    if (M) try {
      var q = M.query(topic, { limit: 50, kinds: ["doc", "card"] });
      ((q && q.hits) || []).forEach(function (h) { var u = h.url || h.id; if (!seen[u]) { seen[u] = 1; out.push({ title: h.title || u, url: h.url || "", text: String(h.text || h.body || h.snippet || "") }); } });
    } catch (e) { }
    S.research.filter(function (r) { return (!r.topic || r.topic === topic || topic.toLowerCase().indexOf(String(r.topic).toLowerCase()) >= 0)
      && !r.pending && !r.incomplete && !r.unread && typeof texts[r.url] === "string" && texts[r.url].length > 0; })
      .forEach(function (r) { if (!seen[r.url]) { seen[r.url] = 1; out.push({ title: r.title, url: r.url, text: texts[r.url] }); } });
    return out;
  }
  /* one context window, shared: the answer gets what its length needs (a third of the window with no target), the sources the rest */
  function ctxTokens() { try { return (state.route && state.route.ctx) || (typeof W.pickRoute === "function" && W.pickRoute().ctx) || 8192; } catch (e) { return 8192; } }
  function budget(words) {
    var ctx = ctxTokens(), ans = words ? Math.ceil(words * 1.8) : Math.floor(ctx / 3);
    ans = Math.min(ans, ctx - 1024);
    return { answer: Math.max(256, ans), sources: Math.max(2000, (ctx - ans - 512) * 3) };
  }
  /* the sources the model sees for one section: the passages that share the most words with it, as many as its context holds */
  function packFor(src, about, room) {
    var qt = toks(about), pieces = [];
    src.forEach(function (s, i) {
      String(s.text || s.title).split(/\n+/).forEach(function (p) {
        if (p.length < 30) return;
        var pt = toks(p), v = qt.filter(function (w) { return pt.indexOf(w) >= 0; }).length;
        if (v) pieces.push({ n: i + 1, p: p, v: v });
      });
    });
    pieces.sort(function (a, b) { return b.v - a.v; });
    var out = "", used = {};
    for (var i = 0; i < pieces.length && out.length < room; i++) { out += "[" + pieces[i].n + "] " + pieces[i].p + "\n"; used[pieces[i].n] = 1; }
    if (!out) src.forEach(function (s, i) { if (out.length < room) out += "[" + (i + 1) + "] " + s.title + ": " + String(s.text).slice(0, Math.max(200, room / src.length)) + "\n"; });
    return out;
  }
  function check(text, n) {   /* model-free: every sentence needs a source, every [k] must point at one */
    var unsourced = [], dangling = {};
    String(text).split("\n").forEach(function (l) {
      if (/^\s*(#|$)/.test(l)) return;
      l.split(/(?<=[.!?])\s+/).forEach(function (s) { if (s.trim().length >= 25 && !/\[\d+\]/.test(s)) unsourced.push(s.trim()); });
      (l.match(/\[(\d+)\]/g) || []).forEach(function (m) { var k = Number(m.slice(1, -1)); if (k < 1 || k > n) dangling[k] = 1; });
    });
    return { unsourced: unsourced, dangling: Object.keys(dangling).map(Number), verification: "not_performed", supportVerified: false };
  }
  function ask(messages, max, onText) {
    if (typeof W.pickRoute !== "function" || typeof W.llmStream !== "function") return Promise.resolve({ ok: false, error: "No model in this build." });
    var r = W.pickRoute("write"); if (r.error) return Promise.resolve({ ok: false, error: r.error });   /* 3.0.30: Core's job "write" */
    state.route = r;
    return W.llmStream(messages, max, onText);
  }
  var draft = null;   /* {topic, style, src, plan, text, check} */
  /* pages taken from the web pane are read (fetched, extracted, kept) before a plan uses them */
  function readPending(topic) {
    var list = S.research.filter(function (r) { return r.pending; });
    function one() {
      var r = list.shift(); if (!r || run.stop) return Promise.resolve();
      note("Reading " + r.title + "…");
      return get(r.url).then(function (p) {
        if (p.status >= 200 && p.status < 300 && !p.truncated && !p.incomplete && !/pdf/.test(p.type || "")) { var page = extract(p.text, p.url || r.url); if (page.text.length > 40) { keep(page, p.url || r.url, topic, {}); return; } }
        r.pending = false; r.unread = true; save();
        note(p.truncated || p.incomplete ? "Incomplete download, not kept: " + r.url : "Could not read " + r.url + " (" + (p.error || "HTTP " + p.status) + ").");
      }).then(one);
    }
    return one();
  }
  function plan(topic, style) {
    topic = String(topic || "").trim(); if (!topic) return Promise.resolve({ ok: false, why: "Write a topic first." });
    if (!begin("plan", topic)) return Promise.resolve({ ok: false, why: "Something is already running." });
    return readPending(topic).then(function () {
    if (run.stop) { note("Planning stopped."); end(null); return { ok: false, why: "Stopped." }; }
    var src = sourcesFor(topic);
    if (!src.length) { run.failed = "No sources yet"; end(null); return { ok: false, why: "No sources yet: Learn this topic first, or add pages from the web pane." }; }
    note("Planning from " + src.length + " sources…");
    var list = src.map(function (s, i) { return "[" + (i + 1) + "] " + s.title; }).join("\n");
    var sys = "You plan a " + (style === "blog" ? "blog post" : "research report") + ". Answer with the outline only: one section per line, '## Title: what it covers'. Use only what the sources can support.";
    var bd = budget(0);
    return ask([{ role: "system", content: sys }, { role: "user", content: "TOPIC: " + topic + "\nSOURCES:\n" + list + "\n\n" + packFor(src, topic, Math.max(2000, bd.sources - list.length)) }], bd.answer, null).then(function (r) {
      if (run.stop) { note("Planning stopped."); end(null); return { ok: false, why: "Stopped." }; }
      if (!r.ok) { note("The model did not answer: " + r.error); run.failed = "The model did not answer: " + r.error; end(null); return { ok: false, why: r.error }; }
      draft = { topic: topic, style: style, src: src, plan: r.text.trim(), text: "", check: null, t: topicRec("write", topic, { style: style, status: "planned" }) };
      note("Plan ready: read it, change it, then Write.");
      end(null);
      return { ok: true, plan: draft.plan };
    });
    });
  }
  function write(planText) {
    if (!draft) return Promise.resolve({ ok: false, why: "Make a plan first." });
    if (!begin("write", draft.topic)) return Promise.resolve({ ok: false, why: "Something is already running." });
    draft.plan = String(planText || draft.plan);
    var secs = draft.plan.split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return /^#{1,3}\s|^\d+[.)]\s|^-\s/.test(l); });
    if (!secs.length) secs = [draft.topic];
    var out = "# " + draft.topic + "\n\n", i = 0, n = draft.src.length;
    /* a length target is spread over the sections (about 450 words a page); none means: as much as the sources support */
    var pages = Number(view.len) || 0, per = pages ? Math.max(80, Math.round(pages * 450 / secs.length)) : 0;
    var sys = "Write one section of a " + (draft.style === "blog" ? "blog post, clear and lively" : "research report, precise") + (view.aud ? " for " + view.aud : "") + (per ? ", about " + per + " words" : "") + ". Use ONLY the numbered sources. Put the source number in brackets, like [2], after every claim. If the sources do not support something, leave it out. Markdown, no title line.";
    function nextSec() {
      if (run.stop || i >= secs.length) return finish();
      var sec = secs[i++].replace(/^#{1,3}\s|^\d+[.)]\s|^-\s/, "");
      note("Writing " + i + " of " + secs.length + ": " + sec.split(":")[0]);
      var bd = budget(per), user = "TOPIC: " + draft.topic + "\nSECTION: " + sec + "\nSOURCES:\n" + packFor(draft.src, draft.topic + " " + sec, bd.sources);
      return ask([{ role: "system", content: sys }, { role: "user", content: user }], bd.answer, function (s) { draft.text = out + "## " + sec.split(":")[0] + "\n\n" + s; paintDraft(); })
        .then(function (r) {
          if (!r.ok) { run.why = "Stopped at section " + i + ": " + (r.error || "no answer"); note(run.why); run.stop = true; return finish(); }
          out += "## " + sec.split(":")[0] + "\n\n" + r.text.trim() + "\n\n";
          draft.text = out;
          return nextSec();
        });
    }
    function finish() {
      var stopped = !!run.stop;
      var why = run.why || "The write stopped before every section.";
      draft.text = out + "## Sources\n\n" + draft.src.map(function (s, k) { return (k + 1) + ". " + s.title + (s.url ? " - " + s.url : ""); }).join("\n");
      draft.check = check(out, n);
      draft.partial = stopped;
      note("Check: " + draft.check.unsourced.length + " sentences without a source, " + draft.check.dangling.length + " sources that do not exist.");
      /* A stopped write stays in this draft. It is not a finished report, so it is not put in Core's Mind or the library. */
      if (stopped) { end(draft.t, "stopped"); return Promise.resolve({ ok: false, partial: true, why: why, text: draft.text, check: draft.check }); }
      var mindId = "", storeWhy = "";
      var M = Mind();
      if (M) {
        try {
          var put = M.putDoc({ title: draft.topic + (draft.style === "blog" ? " (blog)" : " (report)"), text: draft.text, trust: "INFERRED", tags: ["written", "topic:" + draft.topic] });
          if (!put || put.ok === false) storeWhy = (put && (put.why || put.error)) || "Core's Mind did not keep the report.";
          else mindId = put.id || "";
        } catch (e) { storeWhy = "Core's Mind did not keep the report."; }
      }
      if (!storeWhy && typeof W.addToLibrary === "function") {
        try {
          var keptLib = W.addToLibrary({ title: draft.topic, action: draft.style === "blog" ? "blog" : "report", url: "", output: draft.text });
          if (keptLib === false) storeWhy = mindId ? "The report is in Core's Mind but the library did not take it." : "The library did not take the report.";
        }
        catch (e) { storeWhy = mindId ? "The report is in Core's Mind but the library did not take it." : "The library did not take the report."; }
      }
      if (storeWhy) { draft.doc = mindId; note(storeWhy); end(draft.t, "stopped"); return Promise.resolve({ ok: false, why: storeWhy, text: draft.text, check: draft.check }); }
      draft.doc = mindId;
      end(draft.t, "done");
      return Promise.resolve({ ok: true, text: draft.text, check: draft.check });
    }
    return nextSec();
  }
  function paintDraft() { var el = document.getElementById("studiodraft"); if (el && draft) el.innerHTML = typeof W.md === "function" ? W.md(draft.text) : E(draft.text); }

  /* ACTIVE: unfinished model-free work resumes by itself while NullCloud is open */
  /* 3.0.00: the Caretaker's moment (tlm.care): background learning waits while a game is in front or the phone is busy or hot */
  function careBusy() { try { var e = W.MeridianBus && MeridianBus.read("tlm.care"), d = e && e.data; return !!d && (d.focus === "gaming" || Number(d.load) >= 0.8); } catch (x) { return false; } }
  function resume() {
    if (S.mode !== "ACTIVE" || run.on || document.hidden || careBusy()) return;
    var t = S.topics.filter(function (x) { return x.status === "interrupted" && (x.kind === "learn" || x.kind === "scrape"); }).pop();
    if (!t) return;
    t.status = "running";
    if (t.kind === "learn") learn(t.topic, t); else scrape(t.topic, t.depth, t);
  }
  W.MeridianClock.every(30, resume, { name: "nullcloud.resume" });

  /* ---------------------------------------------------------------- what to suggest today */
  function suggestions() {
    var out = [];
    S.topics.filter(function (t) { return t.status === "stopped" || t.status === "interrupted" || t.status === "planned"; }).slice(0, 3)
      .forEach(function (t) { out.push({ kind: t.kind, label: "Continue: " + t.topic, topic: t.topic, id: t.id }); });
    try {
      var m = W.MeridianMind && MeridianMind.mirror(), docs = (m && m.docs || []).filter(function (d) { return d.app === "nullcloud" && d.trust === "UNVERIFIED"; });
      docs.slice(0, 2).forEach(function (d) { out.push({ kind: "learn", label: "Check again: " + d.title, topic: d.title }); });
      /* what other apps keep asking about: learned cards from Chat and Parallel nobody has sources for yet */
      (m && m.learned || []).filter(function (c) { return c.app && c.app !== "nullcloud" && c.trust === "UNVERIFIED"; }).slice(0, 2)
        .forEach(function (c) { out.push({ kind: "learn", label: "Find sources: " + c.title, topic: c.title }); });
    } catch (e) { }
    return out;
  }

  /* ---------------------------------------------------------------- pages */
  /* OFF also ends what is running (its requests too); it never touches Chat's model servers */
  function setMode(m) {
    if (!/^(ACTIVE|IDLE|OFF)$/.test(m)) return;
    S.mode = m; save();
    if (m === "OFF") { stopCurrent("The Studio is OFF."); note("OFF: stopped."); }
  }
  W.ncStudioAdd = function (o) {
    if (!o || !/^https?:/.test(o.url || "")) return;
    S.research.unshift({ url: o.url, title: o.title || o.url, at: Date.now(), topic: "", pending: true }); save();
    if (typeof W.toast === "function") W.toast("Added to research");
    rerender();
  };
  function gb(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(1) + " GB" : n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB"; }
  /* 3.0.30 the Studio talks a little, without a model: one sentence in the box ("learn about solar panels", "napiši blog o
     Termuxu", "scrape https://… 2 levels", a bare link) is understood by its words and goes to the function it names; the
     Studio says in one line what it is doing. No model is asked for this. */
  var SAY = {
    write: /\b(write|draft|blog|book|article|essay|story|report|napi[sš]i|pi[sš]i|blog|knjig\w*|[čc]lanak|esej|pri[čc]u|izvje[sš]taj)\b/i,
    scrape: /\b(scrape|crawl|mirror|collect|grab|download (?:the )?site|pokupi|skini|scrap\w*|pro[čc]e[sš]lj\w*)\b/i,
    read: /\b(read|summari[sz]e|summary|explain this|pro[čc]itaj|sa[žz]mi|sa[žz]etak)\b/i,
    learn: /\b(learn|research|find out|teach me|study|look up|nau[čc]i|istra[žz]i|saznaj|prou[čc]i)\b/i
  };
  function understand(text) {
    var t = String(text || "").trim(), url = (t.match(/https?:\/\/\S+/) || [""])[0].replace(/[).,]+$/, "");
    var kind = SAY.write.test(t) ? "write" : SAY.scrape.test(t) ? "scrape" : SAY.read.test(t) ? "read" : SAY.learn.test(t) ? "learn" : url ? "read" : "learn";
    var depth = (t.match(/\b(\d{1,2})\s*(?:levels?|deep|razin\w*|nivo\w*)\b/i) || [])[1];
    var style = /\bblog\b/i.test(t) ? "blog" : /\b(book|knjig\w*)\b/i.test(t) ? "book" : /\b(article|[čc]lanak)\b/i.test(t) ? "article" : "report";
    var topic = t.replace(url, " ").replace(new RegExp(SAY[kind].source, "gi"), " ")
      .replace(/\b(please|can you|could you|i want to|let'?s|me|a|an|the|about|on|of|for|molim|mo[žz]e[sš]?|o|u|na|za|mi)\b/gi, " ")
      .replace(/\b\d{1,2}\s*(levels?|deep|razin\w*|nivo\w*)\b/gi, " ").replace(/[?!.,:;]+/g, " ").replace(/\s+/g, " ").trim();
    return { kind: kind, topic: topic, url: url, depth: depth ? Number(depth) : 0, style: style };
  }
  function sayLine(u) {
    return u.kind === "write" ? "Writing a " + u.style + " about " + (u.topic || "your topic") + " from the sources (this part needs a model)."
      : u.kind === "scrape" ? "Scraping " + (u.url || "the link") + (u.depth ? ", " + u.depth + " levels deep" : "") + " (no model needed)."
      : u.kind === "read" ? "Reading " + (u.url || "it") + " in the reader."
      : "Learning about " + (u.topic || "it") + ": searching, reading and keeping cards (no model needed).";
  }
  function homeCard() {
    var h = '<section class="nmhero ncstudio"><p class="nmkick">NullCloud Studio</p><h2>What should we write, learn or scrape today?</h2>'
      + '<div class="ncsq"><input id="studioq" placeholder="A topic or a link" autocomplete="off"></div>'
      + '<div class="nmgrid ncsgo"><button type="button" class="nmtile" data-studio="say"><em>Go</em></button><button type="button" class="nmtile" data-studio="learn"><em>Learn</em></button><button type="button" class="nmtile" data-studio="write"><em>Write</em></button><button type="button" class="nmtile" data-studio="scrape"><em>Scrape</em></button></div>'
      + '<p class="muted">Say it in a sentence and tap Go, e.g. "learn about solar panels", "write a blog about Termux", "scrape https://… 2 levels".</p>';
    var sg = suggestions();
    if (sg.length) h += '<div class="list">' + sg.map(function (s, i) { return '<button class="row" type="button" data-studio-sg="' + i + '"><span><b>' + E(s.label) + '</b><br><span class="muted">' + E(s.kind) + '</span></span><span class="pill">Go</span></button>'; }).join("") + '</div>';
    return h + (S.mode === "OFF" ? '<p class="muted">The Studio is OFF: it makes no network requests. Settings › Studio.</p>' : "") + '</section>';
  }
  function view() {
    var h = '<div class="stack ncstudio">';
    h += '<article class="plate"><p class="sec">Studio</p><input id="studioq" placeholder="A topic or a link" autocomplete="off" value="' + E(view.q || "") + '">'
      + '<div class="btnrow"><button class="btn" type="button" data-studio="say"' + (run.on ? " disabled" : "") + '>Go</button><button class="btn" type="button" data-studio="learn"' + (run.on ? " disabled" : "") + '>Learn</button><button class="btn" type="button" data-studio="write"' + (run.on ? " disabled" : "") + '>Write</button><button class="btn" type="button" data-studio="scrape"' + (run.on ? " disabled" : "") + '>Scrape</button></div>'
      + '<div class="btnrow"><label class="f">Audience <input id="studioaud" value="' + E(view.aud || "") + '" placeholder="Anyone"></label><label class="f">Length (pages) <input id="studiolen" type="number" min="0" step="0.5" value="' + E(view.len || "") + '" placeholder="As the sources allow"></label></div>'
      + '<div class="btnrow"><label class="f">Scrape depth <input id="studiodepth" type="number" min="0" value="' + E(view.depth || 0) + '"></label><label class="f">Write as <select id="studiostyle"><option value="report">Research report</option><option value="blog"' + (view.style === "blog" ? " selected" : "") + '>Blog post</option></select></label></div>'
      + '<button class="ghost" type="button" data-studio="diagram">Diagram of the sources</button>'
      + (run.on ? '<button class="ghost" type="button" data-studio="stop">Stop</button>' : "")
      + '<div id="studiolog" class="studiolog">' + logHtml() + '</div></article>';
    if (draft) {
      h += '<article class="plate"><p class="sec">Write · ' + E(draft.topic) + ' · ' + draft.src.length + ' sources</p>';
      if (!draft.text) h += '<p class="muted">The plan. Change anything, then Write.</p><textarea id="studioplan" rows="10">' + E(draft.plan) + '</textarea><div class="btnrow"><button class="btn" type="button" data-studio="go"' + (run.on ? " disabled" : "") + '>Write</button><button class="ghost" type="button" data-studio="discard">Discard</button></div>';
      h += '<div id="studiodraft" class="out">' + (draft.text && typeof W.md === "function" ? W.md(draft.text) : "") + '</div>';
      if (draft.check) h += '<p class="sec">Check</p>' + (draft.check.unsourced.length || draft.check.dangling.length
        ? '<ul>' + draft.check.unsourced.map(function (s) { return "<li>No source: " + E(s) + "</li>"; }).join("") + draft.check.dangling.map(function (k) { return "<li>[" + k + "] points at no source</li>"; }).join("") + '</ul>'
        : '<p class="muted">Citation markers are structurally valid. Claim support has not been independently verified.</p>') + '<p class="muted">Source presence is not proof that a source supports a claim.</p><button class="ghost" type="button" data-studio="discard">Close</button>';
      h += '</article>';
    }
    var res = S.research.slice(0, 40);
    h += '<article class="plate"><p class="sec">Research list · ' + S.research.length + '</p>' + (res.length ? '<div class="list">' + res.map(function (r) { return '<div class="row"><span><b>' + E(r.title) + '</b><br><span class="muted">' + E(host(r.url)) + (r.chars ? " · " + r.chars + " chars" : "") + (r.pending ? " · not read yet" : r.unread ? " · could not be read" : "") + '</span></span></div>'; }).join("") + '</div>' : '<p class="muted">Pages you keep from Learn, Scrape or the web pane.</p>') + '</article>';
    var rl = rules();
    if (rl.length) h += '<article class="plate"><p class="sec">Extraction rules this phone learned</p>' + rl.slice(0, 30).map(function (r) { return '<div class="kv"><span>' + E(r.site) + '</span><b>' + E(r.rule) + ' · ' + Math.round(r.mean * 100) + '% · ' + r.n + '</b></div>'; }).join("") + '</article>';
    h += '<article class="plate"><p class="sec">Search providers, as measured here</p>' + Object.keys(PROVIDERS).map(function (k) { var a = armOf("search:" + k), y = armOf("yield:" + k); return '<div class="kv"><span>' + E(PROVIDERS[k].name) + (PROVIDERS[k].ready() ? "" : " (not set up)") + '</span><b>answers ' + Math.round(a.mean * 100) + '% · usable ' + Math.round(y.mean * 100) + '% · ' + a.n + ' searches</b></div>'; }).join("") + '</article>';
    return typeof W.win === "function" ? W.win("Studio", h + "</div>") : h + "</div>";
  }
  function settingsHtml() {
    var c = {}; try { c = JSON.parse(W.MeridianStudio && MeridianStudio.cache ? MeridianStudio.cache() : "{}") || {}; } catch (e) { }
    var TW = W.MeridianTW;
    if (!TW) return '<article class="plate"><p class="sec">Studio</p>'
      + '<div class="seg">' + [["ACTIVE", "Active"], ["IDLE", "Manual only"], ["OFF", "Off"]].map(function (m) { return '<button class="ghost' + (S.mode === m[0] ? " on" : "") + '" type="button" data-studio-mode="' + m[0] + '">' + m[1] + '</button>'; }).join("") + '</div>'
      + '<p class="muted">Active: unfinished Learn and Scrape work continues by itself while NullCloud is open. Manual only: only what you start. Off: no network requests from the Studio. None of these touch Chat\'s model servers.</p>'
      + '<label class="f">Brave Search key <input id="studiobrave" type="password" value="' + E(S.brave) + '" autocomplete="off"></label>'
      + '<label class="f">SearXNG address <input id="studiosearx" value="' + E(S.searx) + '" placeholder="https://…" autocomplete="off"></label>'
      + '<button class="ghost" type="button" data-studio="savekeys">Save</button>'
      + '<p class="sec">Storage & cache</p>'
      + '<div class="kv"><span>Fetch cache</span><b>' + (c.files != null ? c.files + " files · " + gb(c.bytes || 0) : "-") + '</b></div>'
      + '<div class="kv"><span>Free on this phone</span><b>' + (c.free != null ? gb(c.free) : "-") + '</b></div>'
      + '<div class="kv"><span>Research list</span><b>' + S.research.length + " pages · " + S.topics.length + " topics" + '</b></div>'
      + '<div class="btnrow"><button class="ghost" type="button" data-studio="clearcache">Clear fetch cache</button><button class="ghost" type="button" data-studio="clearlist">Clear research list</button></div>'
      + '<p class="muted">Documents and facts live in Meridian Core\'s Mind, not here; clearing this list does not remove them.</p></article>';
    var cache = c.files != null ? c.files + " files · " + gb(c.bytes || 0) : "-";
    return TW.row("Studio", "Active: unfinished Learn and Scrape work continues by itself while NullCloud is open. Manual only: only what you start. Off: no network requests from the Studio. None of these touch Chat's model servers.", "")
      + TW.seg([["ACTIVE", "Active"], ["IDLE", "Manual only"], ["OFF", "Off"]], S.mode, "data-studio-mode")
      + TW.row("Brave Search key", "Stored on this phone.", "")
      + '<input class="tw-in wide" id="studiobrave" type="password" value="' + E(S.brave) + '" autocomplete="off" style="width:100%;text-align:left">'
      + TW.row("SearXNG address", "", "")
      + '<input class="tw-in wide" id="studiosearx" value="' + E(S.searx) + '" placeholder="https://…" autocomplete="off" style="width:100%;text-align:left">'
      + TW.acts('<button type="button" class="tw-b pri" data-studio="savekeys">Save</button>')
      + TW.title("Storage")
      + TW.row("Fetch cache", cache, "")
      + TW.row("Free on this phone", c.free != null ? gb(c.free) : "-", "")
      + TW.row("Research list", S.research.length + " pages · " + S.topics.length + " topics", "")
      + TW.acts('<button type="button" class="tw-b" data-studio="clearcache">Clear fetch cache</button><button type="button" class="tw-b" data-studio="clearlist">Clear research list</button>')
      + '<p class="tw-note">Documents and facts live in Meridian Core\'s Mind, not here; clearing this list does not remove them.</p>';
  }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-studio],[data-studio-sg],[data-studio-mode]"); if (!b) return;
    var qEl = document.getElementById("studioq"), q = qEl ? qEl.value.trim() : "";
    var dEl = document.getElementById("studiodepth"), sEl = document.getElementById("studiostyle");
    view.q = q; if (dEl) view.depth = dEl.value; if (sEl) view.style = sEl.value;
    var aEl = document.getElementById("studioaud"), lEl = document.getElementById("studiolen");
    if (aEl) view.aud = aEl.value.trim(); if (lEl) view.len = lEl.value;
    var msg = function (r) { if (r && !r.ok && r.why && typeof W.toast === "function") W.toast(r.why); };
    var open = function () { if (typeof state !== "undefined" && state.view !== "studio" && typeof W.go === "function") W.go("studio"); };
    if (b.hasAttribute("data-studio-mode")) { setMode(b.getAttribute("data-studio-mode")); if (typeof W.render === "function") W.render(); return; }
    if (b.hasAttribute("data-studio-sg")) {
      var s = suggestions()[Number(b.getAttribute("data-studio-sg"))]; if (!s) return; view.q = s.topic; open();
      var old = s.id ? S.topics.filter(function (x) { return x.id === s.id; })[0] : null;
      if (s.kind === "scrape") scrape(s.topic, old && old.depth, old).then(msg);
      else if (s.kind === "write") plan(s.topic, old && old.style).then(msg);
      else learn(s.topic, old).then(msg);
      return;
    }
    switch (b.getAttribute("data-studio")) {
      case "diagram": if (W.MeridianDiagram) W.MeridianDiagram.open(picture()); break;
      case "say": {
        if (!q) { if (typeof W.toast === "function") W.toast("Say what to learn, write, scrape or read"); break; }
        var u = understand(q); if (typeof W.toast === "function") W.toast(sayLine(u));
        if (u.kind === "read") { if (typeof W.go === "function") W.go("read"); setTimeout(function () { var src = document.getElementById("src"); if (src) src.value = u.url || q; if (typeof W.runAction === "function") W.runAction("summary"); }, 80); break; }
        open(); note(sayLine(u));
        if (u.kind === "write") { view.style = u.style; plan(u.topic || q, u.style).then(msg); }
        else if (u.kind === "scrape") { view.depth = u.depth; scrape(u.url, u.depth).then(msg); }
        else learn(u.topic || q).then(msg);
        break;
      }
      case "learn": open(); learn(q).then(msg); break;
      case "scrape": open(); scrape(/^https?:\/\//.test(q) ? q : "", view.depth).then(msg); break;
      case "write": open(); plan(q, view.style || "report").then(msg); break;
      case "go": { var p = document.getElementById("studioplan"); write(p ? p.value : "").then(msg); break; }
      case "discard": draft = null; rerender(); break;
      case "stop": stopCurrent("Stopped."); note("Stopping…"); break;
      case "savekeys": {
        var br = document.getElementById("studiobrave"), sx = document.getElementById("studiosearx");
        S.brave = br ? br.value.trim() : S.brave; S.searx = sx ? sx.value.trim() : S.searx; save();
        if (typeof W.toast === "function") W.toast("Saved"); break;
      }
      case "clearcache": { var n = 0; try { n = Number(MeridianStudio.clear()) || 0; } catch (e) { } if (typeof W.toast === "function") W.toast("Cleared " + gb(n)); if (typeof W.render === "function") W.render(); break; }
      case "clearlist": {
        var go2 = function (yes) { if (!yes) return; S.research = []; S.topics = S.topics.filter(function (t) { return t.status === "running"; }); save(); if (typeof W.render === "function") W.render(); };
        if (typeof W.mfConfirm === "function") W.mfConfirm("Clear the research list on this phone? Documents in Core's Mind stay.", { ok: "Clear", danger: true }).then(go2); else go2(true);
        break;
      }
    }
  });

  /* Enter in the box = Go (3.0.30) */
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter" || !ev.target || ev.target.id !== "studioq") return;
    var go = document.querySelector('[data-studio="say"]'); if (go) { ev.preventDefault(); go.click(); }
  });

  /* 3.0.00: the Morning Radar (NcRadar, NullCloud's own job): scheduled once when NullCloud opens, once a day in the
     morning; its items go to Core (radar.item) and every app's Deck ranks them (meridian-pulse.js) */
  try { if (W.MeridianStudio && MeridianStudio.radar) MeridianStudio.radar("schedule"); } catch (e) { }
  W.ncRadarDone = function (id, r) { try { W.dispatchEvent(new CustomEvent("meridian-radar", { detail: r || {} })); } catch (e) { } };

  /* the Studio's sources and how they relate, for media/diagram. With a written draft: each section and the sources it
     cites ([k] in its own text), the sentences without one, and the sources nothing cites. Without one: the research list,
     by topic and site. Only what is written there: a source that is cited is not said to be right. */
  function picture() {
    var ents = [], notes = [];
    function add(id, label, sub, o) { ents.push(Object.assign({ id: id, label: label, depth: 0, state: "", sub: [].concat(sub).filter(Boolean).map(function (s) { return { s: s }; }) }, o || {})); }
    if (draft && draft.text) {
      var used = {}, n = draft.src.length, body = draft.text.split(/^## Sources\s*$/m)[0];
      add("topic", draft.topic, n + " sources");
      body.split(/^(?=## )/m).forEach(function (part, i) {
        var h = /^## (.+)/.exec(part); if (!h) return;
        var ks = {}; (part.match(/\[(\d+)\]/g) || []).forEach(function (m) { ks[Number(m.slice(1, -1))] = (ks[Number(m.slice(1, -1))] || 0) + 1; });
        var c = check(part, n), list = Object.keys(ks).map(Number).sort(function (a, b) { return ks[b] - ks[a]; });
        add("s" + i, h[1], [list.length ? list.length + (list.length === 1 ? " source" : " sources") + " cited" : "cites no source", c.unsourced.length ? c.unsourced.length + (c.unsourced.length === 1 ? " sentence" : " sentences") + " without a source" : ""], { state: c.dangling.length || !list.length ? "failed" : c.unsourced.length ? "waiting" : "done", detail: { words: part.trim().slice(0, 3000) } });
        list.forEach(function (k) { var s = draft.src[k - 1]; if (s) used[k] = (used[k] || 0) + ks[k]; add("s" + i + "-" + k, s ? "[" + k + "] " + s.title : "[" + k + "] is not one of the sources", [s ? host(s.url) : "", "cited " + ks[k] + (ks[k] === 1 ? " time" : " times") + " here"], { depth: 1, parent: "s" + i, state: s ? "" : "failed", detail: { words: s ? (s.url || "") + "\n\n" + String(s.text || "").slice(0, 1500) : "" } }); });
      });
      var rest = draft.src.map(function (s, k) { return { s: s, k: k + 1 }; }).filter(function (x) { return !used[x.k]; });
      if (rest.length) { add("rest", "Not cited anywhere", rest.length + (rest.length === 1 ? " source" : " sources"), { state: "waiting" }); rest.forEach(function (x) { add("r" + x.k, "[" + x.k + "] " + x.s.title, host(x.s.url), { depth: 1, parent: "rest" }); }); }
      return { schemaVersion: 1, kind: "ladder", title: "Sources of " + draft.topic, producer: "studio", entities: ents, relations: [], unknown: [], findings: [], limits: ["A citation says where a sentence points, not that the source supports it."] };
    }
    var topics = {}, order_ = [];
    S.research.forEach(function (r) { if (!r) return; var t = r.topic || "No topic"; if (!topics[t]) { topics[t] = {}; order_.push(t); } var h = host(r.url) || "No site"; (topics[t][h] = topics[t][h] || []).push(r); });
    order_.slice(0, 12).forEach(function (t, i) {
      var hs = Object.keys(topics[t]), all = hs.reduce(function (n, h) { return n + topics[t][h].length; }, 0);
      add("t" + i, t, all + (all === 1 ? " page" : " pages") + " from " + hs.length + (hs.length === 1 ? " site" : " sites"));
      hs.slice(0, 20).forEach(function (h, j) {
        add("t" + i + "h" + j, h, topics[t][h].length + (topics[t][h].length === 1 ? " page" : " pages"), { depth: 1, parent: "t" + i, detail: { words: topics[t][h].map(function (r) { return r.title + "\n" + r.url; }).join("\n\n") } });
        topics[t][h].slice(0, 8).forEach(function (r, k) { add("t" + i + "h" + j + "p" + k, r.title || r.url, [r.chars ? r.chars + " characters" : "", r.pending || r.unread ? "not read yet" : r.incomplete ? "not whole" : r.doc ? "in Core's Mind" : "in the research list"], { depth: 2, parent: "t" + i + "h" + j, state: r.pending || r.unread || r.incomplete ? "waiting" : "done", detail: { words: r.url } }); });
      });
    });
    if (order_.length > 12) notes.push("The newest 12 topics are drawn, of " + order_.length + ".");
    if (!order_.length) notes.push("The research list is empty: Learn a topic or add a page first.");
    return { schemaVersion: 1, kind: "ladder", title: "Sources", producer: "studio", entities: ents, relations: [], unknown: [], findings: [], limits: notes };
  }

  W.NcStudio = {
    picture: picture,
    view: view, homeCard: homeCard, settingsHtml: settingsHtml,
    /* the reader's fetch (Read is not the Studio: OFF does not apply); null when this build has no Studio fetcher */
    fetch: function (url) { return W.MeridianStudio && MeridianStudio.get ? get(url, null, true) : null; },
    learn: learn, scrape: scrape, plan: plan, write: write, search: search, chain: chain, understand: understand, sayLine: sayLine,
    extract: extract, facts: facts, check: check, canon: canon, robots: { parse: parseRobots, allowed: allowed },
    state: function () { return { mode: S.mode, running: run.on, log: run.log.slice(), topics: S.topics.slice(), research: S.research.slice(), arms: coreArms().filter(function (x) { return /^nullcloud:/.test(x.key); }), draft: draft }; },
    setMode: setMode, scrub: scrub,
    cancelFetches: function (reason) { cancelAll(reason || "Stopped.", true); },
    stop: function () { stopCurrent("Stopped."); }
  };
})();
