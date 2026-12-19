/* MERIDIAN_DOOR  meridian-door.js (voice/aurora): the front door (not engine/router, which picks a model server for a job,
   nor meridian-router.js, which picks knowledge cards). Whatever the owner types or says to Aurora goes to
   the engine that does it: a new program or web page to Code on request, a change to a project folder to the Coder,
   pasted code with an error to the Fixer, an Android app to the Lab, a picture to Media, a web page to NullCloud, a
   plain question to Chat. Cheapest first, a model only when nothing else can tell (the layered router that semantic
   routing work recommends: rules, then embeddings, then a model for what stays ambiguous):
     1 a verb chip            the owner said which (Make, Fix, Test, Draw, Read, Ask): no guessing at all
     2 rules                  what the words show beyond doubt: a project path, a link, a traceback, an APK
     3 meaning                Core's embedding model (job "embed", port 8084, woken by Core) compares the request with
                              the example sentences of each route (EXAMPLES, plus the owner's corrections); a route
                              wins when its best two neighbours are near enough (THRESHOLD) and clearly ahead of the
                              next route (MARGIN). Qwen3-Embedding is multilingual, so Croatian works without the
                              translator; English is the first language of the examples.
     4 the model              only when meaning is unsure: one short answer held to the route names by a grammar
     without Core             the same examples by shared words (no model, offline), marked as a guess
   A question that asks for nothing to be made never wakes the embedding model: it is Chat's (wantsWork).
   The owner's correction ("no, that is for the Lab") becomes an example at once (learn); the vectors of the examples
   are made once and kept on the page (localStorage, int8), so a request costs one embedding.

   window.MeridianDoor
     pick(text, { route? })  -> Promise<{ route, name, by: "verb"|"rule"|"embed"|"model"|"words"|"default", score,
                                          margin, second, why }>
     wantsWork(text)         -> true when the text asks for something to be made, changed, tested, drawn or read
     go(route, text)         -> { ok, why }  sends the request to its engine's page, filled in, for the owner to start
     learn(text, route)      the owner's correction: an example of that route from now on
     tune(threshold, margin) the operating point, measured on held-out sentences (tools/bench/router)
     ROUTES, VERBS, EXAMPLES, THRESHOLD, MARGIN, _vectors (tests) */
