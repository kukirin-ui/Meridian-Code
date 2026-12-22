/* MERIDIAN_SYSMAP  meridian-sysmap.js: the system map, the same in every app.

   The eleven engines, live: which of their parts this app has on its page, which run in Core or in another app, who asks
   whom, and what works now. The picture is media/diagram's (its kind "engines"); what is drawn comes from:

     MERIDIAN_ENGINE_MAP     the engines, their parts, asks and pages (meridian-enginemap.js, written by tools/gen/enginemap.py)
     MeridianEngines.listen  every ask on this page as it starts and ends (kernel/page), never what was asked or answered
     MeridianSteps.runs      the runs on this page's work steps (front/steps)
     tlm.work.<app>          what works in the other apps (Core's record of each app's jobs)
     board                   what Core's own look says about a part (care/pulse, the Board); a part nobody looked at is said
                             to be unknown, never fine

     MeridianSystemMap.open()           the map; a tap on an engine opens what it does, its parts with their state, its last
                                        asks and the button to the page it lives on
     MeridianSystemMap.picture()        the map as a diagram (media/diagram's JSON); tests use it
     any button with data-sysmap opens it

   Nothing is drawn or read while the map is closed or the page hidden; the asks are only counted (the last 80 are kept). */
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
  function whereWords(L) {
    var out = []; if (L.on) out.push(L.on + " here"); if (L.core) out.push(L.core + " in Core");
    Object.keys(L.away).sort().forEach(function (a) { out.push(L.away[a] + " in " + (NAMES[a] || a)); });
    return out.join(" · ");
  }

  function picture() {
    if (!M) return null;
    var t = Date.now(), up = !!data() || APP === "core", ents = [], rels = {}, looks = {};
    M.engines.forEach(function (e) { looks[e.id] = look(e); });
    function rel(a, b, state) { var k = a + ">" + b, r = rels[k] = rels[k] || { id: k, from: a, to: b, kind: "asks", state: "idle" }; if (state && (r.state === "idle" || state === "running")) r.state = state; }
    M.asks.forEach(function (a) { a[3].forEach(function (from) { rel(from, a[0]); }); });
    log.forEach(function (x) {
      var from = engineOf(x.from), lit = x.state === "running" ? "running" : t - (x.end || 0) < FRESH ? (x.state === "done" ? "done" : "failed") : "";
      if (from && from !== x.engine) rel(from, x.engine, lit);
    });
    var works = others.length ? others.map(function (o) { return NAMES[o.app] + (o.job ? ": model for " + o.job + (o.port ? " on " + o.port : "") : o.kind === "termux" ? ": a Termux job" : ": a job"); }) : [];
    ents.push({ id: "app", wide: true, label: (NAMES[APP] || "This app") + ", as it is now", state: others.length ? "running" : "", sub: [{ s: up ? "Core answers" : "Core does not answer: what runs there is not known", tone: up ? "ok" : "warn" }, { s: works.length ? "In the other apps: " + works.slice(0, 3).join("; ") + (works.length > 3 ? " and " + (works.length - 3) + " more" : "") : up ? "Nothing works in the other apps" : "The other apps' work is not known" }],
      detail: { words: "Each box is an engine. A line between two is a way one asks the other; it lights up while an ask is on it and stays green or red for " + FRESH / 1000 + " seconds after.\n\nA dashed box has no part on this page." } });
    M.engines.forEach(function (e) {
      var L = looks[e.id];
      ents.push({ id: e.id, label: e.name, state: L.state, off: !L.on, sub: [{ s: whereWords(L), max: 3 }, { s: L.now, tone: L.state === "running" ? "accent" : L.state === "failed" ? "bad" : L.state === "done" ? "ok" : "muted", max: 2 }],
        detail: { state: L.now, html: panel(e, L), words: "", act: e.page ? { id: e.id, label: label(e) } : null } });
    });
    return { schemaVersion: 1, kind: "engines", title: "System map", producer: "sysmap", entities: ents, relations: Object.keys(rels).sort().map(function (k) { return rels[k]; }), unknown: [], findings: [], limits: [] };
  }
  function label(e) { var here = !e.page.app || e.page.app === APP; return here ? "Open " + e.page.label.replace(/^[A-Za-z]+, /, "") : "Open in " + e.page.label; }
  /* what an engine is, in words */
  function panel(e, L) {
    var up = !!data() || APP === "core", here = M.here[APP] || [], h = "<small>" + esc(e.what) + "</small>";
    if (L.far.length) h += "<h4>Now, in the other apps</h4><small>" + L.far.map(function (o) { return esc(NAMES[o.app] + (o.job ? ": " + o.job + (o.port ? " on port " + o.port : "") : ": a Termux job")); }).join("<br>") + "</small>";
    var asks = M.asks.filter(function (a) { return a[0] === e.id; });
    if (asks.length) h += "<h4>What it answers</h4>" + asks.map(function (a) { var has = false; try { has = W.MeridianEngines.has(a[0], a[1]); } catch (x) { } return "<small><b>" + esc(a[1]) + "</b>: " + esc(a[2]) + ". " + (has ? "Answers on this page." : "Not on this page.") + (a[3].length ? " Asked by " + esc(a[3].join(", ")) + "." : "") + "</small>"; }).join("");
    else h += "<h4>What it answers</h4><small>No other engine asks it yet; its pages use it directly.</small>";
    if (L.mine.length) h += "<h4>Last asks</h4>" + L.mine.slice(-6).reverse().map(function (x) { return "<small>" + esc(x.ask + (x.from ? " for " + x.from : "") + ": " + x.state + (x.end ? ", " + took(x.ms) : "") + (x.why ? ". " + x.why : "")) + "</small>"; }).join("");
    if (L.runs.length) h += "<h4>Last work here</h4>" + L.runs.slice(0, 4).map(function (r) { return '<button type="button" class="mdg-btn" data-act="run:' + esc(r.id) + '" style="display:block;width:100%;text-align:left;margin:4px 0">' + esc(r.engine + ": " + r.title + " · " + (r.end ? (r.ok ? "done" : "failed") : "working")) + "</button>"; }).join("");
    h += "<h4>Its parts</h4>" + e.parts.map(function (p) {
      return "<small><b>" + esc(p[0]) + "</b></small>" + p[1].map(function (s) {
        var st = M.stations[s] || [s, ""], f = stateOf(s), at = here.indexOf(s) >= 0 ? "on this page" : st[1] === APP ? "in this app" : st[1] === "core" ? "in Core" : "in " + (NAMES[st[1]] || "another app");
        return '<small class="mdg-st">' + esc(st[0]) + " · " + esc(at) + " · " + (f ? '<span class="mdg-l t-' + (f.state === "ok" || f.state === "working" ? "ok" : f.state === "failed" || f.state === "missing" ? "bad" : "warn") + '" style="display:inline">' + esc(f.state) + "</span>" + (f.words && f.state !== "ok" ? ": " + esc(f.words) : "") : up ? "nobody looked at it: not known" : "not known without Core") + "</small>";
      }).join("");
    }).join("");
    return h;
  }

  function draw() { if (view) view.update(picture()); }
  function again() { readBoard(); readOthers(); draw(); }
  function open() {
    var Dg = W.MeridianDiagram;
    if (!M || !Dg || typeof Dg.open !== "function") return false;
    readBoard(); readOthers();
    if (W.MeridianSteps && W.MeridianSteps.isOpen && W.MeridianSteps.isOpen()) W.MeridianSteps.close();
    view = Dg.open(picture(), { onAct: act, onClose: function () { view = null; if (tick) { tick.stop(); tick = null; } } });
    if (!tick) tick = W.MeridianClock.every(4, again, { name: "shell.sysmap" });
    return true;
  }
  /* to the page an engine lives on: this app's own way (MeridianShortcut's table), or the other app opened there */
  function act(id, me) {
    if (/^run:/.test(id)) { me.close(); if (W.MeridianSteps) { if (W.MeridianSteps.diagram) W.MeridianSteps.diagram(id.slice(4)); } return; }
    var e = M.engines.filter(function (x) { return x.id === id; })[0]; if (!e || !e.page) return;
    if (!e.page.app || e.page.app === APP) { me.close(); if (!W.MeridianShortcut || !W.MeridianShortcut.go(e.page.go)) told("This page could not be opened from here. Look for " + e.page.label + "."); return; }
    var A = W.MeridianApps, pkg = PKG[e.page.app], said = "";
    try {
      if (A && !A.installed(pkg)) { told("Meridian " + NAMES[e.page.app] + " is not on this phone. Core's Apps page has it."); return; }
      said = A ? String(A.open(pkg, e.page.go)) : "";
    } catch (x) { said = ""; }
    if (said === "ok") return;
    if (said) { told(said); return; }
    told("Open Meridian " + e.page.label + ": this page has no way to open another app.");
  }
  function told(t) {
    var el = D.querySelector("#mdg .mdg-ev"); if (el) { el.textContent = t; return; }
    var toast = null; try { toast = MeridianPage.need("app.toast"); } catch (e) { toast = null; }
    if (typeof toast === "function") toast(t);
  }
  if (D && D.addEventListener) D.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("[data-sysmap]") : null; if (!b) return;
    ev.preventDefault(); ev.stopPropagation(); open();
  }, true);

  W.MeridianSystemMap = { open: open, picture: picture, engines: function () { return M ? M.engines.map(look) : []; }, refresh: again, asks: function () { return log.slice(); } };
})(window);
