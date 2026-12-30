/* MERIDIAN_STEPS  meridian-steps.js: what an engine is doing, as it does it, in one sheet for the whole family.

   The Fixer, the Lab, Code on request, the Coder and Media each say their steps here. Every call to Core or a model
   that goes through MeridianJobs while a run is open is a step of that run by itself (Jobs says it, not the engine).
   A small pill shows while a run works and for a while after it ends; a tap opens the sheet: one row per step, what it
   is (model, tool, check, file, search, Core, note), how long it took, what failed and why. Tap a row for its words.

   window.MeridianSteps
     begin(engine, title) -> run         a run starts; run.step(kind, title, detail) -> id, run.done(id, ok, detail),
                                         run.note(title, detail, ok) (an instant step), run.end(ok, summary), run.id,
                                         run.progress(id, words[, fraction]) (a running step's live words: "7.1 / 112.0 MB
                                         · 6 %", shown on the pill, never kept in its detail; the fraction, or the "N %" in
                                         the words, fills the thin bar along the top of every app while it runs)
                                         The last argument of step, done and note may say more, for the diagram of the run:
                                         { lane: the stage it belongs to, engine: the engine that did it, judged: true |
                                         false (what a check said), undone: true (it was put back), by, diff, out, cards: [ids] }
     begin(engine, title, { parent })     a run that is a part of another one (its id): its steps are drawn inside that run
     begin(engine, title, { quiet: true })  work its own page already shows (a chat answer, a console command): on the sheet and
                                         in the diagram, but no pill, no notification and no line in the family's log; the page
                                         keeps the last 4 of these, so they never push the other work out
     work(engine, title, kind, more, o)   a run of one step: { run, step, progress(words, fraction), end(ok, words, summary, more) }
     run.holds(engine)                    runs of that engine that begin while this one is the only one that works are its parts
     current()                            the run that is working when exactly one is; null otherwise (Jobs uses it)
     runs()                               the last runs, newest first (copies)
     open(runId?) / close()               the sheet (the newest run when no id)
     html(run)                            the sheet's rows for a run (a string; tests and other pages use it)
     KINDS                                the step kinds
     run.flow(fn)                         the engine's own live picture: fn() -> a flow spec (front/shell MeridianDeck.flow);
                                          without it the sheet draws one from the steps themselves
     flowSpec(runId?)                     the spec the sheet draws for a run (tests and other pages use it)
     forget(runId?)                       takes an ended run off the sheet (no id: every ended run); a working run stays
     listen(fn)                           fn(what, run) when a run begins, ends or is forgotten (what: "begin" | "end" |
                                          "forget"; run: a copy, or null)
     extra({ html(), click(target) })     one more part at the foot of the sheet, under the run (front/shell Meridian Watch
                                          puts the family's log there, so "what is happening" is one sheet in every app);
                                          click(target) answers true when the tap was its own

   The molecule: above the rows, the run on the knowledge tree's graph (MeridianDeck.flow, reached as shell.deck): a
   chain of big balls, each a stretch of the run's steps of one kind (violet: a model; teal: the system: tools, checks,
   files, search, Core), the steps hanging on it (green passed, red failed, gold running), so every engine that says
   its steps here (the Fixer, the Lab, Code on request, the Coder, Media) is drawn the same way, live.

   Nothing is kept on the phone and nothing is sent anywhere: the steps live in this page while it is open. */
