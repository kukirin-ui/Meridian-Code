/* meridian-router.js: window.MeridianRouter, the lightweight ICM router (Chat, Parallel, NullCloud).
   Why it exists: the family's knowledge is large (124 skill cards + the master cards, the 493-card recipe pack, learned
   cards, Core's proven fix library). A small model that gets loosely related cards makes up an answer from them, so the
   top-level ICM policy (skills-workspace POLICY.md / agent.md) is used strictly as a router: it points at the exact card(s)
   the current task needs, or at nothing.

     route(task, { kind: "diagnose"|"code"|"plan"|"chat", lang, error, slice, part, budgetTokens, pool, filter })
       -> Promise<{ policy, skills, proven, learned, recipes, tokens, why, empty, text, used }>
          every card entry is { id, title, version, text, src, rel } (+ card: the library card for proven fixes);
          text = policy + the cards, ready to put into a prompt; used = [{ id, version, src }] to record.
     versions(ids?) -> Promise<{ id: version }>     version = 8 hex digits, FNV-1a of the card's whole body
     changed()      -> Promise<[{ id, src, was, now }]>  cards whose body differs from the version last seen (localStorage)
     accept(ids)    -> Promise                       record the current versions as seen
     recheck(ids, { max }) -> Promise<report>        re-runs proven programs that used a changed card (MeridianSandbox)
     toolsOf(used)  -> { "card:<id>": version }      the form a MeridianLibrary card's tools field carries
     on("recheck", fn), lastCheck(), policy(kind)

   Scoring (one rule for skill cards and passed-in pools): only ids, titles, tags and languages are indexed (bodies load
   only for the card that is picked). rel = the share of the query's information (idf-weighted words) the card's indexed
   words hold; a title word counts 1, a tag 0.8, a word of the card's "Why" line 0.5; words no card has still count a
   little, so a question mostly about something else pulls nothing. A card is attached only with rel >= THRESH, at least
   two matching words (one when the query has one word), and within REL_TOP of the best card. Proven fixes are matched on
   their error signature, learned cards and recipes by their own engines' fail-closed thresholds. Nothing above the bar:
   empty: true, no policy, no text. */
/* ---------- models.choose and models.outcome: the Models engine's asks ----------
   Core decides which running model gets a job, for every app and for jobs no page asked about (Choice.java, called by core/work); choose
   only asks it before the request is built, for a caller that makes it for that model. "learned": the measured record put
   this model first or keeps it there, and evidence says how it did; "defaults": the table's order.
   outcome keeps a check's verdict (a run, the Sandbox, the renderer, the owner) under the model Core says answered. */
(function (W) {
  "use strict";
  function choose(q, ctx) {
    var job = String(q.job || ""), req = { job: job };
    if (!job) throw new Error("choose needs a job");
    if (Number(q.pick) > 0) req.pick = String(Math.floor(Number(q.pick)));
    if (q.image) req.image = "1";
    if (Number(q.chars) > 0) req.chars = String(Math.floor(Number(q.chars)));
    return ctx.ask("run", "job", { kind: "route", req: req }).then(function (a) {
      var r = a.output; if (!r) throw new Error(a.why || "Core did not answer");
      var t = r.route || {}, port = r.ok ? Number(r.text) || 0 : 0;
      if (!port) throw new Error(r.err || "no model for this job");
      return { verdict: t.why ? "learned" : "defaults", evidence: String(t.why || ""), used: t.model ? [t.model] : [], port: port, model: String(t.model || ""), order: t.order || [port], tried: t.tried || [], route: t };
    });
  }
  function outcome(q, ctx) {
    var t = q.route || {}, kind = String(t.measure || t.job || ""), model = String(t.model || ""), reward = typeof q.pass === "boolean" ? (q.pass ? 1 : 0) : Number(q.reward);
    if (!kind || !model) throw new Error("nobody said which model answered: not kept");
    if (!(reward >= 0 && reward <= 1)) throw new Error("no verdict: not kept");
    if (!q.evidence) throw new Error("a verdict says what checked it: not kept");
    return ctx.ask("knowledge", "outcome", { action: "model:" + kind, ctx: model.slice(0, 64), reward: reward, evidence: String(q.evidence).slice(0, 200) }).then(function (r) {
      if (!r.output) throw new Error(r.why || "Core did not keep it");
      return r.output;
    });
  }
  /* models.state and models.serve: the ports, read and started by Core only (core/work: "ports", "wake", "sleep"), so every
     app sees the same and nothing starts around the Fit, the Governor or the owner's keep and idle (engine/residency-manager) */
  function core(ctx, kind, req) {
    return ctx.ask("run", "job", { kind: kind, req: req || {} }).then(function (a) { if (!a.output) throw new Error(a.why || "Core did not answer."); return a.output; });
  }
  function state(q, ctx) {
    return core(ctx, "ports").then(function (r) {
      var d = null; if (!r.ok) throw new Error(r.err || "Core did not answer.");
      try { d = JSON.parse(r.text); } catch (e) { }
      if (!d || !Array.isArray(d.ports)) throw new Error("This Core cannot say which models run. Install the same version of Core and of this app.");
      var l = q.port ? d.ports.filter(function (p) { return p.port === Number(q.port); }) : d.ports;
      if (!l.length) throw new Error("There is no model port " + q.port + ".");
      return { ports: l, freeMb: Number(d.freeMb) > 0 ? d.freeMb : 0, used: l.map(function (p) { return p.running; }).filter(Boolean), evidence: "each port's own /health, /slots and /props, asked now" };
    });
  }
  function serve(q, ctx) {
    var on = q.on !== false, what = String(q.port || q.job || "");
    if (!what || !on && !(Number(what) > 0)) throw new Error(on ? "serve needs a port or a job" : "serve needs the port to stop");
    return core(ctx, on ? "wake" : "sleep", on ? { job: what, on: !!q.fresh } : { job: what }).then(function (r) {
      var t = r.route || {}, why = String(t.why || (r.ok ? "" : r.err || "")), port = Number(t.port) || Number(q.port) || 0;
      if (why || !port) return { verdict: "fail", on: on, port: port, state: "", why: why || "Core did not say which port it is.", said: String(r.text || ""), evidence: String(r.text || "").trim().split("\n").slice(-3).join("\n") };
      /* the start says READY only after the port's own /health and its role's test; Core looks once more, so what is told is so now */
      return state({ port: port }, ctx).then(function (s) {
        var p = s.ports[0], good = on ? p.state === "loaded" : p.state === "stopped";
        return Object.assign({}, p, { verdict: good ? "pass" : "fail", on: on, said: String(r.text || ""), freeMb: s.freeMb, used: s.used, evidence: s.evidence,
          why: good ? "" : p.why || "Port " + port + (on ? " was started, but does not answer now." : " was stopped, but something still answers there.") });
      });
    });
  }
  W.MeridianEngines.answer("models", "state", state);
  W.MeridianEngines.answer("models", "serve", serve);
  W.MeridianEngines.answer("models", "choose", choose);
  W.MeridianEngines.answer("models", "outcome", outcome);
})(typeof window !== "undefined" ? window : globalThis);