(function (W) {
  "use strict";
  if (W.MeridianDoor) return;

  var ROUTES = {
    codegen: { name: "Code on request", app: "parallel", page: "Coder", what: "writes a new program, script or web page and tests it" },
    forge: { name: "Forge", app: "parallel", page: "Coder", what: "builds a bigger project of several programs" },
    coder: { name: "Coder", app: "parallel", page: "Coder", what: "changes, fixes or tests a project folder you already have" },
    fixer: { name: "Fixer", app: "parallel", page: "Fixer", what: "finds and fixes the error in code you pasted" },
    lab: { name: "Android Lab", app: "parallel", page: "Labs", what: "makes and tests Android apps" },
    media: { name: "Media", app: "parallel", page: "Media", what: "makes pictures, scenes and animations" },
    web: { name: "NullCloud", app: "nullcloud", page: "", what: "reads and sums up web pages" },
    chat: { name: "Chat", app: "chat", page: "", what: "answers" }
  };
  /* the verb chips: the owner says which, nothing is guessed */
  var VERBS = [
    { id: "make", label: "Make", route: "codegen", hr: "Napravi" }, { id: "fix", label: "Fix", route: "coder", hr: "Popravi" },
    { id: "test", label: "Test", route: "coder", hr: "Testiraj" }, { id: "draw", label: "Draw", route: "media", hr: "Nacrtaj" },
    { id: "read", label: "Read", route: "web", hr: "Pročitaj" }, { id: "compare", label: "Compare", route: "chat", hr: "Usporedi" },
    { id: "ask", label: "Ask", route: "chat", hr: "Pitaj" }
  ];
  /* the examples: English first, some Croatian; the second Claude's set (CLAUDE2-TASKS-2) extends them to 40 a route */
  var EXAMPLES = {
    codegen: ["write a python script that renames my photos by date", "make a landing page for my bakery", "build a small web app to track expenses",
      "create a command line tool that converts csv to json", "write a bash script to back up my notes every night", "make me a website with a contact form",
      "generate a todo app in javascript", "write a program that sorts a list of names", "i need a landing page for an app launch", "code a calculator in c",
      "napravi mi web stranicu za frizerski salon", "napiši skriptu koja broji riječi u datoteci", "trebam landing page za aplikaciju"],
    forge: ["build a whole project with a server, a client and a database", "make a suite of tools that work together", "create a game engine with several modules",
      "build an inventory system with a web front end and an api", "a project of three programs that talk to each other",
      "napravi cijeli projekt s poslužiteljem i klijentom"],
    coder: ["fix the failing test in my project", "add a --json flag to my tool in ~/projects/cli", "refactor the parser in my repo", "test this project and fix what breaks",
      "the build in my project folder fails, fix it", "change the login code in my app folder", "make my existing script faster", "run the tests of my project",
      "popravi test koji pada u mom projektu", "dodaj opciju u moj postojeći program", "testiraj moj projekt"],
    fixer: ["this code crashes with a traceback, why", "fix this function, it returns the wrong value", "here is my code and the error it gives",
      "why does this throw a null pointer exception", "my snippet prints the wrong output, fix it", "ovaj kod baca grešku, popravi ga"],
    lab: ["make an android app that shows the battery level", "test my apk on the phone", "build an android app with one button", "why does my android app crash on start",
      "create a simple android notes app", "napravi android aplikaciju za bilješke", "testiraj moju aplikaciju na mobitelu"],
    media: ["draw a sunset over the sea", "make a picture of a robot", "create an animation of a bouncing ball", "make a logo for my company", "render a 3d scene of a city",
      "nacrtaj mačku", "napravi sliku planine", "napravi animaciju"],
    web: ["summarise this article", "read this web page and give me the key points", "what does this link say", "get the recipe from this page",
      "fetch the news about phones", "sažmi ovaj članak", "pročitaj ovu stranicu"],
    chat: ["what is a binary tree", "explain how recursion works", "how are you", "what is the difference between tcp and udp", "tell me a joke",
      "which is better python or javascript", "compare rust and go", "what time zone is croatia in", "kako radi rekurzija", "što je binarno stablo"]
  };
  var CFG = { threshold: 0.55, margin: 0.03 }, LEARN_KEY = "meridian-route-learned-v1", VEC_KEY = "meridian-route-vectors-v1";

  function learned() { try { var x = JSON.parse(W.localStorage.getItem(LEARN_KEY) || "[]"); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
  function learn(text, route) {
    if (!ROUTES[route] || !String(text || "").trim()) return false;
    var l = learned().filter(function (x) { return x.t !== text; }); l.push({ t: String(text).slice(0, 300), r: route });
    try { W.localStorage.setItem(LEARN_KEY, JSON.stringify(l.slice(-500))); } catch (e) { }
    return true;
  }
  function examples() {
    var out = [];
    Object.keys(EXAMPLES).forEach(function (r) { EXAMPLES[r].forEach(function (t) { out.push({ t: t, r: r }); }); });
    return out.concat(learned());
  }

  /* ---- 1 and 2: what needs no guessing */
  var WORK = /\b(make|create|build|write|code|generate|fix|repair|refactor|test|debug|change|add|draw|render|paint|design|animate|summari[sz]e|read|fetch|scrape|convert|port|napravi|napiši|napisi|izradi|kreiraj|popravi|testiraj|nacrtaj|dodaj|promijeni|sažmi|sazmi|pročitaj|procitaj|prevedi)\b/i;
  function wantsWork(text) { var t = String(text || ""); return WORK.test(t) || /https?:\/\/|(^|\s)(~\/|\/sdcard\/|\/storage\/)|Traceback|\bapk\b/i.test(t); }
  function rules(text) {
    var t = String(text || "");
    if (/(^|\s)(~\/|\/sdcard\/|\/storage\/emulated\/|\.\/)\S+/.test(t)) return { route: "coder", why: "it names a project folder" };
    if (/Traceback \(most recent call last\)|^\s*at \S+\(.*:\d+(:\d+)?\)|\b(SyntaxError|TypeError|NameError|NullPointerException|Segmentation fault|undefined reference)\b/m.test(t) && /\n/.test(t)) return { route: "fixer", why: "it holds code with its error" };
    if (/https?:\/\/\S+/.test(t)) return { route: "web", why: "it has a link" };
    if (/\b(apk|android app|android aplikacij\w*)\b/i.test(t)) return { route: "lab", why: "it is about an Android app" };
    return null;
  }

  /* ---- 3: meaning, through Core's embedding model */
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function norm(v) { var n = 0, i; for (i = 0; i < v.length; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; var o = new Float32Array(v.length); for (i = 0; i < v.length; i++) o[i] = v[i] / n; return o; }
  function pack(v) { var b = ""; for (var i = 0; i < v.length; i++) b += String.fromCharCode((Math.max(-127, Math.min(127, Math.round(v[i] * 127))) + 256) & 255); return W.btoa(b); }
  function unpack(s) { var b = W.atob(s), o = new Float32Array(b.length); for (var i = 0; i < b.length; i++) { var x = b.charCodeAt(i); o[i] = (x > 127 ? x - 256 : x) / 127; } return o; }
  function embed(texts) {
    var J = W.MeridianJobs;
    if (!J || !J.available || !J.available()) return Promise.resolve(null);
    return J.model("embed", "/v1/embeddings", { input: texts }, { timeoutMs: 60000, prefix: "rt", steps: false }).then(function (r) {
      if (!r || !r.ok) return null;
      try { var d = JSON.parse(r.text).data; return Array.isArray(d) && d.length === texts.length ? d.map(function (x) { return norm(x.embedding); }) : null; } catch (e) { return null; }
    });
  }
  var cache = null;
  function vectors() {
    var ex = examples(), key = hash(ex.map(function (x) { return x.r + ":" + x.t; }).join("\n"));
    if (cache && cache.key === key) return Promise.resolve(cache);
    try { var s = JSON.parse(W.localStorage.getItem(VEC_KEY) || "null"); if (s && s.key === key && s.v.length === ex.length) { cache = { key: key, ex: ex, v: s.v.map(unpack) }; return Promise.resolve(cache); } } catch (e) { }
    var out = [], p = Promise.resolve(true);
    for (var i = 0; i < ex.length; i += 32) (function (part) {
      p = p.then(function (go) { if (!go) return false; return embed(part.map(function (x) { return x.t; })).then(function (v) { if (!v) return false; out = out.concat(v); return true; }); });
    })(ex.slice(i, i + 32));
    return p.then(function (ok) {
      if (!ok) return null;
      cache = { key: key, ex: ex, v: out };
      try { W.localStorage.setItem(VEC_KEY, JSON.stringify({ key: key, v: out.map(pack) })); } catch (e) { }
      return cache;
    });
  }
  /* each route's score: the mean of its two nearest examples; the winner, and how far ahead of the next */
  function score(q, set) {
    var by = {};
    set.v.forEach(function (v, i) { var s = 0; for (var k = 0; k < v.length; k++) s += v[k] * q[k]; var r = set.ex[i].r; (by[r] = by[r] || []).push(s); });
    var rows = Object.keys(by).map(function (r) { var a = by[r].sort(function (x, y) { return y - x; }); return { r: r, s: a.length > 1 ? (a[0] + a[1]) / 2 : a[0] }; }).sort(function (x, y) { return y.s - x.s; });
    return { route: rows[0].r, score: rows[0].s, second: rows[1] ? rows[1].r : "", margin: rows[1] ? rows[0].s - rows[1].s : 1 };
  }
  /* offline: shared words with the examples (no model), a guess */
  function words(text) {
    var tok = function (s) { return String(s).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []; }, q = tok(text), qs = {};
    q.forEach(function (w) { qs[w] = 1; });
    var by = {};
    examples().forEach(function (x) { var t = tok(x.t), hit = t.filter(function (w) { return qs[w]; }).length; if (!hit) return; var s = hit / Math.sqrt(t.length * Math.max(1, q.length)); by[x.r] = Math.max(by[x.r] || 0, s); });
    var rows = Object.keys(by).map(function (r) { return { r: r, s: by[r] }; }).sort(function (a, b) { return b.s - a.s; });
    return rows.length ? { route: rows[0].r, score: rows[0].s, second: rows[1] ? rows[1].r : "", margin: rows[1] ? rows[0].s - rows[1].s : rows[0].s } : null;
  }
  /* ---- 4: the model, only for what meaning cannot tell, held to the route names */
  function askModel(text) {
    var J = W.MeridianJobs;
    if (!J || !J.available || !J.available()) return Promise.resolve(null);
    var ids = Object.keys(ROUTES), sys = "Pick the one place this request belongs. Reply with one word only:\n" + ids.map(function (r) { return r + ": " + ROUTES[r].what; }).join("\n");
    return J.model("agent", "/v1/chat/completions", { messages: [{ role: "system", content: sys }, { role: "user", content: String(text).slice(0, 2000) }], temperature: 0, max_tokens: 8,
      grammar: "root ::= " + ids.map(function (r) { return '"' + r + '"'; }).join(" | ") }, { timeoutMs: 60000, prefix: "rt", steps: false }).then(function (r) {
      var w = r && r.ok && J.words ? String(J.words(r.text) || "").trim().toLowerCase() : "";
      return ROUTES[w] ? w : null;
    });
  }

  function answer(route, by, extra) {
    var o = Object.assign({ route: route, name: ROUTES[route].name, by: by, score: null, margin: null, second: "", why: "" }, extra || {});
    o.why = o.why || (by === "embed" ? "it means much the same as what " + ROUTES[route].name + " does" : by === "model" ? "the model chose it" : by === "words" ? "a guess from its words (Core is not reachable)" : "");
    return o;
  }
  function pick(text, opts) {
    opts = opts || {};
    var t = String(text || "").trim();
    if (opts.route && ROUTES[opts.route]) return Promise.resolve(answer(opts.route, "verb", { why: "you chose it" }));
    if (!t) return Promise.resolve(answer("chat", "default"));
    var rl = rules(t); if (rl) return Promise.resolve(answer(rl.route, "rule", { why: rl.why }));
    if (!wantsWork(t)) return Promise.resolve(answer("chat", "default", { why: "it asks for nothing to be made" }));
    return Promise.resolve(embed([t])).then(function (q) {
      if (!q) { var g = words(t); return g ? answer(g.route, "words", g) : answer("chat", "default", { why: "nothing to go on" }); }
      return vectors().then(function (set) {
        if (!set) { var g2 = words(t); return g2 ? answer(g2.route, "words", g2) : answer("chat", "default"); }
        var s = score(q[0], set);
        if (s.score >= CFG.threshold && s.margin >= CFG.margin) return answer(s.route, "embed", s);
        return askModel(t).then(function (m) { return m ? answer(m, "model", { score: s.score, margin: s.margin, second: s.route }) : answer(s.route, "embed", Object.assign({}, s, { why: "the closest, but not by much" })); });
      });
    });
  }

  /* to the engine's page, filled in: the owner checks it and starts it there (nothing runs from here) */
  function go(route, text) {
    var R = ROUTES[route]; if (!R) return { ok: false, why: "no such place: " + route };
    var Dk = W.MeridianPage && MeridianPage.need ? MeridianPage.need("shell.deck") : null;
    if (route === "chat" && Dk && Dk.ask) { try { Dk.ask(String(text)); return { ok: true }; } catch (e) { } }
    var msg = { kind: "route-task", route: route, text: String(text).slice(0, 8000), from: W.MeridianBus && MeridianBus.me ? MeridianBus.me() : "", ts: Date.now() }, sent = false;
    try { if (W.MeridianBus && MeridianBus.send) sent = (MeridianBus.send("cmd." + R.app, msg) || {}).ok !== false; } catch (e) { }
    if (!sent) try { if (W.MeridianData && MeridianData.send) sent = JSON.parse(MeridianData.send("cmd." + R.app, JSON.stringify(msg)) || "{}").ok !== false; } catch (e) { }
    try { if (Dk && Dk.go) Dk.go(R.app, R.page); } catch (e) { }
    return sent ? { ok: true } : { ok: false, why: "Core did not take it: open " + R.name + " and paste it" };
  }

  W.MeridianDoor = { pick: pick, wantsWork: wantsWork, go: go, learn: learn, ROUTES: ROUTES, VERBS: VERBS, EXAMPLES: EXAMPLES,
    /* the thresholds, set from the held-out sentences (tools/bench/router), not guessed */
    tune: function (threshold, margin) { if (threshold > 0 && threshold < 1) CFG.threshold = threshold; if (margin >= 0 && margin < 1) CFG.margin = margin; return Object.assign({}, CFG); },
    get THRESHOLD() { return CFG.threshold; }, get MARGIN() { return CFG.margin; }, _reset: function () { cache = null; }, _vectors: vectors, _rules: rules, _words: words, _score: score };
})(typeof window !== "undefined" ? window : globalThis);
