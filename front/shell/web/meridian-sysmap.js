/* MERIDIAN_SYSMAP  meridian-sysmap.js: "What Meridian does", the same in every app: a list a person reads, not a drawing.

   On top what goes on now and where the information went: who asked, who answered, how long it took and what it was about.
   Under it the eleven things Meridian can do, each with one word how it stands; open, one says what it is good for, what of it
   does not work and why, what it did last, and has the button to its page. What is said comes from:

     MERIDIAN_ENGINE_MAP     the engines, their parts, asks and pages (meridian-enginemap.js, written by tools/gen/enginemap.py)
     MeridianEngines.listen  every ask on this page as it starts and ends (kernel/page), never what was asked or answered
     MeridianSteps.runs      the runs on this page's work steps (front/steps)
     tlm.work.<app>          what works in the other apps (Core's record of each app's jobs)
     board                   what Core's own look says about a part (care/pulse, the Board); a part nobody looked at is said
                             to be not checked, never fine

     MeridianSystemMap.open()           the list; refresh() reads again; rows() and now() are its lines as data (tests)
     any button with data-sysmap opens it

   Nothing is read while it is closed or the page hidden; the asks are only counted (the last 80 are kept). */
MeridianPage.provide("shell.sysmap", function () { return window.MeridianSystemMap; });
(function (W) {
  "use strict";
  if (W.MeridianSystemMap) return;
  var D = W.document, M = W.MERIDIAN_ENGINE_MAP || null, KEEP = 80, FRESH = 20000;
  var APP = String(W.MERIDIAN_APP || (D && D.documentElement && D.documentElement.getAttribute && D.documentElement.getAttribute("data-family")) || "");
  var NAMES = { chat: "Chat", core: "Core", gaming: "Gaming", parallel: "Parallel", nullcloud: "NullCloud" };
  var PKG = { chat: "com.meridian.chat", core: "com.meridian.core", gaming: "com.meridian.shell.gaming", parallel: "com.meridian.parallel", nullcloud: "com.meridian.nullcloud" };
  /* the engine a run on the work steps belongs to, by the name the engine gives itself there */
  var RUNS = { "Fixer": "repair", "Auto feed": "repair", "Coder": "build", "Code on request": "build", "Media": "media", "Lab": "models", "Models": "models", "Ports": "models", "Setup": "assurance", "Health": "assurance", "Self-Test": "assurance",
    "Phone": "phone", "Tuning": "phone", "Isolate": "phone", "Benchmark": "phone", "Speed test": "phone", "Reading": "research", "Studio": "research", "Chat": "aurora", "Console": "run" };
  var log = [], view = null, tick = null, facts = null, factsAt = 0, others = [];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function engineOf(from) { if (!M || !from) return ""; if (M.engines.some(function (e) { return e.id === from; })) return from; return M.from[from] || ""; }
  function took(ms) { return W.MeridianDiagram ? W.MeridianDiagram.took(ms) : Math.round(ms) + " ms"; }

  /* the asks of this page: a start is kept until its end takes its place */
  function heard(e) {
    if (e.state === "started") { log.push({ id: e.id, engine: e.engine, ask: e.ask, from: e.from, at: Date.now(), state: "running", ms: 0, why: "" }); if (log.length > KEEP) log.shift(); }
    else {
      var x = null; for (var i = log.length - 1; i >= 0; i--) if (log[i].id === e.id) { x = log[i]; break; }
      if (!x) { x = { id: e.id, engine: e.engine, ask: e.ask, from: e.from, at: Date.now() }; log.push(x); if (log.length > KEEP) log.shift(); }
      x.state = e.state; x.ms = e.ms; x.why = e.why || ""; x.end = Date.now();
    }
    if (view) draw();
  }
  if (W.MeridianEngines && W.MeridianEngines.listen) W.MeridianEngines.listen(heard);

  function data() { try { var d = W.MeridianData; return d && String(d.available()) === "1" ? d : null; } catch (e) { return null; } }
  /* Core's Board as Core published it; Core's own page asks Core for it */
  function readBoard() {
    var d = data();
    try { var o = d ? JSON.parse(d.get("board", "state") || "null") : null; if (o && Array.isArray(o.facts)) { facts = o.facts; factsAt = Date.now(); } } catch (e) { /* what was read before stays */ }
    if (APP === "core" && W.MeridianCore && typeof W.MeridianCore.start === "function" && Date.now() - factsAt > 30000) {
      factsAt = Date.now(); var cb = "meridianMapBoard";
      W[cb] = function (j) { try { var b = JSON.parse(j); if (b && Array.isArray(b.facts)) { facts = b.facts; draw(); } } catch (e) { } };
      try { W.MeridianCore.start("board.state", "{}", cb); } catch (e) { }
    }
  }
  /* the jobs Core runs now for the other apps */
  function readOthers() {
    var d = data(); others = []; if (!d) return;
    Object.keys(NAMES).forEach(function (a) {
      if (a === APP) return;
      try {
        var o = JSON.parse(d.list("port.tlm.work." + a) || "{}");
        Object.keys(o).forEach(function (k) { var r = JSON.parse(o[k]).data; if (r && r.state === "running") others.push({ app: a, engine: r.kind === "termux" ? "run" : r.route && r.route.job ? "models" : "", job: r.route && r.route.job || "", port: r.route && r.route.port || 0, kind: String(r.kind || "") }); });
      } catch (e) { }
    });
  }
  function boardOf(st) { return (facts || []).filter(function (f) { return f && f.owner === st; }); }
  var WORST = ["failed", "missing", "degraded", "old", "unknown", "off", "working", "ok"];
  function stateOf(st) {
    var fs = boardOf(st); if (!fs.length) return null;
    return fs.slice().sort(function (a, b) { return WORST.indexOf(a.state) - WORST.indexOf(b.state); })[0];
  }

  /* one engine as it stands now, from this app */
  function look(e) {
    var ids = [], here = (M.here[APP] || []), on = 0, core = 0, away = {};
    e.parts.forEach(function (p) { ids = ids.concat(p[1]); });
    ids.forEach(function (s) { var home = (M.stations[s] || [])[1]; if (here.indexOf(s) >= 0 || home === APP) on++; else if (home === "core") core++; else away[home] = (away[home] || 0) + 1; });
    var mine = log.filter(function (x) { return x.engine === e.id; }), last = mine[mine.length - 1];
    var runs = W.MeridianSteps ? W.MeridianSteps.runs().filter(function (r) { return RUNS[String(r.engine).split(":")[0]] === e.id; }) : [];
    var busy = mine.filter(function (x) { return x.state === "running"; }), run = runs.filter(function (r) { return !r.end; })[0], far = others.filter(function (o) { return o.engine === e.id; });
    var words = busy.length ? "answers: " + busy.map(function (x) { return x.ask; }).join(", ") : run ? "works: " + run.engine : far.length ? "works for " + far.map(function (o) { return NAMES[o.app]; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(", ") : "";
    var bad = !words && last && last.state !== "done" && last.state !== "running" ? last : null, badRun = !words && !bad && runs[0] && runs[0].end && !runs[0].ok ? runs[0] : null;
    return { id: e.id, all: ids, on: on, core: core, away: away, mine: mine, runs: runs, far: far, last: last,
      state: words ? "running" : bad || badRun ? "failed" : mine.length || runs.length ? "done" : "",
      now: words || (bad ? "last ask: " + (bad.state === "refused" ? "not on this page" : bad.state) : badRun ? "last run failed" : mine.length ? mine.length + (mine.length === 1 ? " ask" : " asks") + " answered" : runs.length ? "last run done" : "not asked yet") };
  }
  /* the engines by what they are good for */
  var PLAIN = { aurora: ["Talks with you", "Hears and reads what you want, and sends it to the right part."], models: ["Runs the AI models", "Picks the model for each job, starts it and measures its speed."],
    knowledge: ["Knows and remembers", "Finds what was learned before, so a model does not have to guess."], build: ["Writes programs", "Turns your words into code and tests it before you get it."],
    repair: ["Repairs code", "Reads the error, finds the cause and keeps only a repair that passed."], run: ["Runs commands", "Works in Termux and in the sandbox, with limits."],
    media: ["Makes pictures", "Pictures, icons, diagrams and animations, checked before you see them."], research: ["Reads the web and files", "Pages and PDFs as clean text with their source."],
    phone: ["Reads and tunes the phone", "Heat, memory, speed, and the few things it may change."], lab: ["Works on Android itself", "Drivers, images and virtual machines, tried here."], assurance: ["Keeps Meridian healthy", "Finds faults, repairs what it can and says what needs you."] };
  var ORDER = ["aurora", "models", "knowledge", "build", "repair", "run", "media", "research", "phone", "lab", "assurance"], opened = "";
  function title(id) { return (PLAIN[id] || [id])[0]; }
  function who(from) { var e = engineOf(from); return e ? title(e) : from ? String(from) : NAMES[APP] || "This app"; }
  function about(engine, ask) { var a = M.asks.filter(function (x) { return x[0] === engine && x[1] === ask; })[0]; return a ? a[2] : ask; }
  function bad(L) { return L.all.map(function (s) { var f = stateOf(s); return f && ["failed", "missing", "degraded"].indexOf(f.state) >= 0 ? [(M.stations[s] || [s])[0], f] : null; }).filter(Boolean); }

  /* what goes on now, then what went on last: from whom, to whom, about what, how it ended */
  function now() {
    var out = [];
    others.forEach(function (o) { out.push({ on: true, from: NAMES[o.app], to: o.job ? "Runs the AI models" : "Runs commands", what: o.job ? "a model works for " + o.job + (o.port ? " on port " + o.port : "") : "a job in Termux", end: "" }); });
    if (W.MeridianSteps) W.MeridianSteps.runs().filter(function (r) { return !r.end; }).forEach(function (r) { var l = r.steps[r.steps.length - 1]; out.push({ on: true, from: NAMES[APP] || "This app", to: r.engine, what: l ? l.title + (l.live ? ", " + l.live : "") : r.title, end: "" }); });
    log.slice().reverse().forEach(function (x) { out.push({ on: x.state === "running", from: who(x.from), to: title(x.engine), what: about(x.engine, x.ask), end: x.state === "running" ? "" : x.state === "done" ? took(x.ms) : (x.state === "refused" ? "not on this page" : x.state) + (x.why ? ": " + x.why : ""), bad: x.state !== "running" && x.state !== "done" }); });
    return out.sort(function (a, b) { return b.on - a.on; }).slice(0, 5);
  }
  function rows() {
    var up = !!data() || APP === "core";
    return ORDER.map(function (id) {
      var e = M.engines.filter(function (x) { return x.id === id; })[0], L = look(e), b = up ? bad(L) : [], seen = L.all.some(function (s) { return !!stateOf(s); });
      var st = L.state === "running" ? ["run", "Working"] : L.state === "failed" ? ["bad", "Failed last time"] : b.length ? ["warn", b.length === 1 ? "One part is out" : b.length + " parts are out"] : !up ? ["", ""] : seen || L.state === "done" ? ["ok", "Ready"] : ["", "Not checked yet"];
      return { id: id, title: title(id), good: (PLAIN[id] || ["", e.what])[1], dot: st[0], word: st[1], bad: b, look: L, page: e.page };
    });
  }
  function label(p) { return !p.app || p.app === APP ? "Open" : "Open in " + NAMES[p.app]; }
  function detail(r) {
    var h = "<p>" + esc(r.good) + "</p>", l = r.look.last, run = r.look.runs[0];
    if (r.bad.length) h += r.bad.slice(0, 4).map(function (x) { return '<p class="bad"><b>' + esc(x[0]) + "</b> " + esc(x[1].words || x[1].state) + "</p>"; }).join("");
    if (l && l.end) h += "<p><b>Last asked for</b> " + esc(about(l.engine, l.ask)) + " " + esc(l.state === "done" ? "(" + took(l.ms) + ")" : "(" + l.state + (l.why ? ": " + l.why : "") + ")") + "</p>";
    if (run) h += '<button type="button" class="msm-b" data-msm-run="' + esc(run.id) + '">See the last run, step by step</button>';
    return h + '<button type="button" class="msm-b go" data-msm-go="' + r.id + '">' + esc(label(r.page)) + "</button>";
  }
  var CSS = ".msm{--g-a:var(--u-a,var(--mf-a,var(--th-accent,#4fd1ff)));--g-bg:var(--u-bg,var(--mf-bg,var(--th-bg,#04060b)));--g-fg:var(--u-fg,var(--th-text,#d6e2f2));--g-mut:var(--u-mut,var(--mf-mut,var(--th-muted,#8b97ad)));--g-line:var(--u-line2,var(--mf-line2,rgba(110,170,255,.28)));--g-bad:var(--u-bad,var(--mf-bad,#ff6b6b));--g-ok:var(--u-ok,var(--mf-ok,#5ee6a8));"
    + "position:fixed;inset:0;z-index:2147482710;display:flex;flex-direction:column;background:var(--g-bg);color:var(--g-fg);font:400 14px/1.4 system-ui,sans-serif;padding:calc(10px + env(safe-area-inset-top,0px)) 16px calc(10px + env(safe-area-inset-bottom,0px))}.msm button{font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;-webkit-tap-highlight-color:transparent}.msm button:focus-visible{outline:2px solid var(--g-a)}"
    + ".msm-top{display:flex;align-items:center}.msm-top h2{flex:1;margin:0;font-size:19px;font-weight:650}.msm .msm-x{width:44px;height:44px;text-align:center;font-size:20px;color:var(--g-mut)}.msm-body{flex:1;overflow-y:auto;min-height:0}.msm h3{margin:12px 0 4px;font-size:13px;font-weight:600;color:var(--g-mut)}.msm-dot{flex:none;width:9px;height:9px;border-radius:50%;background:var(--g-line)}.msm-dot.ok{background:var(--g-ok)}.msm-dot.warn{background:#ffc857}.msm-dot.bad{background:var(--g-bad)}.msm-dot.run{background:var(--g-a);box-shadow:0 0 0 4px color-mix(in srgb,var(--g-a) 25%,transparent)}"
    + ".msm-no{margin:10px 0 0;color:#ffc857}.msm-now{padding:8px 0;border-top:1px solid color-mix(in srgb,var(--g-line) 50%,transparent);display:grid;grid-template-columns:1fr auto;gap:0 10px}.msm-now b{font-weight:550}.msm-now i{font-style:normal;color:var(--g-a);padding:0 5px}.msm-now time{color:var(--g-mut);font-size:12.5px;white-space:nowrap}.msm-now span{grid-column:1/-1;color:var(--g-mut);font-size:13px}.msm-now.on{border-left:2px solid var(--g-a);padding-left:10px}.msm-now.no span{color:var(--g-bad)}"
    + ".msm .msm-row{display:flex;align-items:center;gap:11px;width:100%;min-height:44px;border-top:1px solid color-mix(in srgb,var(--g-line) 50%,transparent)}.msm-row b{flex:1;font-weight:550}.msm-row small{color:var(--g-mut);font-size:12.5px}.msm-more{padding:0 0 12px 20px}.msm-more p{margin:0 0 7px;color:var(--g-mut)}.msm-more p b{color:var(--g-fg);font-weight:550}.msm-more p.bad b{color:var(--g-bad)}.msm .msm-b{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;margin:2px 8px 0 0;border:1px solid var(--g-line);border-radius:10px;font-weight:550}.msm .msm-b.go{border-color:var(--g-a);color:var(--g-a)}";
  function html() {
    var n = now(), R = rows(), on = n.filter(function (x) { return x.on; }).length;
    return '<div class="msm-top"><h2>What Meridian does</h2><button type="button" class="msm-x" data-msm-x="1" aria-label="Close">×</button></div><div class="msm-body"><h3>' + (on ? "Now" : n.length ? "Nothing runs now. Before that" : "Nothing runs now") + "</h3>"
      + n.map(function (x) { return '<div class="msm-now' + (x.on ? " on" : x.bad ? " no" : "") + '"><div><b>' + esc(x.from) + "</b><i>→</i><b>" + esc(x.to) + "</b></div><time>" + esc(x.on ? "working" : x.bad ? "" : x.end) + "</time><span>" + esc(x.what + (x.bad ? " (" + x.end + ")" : "")) + "</span></div>"; }).join("")
      + (data() || APP === "core" ? "" : "<p class=\"msm-no\">Core does not answer now, so how its parts stand is not known. Open Meridian Core.</p>") + "<h3>What it can do</h3>" + R.map(function (r) { var is = opened === r.id; return '<button type="button" class="msm-row" data-msm-row="' + r.id + '" aria-expanded="' + is + '"><i class="msm-dot ' + r.dot + '"></i><b>' + esc(r.title) + "</b><small>" + esc(r.word) + "</small></button>" + (is ? '<div class="msm-more">' + detail(r) + "</div>" : ""); }).join("") + "</div>";
  }
  function draw() { if (!view) return; var h = html(); if (h === view.__was) return; view.__was = h; var b = view.querySelector(".msm-body"), y = b ? b.scrollTop : 0; view.innerHTML = h; b = view.querySelector(".msm-body"); if (b) b.scrollTop = y; }
  function again() { readBoard(); readOthers(); draw(); }
  function close() { if (view) { view.remove(); view = null; } if (tick) { tick.stop(); tick = null; } }
  function open() {
    if (!M || !D || !D.body) return false;
    if (view) return true;
    if (!D.getElementById("meridian-sysmap-css")) { var s = D.createElement("style"); s.id = "meridian-sysmap-css"; s.textContent = CSS; (D.head || D.documentElement).appendChild(s); }
    if (W.MeridianSteps && W.MeridianSteps.isOpen && W.MeridianSteps.isOpen()) W.MeridianSteps.close();
    view = D.createElement("div"); view.className = "msm"; view.setAttribute("role", "dialog"); view.setAttribute("aria-label", "What Meridian does"); view.addEventListener("click", tap); D.body.appendChild(view);
    opened = ""; readBoard(); readOthers(); draw();
    if (!tick) tick = W.MeridianClock.every(4, function () { if (!D.hidden) again(); }, { name: "shell.sysmap" });
    return true;
  }
  function tap(ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("button") : null; if (!b) return;
    if (b.hasAttribute("data-msm-x")) return close();
    if (b.hasAttribute("data-msm-row")) { var id = b.getAttribute("data-msm-row"); opened = opened === id ? "" : id; return draw(); }
    if (b.hasAttribute("data-msm-run")) { var r = b.getAttribute("data-msm-run"); close(); if (W.MeridianSteps) W.MeridianSteps.open(r); return; }
    if (b.hasAttribute("data-msm-go")) go(b.getAttribute("data-msm-go"));
  }
  /* to the page an engine lives on: this app's own way (MeridianShortcut's table), or the other app opened there */
  function go(id) {
    var e = M.engines.filter(function (x) { return x.id === id; })[0]; if (!e || !e.page) return;
    if (!e.page.app || e.page.app === APP) { close(); if (!W.MeridianShortcut || !W.MeridianShortcut.go(e.page.go)) told("This page could not be opened from here. Look for " + e.page.label + "."); return; }
    var A = W.MeridianApps, pkg = PKG[e.page.app], said = "";
    try { said = A ? A.installed(pkg) ? String(A.open(pkg, e.page.go)) : "Meridian " + NAMES[e.page.app] + " is not on this phone." : ""; } catch (x) { said = ""; }
    if (said !== "ok") told(said || "Open Meridian " + e.page.label + ": this page has no way to open another app.");
  }
  function told(t) { var toast = null; try { toast = MeridianPage.need("app.toast"); } catch (e) { toast = null; } if (typeof toast === "function") toast(t); }
  if (D && D.addEventListener) D.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("[data-sysmap]") : null; if (!b) return;
    ev.preventDefault(); ev.stopPropagation(); open();
  }, true);

  W.MeridianSystemMap = { open: open, close: close, rows: function () { return M ? rows() : []; }, now: now, html: html, show: function (id) { opened = id; }, refresh: again, asks: function () { return log.slice(); } };
})(window);