(function (W) {
  "use strict";
  if (W.MeridianSteps) return;
  var D = W.document || null;
  var KINDS = ["model", "tool", "check", "file", "search", "core", "note"];
  var MAX_RUNS = 12, MAX_STEPS = 400, LINGER = 30000, STALE = 10 * 60000;
  /* how long the pill still stands after the end: a glance for a good one, longer for one that failed (the sheet keeps them all) */
  function stays(r) { return r.ok === false ? 12000 : 4000; }
  var listeners = [], extraPart = null;
  function tell(what, r) { listeners.slice().forEach(function (f) { try { f(what, r ? copy(r) : null); } catch (e) { } }); }
  var barEl = null, barFill = null;
  var runs = [], seq = 0, openId = "", pillEl = null, sheetEl = null, styled = false, tick = 0, paintT = 0, expanded = {}, flows = {}, flowView = null, flowRun = "", flowSig = "";

  function now() { return Date.now(); }
  function str(x, n) { return x == null ? "" : String(x).slice(0, n || 4000); }
  function find(r, id) { for (var i = r.steps.length - 1; i >= 0; i--) if (r.steps[i].id === id) return r.steps[i]; return null; }
  function byId(id) { for (var i = 0; i < runs.length; i++) if (runs[i].id === id) return runs[i]; return null; }
  /* a run that has said nothing for ten minutes and never ended stopped reporting (its page went away or it threw) */
  function live(r) { return !r.end && now() - r.last < STALE; }

  function begin(engine, title, o) {
    var alone = runs.filter(live), up = o && o.parent ? byId(String(o.parent)) : alone.length === 1 && alone[0].holds && alone[0].holds.indexOf(String(engine)) >= 0 ? alone[0] : null;
    var r = { id: "run-" + (++seq), engine: str(engine, 40) || "Work", title: str(title, 200), t0: now(), last: now(), end: 0, ok: null, summary: "", steps: [] };
    if (up && !up.end) r.parent = up.id;
    if (o && o.quiet) {
      r.quiet = true;
      runs.filter(function (x) { return x.quiet && x.end; }).slice(3).forEach(function (x) { runs.splice(runs.indexOf(x), 1); });
    }
    runs.unshift(r); if (runs.length > MAX_RUNS) runs.pop();
    if (!r.quiet) askOnce();
    changed(); notice(); if (!r.quiet) tell("begin", r);
    return handle(r);
  }

  /* ---------------------------------------------------------------- long work in a notification (front/shell RunNotice)
     The newest run goes to Android as it changes; Android shows it only while the app is not on screen. total(n): the
     steps the engine expects, for a bar; onStop(fn): the engine can stop, so the notification has Stop. */
  var stops = {};
  /* J7 a light feel: a tap on the pill, a confirm when a run ends well, a reject when it fails (the app's phone bridge;
     Android's own touch-feedback setting decides whether it is felt) */
  function feel(kind) {
    var P = W.MeridianPhone; if (!P) return;
    try { if (kind && typeof P.hapticKind === "function") P.hapticKind(kind); else if (typeof P.haptic === "function") P.haptic(); } catch (e) { }
  }
  function noticeOf(r) {
    if (!r) return "";
    var last = r.steps.length ? r.steps[r.steps.length - 1] : null;
    return JSON.stringify({ engine: r.engine, title: r.title, step: last ? (last.title || last.kind) : "", done: r.steps.filter(function (s) { return !!s.end; }).length,
      total: r.total || 0, ended: !!r.end, ok: r.ok === true, summary: r.summary || "", stop: !r.end && typeof stops[r.id] === "function" });
  }
  /* Work goes on when the owner leaves the app (a message, another app): while a run works, Core keeps this app awake (the
     lease: bus/link Lease.java; Android neither freezes it nor is its page paused). Asked as the run begins, renewed every
     minute, let go when the last one ends. Before, only the Auto feed asked, and the Coder, the Fixer and Media stood still
     about ten seconds after the app was left. */
  var leased = 0, leaseBeat = null;
  function feed() {   /* Parallel's Auto feed between two cases */
    try { var A = W.MeridianPage && W.MeridianPage.need("autofeed"), s = A && A.status && A.status(); return s && s.running ? { engine: "Auto feed", title: "case " + ((s.done || 0) + 1) } : null; } catch (e) { return null; }
  }
  /* again: say it anew, although it was said a moment ago; -> is there work of this app's own */
  function keepOn(again) {
    if (again === true) leased = 0;
    var K = W.MeridianWork, r = runs.filter(live)[0] || feed(); if (!K || typeof K.lease !== "function" || W.MERIDIAN_APP === "core") return false;
    if (r) {
      if (now() - leased < 45000) return true;
      leased = now(); try { K.lease(true, r.engine + (r.title ? ": " + r.title.slice(0, 60) : "")); } catch (e) { }
      if (!leaseBeat && W.MeridianClock) leaseBeat = W.MeridianClock.every(60, keepOn, { name: "steps.lease", hidden: true });
      return true;
    }
    if (leaseBeat) { leaseBeat.stop(); leaseBeat = null; }
    /* not while the bus works for another app: the app has one lease */
    if (leased) { leased = 0; if (!(W.MeridianBus && W.MeridianBus.reaching && W.MeridianBus.reaching())) try { K.lease(false, ""); } catch (e) { } }
    return false;
  }
  function notice() {
    keepOn();
    var N = W.MeridianRunNotice; if (!N || typeof N.run !== "function") return;
    try { N.run(noticeOf(runs.filter(function (r) { return !r.quiet; })[0] || null)); } catch (e) { }
  }
  /* the first run on this phone: Android 13+ asks whether Meridian may show notifications, after one sentence why */
  function askOnce() {
    var N = W.MeridianRunNotice; if (!N || typeof N.ask !== "function") return;
    var k = "meridian.steps.asked", ls = null; try { ls = W.localStorage; if (ls && ls.getItem(k)) return; if (ls) ls.setItem(k, "1"); } catch (e) { }
    var toast = null; try { toast = W.MeridianPage && W.MeridianPage.need("app.toast"); } catch (e) { toast = null; }
    try { if (typeof toast === "function") toast("So you can follow long work after you leave the app, Meridian asks to show notifications."); } catch (e) { }
    try { N.ask(); } catch (e) { }
  }
  /* Stop in the notification: the newest run that is still working, if its engine can stop */
  function stopNewest() {
    for (var i = 0; i < runs.length; i++) if (!runs[i].end) { var f = stops[runs[i].id]; if (typeof f === "function") { try { f(); } catch (e) { } return true; } return false; }
    return false;
  }
  /* what a step may say about itself besides its words; anything else is left out, and nothing is guessed */
  var MORE = { lane: 60, engine: 30, by: 80, diff: 8000, out: 8000 };
  function add(s, m) {
    if (!m || typeof m !== "object") return;
    Object.keys(MORE).forEach(function (k) { if (m[k] != null && m[k] !== "") s[k] = str(m[k], MORE[k]); });
    if (typeof m.judged === "boolean") s.judged = m.judged;
    if (m.undone === true) s.undone = true;
    if (Array.isArray(m.cards)) s.cards = m.cards.slice(0, 12).map(function (c) { return str(c && c.id || c, 120); });
    if (m.within) s.within = true;
  }
  function handle(r) {
    var h = {
      id: r.id,
      step: function (kind, title, detail, more) {
        if (r.end) return "";
        var s = { id: r.id + "-" + (++r.n || (r.n = 1)), kind: KINDS.indexOf(kind) >= 0 ? kind : "note", title: str(title, 200), detail: str(detail), t0: now(), end: 0, ok: null };
        add(s, more);
        r.steps.push(s); if (r.steps.length > MAX_STEPS) r.steps.shift();
        r.last = s.t0; changed(); notice(); return s.id;
      },
      done: function (id, ok, detail, more) {
        var s = find(r, id); if (!s || s.end) return;
        s.end = now(); s.ok = ok !== false; r.last = s.end;
        if (detail != null && detail !== "") s.detail = s.detail ? s.detail + "\n" + str(detail) : str(detail);
        add(s, more);
        changed(); notice();
      },
      note: function (title, detail, ok, kind, more) { var id = h.step(kind || "note", title, detail, more); h.done(id, ok); return id; },
      progress: function (id, words, fraction) {
        var s = find(r, id); if (!s || s.end) return;
        var w = str(words, 80), m = /(?<!\d)(\d+(?:\.\d+)?)\s*%/.exec(w);
        var f = typeof fraction === "number" && isFinite(fraction) ? fraction : m ? Number(m[1]) / 100 : null;
        f = f === null ? null : Math.max(0, Math.min(1, f));
        if (w === s.live && f === s.frac) return;
        s.live = w; s.frac = f; changed();
      },
      end: function (ok, summary) {
        if (r.end) return;
        r.end = now(); r.ok = ok !== false; r.summary = str(summary, 600);
        r.steps.forEach(function (s) { if (!s.end) { s.end = r.end; s.ok = null; s.cut = true; } });
        delete stops[r.id]; learn(r);
        if (!r.quiet) feel(r.ok ? "done" : "failed");
        changed(); notice(); if (!r.quiet) tell("end", r);
      },
      total: function (n) { n = Number(n) | 0; r.total = n > 0 ? n : 0; notice(); return h; },
      onStop: function (fn) { if (typeof fn === "function" && !r.end) stops[r.id] = fn; notice(); return h; },
      holds: function (engine) { (r.holds = r.holds || []).push(String(engine)); return h; },
      running: function () { return !r.end; },
      flow: function (fn) { if (typeof fn === "function") { flows[r.id] = fn; changed(); } return h; }
    };
    return h;
  }
  function work(engine, title, kind, more, o) {
    var r = begin(engine, title, o), id = r.step(kind || "tool", title, "", more);
    return { run: r, step: id, progress: function (w, f) { r.progress(id, w, f); },
      end: function (ok, words, summary, m) { r.done(id, ok, words, m); r.end(ok, summary || (ok === false ? String(words || "").split("\n")[0] : "")); } };
  }
  /* a run whose part is working is not the one that works: its part is */
  function current() { var a = runs.filter(live), w = a.filter(function (r) { return !a.some(function (c) { return c.parent === r.id; }); }), loud = w.filter(function (r) { return !r.quiet; }); if (loud.length) w = loud; return w.length === 1 ? handle(w[0]) : null; }
  /* a run with the steps of its parts in it, in the order they happened */
  function whole(r) {
    if (!r) return null;
    var out = copy(r), kids = runs.filter(function (c) { return c.parent === r.id; });
    kids.forEach(function (c) { whole(c).steps.forEach(function (s) { s.within = true; out.steps.push(s); }); });
    if (kids.length) out.steps.sort(function (a, b) { return a.t0 - b.t0; });
    return out;
  }
  /* work that crossed to another engine (kernel/page MeridianEngines): a step of the run that works, by the same rule as a
     call to Core: with two at work it is nobody's. What went in and what came out is not heard here. Telling an engine how
     a job ended is not work, so it is no step. */
  var asked = {};
  function heard(e) {
    if (e.ask === "outcome") return;
    if (e.state === "started") { var c = current(); if (!c) return; asked[e.id] = { run: c, step: c.step("core", "Asked the " + e.engine.charAt(0).toUpperCase() + e.engine.slice(1) + " engine: " + e.ask, "", { engine: e.engine, within: true }) }; return; }
    var a = asked[e.id]; if (!a) return; delete asked[e.id]; a.run.done(a.step, e.state === "done", e.why || "");
  }
  if (W.MeridianEngines && W.MeridianEngines.listen) W.MeridianEngines.listen(heard);
  function copy(r) { return JSON.parse(JSON.stringify(r)); }

  /* ---------------------------------------------------------------- the molecule */
  var KWORD = { model: "Model", tool: "Tool", check: "Check", file: "Files", search: "Search", core: "Core", note: "Notes" };
  /* a run's steps as a flow spec: each stretch of steps of one kind is a phase (the last 12), one that comes again is the same phase, its steps the
     items (the last 8 of each); only what the run really did */
  function fromSteps(r) {
    var groups = [], at = {}, links = [], t = now(), before = null;
    /* what comes again (ask an engine, use a tool, ask again) is the same ball, with its number: 58 steps are a handful of balls
       and not a dozen with the same name (the owner, 30 December) */
    r.steps.forEach(function (s) {
      var same = groups[groups.length - 1], key = s.kind + ":" + (s.title || ""), g = same && same.kind === s.kind ? same : at[key] || at[s.kind + "*"];
      if (!g) groups.push(g = { kind: s.kind, steps: [], key: key });
      g.steps.push(s); at[key] = g; if (g.steps.length > 1 && g.key !== key) at[s.kind + "*"] = g;
      if (before && before !== g && groups.indexOf(before) > groups.indexOf(g)) links[groups.indexOf(before)] = groups.indexOf(g);
      before = g;
    });
    var cut = Math.max(0, groups.length - 12), phases = [], items = [];
    groups.slice(cut).forEach(function (g, i) {
      var k = cut + i, id = "g" + k, run = g.steps.some(function (s) { return !s.end; }), last = g.steps[g.steps.length - 1];
      var one = g.steps.length === 1, state = run ? "active" : one && last.end && !last.cut && last.ok === false ? "failed" : (r.end && r.ok === false && g === before && last.ok === false) ? "failed" : "done";
      var first = g.steps[0].title || KWORD[g.kind] || g.kind;
      phases.push({ id: id, label: (one ? first : (g.steps.every(function (s) { return s.title === g.steps[0].title; }) ? first.slice(0, 27) : KWORD[g.kind] || g.kind) + " ×" + g.steps.length).slice(0, 32), kind: g.kind === "model" ? "model" : "system", state: state, info: KWORD[g.kind] + ": " + g.steps.map(function (s) { return s.title; }).join(" · ").slice(0, 600) + (one && last.detail ? "\n" + last.detail.slice(-1200) : "") });
      if (g.steps.length > 1) g.steps.slice(-8).forEach(function (s) {   /* a stage of one step is that step: no second ball with its name */
        items.push({ id: s.id, phase: id, label: g.steps.every(function (x) { return x.title === first; }) ? (s.end ? secs(s.end - s.t0) : "now") : s.title || s.kind, state: !s.end ? "wait" : s.cut ? "plain" : s.ok ? "ok" : "bad",
          info: (s.end ? secs(s.end - s.t0) : secs(t - s.t0) + "…") + (s.detail ? "\n" + s.detail.slice(-1200) : "") });
      });
    });
    return { phases: phases, items: items, links: links.map(function (to, from) { return { from: "g" + from, to: "g" + to }; }).filter(function (l) { return l && Number(l.to.slice(1)) >= cut && Number(l.from.slice(1)) >= cut; }) };
  }
  function flowSpec(r) {
    if (!r) return { phases: [], items: [], links: [] };
    if (flows[r.id]) { try { var sp = flows[r.id](); if (sp && sp.phases && sp.phases.length) return sp; } catch (e) { } }
    return fromSteps(r);
  }
  /* the sheet's host: made once per sheet, then only updated; hidden in an app without the shell's graph */
  function paintFlow(cur) {
    var host = sheetEl && sheetEl.querySelector(".mst-flow"); if (!host) return;
    var Dk = W.MeridianPage && W.MeridianPage.need ? W.MeridianPage.need("shell.deck") : null;
    if (!cur || !Dk || typeof Dk.flow !== "function") { host.hidden = true; return; }
    host.hidden = false;
    var spec = flowSpec(cur), sig = JSON.stringify(spec);
    if (!flowView || flowRun !== cur.id || !host.firstChild) {
      host.innerHTML = ""; flowView = Dk.flow(host, spec, { onPick: function (n) {
        var note = sheetEl && sheetEl.querySelector(".mst-dnote"); if (!note) return;
        note.textContent = n ? n.label + (n.info ? ": " + String(n.info).split("\n")[0] : "") : "";
      } });
      flowRun = cur.id; flowSig = sig; return;
    }
    if (sig !== flowSig) { flowSig = sig; flowView.update(spec); }
  }

  /* ---------------------------------------------------------------- the sheet's words */
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  /* how long this kind of work took before, measured on this phone: the middle of its last five good runs. Said only when there are
     three and they are alike; a guess would be worse than nothing */
  var TOOK = "mst.took", took = null;
  function kindOf(r) { return r.engine + "|" + (r.steps[0] ? r.steps[0].kind : ""); }
  function tookOf() { if (!took) { try { took = JSON.parse(W.localStorage.getItem(TOOK) || "{}") || {}; } catch (e) { took = {}; } } return took; }
  function learn(r) {
    var ms = r.end - r.t0; if (!r.ok || !(ms > 2000)) return;
    var t = tookOf(), k = kindOf(r); t[k] = (t[k] || []).concat([ms]).slice(-5);
    try { W.localStorage.setItem(TOOK, JSON.stringify(t)); } catch (e) { }
  }
  function usual(r) {
    var a = (tookOf()[kindOf(r)] || []).slice().sort(function (x, y) { return x - y; });
    return a.length >= 3 && a[a.length - 1] <= a[0] * 4 ? a[a.length >> 1] : 0;
  }
  function secs(ms) { ms = Math.max(0, ms); return ms < 1000 ? ms + " ms" : ms < 60000 ? (Math.round(ms / 100) / 10) + " s" : Math.floor(ms / 60000) + " min " + Math.round((ms % 60000) / 1000) + " s"; }
  var ICON = {
    model: '<path d="M12 3l2.2 4.6L19 9l-3.6 3.4.9 5L12 15l-4.3 2.4.9-5L5 9l4.8-1.4z"/>',
    tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8 7.2 20l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.6-.6-.6-2.6z"/>',
    check: '<path d="M4 12.5l5 5L20 6.5"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    core: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4"/>',
    note: '<path d="M5 6h14M5 12h14M5 18h9"/>'
  };
  function icon(kind) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICON[kind] || ICON.note) + "</svg>"; }
  function state(r) { return !r.end ? (live(r) ? "working" : "stopped reporting") : r.ok ? "done" : "failed"; }
  function html(r) {
    if (!r) return '<p class="mst-empty">Nothing has run on this page yet.</p>';
    var t = now();
    var rows = r.steps.map(function (s) {
      var st = !s.end ? "run" : s.cut ? "cut" : s.ok ? "ok" : "bad";
      var took = s.end ? secs(s.end - s.t0) : secs(t - s.t0) + "…";
      var why = st === "cut" ? "Did not finish: the run ended first." : "";
      return '<li class="mst-row ' + st + (expanded[s.id] ? " open" : "") + '" data-mst="' + esc(s.id) + '">'
        + '<i class="mst-ic">' + icon(s.kind) + "</i>"
        + '<div class="mst-tx"><b>' + esc(s.title || s.kind) + '</b><small>' + esc(s.kind) + " · " + took + (st === "bad" ? " · failed" : "") + "</small>"
        + (s.detail || why ? '<pre class="mst-d">' + esc((why ? why + "\n" : "") + s.detail) + "</pre>" : "") + "</div></li>";
    }).join("");
    var head = '<div class="mst-sum ' + state(r).replace(/\s+/g, "-") + '"><span class="mst-dot"></span>' + esc(state(r)) + " · " + r.steps.length + (r.steps.length === 1 ? " step" : " steps") + " · " + secs((r.end || t) - r.t0) + (!r.end && usual(r) ? " · usually " + secs(usual(r)) : "")
      + (r.end ? '<button type="button" class="mst-forget" data-mst-forget="' + esc(r.id) + '">Remove</button>' : "") + "</div>"
      + (r.summary ? '<p class="mst-end">' + esc(r.summary) + "</p>" : "");
    return head + (rows ? '<ol class="mst-list">' + rows + "</ol>" : '<p class="mst-empty">No steps yet.</p>');
  }

  /* the run as plain text, for the sheet's Share button: what ran, each step with its time, what failed and why */
  function text(r, t) {
    if (!r) return "";
    t = t || now();
    var out = ["Meridian · " + r.engine + (r.title ? " · " + r.title : ""), state(r) + " · " + r.steps.length + (r.steps.length === 1 ? " step" : " steps") + " · " + secs((r.end || t) - r.t0)];
    if (r.summary) out.push(r.summary);
    out.push("");
    r.steps.forEach(function (s, i) {
      var st = !s.end ? "running" : s.cut ? "did not finish" : s.ok ? "ok" : "failed";
      out.push((i + 1) + ". " + (s.title || s.kind) + " (" + s.kind + ") · " + st + " · " + (s.end ? secs(s.end - s.t0) : secs(t - s.t0) + "…"));
      if (s.detail && st !== "ok") out.push("   " + String(s.detail).slice(0, 800).replace(/\n/g, "\n   "));
    });
    return out.join("\n");
  }

  /* an ended run off the sheet (the owner's Remove); no id: every ended run. A working run is never taken off. */
  function forget(id) {
    var gone = runs.filter(function (x) { return x.end && (!id || x.id === id); });
    if (!gone.length) return 0;
    runs = runs.filter(function (x) { return gone.indexOf(x) < 0; });
    gone.forEach(function (x) { delete flows[x.id]; delete stops[x.id]; tell("forget", x); });
    if (openId && !byId(openId)) openId = newest() ? newest().id : "";
    changed();
    return gone.length;
  }

  /* ---------------------------------------------------------------- the page: pill and sheet */
  var CSS = ".mst{--st-a:var(--u-a,var(--mf-a,var(--th-accent,#4fd1ff)));--st-bg:var(--u-bg,var(--mf-bg,var(--th-bg,#04060b)));--st-fg:var(--u-fg,var(--th-text,#d6e2f2));"
    + "--st-mut:var(--u-mut,var(--mf-mut,var(--th-muted,#7b88a1)));--st-line:var(--u-line,var(--mf-line,rgba(110,170,255,.17)));--st-line2:var(--u-line2,var(--mf-line2,rgba(110,170,255,.32)));"
    + "--st-bad:var(--u-bad,var(--mf-bad,#ff6b6b));--st-ok:var(--u-ok,var(--mf-ok,#5ee6a8));font-family:inherit;color:var(--st-fg)}"
    + ".mst-pill{position:fixed;left:50%;transform:translateX(-50%);top:calc(74px + env(safe-area-inset-top,0px));z-index:2147480900;display:flex;align-items:center;gap:8px;max-width:86vw;padding:8px 14px;border-radius:999px;overflow:hidden;"
    + "background:color-mix(in srgb,var(--st-bg) 88%,transparent);border:1px solid var(--st-line2);box-shadow:0 6px 24px rgba(0,0,0,.45);backdrop-filter:blur(10px);font-size:13px;cursor:pointer;-webkit-tap-highlight-color:transparent}"
    + ".mst-pill b{font-weight:600}.mst-pill span{color:var(--st-mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".mst-dot{width:8px;height:8px;border-radius:50%;background:var(--st-a);flex:none;display:inline-block}"
    /* while a run works the pill has no blinking dot: the family's one light (meridian-nav.css ml-out-l / ml-out-r, on its
       one clock) runs from the pill's middle out to both ends along its lower edge, a thin dash with two cuts, growing
       stronger as it goes and gone before the ends; transform and opacity only, so the GPU moves it and nothing repaints */
    + ".mst-pill.working .mst-dot{display:none}.done .mst-dot{background:var(--st-ok)}.failed .mst-dot,.stopped-reporting .mst-dot{background:var(--st-bad)}"
    + ".mst-pill.working::before,.mst-pill.working::after{content:'';position:absolute;bottom:1px;width:50%;height:2px;pointer-events:none;opacity:0;will-change:transform,opacity;"
    + "--st-l:color-mix(in srgb,var(--st-a) 65%,#fff);filter:drop-shadow(0 0 3px var(--st-a));"
    + "animation:ml-out-l calc(var(--ml-p,9s) / 2) linear infinite}"
    + ".mst-pill.working::before{left:0;background:linear-gradient(90deg,transparent 40%,var(--st-l) 70%,transparent 70.6%,transparent 72%,var(--st-l) 72%,var(--st-l) 82%,transparent 82.6%,transparent 84%,var(--st-l) 84%,transparent 96%)}"
    + ".mst-pill.working::after{left:50%;animation-name:ml-out-r;background:linear-gradient(270deg,transparent 40%,var(--st-l) 70%,transparent 70.6%,transparent 72%,var(--st-l) 72%,var(--st-l) 82%,transparent 82.6%,transparent 84%,var(--st-l) 84%,transparent 96%)}"
    + ".mst-pill span i{font-style:normal;color:var(--st-fg);font-variant-numeric:tabular-nums}"
    + ".mst-bar{position:fixed;left:0;right:0;top:0;height:3px;z-index:2147482600;background:color-mix(in srgb,var(--st-a) 14%,transparent);cursor:pointer}"
    + ".mst-bar i{display:block;height:100%;transform-origin:0 50%;transform:scaleX(0);transition:transform .45s ease-out;"
    + "background:linear-gradient(90deg,color-mix(in srgb,var(--st-a) 55%,transparent),var(--st-a));box-shadow:0 0 6px var(--st-a)}"
    + ".mst-veil{position:fixed;inset:0;z-index:2147482700;background:rgba(0,0,0,.45)}"
    + ".mst-sheet{position:fixed;left:0;right:0;bottom:0;z-index:2147482701;height:94vh;height:94dvh;display:flex;flex-direction:column;background:var(--st-bg);border:1px solid var(--st-line2);border-bottom:0;border-radius:22px 22px 0 0;"
    + "box-shadow:0 -12px 40px rgba(0,0,0,.5);padding:8px 16px calc(14px + env(safe-area-inset-bottom,0px));animation:mstu .22s ease-out}"
    + "@keyframes mstu{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}"
    + ".mst-grip{width:44px;height:5px;border-radius:3px;background:var(--st-line2);margin:2px auto 8px;flex:none}.mst-grip,.mst-top{touch-action:none}.mst-top{flex:none}"
    + ".mst-top{display:flex;align-items:center;gap:10px}.mst-top h3{flex:1;margin:0;font-size:17px;font-weight:600;text-align:center}"
    + ".mst-x{width:34px;height:34px;border-radius:50%;border:1px solid var(--st-line);background:transparent;color:var(--st-fg);font-size:18px;line-height:1}"
    + ".mst-runs{display:flex;flex:none;gap:6px;overflow-x:auto;padding:10px 0 4px}.mst-runs:empty{display:none}.mst-runs button{flex:none;border:1px solid var(--st-line);background:transparent;color:var(--st-mut);border-radius:999px;padding:4px 10px;font-size:12px}"
    + ".mst-runs button.on{color:var(--st-fg);border-color:var(--st-a)}"
    + ".mst-title{flex:none;color:var(--st-mut);font-size:12.5px;margin:6px 0 2px;overflow-wrap:anywhere}"
    + ".mst-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-bottom:6px}"
    + ".mst-flow{height:clamp(220px,38vh,420px);border-radius:12px;background:#0b0f1a;overflow:hidden;position:relative;margin:6px 0;flex:none}"
    + ".mst-sum{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--st-mut);margin:8px 0}.mst-end{margin:0 0 8px;font-size:13px}"
    + ".mst-list{list-style:none;margin:0;padding:0}.mst-row{position:relative;display:flex;gap:12px;padding:10px 0 10px 0}"
    + ".mst-row::before{content:'';position:absolute;left:15px;top:0;bottom:0;width:1px;background:var(--st-line)}.mst-row:first-child::before{top:18px}.mst-row:last-child::before{bottom:calc(100% - 18px)}"
    + ".mst-ic{position:relative;flex:none;width:31px;height:31px;border-radius:50%;display:grid;place-items:center;background:var(--st-bg);border:1px solid var(--st-line2)}"
    + ".mst-ic svg{width:16px;height:16px;fill:none;stroke:var(--st-fg);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}"
    + ".mst-row.run .mst-ic{border-color:var(--st-a);box-shadow:0 0 0 3px color-mix(in srgb,var(--st-a) 18%,transparent)}.mst-row.bad .mst-ic{border-color:var(--st-bad)}.mst-row.bad .mst-ic svg{stroke:var(--st-bad)}.mst-row.cut .mst-ic{opacity:.55}"
    + ".mst-tx{min-width:0;flex:1}.mst-tx b{display:block;font-size:14.5px;font-weight:500;overflow-wrap:anywhere}.mst-tx small{color:var(--st-mut);font-size:12px}"
    + ".mst-d{display:none;margin:6px 0 0;padding:8px 10px;border-radius:10px;border:1px solid var(--st-line);white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.45 ui-monospace,'JetBrains Mono','Roboto Mono',monospace;color:var(--st-fg);max-height:40vh;overflow:auto}"
    + ".mst-row.open .mst-d{display:block}.mst-empty{color:var(--st-mut);font-size:13px}"
    + ".mst-diagram{flex:none;border:1px solid var(--st-line);background:transparent;color:var(--st-fg);border-radius:999px;padding:4px 10px;font-size:12px}"
    + ".mst-foot{display:flex;gap:8px;flex:none;padding-top:10px;border-top:1px solid var(--st-line)}.mst-foot .mst-diagram{flex:1;min-height:40px;font-size:13px}"
    + ".mst-dnote{margin:0;color:var(--st-mut);font-size:13px}"
    + ".mst-forget,.mst-clear{margin-left:auto;flex:none;min-height:32px;border:1px solid var(--st-line2);background:transparent;color:var(--st-fg);border-radius:999px;padding:4px 12px;font-size:12px}"
    + ".mst-runs .mst-clear{margin-left:0;color:var(--st-mut)}.mst-extra{margin-top:12px;padding-top:10px;border-top:1px solid var(--st-line2)}";

  function style() {
    if (styled || !D) return; styled = true;
    var s = D.createElement("style"); s.id = "meridian-steps-css"; s.textContent = CSS; (D.head || D.documentElement).appendChild(s);
  }
  var META = { icon: function (k) { return icon(k); }, word: function (k) { return KWORD[k] || k; }, secs: function (ms) { return secs(ms); }, stays: stays };
  function newest() { return runs[0] || null; }
  function showPill() {
    var loud = runs.filter(function (x) { return !x.quiet; }), r = loud.filter(live)[0] || loud[0];
    return r && (live(r) || (r.end && now() - r.end < stays(r)) || (!r.end && !live(r) && now() - r.last < STALE + LINGER)) ? r : null;
  }
  /* the thin bar along the top of the app while a running step says how far it is (a download, an install): what is
     going on and how much is done, visible on every page, in every app (owner, 2026-12-21). It moves by transform only. */
  function paintBar() {
    var live = null;
    runs.forEach(function (x) { if (x.end) return; x.steps.forEach(function (st) { if (!st.end && typeof st.frac === "number") live = { r: x, s: st }; }); });
    if (!live) { if (barEl) { barEl.remove(); barEl = null; barFill = null; } return; }
    if (!barEl) {
      barEl = D.createElement("div"); barEl.className = "mst mst-bar"; barEl.setAttribute("role", "progressbar");
      barEl.setAttribute("aria-valuemin", "0"); barEl.setAttribute("aria-valuemax", "100");
      barFill = D.createElement("i"); barEl.appendChild(barFill); barEl.addEventListener("click", function () { open(barEl.getAttribute("data-run")); });
      D.body.appendChild(barEl);
    }
    var pct = Math.round(live.s.frac * 100);
    barEl.setAttribute("data-run", live.r.id);
    barEl.setAttribute("aria-valuenow", String(pct));
    barEl.setAttribute("aria-label", live.s.title + ": " + (live.s.live || pct + " %"));
    if (barFill) barFill.style.transform = "scaleX(" + live.s.frac.toFixed(3) + ")";
  }
  /* the pill never lies on something a finger wants: it stands at the first height, from the top, with no control under it
     (at a fixed one it covered Core's categories; found by the Eye, 27 December) */
  function clear() {
    if (!pillEl || !pillEl.getBoundingClientRect || !D.elementsFromPoint) return;
    /* just over the app's lowest row (Core's words and keys, the menu elsewhere): under the header it lay on every page's first title
       (the owner, 30 December). A control there: a little higher */
    var bar = D.querySelector("footer.u-ft, nav.mf-nav"), at = bar && bar.getBoundingClientRect ? bar.getBoundingClientRect() : null;
    var r = pillEl.getBoundingClientRect(), low = at && at.height && at.top > W.innerHeight * 0.5 ? at.top : W.innerHeight; if (!r.width) return;
    function put(t) { pillEl.style.top = t + "px"; var got = pillEl.getBoundingClientRect().top; if (got > 0 && Math.abs(got - t) > 1) pillEl.style.top = (t * t / got).toFixed(1) + "px"; }
    function free(top) {
      for (var i = 0; i <= 4; i++) for (var j = 0; j < 2; j++) {
        var l = D.elementsFromPoint(r.left + 3 + (r.width - 6) * i / 4, top + 3 + (r.height - 6) * j);
        for (var k = 0; k < l.length; k++) if (l[k] !== pillEl && !pillEl.contains(l[k]) && l[k].closest && l[k].closest("button,a[href],input,textarea,select,[role=tab],[role=button]")) return false;
      }
      return true;
    }
    var first = low - r.height - 8;
    for (var t = first; t > W.innerHeight * 0.45; t -= 14) if (free(t)) return put(t);
    put(first);
  }
  /* another page may have put a control where the pill stands */
  if (D && D.addEventListener) D.addEventListener("click", function () { if (pillEl && W.setTimeout) W.setTimeout(clear, 400); }, true);
  function paint() {
    paintT = 0;
    if (!D || !D.body) return;
    style();
    var r = showPill(), way = W.MeridianRoute && !dgView ? W.MeridianRoute.show(sheetEl ? null : r, META, runs.filter(function (x) { return !x.quiet && x !== r && !x.parent && live(x); })) : false;   /* a wait opens the work's way by itself */
    if (r && !sheetEl && !way) {
      if (!pillEl) {
        pillEl = D.createElement("div"); pillEl.className = "mst mst-pill"; pillEl.setAttribute("role", "button"); pillEl.setAttribute("aria-label", "Open the work steps");
        pillEl.addEventListener("click", function () { feel(""); open(pillEl.getAttribute("data-run")); });
        D.body.appendChild(pillEl);
      }
      var st = state(r), last = r.steps[r.steps.length - 1];
      pillEl.className = "mst mst-pill " + st.replace(/\s+/g, "-");
      pillEl.setAttribute("data-run", r.id);
      var says = st === "working" && last ? esc(last.title) + (last.live && !last.end ? " · <i>" + esc(last.live) + "</i>" : "") : esc(st + " · " + r.steps.length + (r.steps.length === 1 ? " step" : " steps"));
      pillEl.innerHTML = '<i class="mst-dot"></i><b>' + esc(r.engine) + "</b><span>" + says + "</span>"; clear();
    } else if (pillEl) { pillEl.remove(); pillEl = null; }
    paintBar();
    /* the diagram goes on while the run works, and once more when it has ended; a run that is over changes nothing any more */
    if (dgView && byId(dgRun)) { var dgEnd = whole(byId(dgRun)).steps.length + ":" + (byId(dgRun).end || ""); if (live(byId(dgRun)) || dgEnd !== dgWas) { dgWas = dgEnd; dgView.update(); } }
    if (sheetEl) {
      var cur = byId(openId) || newest(), body = sheetEl.querySelector(".mst-body"), keep = body ? body.scrollTop : 0, atEnd = body && body.scrollTop + body.clientHeight >= body.scrollHeight - 8;
      sheetEl.querySelector("h3").textContent = cur ? cur.engine : "Meridian now";
      sheetEl.querySelector(".mst-title").textContent = cur ? cur.title : "";
      var ended = runs.filter(function (x) { return !!x.end; }).length;
      sheetEl.querySelector(".mst-runs").innerHTML = runs.length > 1 ? runs.map(function (x) { return '<button type="button" data-mrun="' + esc(x.id) + '"' + (cur && x.id === cur.id ? ' class="on"' : "") + ">" + esc(x.engine) + " · " + esc(state(x)) + "</button>"; }).join("")
        + (ended > 1 ? '<button type="button" class="mst-clear" data-mst-forget="">Remove all finished</button>' : "") : "";
      var more = ""; try { more = extraPart && typeof extraPart.html === "function" ? String(extraPart.html() || "") : ""; } catch (e) { more = ""; }
      var says2 = html(cur) + (more ? '<div class="mst-extra">' + more + "</div>" : "");
      if (body._was !== says2) { body._was = says2; body.innerHTML = says2; body.scrollTop = atEnd && cur && !cur.end ? body.scrollHeight : keep; }
      try { paintFlow(cur); } catch (e) { }
    }
    var working = runs.some(live);
    if (working && !tick) tick = W.MeridianClock.every(1, changed, { name: "steps.live" });
    else if (!working && tick && !sheetEl) { tick.stop(); tick = 0; }
    if (!working && (pillEl || way) && !tick) setTimeout(changed, (r && r.end ? stays(r) : LINGER) + 50);
  }
  function changed() { if (!paintT && D) paintT = (W.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(paint); }

  function open(id) {
    if (!D || !D.body) return;
    style();
    openId = id || (newest() ? newest().id : "");
    if (!sheetEl) {
      var veil = D.createElement("div"); veil.className = "mst-veil";
      sheetEl = D.createElement("div"); sheetEl.className = "mst mst-sheet"; sheetEl.setAttribute("role", "dialog"); sheetEl.setAttribute("aria-label", "Work steps");
      sheetEl.innerHTML = '<div class="mst-grip"></div><div class="mst-top"><button type="button" class="mst-x" aria-label="Close">×</button><h3></h3><button type="button" class="mst-diagram" data-mst-share="1">Share</button><button type="button" class="mst-diagram" data-mst-diagram="1">Diagram</button></div>'
        + '<div class="mst-runs"></div><div class="mst-title"></div><div class="mst-flow" hidden aria-label="The run, live: its steps as a molecule"></div><p class="mst-dnote"></p><div class="mst-body"></div>'
        + '<div class="mst-foot"><button type="button" class="mst-diagram" data-mst-diagram="1">Diagram of this run</button><button type="button" class="mst-diagram" data-sysmap="1">What Meridian does</button></div>';
      if (!W.MeridianPage || !W.MeridianPage.need || !W.MeridianPage.need("shell.sysmap")) { var mb = sheetEl.querySelector("[data-sysmap]"); if (mb && mb.remove) mb.remove(); }
      sheetEl._veil = veil;
      veil.addEventListener("click", close);
      if (W.MeridianPage && W.MeridianPage.pull) W.MeridianPage.pull(sheetEl, ".mst-grip,.mst-top", close);
      sheetEl.querySelector(".mst-x").addEventListener("click", close);
      sheetEl.addEventListener("click", function (e) {
        var sbtn = e.target.closest && e.target.closest("[data-mst-share]");
        if (sbtn) {
          var sn = sheetEl.querySelector(".mst-dnote"), sr = byId(openId) || newest();
          if (!sr) { if (sn) sn.textContent = "Nothing has run on this page yet."; return; }
          if (!W.MeridianShareOut || typeof W.MeridianShareOut.text !== "function") { if (sn) sn.textContent = "Sharing works in the app, through Android's share sheet."; return; }
          var said = String(W.MeridianShareOut.text("Meridian · " + sr.engine, text(sr, now())));
          if (sn) sn.textContent = said === "ok" ? "" : said;
          return;
        }
        var dbtn = e.target.closest && e.target.closest("[data-mst-diagram]");
        if (dbtn) {
          var note = sheetEl.querySelector(".mst-dnote");
          var Dg = W.MeridianDiagram;
          if (!Dg || typeof Dg.open !== "function" || typeof Dg.fromRun !== "function") {
            if (note) note.textContent = "The diagram is not on this page. Nothing was drawn.";
            return;
          }
          if (note) note.textContent = "";
          diagram((byId(openId) || newest() || {}).id);
          return;
        }
        var fb = e.target.closest && e.target.closest("[data-mst-forget]"); if (fb) { forget(fb.getAttribute("data-mst-forget") || ""); paint(); return; }
        var b = e.target.closest && e.target.closest("[data-mrun]"); if (b) { openId = b.getAttribute("data-mrun"); paint(); return; }
        if (extraPart && typeof extraPart.click === "function" && e.target.closest && e.target.closest(".mst-extra")) { try { if (extraPart.click(e.target)) { paint(); return; } } catch (x) { } }
        var row = e.target.closest && e.target.closest("[data-mst]"); if (row && !(e.target.closest("pre"))) { var k = row.getAttribute("data-mst"); expanded[k] = !expanded[k]; row.classList.toggle("open", !!expanded[k]); }
      });
      D.body.appendChild(veil); D.body.appendChild(sheetEl);
      if (!tick) tick = W.MeridianClock.every(1, changed, { name: "steps.live" });
    }
    paint();
  }
  function close() {
    if (sheetEl) { if (sheetEl._veil) sheetEl._veil.remove(); sheetEl.remove(); sheetEl = null; }
    if (flowView) { try { flowView.stop(); } catch (e) { } flowView = null; flowRun = ""; }
    openId = ""; changed();
  }

  /* the run on the sheet as a diagram: its branches, or its steps on a line of time. While the run works it goes on by
     itself, on the sheet's own tick */
  var dgView = null, dgRun = "", dgWas = "";
  function diagram(id) {
    var Dg = W.MeridianDiagram, r = byId(id);
    if (!Dg || typeof Dg.open !== "function") return false;
    if (!r) { Dg.open(null); return true; }
    var last = null;
    function get() { var x = byId(id); if (x) last = whole(x); return last; }
    dgRun = id;
    dgView = Dg.open(null, {
      views: [{ id: "branches", label: "Steps", make: function (unfold) { return Dg.fromLadder(get(), now(), { open: unfold }); } },
              { id: "time", label: "Times", make: function () { return Dg.fromRun(get(), now()); } }],
      onCard: function (cid) {
        var card = W.MeridianPage && W.MeridianPage.need ? W.MeridianPage.need("knowledge.card") : null, c = typeof card === "function" ? card(cid) : null;
        return c ? { title: c.title || cid, body: String(c.body || c.text || c.fixed || "").slice(0, 6000) } : null;
      },
      onClose: function () { dgView = null; dgRun = ""; }
    });
    return true;
  }
  /* handed down to the engines and MeridianJobs under "steps.sheet" (kernel/page CAPS): they sit below the front */
  W.MeridianSteps = { keepOn: keepOn, flowSpec: function (id) { return flowSpec(id ? byId(id) : newest()); }, begin: begin, work: work, current: current, runs: function () { return runs.map(copy); }, open: open, close: close, forget: forget, diagram: function (id) { return diagram(id || (newest() || {}).id); }, isOpen: function () { return !!sheetEl; },
    listen: function (fn) { if (typeof fn === "function") listeners.push(fn); }, extra: function (part) { extraPart = part && typeof part === "object" ? part : null; changed(); },
    html: function (r) { return html(r); }, text: function (r, t) { return text(r, t); }, stop: stopNewest, notice: function (r) { return noticeOf(r || runs[0] || null); }, KINDS: KINDS.slice(), repaint: changed, meta: META };
  if (W.MeridianPage) W.MeridianPage.provide("steps.sheet", function () { return W.MeridianSteps; });
  if (typeof module !== "undefined" && module.exports) module.exports = W.MeridianSteps;
})(typeof window !== "undefined" ? window : globalThis);