/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("router", function () { return window.MeridianRouter; });
(function (W) {
  "use strict";
  if (W.MeridianRouter) return;
  var doc = W.document;

  var DEFAULT_BUDGET = 800, MIN_BUDGET = 200, MAX_BUDGET = 6000, CHARS_PER_TOKEN = 4, MIN_ROOM = 80;
  var THRESH = 0.5, REL_TOP = 0.75, UNKNOWN_W = 0.6, PROVEN_MIN = 0.6, LEARN_MIN = 0.6;
  var SEEN_KEY = "m-router-seen", CHECK_KEY = "m-router-recheck", RECHECK_MAX = 3, READ_CHUNK = 24000, READ_MAX = 600000;
  var KINDS = { diagnose: 1, code: 1, plan: 1, chat: 1 };

  /* the language -> the one skill card that holds its types, interfaces and errors (the pinned contract in Diagnose) */
  var LANG_CARD = { python: "L-11", c: "L-12", cpp: "L-12", javascript: "L-13", typescript: "L-13", rust: "L-14", go: "L-14", bash: "L-05", java: "L-25", kotlin: "L-25" };
  var LANG_NAME = { python: "Python", c: "C", cpp: "C++", javascript: "JavaScript", typescript: "TypeScript", rust: "Rust", go: "Go", bash: "Bash", lua: "Lua", ruby: "Ruby", java: "Java", kotlin: "Kotlin" };
  /* Code Master tags: titles alone are too short to route code tasks; these are the words those tasks really use */
  var CODE_TAGS = {
    "L-01": "read reading understand file files repository codebase where", "L-02": "write spec specification requirement implement feature function",
    "L-03": "edit patch change diff minimal surgical", "L-04": "delete remove cleanup dead unused reversible",
    "L-05": "shell bash sh terminal termux command script pipe", "L-06": "git commit branch merge rebase conflict github",
    "L-07": "dependency dependencies build install package pkg pip npm cargo cmake make linker environment venv",
    "L-08": "algorithm complexity sort search recursion dynamic programming", "L-09": "data structure array list map hash tree graph struct vector queue stack",
    "L-10": "language paradigm type types interface closure generic",
    "L-11": "python py traceback exception import module indentation typeerror valueerror keyerror attributeerror nameerror indexerror pip",
    "L-12": "c++ cpp pointer segfault segmentation memory undefined behaviour template header linker struct class gcc clang raii sanitizer",
    "L-13": "javascript typescript js ts node npm promise async undefined null type interface tsc",
    "L-14": "rust go golang borrow lifetime ownership trait cargo rustc panic goroutine channel interface nil",
    "L-15": "test tests testing unit assert coverage", "L-16": "debug debugging bug fix error crash reproduce bisect cause",
    "L-17": "log logs trace stack traceback debugger gdb lldb backtrace logcat", "L-18": "refactor refactoring legacy rename restructure",
    "L-19": "review critique design", "L-20": "performance slow speed fast profile profiling optimize benchmark",
    "L-21": "security secure vulnerability injection secret auth", "L-22": "static analysis checker lint linter mypy",
    "L-23": "backend server api rest http endpoint service", "L-24": "frontend html css web page ui browser dom",
    "L-25": "android app apk mobile kotlin java webview gradle javac kotlinc unresolved reference cannot find symbol package does not exist gradle compiler jvm", "L-26": "operating linux kernel process network socket",
    "L-27": "database sql sqlite query distributed", "L-28": "machine learning ml model llm llama gguf inference",
    "L-29": "devops ci cd pipeline deploy docker observability monitoring", "L-30": "compiler interpreter parser lexer grammar",
    "L-31": "learn new language framework quickly", "L-32": "self learning loop practice", "L-33": "agent agentic icm workspace skill card",
    "L-34": "specialist depth expert", "L-35": "formal verification proof prove invariant", "L-36": "architecture large scale modules"
  };
  var CODE_LANGS = { "L-11": ["python"], "L-12": ["c", "cpp"], "L-13": ["javascript", "typescript"], "L-14": ["rust", "go"], "L-05": ["bash"], "L-25": ["java", "kotlin"] };

  /* ---------- the policy: at most 5 lines distilled from POLICY.md (Facts) and agent.md (How Meridian works a task).
     Only the lines for what is really attached go out, so the routing text stays small. ---------- */
  var POLICY = {
    head: "ICM router: only the cards below were picked for this task. Name the card id you use (for example L-12); if none fits, say NO CARD.",
    skill: "A skill card is a strict contract: follow its method and check your result against its proof field.",
    proven: "A PROVEN fix was tested in the Sandbox; it wins over a learned (unreviewed) card or a recipe.",
    facts: "Do not invent a fact, file, path, flag or source; label the unknown. Unchecked output is a draft.",
    edit: "Prefer the smallest edit over a rewrite.",
    chat: "Use a card only for the part of the message it covers."
  };
  function policyFor(kind, has) {
    var l = [POLICY.head];
    if (has.skill) l.push(POLICY.skill);
    if (has.proven || has.learned) l.push(POLICY.proven);
    l.push(POLICY.facts);
    l.push(kind === "diagnose" || kind === "code" ? POLICY.edit : POLICY.chat);
    return l.slice(0, 5).join("\n");
  }

  /* ---------- words ---------- */
  var STOP = {};
  ("a an and are as at be but by can do does did for from get got have has how i if in into is it its me my no not of on or our so than that the their them then there these this to too up use using was we what when where which who why will with you your just like want need make sure also still only very more most some any all one two new now out off over please help would could should about after before been being here while such each other same thing things way ok okay").split(" ").forEach(function (w) { if (w) STOP[w] = 1; });
  var SYN = { cpp: "c++", cxx: "c++", js: "javascript", ts: "typescript", golang: "go", py: "python", segv: "segfault", sigsegv: "segfault", rs: "rust" };
  function fold(s) {
    s = String(s || "").toLowerCase();
    try { s = s.normalize("NFD").replace(/[̀-ͯ]/g, ""); } catch (e) { }
    return s;
  }
  /* a light stemmer: enough that "batteries"/"battery" and "debugging"/"debug" meet */
  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + "y";
    var s = w;
    if (s.length > 5 && /ing$/.test(s)) s = s.slice(0, -3);
    else if (s.length > 4 && /ed$/.test(s)) s = s.slice(0, -2);
    else if (s.length > 3 && /[^su]s$/.test(s)) s = s.slice(0, -1);
    if (s !== w && /([b-df-hj-np-rtv-z])\1$/.test(s) && !/(ll|ss|zz)$/.test(s)) s = s.slice(0, -1);
    return s;
  }
  function terms(s) {
    var out = [], seen = {};
    fold(s).replace(/(\/[\w.-]+)+/g, " ").replace(/[^a-z0-9+#_]+/g, " ").split(/\s+/).forEach(function (w) {
      w = w.replace(/^[+#_]+|[_]+$/g, "");
      if (w.length < 2 || STOP[w] || /^\d+$/.test(w) || /^0x/.test(w)) return;
      w = SYN[w] || stem(w);
      if (!seen[w]) { seen[w] = 1; out.push(w); }
    });
    return out;
  }
  function fnv(s) { var h = 0x811c9dc5; s = String(s == null ? "" : s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ("0000000" + h.toString(16)).slice(-8); }
  function toks(text) { return Math.ceil(String(text || "").length / CHARS_PER_TOKEN); }
  function cut(s, chars) { s = String(s || ""); if (s.length <= chars) return s; return s.slice(0, Math.max(0, chars - 2)).replace(/\s+\S*$/, "") + " …"; }

  /* ---------- the skill index (ids, titles, tags, languages; no bodies) ---------- */
  function trees() { try { if (typeof SKILL_TREES !== "undefined") return SKILL_TREES; } catch (e) { } return W.SKILL_TREES || null; }   /* skill-trees.js declares a global const */
  function memCards() { return W.SKILL_CARDS || {}; }
  function masters() { return (W.ONE_TREE && W.ONE_TREE.cards) || {}; }
  function memBody(id) { var c = memCards()[id] || masters()[id]; return c && c.body ? String(c.body) : ""; }
  /* the first sentence under "## Why": a few more words to route by, only when the body is already in memory (Chat) */
  function whyOf(body) { var m = /\n## Why[^\n]*\n([^\n]+)/.exec(String(body || "")); return m ? m[1].slice(0, 220) : ""; }
  function buildIdx(entries) {
    var df = {}, list = entries.map(function (e) {
      var w = {};
      function add(text, k) { terms(text).forEach(function (t) { if (!w[t] || w[t] < k) w[t] = k; }); }
      add(e.title, 1); add(e.tags || "", 0.8); add(e.why || "", 0.5);
      Object.keys(w).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
      return { e: e, w: w };
    });
    return { list: list, df: df, n: list.length || 1 };
  }
  function rate(ix, q, d) {
    var tot = 0, got = 0, hits = 0;
    q.forEach(function (t) {
      var idf = ix.df[t] ? Math.log(1 + ix.n / ix.df[t]) : UNKNOWN_W;
      tot += idf; var k = d.w[t]; if (k) { got += idf * k; hits++; }
    });
    return { rel: tot ? got / tot : 0, hits: hits };
  }
  var SK = null, skKey = "";
  /* rebuilt only when a source grew (Chat adds the master cards after load; Parallel loads skill-cards.js on first need) */
  function skills() {
    var T = trees(), M = memCards(), O = masters();
    var key = (T ? Object.keys(T).length : 0) + ":" + Object.keys(M).length + ":" + Object.keys(O).length;
    if (SK && key === skKey) return SK;
    var entries = [], at = {};
    function put(id, title, tree, path) {
      if (at[id] !== undefined) { if (path && !entries[at[id]].path) entries[at[id]].path = path; return; }
      at[id] = entries.length;
      entries.push({ id: id, title: title || id, tree: tree, path: path || "", tags: CODE_TAGS[id] || "", langs: CODE_LANGS[id] || [], why: whyOf(memBody(id)) });
    }
    if (T) Object.keys(T).forEach(function (k) { ((T[k] || {}).skills || []).forEach(function (s) { put(s.id, s.title, k, s.card); }); });
    Object.keys(M).forEach(function (id) { put(id, M[id].title, M[id].t || "master", ""); });
    Object.keys(O).forEach(function (id) { put(id, O[id].title, "master", ""); });
    SK = buildIdx(entries); SK.at = at; skKey = key;
    return SK;
  }
  /* best entries of an index for a query, after the threshold (fail closed) */
  function pick(ix, q, o) {
    o = o || {};
    var ids = o.ids || {}, res = [], need = Math.min(2, Math.max(1, q.length));
    ix.list.forEach(function (d) {
      if (o.only && !o.only(d.e)) return;
      var r = ids[d.e.id] ? { rel: 1, hits: 9 } : rate(ix, q, d), b = o.boost ? o.boost(d.e) : 0;
      /* a boosted card (the language contract) stands on its own: it needs no matching words */
      if (b) { r.rel = Math.min(1, r.rel + b); r.hits = Math.max(r.hits, need); }
      res.push({ e: d.e, rel: r.rel, hits: r.hits });
    });
    res.sort(function (a, b) { return b.rel - a.rel; });
    var top = res.length ? res[0].rel : 0;
    return res.filter(function (r) { return r.rel >= (o.min || THRESH) && (r.hits >= need || r.rel >= 1) && r.rel >= top * REL_TOP; }).slice(0, o.k || 1);
  }
  function idsIn(text) { var o = {}; (String(text || "").match(/\b[LGURMN]-\d{2}\b/gi) || []).forEach(function (x) { o[x.toUpperCase()] = 1; }); return o; }

  /* ---------- card bodies: loaded one at a time, only for cards that were picked ---------- */
  var bodies = {}, injecting = null;
  /* Parallel ships skill-cards.js but does not load it at start (140 KB); it is loaded once, the first time a body is needed.
     A WebView page on file:// cannot read the .md files themselves unless file-URL reads are allowed, so that is the fallback. */
  function injectCards() {
    if (W.SKILL_CARDS) return Promise.resolve(true);
    if (!doc || !doc.createElement) return Promise.resolve(false);
    if (injecting) return injecting;
    injecting = new Promise(function (res) {
      var s = doc.createElement("script"), done = false;
      function end() { if (!done) { done = true; res(!!W.SKILL_CARDS); } }
      s.src = "skill-cards.js"; s.onload = end; s.onerror = end; setTimeout(end, 4000);
      (doc.head || doc.body || doc.documentElement).appendChild(s);
    });
    return injecting;
  }
  function readAsset(path) {
    return new Promise(function (res) {
      try {
        var x = new XMLHttpRequest(); x.open("GET", "skills-workspace/" + path); x.timeout = 3000;
        x.onload = function () { res((x.status === 200 || x.status === 0) ? String(x.responseText || "") : ""); };
        x.onerror = x.ontimeout = function () { res(""); };
        x.send();
      } catch (e) { res(""); }
    });
  }
  function loadBody(id) {
    var m = memBody(id); if (m) return Promise.resolve(m);   /* memory first: it is the live text, so versions see edits */
    if (bodies[id]) return Promise.resolve(bodies[id]);
    var ix = skills(), at = ix.at[id], path = at !== undefined ? ix.list[at].e.path : "";
    return injectCards().then(function () { return memBody(id) || (path ? readAsset(path) : ""); }).then(function (t) { if (t) bodies[id] = t; return t || ""; });
  }
  /* the contract part of a card: its heading, why, how it is made, what can change, and its proof; sources and the
     learning plan stay in the file */
  function contractOf(body) {
    var parts = String(body || "").split(/\n(?=## )/), keep = [];
    parts.forEach(function (p, i) { if (i === 0) keep.push(p.split("\n")[0]); else if (!/^## (Sources|How it is learned)/.test(p)) keep.push(p.trim()); });
    return keep.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  /* ---------- versions (seen map in localStorage: { id: { v, src } }) ---------- */
  function seen() { try { var o = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  function saveSeen(o) { try { localStorage.setItem(SEEN_KEY, JSON.stringify(o)); } catch (e) { } }
  /* first sight of a card the router attached: its version becomes the one later changes are measured against */
  function note(used) {
    var s = seen(), dirty = false;
    used.forEach(function (u) { if ((u.src === "skill" || u.src === "recipe" || u.src === "learned") && !s[u.id]) { s[u.id] = { v: u.version, src: u.src }; dirty = true; } });
    if (dirty) saveSeen(s);
  }
  function learnedById(id) { try { return (W.MeridianLearn ? W.MeridianLearn.all() : []).filter(function (c) { return c.id === id; })[0] || null; } catch (e) { return null; } }
  function learnedText(c) { return String(c.intent || "") + "\n" + String(c.method || ""); }
  /* the current version of a card, "" when it no longer exists */
  function versionNow(id, src) {
    if (src === "recipe") { var K = MeridianKnowledge, c = K && K.card ? K.card(id) : null; return Promise.resolve(c ? fnv(c.body) : ""); }
    if (src === "learned") { var l = learnedById(id); return Promise.resolve(l ? fnv(learnedText(l)) : ""); }
    return loadBody(id).then(function (b) { return b ? fnv(b) : ""; });
  }
  function versions(ids) {
    var list = ids && ids.length ? ids.slice() : skills().list.map(function (d) { return d.e.id; }), out = {}, s = seen();
    return list.reduce(function (p, id) { return p.then(function () { return versionNow(id, (s[id] || {}).src || "skill").then(function (v) { if (v) out[id] = v; }); }); }, Promise.resolve()).then(function () { return out; });
  }
  function changed() {
    var s = seen(), out = [];
    return Object.keys(s).reduce(function (p, id) {
      return p.then(function () { return versionNow(id, s[id].src).then(function (v) { if (v !== s[id].v) out.push({ id: id, src: s[id].src, was: s[id].v, now: v }); }); });
    }, Promise.resolve()).then(function () { return out; });
  }
  function accept(ids) {
    var s = seen();
    return (ids || []).reduce(function (p, id) {
      return p.then(function () { var src = (s[id] || {}).src || "skill"; return versionNow(id, src).then(function (v) { if (v) s[id] = { v: v, src: src }; else delete s[id]; }); });
    }, Promise.resolve()).then(function () { saveSeen(s); });
  }
  /* the MeridianLibrary card form: Core keeps tools as { name: version } (max 32, short texts) and drops unknown fields */
  function toolsOf(used) { var o = {}; (used || []).slice(0, 24).forEach(function (u) { if (u && u.id && u.version) o[("card:" + u.id).slice(0, 64)] = String(u.version).slice(0, 64); }); return o; }

  /* ---------- the error: its key lines (what Diagnose and the library match on) ---------- */
  var ERR_LINE = /error|exception|panic|traceback|undefined|undeclared|cannot|can't|expected|mismatch|not found|no such|invalid|failed|segmentation|abort|assert|\bE\d{4}\b|\bTS\d{4}\b/i;
  function keyLines(t) {
    var lines = String(t || "").replace(/\r/g, "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    var k = lines.filter(function (l) { return ERR_LINE.test(l); }).slice(0, 3);
    if (!k.length) k = lines.slice(-2);
    return k.join("\n").replace(/(["'`‘])[^"'`’\n]{1,80}(["'`’])/g, " ").slice(0, 600);
  }

  /* ---------- sources ---------- */
  function withTimeout(p, ms, dflt) { return Promise.race([Promise.resolve(p).catch(function () { return dflt; }), new Promise(function (r) { setTimeout(function () { r(dflt); }, ms); })]); }
  /* proven fixes: Core's library search, then our own bar. Diagnose: the card's error signature must be (mostly) in this
     error; a card whose wrong code is in the lines Diagnose shows is the strongest sign. Plan: the job's words in the card. */
  function provenFor(q, o, mode) {
    var L = W.MeridianLibrary; if (!L || !L.search) return Promise.resolve([]);
    /* o.provenMax (2.6.14): how many proven fixes may go in (default 2, up to 5): the library grows with every fix the
       Sandbox proves, so a caller with room (the helper, the judge) learns from more of them */
    var want = Math.max(1, Math.min(5, Number(o.provenMax) || 3));
    return withTimeout(L.search(q, { lang: o.lang || "", limit: Math.max(12, want * 4) }), 1200, []).then(function (cards) {
      var qt = terms(q), qs = {}; qt.forEach(function (t) { qs[t] = 1; });
      return (cards || []).map(function (c) {
        if (!c || !c.fixed || (o.lang && c.lang && String(c.lang).toLowerCase() !== o.lang)) return null;
        var sig = terms((c.error && c.error.signature) || ""), ct = terms([(c.error && c.error.signature) || "", String((c.error && c.error.text) || "").slice(0, 300), c.file || "", String(c.fixed).slice(0, 300)].join(" "));
        var rel;
        if (mode === "plan") { var hit = qt.filter(function (t) { return ct.indexOf(t) >= 0; }).length; rel = qt.length && hit >= Math.min(2, qt.length) ? hit / qt.length : 0; }
        else {
          if (sig.length < 2) return null;   /* a one-word signature would match every error of its kind */
          var inQ = sig.filter(function (t) { return qs[t]; }).length, inC = qt.filter(function (t) { return sig.indexOf(t) >= 0; }).length;
          var signatureRel = 0.7 * inQ / sig.length + 0.3 * (qt.length ? inC / qt.length : 0);
          /* Model-free structural retrieval is secondary, never a substitute for an error-signature match. */
          var structuralRel = 0;
          try {
            var SR = W.MeridianStruct;
            if (SR && SR.rankCards) {
              var ranked = SR.rankCards(q, [{ wrong: c.wrong, fixed: c.fixed, error: (c.error && c.error.signature) || "" }]);
              structuralRel = ranked.length ? Math.min(1, ranked[0].score) : 0;
            }
          } catch (structErr) { structuralRel = 0; }
          rel = 0.8 * signatureRel + 0.2 * structuralRel;
          var wrong = String(c.wrong || "").split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return l.length >= 8; })[0];
          if (wrong && o.slice && String(o.slice).indexOf(wrong) >= 0) rel += 0.3;
        }
        return rel >= (mode === "plan" ? THRESH : PROVEN_MIN) ? { c: c, rel: Math.min(1, rel) } : null;
      }).filter(Boolean).sort(function (a, b) { return b.rel - a.rel || (Number(b.c.count) || 1) - (Number(a.c.count) || 1); }).slice(0, mode === "plan" ? Math.max(3, want) : want).map(function (x) {
        var c = x.c, id = c.id || ("queued-" + fnv((c.error && c.error.signature) + c.fixed)), w = String(c.wrong || "").split("\n").slice(0, 4).join("\n"), f = String(c.fixed).split("\n").slice(0, 10).join("\n");
        return { id: id, title: (c.error && c.error.signature) || id, version: fnv(c.fixed), src: "proven", rel: x.rel, card: c,
          text: "--- PROVEN FIX " + id + " [" + (c.lang || "?") + ", Sandbox-tested" + (Number(c.count) > 1 ? ", found " + c.count + " times" : "") + "] ---\n" +
            (c.icm ? "intent: " + c.icm.intent + "\ncontext: " + c.icm.context + "\nmethod: " + c.icm.method + "\n" : "") +
            "error: " + ((c.error && c.error.signature) || "") + (w ? "\nwrong:\n" + w : "") + "\nfixed:\n" + f };
      });
    });
  }
  function learnedFor(q, k) {
    var ML = W.MeridianLearn; if (!ML || !ML.search) return [];
    var hits = []; try { hits = ML.search(q, k, LEARN_MIN) || []; } catch (e) { hits = []; }
    return hits.map(function (c) {
      return { id: c.id, title: c.title || c.id, version: fnv(learnedText(c)), src: "learned", rel: LEARN_MIN,
        text: "--- LEARNED CARD " + c.id + " (unreviewed, evidence " + (c.grade || "UNFILLED") + ") ---\n" + (c.title || "") + "\nIntent: " + (c.intent || "") + "\nMethod:\n" + (c.method || "") };
    });
  }
  /* recipes from the pack: the Knowledge engine finds them, by words and by meaning, as strict as for every model (a wrong
     recipe misleads more than none) */
  function recipesFor(q, methods, k) {
    var K = MeridianKnowledge;
    return MeridianEngines.ask("knowledge", "find", { q: q.slice(0, 2000), task: true, room: "small", methods: methods, learned: false }, { from: "router", seconds: 2 }).then(function (r) {
      return r.output ? r.output.cards.slice(0, k).map(function (x) { return K.card(x.id); }).filter(Boolean) : [];
    }).then(function (cards) { return cards.map(function (c) {
      return { id: c.id, title: c.title, version: fnv(c.body), src: "recipe", rel: 1,
        text: "--- RECIPE " + c.id + " [" + (K.label ? K.label(c) : c.status) + "] ---\n" + (K.compact ? K.compact(c, 2000) : String(c.body).slice(0, 2000)) };
    }); });
  }
  function skillEntry(hit, why) {
    var e = hit.e;
    return loadBody(e.id).then(function (b) {
      if (!b) { why.push(e.id + " picked but its body is not reachable in this app"); return null; }
      return { id: e.id, title: e.title, version: fnv(b), src: "skill", rel: hit.rel, text: "--- SKILL CARD " + e.id + " v" + fnv(b) + " (" + e.title + ") ---\n" + contractOf(b) };
    });
  }
  /* Semantic hits are advisory candidates only: resolve IDs against the live tree index,
     then let the existing body loader, thresholds and token budget decide what can enter context. */
  function semanticSkillHits(query, ix, only, limit) {
    var K = MeridianKnowledge;
    if (!K || typeof K.semanticSearch !== "function") return Promise.resolve([]);
    return withTimeout(K.semanticSearch(query, { limit: 10 }), 1550, []).then(function (hits) {
      return (hits || []).map(function (h) {
        var at = ix.at[h.id], e = at === undefined ? null : ix.list[at].e, rel = Number(h.cosine);
        if (!e || !Number.isFinite(rel) || rel < 0.55 || (only && !only(e))) return null;
        return { e: e, rel: Math.min(1, rel), hits: 2, semantic: true };
      }).filter(Boolean).sort(function (a, b) { return b.rel - a.rel; }).slice(0, limit || 2);
    });
  }
  /* a pool the caller passes in (Chat's shared-library recipes): same index rule as skill cards, built once per pool */
  var poolIx = null, poolRef = null, poolLen = -1;
  function poolFor(pool, q, k, ids) {
    if (!pool || !pool.length) return [];
    if (pool !== poolRef || pool.length !== poolLen) {
      poolIx = buildIdx(pool.filter(function (r) { return r && r.id && r.body; }).map(function (r) { return { id: String(r.id), title: r.title || r.id, tags: (r.keywords || []).join(" "), r: r }; }));
      poolRef = pool; poolLen = pool.length;
    }
    return pick(poolIx, q, { k: k, ids: ids || {} }).map(function (h) {
      var r = h.e.r;
      return { id: String(r.id), title: r.title || r.id, version: fnv(r.body), src: "pool", rel: h.rel, card: r, text: "--- RECIPE " + r.id + " (shared library) ---\n" + String(r.body) };
    });
  }

  /* small talk and greetings get nothing (Chat also gates them; this keeps every caller safe) */
  var CHATTY = /^(hi|hello|hey|hiya|yo|thanks|thank you|thx|ok|okay|cool|nice|great|bok|hej|hvala|pozdrav|cao|bye|good (morning|night|evening|afternoon)|how are you|kako si)\b/i;
  function chatty(t) { t = String(t || "").trim(); return t.length < 8 || (CHATTY.test(t) && t.length < 40); }

  /* ---------- route ---------- */
  function route(task, o) {
    o = o || {};
    var kind = KINDS[o.kind] ? o.kind : "chat", lang = String(o.lang || "").toLowerCase();
    var budget = Math.max(MIN_BUDGET, Math.min(MAX_BUDGET, Number(o.budgetTokens) || DEFAULT_BUDGET));
    var why = [], picked = { proven: [], learned: [], skills: [], recipes: [] };
    var ctx = { lang: lang, slice: typeof o.slice === "string" ? o.slice : "", provenMax: o.provenMax };
    var steps = Promise.resolve();
    if (kind === "chat" && chatty(task)) return Promise.resolve(finish("chat", budget, picked, ["small talk: nothing attached"]));

    if (kind === "diagnose") {
      var err = keyLines((o.error && o.error.text) || task) + (o.error && o.error.signature ? "\n" + o.error.signature : "");
      steps = provenFor(err, ctx, "diagnose").then(function (p) {
        picked.proven = p; why.push(p.length ? p.length + " proven fix(es) match the error signature" : "no proven fix above " + PROVEN_MIN);
        picked.learned = learnedFor(err, 1);
        var id = LANG_CARD[lang], ix = skills();
        /* 2.6.27: a skill the caller names (an L-xx id in the task: Parallel names the one the kind of error calls for)
           comes as a second card next to the language card */
        var want = Object.keys(idsIn(task)).filter(function (x) { return x !== id && ix.at[x] !== undefined; })[0];
        var plus = function (s) {
          if (!want) return s;
          why.push(want + " asked for by the kind of error");
          return skillEntry({ e: ix.list[ix.at[want]].e, rel: 1 }, why).then(function (s2) { return s2 ? (s ? [s, s2] : s2) : s; });
        };
        if (id && ix.at[id] !== undefined) { why.push(id + " pinned: types, interfaces and errors of " + (LANG_NAME[lang] || lang)); return Promise.resolve(skillEntry({ e: ix.list[ix.at[id]].e, rel: 1 }, why)).then(plus); }
        var codeOnly = function (e) { return e.tree === "code"; };
        var h = pick(ix, terms(err), { only: codeOnly })[0];
        return semanticSkillHits(err, ix, codeOnly, 1).then(function (sem) {
          if (sem.length && (!h || sem[0].rel > h.rel)) { h = sem[0]; why.push(h.e.id + " selected by semantic similarity"); }
          if (!h) why.push("no skill card for " + (LANG_NAME[lang] || lang || "this language") + " above the bar");
          return h ? skillEntry(h, why) : null;
        });
      }).then(function (s) { if (s) picked.skills = Array.isArray(s) ? s : [s]; return recipesFor(err, true, 1); }).then(function (l) { picked.recipes = l; });
    } else if (kind === "code") {
      /* one focused contract per part: the part's own topic, or the language card when nothing fits better */
      var part = o.part || {}, q = terms([task, part.what || "", part.path || ""].join(" ")), lc = LANG_CARD[lang];
      var codeOnly = function (e) { return e.tree === "code"; };
      var h = pick(skills(), q, { only: codeOnly, boost: function (e) { return e.id === lc ? THRESH : 0; }, ids: idsIn(task) })[0];
      var codeIx = skills();
      steps = semanticSkillHits([task, part.what || "", part.path || ""].join(" "), codeIx, codeOnly, 1).then(function (sem) {
        /* Explicit language contracts remain pinned; semantic ranking may improve only the unpinned choice. */
        if (!(h && lc && h.e.id === lc) && sem.length && (!h || sem[0].rel > h.rel)) { h = sem[0]; why.push(h.e.id + " selected by semantic similarity"); }
        if (h) why.push(h.e.id + (h.e.id === lc ? " (the " + (LANG_NAME[lang] || lang) + " contract)" : " fits this part best") + ", rel " + h.rel.toFixed(2));
        else why.push("no code skill card above the bar");
        return h ? skillEntry(h, why) : null;
      }).then(function (s) { if (s) picked.skills = [s]; });
    } else if (kind === "plan") {
      steps = provenFor(String(task || ""), ctx, "plan").then(function (p) {
        picked.proven = p; return recipesFor(String(task || ""), false, 2);
      }).then(function (l) {
        picked.recipes = l;
        why.push(picked.proven.length + " proven card(s), " + picked.recipes.length + " recipe(s) above the bar");
      });
    } else {
      var qc = terms(task), ids = idsIn(task);
      picked.recipes = poolFor(o.pool, qc, 1, ids);
      var only = function (e) { if (picked.recipes.some(function (r) { return r.id === e.id; })) return false; try { return !o.filter || o.filter(e.id) !== false; } catch (x) { return true; } };
      var ix = skills(), hs = pick(ix, qc, { only: only, ids: ids, k: picked.recipes.length ? 1 : 2 });
      steps = semanticSkillHits(task, ix, only, picked.recipes.length ? 1 : 2).then(function (sem) {
        sem.forEach(function (sh) {
          var at = hs.findIndex(function (h) { return h.e.id === sh.e.id; });
          if (at >= 0) hs[at].rel = Math.max(hs[at].rel, sh.rel);
          else hs.push(sh);
        });
        hs.sort(function (a, b) { return b.rel - a.rel; });
        hs = hs.slice(0, picked.recipes.length ? 1 : 2);
        why.push(hs.length + " skill card(s), " + picked.recipes.length + " library recipe(s); semantic candidates fused with lexical ranking");
        return hs.reduce(function (p, hh) { return p.then(function () { return skillEntry(hh, why).then(function (s) { if (s) picked.skills.push(s); }); }); }, Promise.resolve());
      });
    }
    return steps.then(function () { return finish(kind, budget, picked, why); }, function (e) { why.push("router error: " + (e && e.message || e)); return finish(kind, budget, { proven: [], learned: [], skills: [], recipes: [] }, why); });
  }
  /* pack within the budget, in the order of trust: proven, learned, the skill contract, recipes */
  function finish(kind, budget, picked, why) {
    var out = { policy: "", skills: [], proven: [], learned: [], recipes: [], tokens: 0, why: why.join("; "), empty: true, text: "", used: [] };
    var order = [["proven", picked.proven], ["learned", picked.learned], ["skills", picked.skills], ["recipes", picked.recipes]];
    var any = order.some(function (x) { return x[1].length; });
    if (!any) return out;
    var policy = policyFor(kind, { skill: picked.skills.length, proven: picked.proven.length, learned: picked.learned.length });
    var room = budget - toks(policy) - 4, blocks = [];
    order.forEach(function (x) {
      x[1].forEach(function (c) {
        if (room < MIN_ROOM) { why.push(c.id + " left out (budget)"); return; }
        var t = toks(c.text) > room ? cut(c.text, room * CHARS_PER_TOKEN) : c.text;
        room -= toks(t) + 1; c.text = t; out[x[0]].push(c); blocks.push(t);
        out.used.push({ id: c.id, version: c.version, src: c.src });
      });
    });
    if (!blocks.length) { out.why = why.join("; "); return out; }
    out.policy = policy; out.text = policy + "\n\n" + blocks.join("\n\n"); out.tokens = toks(out.text); out.empty = false; out.why = why.join("; ");
    note(out.used);
    return out;
  }

  /* ---------- recheck: proven programs that used a changed card run again in the Sandbox ---------- */
  var listeners = {};
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return function () { listeners[ev] = (listeners[ev] || []).filter(function (f) { return f !== fn; }); }; }
  function emit(ev, x) { (listeners[ev] || []).forEach(function (f) { try { f(x); } catch (e) { } }); }
  function key() { var s = ""; for (var i = 0; i < 5; i++) s += Math.floor(Math.random() * 16).toString(16); return s + fnv(Date.now()).slice(0, 3); }
  /* the Sandbox's own job runner (Parallel's jobOpen / jobPoll through MeridianSandbox.job), so reading follows its rules */
  function job(cmd, ms) { var S = MeridianPage.need("sandbox"); return S && typeof S.job === "function" ? S.job(cmd, ms || 60000) : Promise.reject(new Error("The Sandbox job runner is not in this app.")); }
  var PROVEN_DIR = "\"$HOME/meridian-sandbox/gen/proven\"";
  function okId(id) { return /^[A-Za-z0-9_.-]{1,64}$/.test(String(id || "")); }
  function okRel(p) { p = String(p || ""); return p.length > 0 && p.length < 240 && p.charAt(0) !== "/" && p.indexOf("..") < 0 && /^[A-Za-z0-9._\/-]+$/.test(p); }
  function listCases(ids) {
    var k = key(), pat = "\"id\": \"(" + ids.map(function (id) { return id.replace(/\./g, "\\."); }).join("|") + ")\"";
    return job("cd " + PROVEN_DIR + " 2>/dev/null || { echo __MRT" + k + "_END__; exit 0; }\ngrep -l -E '" + pat + "' */case.json 2>/dev/null | head -n 60\necho __MRT" + k + "_END__\n", 60000).then(function (r) {
      var out = String(r.out || ""), j = out.lastIndexOf("__MRT" + k + "_END__");
      if (j < 0) throw new Error("The proven folder could not be listed.");
      return out.slice(0, j).split("\n").map(function (l) { return l.trim().replace(/\/case\.json$/, ""); }).filter(function (c) { return /^[A-Za-z0-9_-]{1,64}$/.test(c); });
    });
  }
  function bin2text(bin) {
    if (typeof TextDecoder !== "undefined") { var a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new TextDecoder("utf-8").decode(a); }
    try { return decodeURIComponent(escape(bin)); } catch (e) { return bin; }
  }
  /* one file of proven/<case>/ in base64 pieces under Core's 40 000-character output cap; bytes are joined before decoding */
  function readProven(cid, rel) {
    if (!okRel(rel)) return Promise.reject(new Error("Refused path " + rel));
    var f = PROVEN_DIR.slice(0, -1) + "/" + cid + "/" + rel + "\"", bin = "", size = -1;
    function piece(off) {
      var k = key();
      return job("f=" + f + "\n[ -f \"$f\" ] || { echo __MRT" + k + "_MISSING__; exit 0; }\necho __MRT" + k + "_SIZE_$(wc -c < \"$f\" | tr -d ' ')__\ntail -c +" + (off + 1) + " \"$f\" | head -c " + READ_CHUNK + " | base64\necho __MRT" + k + "_END__\n", 60000).then(function (r) {
        var out = String(r.out || "");
        if (out.indexOf("__MRT" + k + "_MISSING__") >= 0) throw new Error(cid + "/" + rel + " is missing.");
        var m = new RegExp("__MRT" + k + "_SIZE_(\\d+)__\\n?").exec(out), j = out.lastIndexOf("__MRT" + k + "_END__");
        if (!m || j < 0) throw new Error("Could not read " + cid + "/" + rel + ".");
        size = Number(m[1]); if (size > READ_MAX) throw new Error(cid + "/" + rel + " is too big to read back.");
        try { bin += atob(out.slice(m.index + m[0].length, j).replace(/[^A-Za-z0-9+\/=]/g, "")); } catch (e) { throw new Error("Bad data from " + cid + "/" + rel + "."); }
        return bin.length < size ? piece(bin.length) : bin2text(bin);
      });
    }
    return piece(0);
  }
  /* one proven program: case.json, its fixed files, then verify (generator: exact stdout) or run (Code on request parts:
     their tests are the check, and their test output can carry timings, so exit 0 is the pass) */
  function recheckOne(cid, ids, now) {
    return readProven(cid, "case.json").then(function (t) {
      var meta = JSON.parse(t), cards = (meta.cards || []).filter(function (c) { return c && ids.indexOf(c.id) >= 0 && c.version !== now[c.id]; });
      if (!cards.length) return null;   /* made with the current version already, or the id matched by chance */
      var paths = (meta.files || []).filter(okRel), fixed = [];
      return paths.reduce(function (p, path) { return p.then(function () { return readProven(cid, "fixed/" + path).then(function (x) { fixed.push({ path: path, text: x }); }); }); }, Promise.resolve()).then(function () {
        var used = cards.map(function (x) { return x.id + " " + x.version + " -> " + (now[x.id] || "gone"); }), rn = meta.run || {}, tests = meta.source === "code" || meta.pass === "exit";
        return MeridianEngines.ask("run", "code", { lang: meta.lang, files: fixed, build: rn.build, cmd: rn.cmd, limit: rn.timeoutS, buildLimit: rn.buildTimeoutS, memMB: rn.memMB, expect: tests ? null : String(meta.expect == null ? "" : meta.expect) }, { from: "router" }).then(function (r) {
          var why = r.why || (r.output && r.output.why) || "";
          return { id: cid, pass: r.verdict === "pass", diff: why, cards: used, error: r.verdict ? "" : why || "The Sandbox gave no answer." };
        });
      });
    }).catch(function (e) { return { id: cid, pass: false, diff: "", cards: [], error: String(e && e.message || e) }; });
  }
  var checking = null;
  function recheck(changedIds, opt) {
    opt = opt || {};
    if (checking) return checking;
    var ids = (changedIds || []).map(function (x) { return typeof x === "object" && x ? x.id : x; }).filter(okId);
    var max = Math.max(1, Math.min(20, Number(opt.max) || RECHECK_MAX)), S = MeridianPage.need("sandbox");
    var rep = { ok: false, ids: ids, checked: 0, passed: 0, failed: 0, results: [], at: new Date().toISOString(), error: "" };
    if (!ids.length) { rep.ok = true; return Promise.resolve(rep); }
    if (!MeridianEngines.has("run", "code") || !S || typeof S.job !== "function") { rep.error = "The Sandbox is not in this app."; return Promise.resolve(rep); }
    checking = versions(ids).then(function (now) {
      return listCases(ids).then(function (cases) {
        var i = 0;
        function next() {
          if (i >= cases.length || rep.checked >= max) return rep;
          return recheckOne(cases[i++], ids, now).then(function (r) {
            if (r) { rep.results.push(r); if (!r.error || r.pass) { rep.checked++; if (r.pass) rep.passed++; else rep.failed++; } }
            return next();
          });
        }
        return next();
      });
    }).then(function () { rep.ok = true; return rep; }, function (e) { rep.error = String(e && e.message || e); return rep; }).then(function (r) {
      try { localStorage.setItem(CHECK_KEY, JSON.stringify(r)); } catch (e) { }
      checking = null; emit("recheck", r);
      return r;
    });
    return checking;
  }
  function lastCheck() { try { return JSON.parse(localStorage.getItem(CHECK_KEY) || "null"); } catch (e) { return null; } }
  /* Parallel (where the Sandbox lives): once per start, when the app has settled, changed cards get their quick sanity
     check; the new versions are accepted only after the check ran, so a missing Termux means it is tried again next time */
  function autoCheck() {
    if (!MeridianPage.need("sandbox") || typeof MeridianPage.need("sandbox").job !== "function" || !Object.keys(seen()).length) return;
    changed().then(function (ch) {
      if (!ch.length) return;
      var ids = ch.map(function (x) { return x.id; });
      return recheck(ids).then(function (r) {
        if (r.ok) accept(ids);
        try { if (r.failed) console.warn("MeridianRouter: " + r.failed + " proven program(s) broke after card changes: " + r.results.filter(function (x) { return !x.pass; }).map(function (x) { return x.id; }).join(", ")); } catch (e) { }
      });
    }).catch(function () { });
  }
  if (W.MERIDIAN_APP === "parallel") setTimeout(autoCheck, 45000);

  W.MeridianRouter = { route: route, versions: versions, changed: changed, accept: accept, recheck: recheck, toolsOf: toolsOf, on: on, lastCheck: lastCheck,
    policy: function (kind) { return policyFor(KINDS[kind] ? kind : "chat", { skill: 1, proven: 1 }); }, threshold: THRESH, langCard: function (l) { return LANG_CARD[l] || ""; },
    _terms: terms, _keyLines: keyLines, _fnv: fnv };
})(typeof window !== "undefined" ? window : globalThis);
