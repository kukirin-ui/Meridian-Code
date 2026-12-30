/* MERIDIAN_WATCH  meridian-watch.js (3.0.32): the family's eyes, in every app.

   1. The Termux window. Every command an app sends to Termux or to Core's helper opens a small black window with the
      command and, when it ends, what it printed; it closes as soon as the command ends (no fade, no effect). A command that
      never opens a window never reached Termux. Secrets (keys, tokens, passwords) are masked; long base64 is shortened.
      It watches the routes themselves, so no caller has to remember it:
        MeridianPhone.startJob / jobStatus / cancelJob   (Chat, Parallel without Core: one Termux job at a time)
        MeridianWork.start("termux", ...)                (Parallel through Core; the end is read from tlm.work.<app>)
        MeridianExec.confirm                             (Core's helper, after the app's own Run dialog: the Labs shell)
        NC.termuxJob / NC.termux + window.ncJob          (NullCloud)
      A caller can keep one command quiet (the live window's own reads): MeridianWatch.quiet() right before it starts
      (it covers a command started in the same moment, not a later retry).
      Family setting m-prefs.termwin: "off" turns the windows off in every app.
   2. The status. What started, stopped or failed anywhere in the family, as it happens: MeridianWatch.say(what, level)
      writes the family's event log (evr.log); every app shows a new warning or error from any app for a few seconds at the
      top. A run that ends on the work-steps sheet (front/steps) is written there too, failed runs as errors.
      "What is happening" is one sheet in every app: the tab on the left edge (Core: in its header) and the banner open the
      work-steps sheet, which shows the runs and, at its foot, this log (newest first, which app, when), the memory state
      from Core and the Termux windows switch (MeridianSteps.extra). The tab is grey when nothing works, the accent while a
      run works, amber on a warning and red on an error in the last 10 minutes. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("shell.watch", function () { return window.MeridianWatch; });
(function () {
  "use strict";
  var W = window, D = document;
  if (W.MeridianWatch) return;
  /* the app's own name: MERIDIAN_APP, else the page's data-family (Core sets only that); "app" only when neither is there */
  var APP = String(W.MERIDIAN_APP || (D.documentElement && D.documentElement.getAttribute && D.documentElement.getAttribute("data-family")) || "") || "app";
  var NAMES = { chat: "Chat", core: "Core", gaming: "Gaming", parallel: "Parallel", nullcloud: "NullCloud" };
  function prefs() { try { var o = JSON.parse(localStorage.getItem("m-prefs") || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  function winOn() { return prefs().termwin !== "off"; }
  function setWin(on) {
    if (typeof W.mfxSetPref === "function") { W.mfxSetPref("termwin", on ? "on" : "off"); return; }
    try { var o = prefs(); o.termwin = on ? "on" : "off"; o._t = Date.now(); localStorage.setItem("m-prefs", JSON.stringify(o)); } catch (e) { }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------------------------------------------------------------- masking */
  /* the family's one sanitizer (meridian-secrets.js, included just before this file); long blobs shown as their size */
  function mask(t) {
    return W.MeridianSecrets.mask(String(t == null ? "" : t))
      .replace(/[A-Za-z0-9+\/=]{120,}/g, function (b) { return "[" + b.length + " characters of data]"; });
  }
  /* a script sent as base64 (printf %s '...' | base64 -d | bash) is shown as the script itself */
  function unwrap(t) {
    return String(t == null ? "" : t).replace(/printf %s '([A-Za-z0-9+\/=]{8,})' \| base64 -d \|[^\n]*/g, function (all, b) {
      try { return decodeURIComponent(escape(atob(b))); } catch (e) { return all; }
    });
  }
  function lines(t, n) { var a = String(t || "").replace(/\r/g, "").split("\n").filter(function (l) { return l.trim(); }); return a.length > n ? ["… " + (a.length - n) + " more lines"].concat(a.slice(-n)) : a; }
  function head(t, n) { var a = String(t || "").replace(/\r/g, "").split("\n").filter(function (l) { return l.trim() && !/^\s*#/.test(l); }); return a.length > n ? a.slice(0, n).concat(["… " + (a.length - n) + " more lines"]) : a; }

  /* ---------------------------------------------------------------- the Termux windows */
  var wins = {}, seq = 0, quietUntil = 0, host = null;
  function mount() {
    if (host || !D.body) return host;
    css(); host = D.createElement("div"); host.id = "mwatch-wins"; host.setAttribute("aria-live", "polite"); D.body.appendChild(host); return host;
  }
  function begin(cmd, route) {
    if (Date.now() <= quietUntil) { quietUntil = 0; return ""; }
    var id = "w" + (++seq);
    wins[id] = { route: route || "Termux", cmd: String(cmd || ""), t0: Date.now(), out: "", el: null };
    if (winOn() && mount()) {
      var el = D.createElement("div"); el.className = "mw-win"; el.setAttribute("data-mw", id);
      el.innerHTML = '<div class="mw-h"><i></i><b>' + esc(wins[id].route) + '</b><span>' + esc(NAMES[APP] || APP) + '</span></div><pre>' + head(mask(unwrap(cmd)), 5).map(function (l, i) { return (i ? "  " : "$ ") + esc(l); }).join("\n") + '</pre><pre class="mw-o"></pre>';
      host.appendChild(el); wins[id].el = el;
      while (host.children.length > 3) host.removeChild(host.firstChild);
    }
    /* a route that never answers still lets its window go: after 10 minutes it closes as "no answer" */
    setTimeout(function () { if (wins[id]) end(id, false, "no answer after 10 minutes"); }, 600000);
    return id;
  }
  function chunk(id, out) { var w = wins[id]; if (!w || !w.el) return; w.el.querySelector(".mw-o").textContent = lines(mask(out), 6).join("\n"); }
  function end(id, ok, out) {
    var w = wins[id]; if (!w) return; delete wins[id];
    if (!w.el) return;
    w.el.classList.add(ok ? "ok" : "er");
    w.el.querySelector(".mw-o").textContent = lines(mask(out), 6).join("\n") + (ok ? "" : "\n[exit: failed]");
    /* closes as soon as it ended; one frame on screen at the least, so a very short command is still seen */
    var el = w.el; setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, Math.max(0, 350 - (Date.now() - w.t0)));
  }

  /* the routes */
  /* Each route is wrapped once per bridge object, the mark kept on the page (a test bridge answers any property). Methods are
     replaced on the bridge itself, as mshell.js does, so either one can wrap first and both stay in the chain. */
  var phoneJob = "", armed = { phone: null, work: null, exec: null, nc: null };
  function wrapPhone() {
    var P = W.MeridianPhone; if (!P || armed.phone === P || typeof P.startJob !== "function") return;
    armed.phone = P;
    var start = P.startJob.bind(P), stat = typeof P.jobStatus === "function" ? P.jobStatus.bind(P) : null, cancel = typeof P.cancelJob === "function" ? P.cancelJob.bind(P) : null;
    P.startJob = function (script) { var r = start.apply(null, arguments); if (String(r) === "ok") { if (phoneJob) end(phoneJob, false, "(replaced)"); phoneJob = begin(script, "Termux"); } return r; };
    if (stat) P.jobStatus = function () {
      var r = stat.apply(null, arguments);
      if (phoneJob) { try { var st = JSON.parse(String(r || "{}")); if (st && st.done) { var id = phoneJob; phoneJob = ""; end(id, !(Number(st.code) > 0) && !/^status error/.test(String(st.out || "")), st.out); } else if (st && st.out) chunk(phoneJob, st.out); } catch (e) { } }
      return r;
    };
    if (cancel) P.cancelJob = function () { if (phoneJob) { end(phoneJob, false, "stopped"); phoneJob = ""; } return cancel.apply(null, arguments); };
  }
  function wrapWork() {
    var Wk = W.MeridianWork; if (!Wk || armed.work === Wk || typeof Wk.start !== "function") return;
    armed.work = Wk;
    var real = Wk.start.bind(Wk), watch = {};
    Wk.start = function (kind, id, json) {
      var r = real.apply(null, arguments);
      if (kind === "termux" && String(r) === "ok") {
        var sc = ""; try { sc = JSON.parse(json).script; } catch (e) { }
        var w = begin(sc, "Termux · through Core"); if (!w) return r;
        watch[id] = w;
        var look = function () {
          var rec = null; try { var e = W.MeridianBus && MeridianBus.read("tlm.work." + APP, id); rec = e && e.data; } catch (x) { }
          if (!watch[id]) return;
          if (rec && rec.state && rec.state !== "running") { end(watch[id], rec.state === "done" && !(Number(rec.code) > 0), rec.out || rec.text || ""); delete watch[id]; return; }
          if (rec && (rec.out || rec.text)) chunk(watch[id], rec.out || rec.text);
          setTimeout(look, 500);
        };
        setTimeout(look, 400);
      }
      return r;
    };
  }
  function wrapExec() {
    var X = W.MeridianExec; if (!X || armed.exec === X || typeof X.confirm !== "function") return;
    armed.exec = X;
    var real = X.confirm;
    X.confirm = function (title, command, cb) {
      var w = begin(command, "Core's helper");
      return real.call(X, title, command, function (r) { end(w, !!(r && r.ok), r && ((r.out || "") + (r.err ? "\n" + r.err : "") || r.why || "")); if (cb) cb(r); });
    };
  }
  /* NullCloud answers in window.ncJob(id, json). Its hook goes in at the first job, after every other module (mshell.js)
     has put its own: it then wraps whatever is there and passes new values on, so no one's hook is lost. */
  var ncById = {}, ncHooked = false;
  function ncHook() {
    if (ncHooked) return; ncHooked = true;
    var d = Object.getOwnPropertyDescriptor(W, "ncJob") || {}, val = d.value || null;
    var mine = function (id, json) {
      var w = ncById[id];
      if (w) { delete ncById[id]; var o = {}; try { o = JSON.parse(json) || {}; } catch (x) { } end(w, !(Number(o.code) > 0) && !(o.errmsg && !o.out), String(o.out || "") + String(o.err || "") + String(o.errmsg || "")); }
      var f = d.get ? d.get.call(W) : val; return f ? f.apply(this, arguments) : undefined;
    };
    try { Object.defineProperty(W, "ncJob", { configurable: true, get: function () { return mine; }, set: function (f) { if (d.set) d.set.call(W, f); else val = f; } }); } catch (e) { }
  }
  function wrapNC() {
    var N = W.NC; if (!N || armed.nc === N) return;
    armed.nc = N;
    if (typeof N.termuxJob === "function") { var tj = N.termuxJob.bind(N); N.termuxJob = function (id, script) { ncHook(); var r = tj.apply(null, arguments); if (String(r) === "sent") ncById[id] = begin(script, "Termux"); return r; }; }
    if (typeof N.termux === "function") { var tx = N.termux.bind(N); N.termux = function (script) { var r = tx.apply(null, arguments); if (String(r) === "sent") end(begin(script, "Termux"), true, "handed to Termux"); return r; }; }
  }
  function wrapAll() { try { wrapPhone(); } catch (e) { } try { wrapWork(); } catch (e) { } try { wrapExec(); } catch (e) { } try { wrapNC(); } catch (e) { } }
  wrapAll();
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", wrapAll); else setTimeout(wrapAll, 0);

  /* ---------------------------------------------------------------- the status */
  var events = [], tab = null, banner = null, lastSeq = 0, mem = null, docked = null;
  function say(what, level, seen) {
    var e = { what: String(what || "").slice(0, 200), level: level || "info", from: APP, at: Date.now() };
    try { if (W.MeridianBus && typeof MeridianBus.log === "function") MeridianBus.log(e.what, e.level); } catch (x) { }
    add(e, true, seen);
  }
  function add(e, mine, seen) {
    if (events.some(function (x) { return x.what === e.what && Math.abs(x.at - e.at) < 3000; })) return;
    events.push(e); events.sort(function (a, b) { return a.at - b.at; }); if (events.length > 60) events.shift();
    if (e.level !== "info" && !seen && Date.now() - e.at < 60000) show(e);
    paintTab();
  }
  function pull() {
    try {
      if (!W.MeridianBus) return;
      MeridianBus.inbox("evr.log").forEach(function (env) {
        if (!env || (env.seq || 0) <= lastSeq) return; lastSeq = env.seq || lastSeq;
        var d = env.data || {}; add({ what: String(d.what || ""), level: d.level || "info", from: String(env.from || d.from || "").replace(/^com\.meridian\.(shell\.)?/, ""), at: Number(env.at) || Date.now() }, false);
      });
    } catch (e) { }
  }
  function memState() {
    try { var e = W.MeridianBus && MeridianBus.read("tlm.mem"); mem = e && e.data || mem; } catch (x) { }
    return mem;
  }
  function show(e) {
    if (!D.body) return; css();
    if (!banner) { banner = D.createElement("button"); banner.type = "button"; banner.id = "mwatch-banner"; banner.onclick = function () { banner.classList.remove("on"); open(); }; D.body.appendChild(banner); }
    banner.className = "on " + e.level;
    banner.innerHTML = '<b>' + esc(NAMES[e.from] || e.from) + '</b> ' + esc(e.what);
    clearTimeout(show.t); show.t = setTimeout(function () { banner.classList.remove("on"); }, 5000);
  }
  function working() { try { return !!(W.MeridianSteps && W.MeridianSteps.runs().some(function (r) { return !r.end; })); } catch (e) { return false; } }
  function paintTab() {
    if (!D.body) return; css();
    if (!tab) { tab = D.createElement("button"); tab.type = "button"; tab.id = "mwatch-tab"; tab.setAttribute("aria-label", "What is happening in Meridian"); tab.onclick = open; D.body.appendChild(tab); }
    var recent = events.filter(function (e) { return Date.now() - e.at < 10 * 60000; }), m = memState();
    var lvl = recent.some(function (e) { return e.level === "error"; }) || (m && m.state === "CRITICAL") ? "error" : recent.some(function (e) { return e.level === "warn"; }) || (m && m.state === "LOW") ? "warn" : working() ? "work" : "idle";
    tab.className = lvl + (docked ? " dock" : "");
    if (docked && tab.parentNode !== docked) docked.appendChild(tab);
  }
  /* the log at the foot of the work-steps sheet */
  function logHtml() {
    var m = memState();
    return '<h4 class="mw-lh">Log</h4>'
      + (m ? '<p class="mw-mem ' + esc(String(m.state || "").toLowerCase()) + '">Memory: ' + esc(m.state || "?") + (m.availPct != null ? " · " + Math.round(m.availPct) + "% free" : "") + '</p>' : "")
      + (events.length ? '<ol class="mw-log">' + events.slice().reverse().slice(0, 40).map(function (e) {
        var t = new Date(e.at); return '<li class="' + esc(e.level) + '"><span>' + ("0" + t.getHours()).slice(-2) + ":" + ("0" + t.getMinutes()).slice(-2) + '</span><b>' + esc(NAMES[e.from] || e.from) + '</b>' + esc(e.what) + '</li>';
      }).join("") + '</ol>' : '<p class="mw-none">Nothing has happened yet since this app opened.</p>')
      + '<p class="mw-foot">Termux windows: <button type="button" data-mwwin="1">' + (winOn() ? "On" : "Off") + '</button> in every app</p>';
  }
  function logClick(t) { if (t.closest && t.closest("[data-mwwin]")) { setWin(!winOn()); return true; } return false; }
  /* 3.0.33 a page with its own header (Core) puts the status dot there instead of on the left edge, over its cards */
  function dock(host) { if (!host) return; docked = host; paintTab(); }
  function open() { css(); pull(); if (W.MeridianSteps) W.MeridianSteps.open(); }
  function close() { if (W.MeridianSteps) W.MeridianSteps.close(); }
  /* the sheet takes the log at its foot; a run that ends is written to the log, a failed one as an error */
  var joined = false;
  function joinSteps() {
    var S = W.MeridianSteps; if (joined || !S || typeof S.listen !== "function") return;
    joined = true;
    S.extra({ html: logHtml, click: logClick });
    S.listen(function (what, r) {
      if (what === "end" && r) say(r.engine + (r.title ? " · " + r.title : "") + (r.ok ? ": done" : ": failed" + (r.summary ? " · " + r.summary : "")), r.ok ? "info" : "error", !D.hidden && !r.quiet);   /* the page itself and its pill say it already: a third notice on top was too much (the owner, 30 December) */
      paintTab();
    });
  }
  function startStatus() {
    joinSteps(); pull(); paintTab();
    try { if (W.MeridianBus) { MeridianBus.subscribe("evr.log", function () { pull(); }); MeridianBus.subscribe("tlm.mem", function (d) { var was = mem && mem.state; mem = d; paintTab(); if (d && d.state && was && d.state !== was && d.state !== "NORMAL") show({ what: "Memory " + d.state + (d.availPct != null ? ", " + Math.round(d.availPct) + "% free" : ""), level: d.state === "CRITICAL" ? "error" : "warn", from: "core", at: Date.now() }); }); } } catch (e) { }
    W.MeridianClock.every(15, function () { joinSteps(); pull(); paintTab(); }, { name: "shell.watch" });
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", startStatus); else setTimeout(startStatus, 0);

  /* ---------------------------------------------------------------- looks (plain, no animation) */
  function css() {
    if (D.getElementById("mwatch-css")) return;
    var s = D.createElement("style"); s.id = "mwatch-css";
    s.textContent = "#mwatch-wins{position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top) + 6px);z-index:2147483000;display:grid;gap:4px;pointer-events:none;max-width:560px;margin:0 auto}"
      + ".mw-win{background:#000;color:#d7e3d7;border:1px solid #2c2c2c;border-radius:8px;padding:5px 8px;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;box-shadow:0 6px 18px rgba(0,0,0,.6)}"
      + ".mw-win pre{margin:0;white-space:pre-wrap;word-break:break-all;max-height:7.5em;overflow:hidden}.mw-win .mw-o{color:#9fb39f}.mw-win .mw-o:empty{display:none}"
      + ".mw-h{display:flex;gap:6px;align-items:center;font:600 10.5px system-ui,sans-serif;color:#aaa;margin-bottom:2px}.mw-h i{width:7px;height:7px;border-radius:50%;background:#3ddc84}.mw-h span{margin-left:auto;opacity:.7}"
      + ".mw-win.ok .mw-h i{background:#3ddc84}.mw-win.er .mw-h i{background:#ff5a5a}.mw-win.er .mw-o{color:#ff9a9a}"
      + "#mwatch-tab{position:fixed;left:0;top:50%;width:calc(26px / var(--z,1));height:calc(56px / var(--z,1));margin-top:calc(-28px / var(--z,1));border:0;background:transparent;z-index:2147482990;padding:0}"
      + "#mwatch-tab:before{content:'';position:absolute;left:0;top:6px;width:14px;height:44px;box-sizing:border-box;border:1px solid rgba(255,255,255,.18);border-left:0;border-radius:0 10px 10px 0;background:rgba(20,20,24,.85)}"
      + "#mwatch-tab.dock{position:relative;left:auto;top:auto;margin:0;width:42px;height:42px;border-radius:21px;border:1px solid rgba(255,255,255,.18);background:rgba(10,8,20,.55)}#mwatch-tab.dock:before{display:none}"
      + "#mwatch-tab:after{content:'';position:absolute;left:3px;top:24px;width:7px;height:7px;border-radius:50%;background:#6b7385}#mwatch-tab.dock:after{left:16px;top:16px;width:9px;height:9px}"
      + "#mwatch-tab.work:after{background:var(--mf-a,var(--th-accent,var(--u-a,#4fd1ff)));box-shadow:0 0 6px var(--mf-a,var(--th-accent,var(--u-a,#4fd1ff)))}#mwatch-tab.warn:after{background:#ffb020}#mwatch-tab.error:after{background:#ff5a5a}"
      + "#mwatch-banner{position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top) + 8px);z-index:2147482995;display:none;text-align:left;border:1px solid #444;border-radius:12px;background:#141418;color:#eee;padding:9px 12px;font:13px/1.35 system-ui,sans-serif;max-width:560px;margin:0 auto}"
      + "#mwatch-banner.on{display:block}#mwatch-banner.warn{border-color:#ffb020}#mwatch-banner.error{border-color:#ff5a5a}#mwatch-banner b{margin-right:6px}"
      + ".mw-lh{margin:0 0 4px;font-size:13px;font-weight:600}"
      + ".mw-log{list-style:none;margin:8px 0;padding:0;display:grid;gap:6px}.mw-log li{display:grid;grid-template-columns:42px auto;gap:2px 8px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,.04);border-left:3px solid #6b7385;font-size:12.5px;overflow-wrap:anywhere}"
      + ".mw-log li.warn{border-left-color:#ffb020}.mw-log li.error{border-left-color:#ff5a5a}.mw-log li span{opacity:.6;font-size:11.5px;grid-row:span 2}.mw-log li b{font-size:11.5px;opacity:.8}"
      + ".mw-mem{margin:6px 0;font-size:12.5px}.mw-mem.low{color:#ffb020}.mw-mem.critical{color:#ff5a5a}.mw-none,.mw-foot{opacity:.75;font-size:12px}.mw-foot button{min-width:56px;min-height:44px;margin:0 4px;border-radius:9px;border:1px solid #333;background:#18181c;color:#eee}";
    (D.head || D.documentElement).appendChild(s);
  }

  W.MeridianWatch = { say: say, begin: begin, chunk: chunk, end: end, quiet: function () { quietUntil = Date.now() + 40; }, mask: mask, events: function () { return events.slice(); }, open: open, close: close, wrap: wrapAll, dock: dock };
})();
