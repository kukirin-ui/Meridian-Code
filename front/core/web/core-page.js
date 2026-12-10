/* Core's page, in the one Tweaks scheme (MeridianTW). Java is reached only through MeridianCore.call and MeridianCore.start. */
(function (W) {
  "use strict";
  var TW = function () { return W.MeridianTW; };
  var panel = "health";
  var note = "";
  var cbN = 0;
  var watch = 0;
  var SECS = [["health", "Health"], ["apps", "Apps"], ["setup", "Setup"], ["upkeep", "Upkeep"], ["system", "System"]];
  var TABS = {
    health: [["health", "Health"], ["survival", "Survival"]],
    upkeep: [["care", "Upkeep"], ["learn", "Learning export"]],
    system: [["net", "Network"], ["about", "About"]]
  };
  function bridge() { return W.MeridianCore && typeof MeridianCore.call === "function"; }
  function call(method, args) {
    if (!bridge()) return null;
    try { return JSON.parse(MeridianCore.call(method, JSON.stringify(args || {})) || "null"); }
    catch (e) { return { ok: false, why: String(e.message || e) }; }
  }
  function start(method, args, done) {
    if (!W.MeridianCore || typeof MeridianCore.start !== "function") { done({ ok: false, why: "not connected" }); return; }
    var name = "meridianCoreCb" + (++cbN);
    W[name] = function (json) { try { delete W[name]; } catch (e) {} var o; try { o = JSON.parse(json); } catch (e2) { o = { ok: false, why: String(json) }; } done(o); };
    MeridianCore.start(method, JSON.stringify(args || {}), name);
  }
  function disconnected() { return TW().empty("Not connected", "Open this page with ?mock=1 to try it, or from Core once the methods are wired."); }
  function secOf(id) {
    if (id === "survival") return "health";
    if (id === "care" || id === "learn") return "upkeep";
    if (id === "net" || id === "about") return "system";
    if (id === "apps" || id === "setup") return id;
    return "health";
  }
  function outcomeKind(o) {
    if (o === "PASS") return "ok";
    if (o === "UNRESOLVED") return "busy";
    if (o === "FAIL" || o === "BLOCKED" || o === "INFRASTRUCTURE_ERROR") return "bad";
    return "";
  }
  function sizeOf(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " bytes";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    return (n / 1048576).toFixed(1) + " MB";
  }
  function memText(info) {
    var s = info && info.memory ? String(info.memory) : "";
    var m = s.match(/\(([\d.]+)\s*%\)/);
    return m ? "MEM " + Math.round(Number(m[1])) + "%" : "MEM —";
  }
  function batText(info) {
    if (!info || info.battery == null || info.battery === -1000) return "BAT —";
    return "BAT " + Math.round(Number(info.battery) / 10) + "°";
  }
  function details(obj) {
    return TW().acts('<button type="button" class="tw-b" data-details="1">Details</button>')
      + '<div class="tw-fold" hidden>' + TW().pre(JSON.stringify(obj, null, 2)) + "</div>";
  }
  function valueRows(obj) {
    if (obj == null) return TW().empty("No answer", "");
    if (typeof obj !== "object") return TW().row("Value", String(obj), "");
    var keys = Object.keys(obj), h = "";
    keys.forEach(function (k) {
      var v = obj[k];
      if (v && typeof v === "object") h += TW().row(k, Array.isArray(v) ? v.length + " items" : Object.keys(v).length + " fields", "");
      else h += TW().row(k, v == null ? "" : String(v), "");
    });
    return h + details(obj);
  }
  function healthRow(it, parked) {
    var why = it.why || "";
    var fix = it.fix == null ? "" : String(it.fix);
    var sentence = why;
    if (fix && sentence.indexOf(fix) < 0) sentence = sentence ? sentence + " " + fix : fix;
    var acts = "";
    if (!parked && it.fix != null) acts += '<button type="button" class="tw-b pri" data-repair="' + TW().esc(it.id) + '">Repair</button>';
    if (!parked && it.where === "setup") acts += '<button type="button" class="tw-b" data-sec="setup">Setup</button>';
    if (!parked) acts += '<button type="button" class="tw-b" data-leave="' + TW().esc(it.id) + '">Leave it</button>';
    var h = TW().finding(it.title || it.id, sentence, acts);
    if (it.busy) h += TW().stat("working · " + (it.busy.step || ""), "busy");
    if (it.last && it.last.outcome) h += TW().stat(it.last.outcome + (it.last.note ? " · " + it.last.note : ""), outcomeKind(it.last.outcome));
    return h;
  }
  function drawHealth() {
    var s = call("health.state", {});
    if (!s) return disconnected();
    var h = TW().stat(s.summary || "");
    h += TW().acts('<button type="button" class="tw-b pri" data-start="diagnostics.run">Run full check &amp; export log</button>');
    h += TW().seg([["read", "Read"], ["write", "Write"]], s.mode, "data-mode");
    var items = s.items || [];
    if (!items.length) h += TW().empty("Nothing in the list", "");
    items.forEach(function (it) { h += healthRow(it, false); });
    var left = s.left || [];
    if (left.length) {
      h += TW().title("Left for a day");
      left.forEach(function (it) { h += healthRow(it, true); });
    }
    return h;
  }
  function drawApps() {
    var s = call("roster", {});
    if (!s) return disconnected();
    var apps = s.apps || {}, names = Object.keys(apps);
    if (!names.length) return TW().empty("No apps", "Core has not seen the family yet.");
    return names.map(function (id) {
      var a = apps[id] || {};
      var on = a.status === "in step";
      var dot = '<span class="tw-dot' + (on ? " up" : "") + '"></span>';
      var ver = a.version ? '<span class="tw-note">' + TW().esc(a.version) + "</span>" : "";
      return TW().row(id, [a.status, a.why].filter(Boolean).join(" · "), dot + ver);
    }).join("");
  }
  function kindOf(id) {
    id = id || "";
    if (id.indexOf("termux") === 0) return "termux";
    if (id.indexOf("pkg:") === 0) return "pkg";
    if (id.indexOf("model:") === 0) return "model";
    if (id.indexOf("bin:") === 0) return "bin";
    if (id.indexOf("search:") === 0) return "search";
    return "other";
  }
  function gateRow(g) {
    var ctl = "";
    if (g.link) ctl += '<a class="tw-b" href="' + TW().esc(g.link) + '">' + TW().esc(g.linkName || "Open") + "</a>";
    if (g.link2) ctl += '<a class="tw-b" href="' + TW().esc(g.link2) + '">' + TW().esc(g.link2Name || "Open") + "</a>";
    if (g.id === "permission") ctl += '<button type="button" class="tw-b pri" data-permit="1">Allow</button>';
    if (g.copy) ctl += '<button type="button" class="tw-b" data-copy="' + TW().esc(g.copy) + '">Copy</button>';
    var h = TW().title("Termux") + TW().row(g.title || "Termux", g.words || "", ctl);
    if (g.copy) h += TW().pre(g.copy);
    return h;
  }
  function drawSetup() {
    var s = call("setup.state", {});
    if (!s || (!s.lines && !s.gate)) s = call("setup.check", {});
    if (!s) return disconnected();
    if (s.gate && s.gate.id) return gateRow(s.gate) + (s.why ? TW().stat(s.why, "bad") : "") + (note ? TW().pre(note) : "");
    var groups = { termux: [], pkg: [], model: [], bin: [], search: [], other: [] };
    (s.lines || []).forEach(function (it) { (groups[kindOf(it.id)] || groups.other).push(it); });
    var titles = [["termux", "Termux"], ["pkg", "Packages"], ["model", "Models"], ["bin", "Ports"], ["search", "Search"]];
    var h = "";
    if (s.why) h += TW().stat(s.why, "bad");
    titles.forEach(function (pair) {
      var list = groups[pair[0]];
      h += TW().title(pair[1], list.length ? "" : "none");
      list.forEach(function (it) { h += TW().row(it.words || it.id, it.state || "", ""); });
    });
    if (groups.other.length) {
      h += TW().title("Also");
      groups.other.forEach(function (it) { h += TW().row(it.words || it.id, it.state || "", ""); });
    }
    var old = s.old || [];
    h += TW().title("Old leftovers", old.length ? "" : "none");
    old.forEach(function (o) {
      h += TW().row(o.path, sizeOf(o.bytes) + (o.what ? " · " + o.what : ""), '<button type="button" class="tw-b" data-remove="' + TW().esc(o.path) + '">Remove</button>');
    });
    if (note) h += TW().pre(note);
    h += TW().acts('<button type="button" class="tw-b pri" data-start="setup.run">Run setup</button><button type="button" class="tw-b" data-check="1">Look again</button>');
    return h;
  }
  function drawValues(method, action) {
    if (!bridge()) return disconnected();
    var s = call(method, {});
    var h = s == null ? TW().empty("No answer", "") : valueRows(s);
    if (action) h += TW().acts('<button type="button" class="tw-b pri" data-start="' + action + '">' + TW().esc(action === "care.run" ? "Run upkeep" : "Export") + "</button>");
    if (note) h += TW().pre(note);
    return h;
  }
  function body() {
    if (panel === "health") return drawHealth();
    if (panel === "survival") return drawValues("survival");
    if (panel === "apps") return drawApps();
    if (panel === "setup") return drawSetup();
    if (panel === "care") return drawValues("care.last", "care.run");
    if (panel === "learn") return drawValues("learn.state", "learn.run");
    if (panel === "net") return drawValues("net.probe");
    if (panel === "about") return drawValues("core.info");
    return disconnected();
  }
  function frame(inner) {
    var info = call("core.info", {}) || {};
    var strip = '<span class="pg-t">' + TW().esc(memText(info)) + '</span><span class="pg-t">' + TW().esc(batText(info)) + "</span>";
    var sec = secOf(panel);
    var html = TW().head("Meridian Core", strip);
    html += TW().nav(SECS, sec, "data-sec", "Core");
    if (TABS[sec]) html += TW().tabs(TABS[sec], panel, "data-tab");
    html += '<div class="tw-page">' + inner + "</div>";
    return html;
  }
  function draw() {
    var root = document.getElementById("page");
    if (!root || !W.MeridianTW) return;
    root.innerHTML = frame(body());
  }
  function stopWatch() { if (watch) { clearInterval(watch); watch = 0; } }
  function gateId(s) { return s && s.gate && s.gate.id ? s.gate.id : ""; }
  function stepRunning(s) {
    var steps = (s && s.steps) || [];
    for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].state === "running") return true;
    return false;
  }
  function watchSetup() {
    stopWatch();
    var n = 0, seen = false, was = gateId(call("setup.state", {}));
    watch = setInterval(function () {
      if (panel !== "setup") { stopWatch(); return; }
      n++;
      var s = call("setup.state", {});
      var id = gateId(s), running = stepRunning(s);
      if (running) seen = true;
      if (id !== was || (seen && !running)) { stopWatch(); draw(); }
      else if (n > 45) stopWatch();
    }, 1200);
  }
  /** Setup until this Core's inventory is ready; otherwise Health. No answer yet is Setup. */
  function firstPanel(state) {
    return state && state.ready === true ? "health" : "setup";
  }
  function show(id) { panel = id; note = ""; stopWatch(); draw(); }
  function onClick(ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("button") : null;
    if (!b) return;
    if (b.hasAttribute("data-sec")) {
      var sec = b.getAttribute("data-sec");
      show(sec === "upkeep" ? "care" : sec === "system" ? "net" : sec);
      return;
    }
    if (b.hasAttribute("data-tab")) { show(b.getAttribute("data-tab")); return; }
    if (b.hasAttribute("data-details")) {
      var fold = b.parentElement && b.parentElement.nextElementSibling;
      if (fold) fold.hidden = !fold.hidden;
      return;
    }
    if (b.hasAttribute("data-repair")) {
      var id = b.getAttribute("data-repair");
      b.disabled = true;
      start("health.repair", { id: id }, function (r) { note = JSON.stringify(r); draw(); });
      return;
    }
    if (b.hasAttribute("data-leave")) { call("health.leave", { id: b.getAttribute("data-leave") }); draw(); return; }
    if (b.hasAttribute("data-remove")) { call("setup.removeOld", { path: b.getAttribute("data-remove") }); draw(); return; }
    if (b.hasAttribute("data-check")) { note = ""; call("setup.check", {}); draw(); return; }
    if (b.hasAttribute("data-permit")) { call("setup.permit", {}); watchSetup(); return; }
    if (b.hasAttribute("data-copy")) {
      var line = b.getAttribute("data-copy");
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(line); } catch (e) {}
      b.textContent = "Copied";
      return;
    }
    if (b.hasAttribute("data-mode")) { call("health.mode", { mode: b.getAttribute("data-mode") }); draw(); return; }
    if (b.hasAttribute("data-start")) {
      var method = b.getAttribute("data-start");
      note = "working…";
      draw();
      start(method, {}, function (r) {
        note = typeof r === "string" ? r : JSON.stringify(r, null, 2);
        draw();
        if (method === "setup.run") watchSetup();
      });
    }
  }
  function boot() {
    panel = firstPanel(call("setup.state", {}));
    document.addEventListener("click", onClick);
    draw();
  }
  W.firstPanel = firstPanel;
  W.coreView = show;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window === "undefined" ? globalThis : window);
