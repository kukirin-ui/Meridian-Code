/* Core's IDE page. Java is reached only through MeridianCore.call and MeridianCore.start. */
(function (W) {
  "use strict";
  var panel = "health";
  var cbN = 0;
  var watch = 0;
  function mask(t) {
    t = t == null ? "" : String(t);
    try { if (W.MeridianSecrets && typeof MeridianSecrets.mask === "function") return MeridianSecrets.mask(t); } catch (e) {}
    return t;
  }
  function esc(t) {
    return mask(t).replace(/[&<>"]/g, function (c) {
      if (c === "&") return "&" + "amp;";
      if (c === "<") return "&" + "lt;";
      if (c === ">") return "&" + "gt;";
      return "&" + "quot;";
    });
  }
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
  function tree(v, indent) {
    indent = indent || 0;
    var pad = new Array(indent + 1).join("  ");
    if (v == null) return pad + "—";
    if (typeof v !== "object") return pad + esc(v);
    if (Array.isArray(v)) {
      if (!v.length) return pad + "(empty)";
      return v.map(function (x) { return tree(x, indent); }).join("\n");
    }
    var keys = Object.keys(v);
    if (!keys.length) return pad + "(empty)";
    return keys.map(function (k) {
      var val = v[k];
      if (val && typeof val === "object") return pad + esc(k) + "\n" + tree(val, indent + 1);
      return pad + esc(k) + ": " + esc(val);
    }).join("\n");
  }
  function empty(msg) { return '<div class="empty">' + esc(msg) + "</div>"; }
  function disconnected() { return empty("Not connected. Open this page with ?mock=1 to try it, or from Core once the methods are wired."); }

  function healthCard(it, parked) {
    var h = '<article class="card' + (it.level === 1 ? " lv1" : "") + '">';
    h += "<h2>" + esc(it.title || it.id) + "</h2>";
    if (it.why) h += '<p class="why">' + esc(it.why) + "</p>";
    if (it.where) h += '<p class="where">what you do: ' + esc(it.where) + "</p>";
    if (it.last) h += '<p class="meta">' + esc(it.last.outcome || "") + (it.last.note ? " · " + esc(it.last.note) : "") + "</p>";
    if (it.busy) h += '<p class="meta">working · ' + esc(it.busy.step || "") + "</p>";
    h += '<div class="row">';
    if (!parked && it.fix != null) h += '<button type="button" class="act" data-repair="' + esc(it.id) + '">' + esc(it.fix) + "</button>";
    if (!parked) h += '<button type="button" class="quiet" data-leave="' + esc(it.id) + '">Leave it</button>';
    h += "</div></article>";
    return h;
  }
  function drawHealth(root) {
    var s = call("health.state", {});
    if (!s) { root.innerHTML = disconnected(); return; }
    var html = "<h1>Health</h1>";
    html += '<p class="sub">' + esc(s.summary || "") + "</p>";
    html += '<div class="counts"><span>' + esc(s.needYou) + " need you</span><span>" + esc(s.worthALook) + " worth a look</span><span>mode " + esc(s.mode) + "</span></div>";
    html += '<div class="row">';
    html += '<button type="button" class="quiet" data-mode="read"' + (s.mode === "read" ? " disabled" : "") + ">Read</button>";
    html += '<button type="button" class="quiet" data-mode="write"' + (s.mode === "write" ? " disabled" : "") + ">Write</button>";
    html += "</div>";
    var items = s.items || [];
    if (!items.length) html += empty("Nothing in the list.");
    items.forEach(function (it) { html += healthCard(it, false); });
    var left = s.left || [];
    if (left.length) {
      html += "<h1>Left for a day</h1>";
      left.forEach(function (it) { html += healthCard(it, true); });
    }
    root.innerHTML = html;
  }
  function drawTree(root, title, method, args, blurb) {
    if (!bridge()) { root.innerHTML = "<h1>" + esc(title) + "</h1>" + disconnected(); return; }
    var s = call(method, args || {});
    var html = "<h1>" + esc(title) + "</h1>";
    if (blurb) html += '<p class="sub">' + esc(blurb) + "</p>";
    if (s == null) html += empty("No answer.");
    else html += '<div class="card"><div class="tree">' + tree(s) + "</div></div>";
    if (method === "care.last") html += '<div class="row"><button type="button" class="act" data-start="care.run">Run upkeep</button></div><div id="job"></div>';
    if (method === "learn.state") html += '<div class="row"><button type="button" class="act" data-start="learn.run">Export</button></div><div id="job"></div>';
    if (method === "setup.state") html += '<div class="row"><button type="button" class="act" data-start="setup.run">Run setup</button></div><div id="job"></div>';
    root.innerHTML = html;
  }
  function sizeOf(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " bytes";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    return (n / 1048576).toFixed(1) + " MB";
  }
  function gateCard(g) {
    var h = '<article class="card"><h2>' + esc(g.title || "") + "</h2>";
    if (g.words) h += '<p class="why">' + esc(g.words) + "</p>";
    h += '<div class="row">';
    if (g.link) h += '<a class="act" href="' + esc(g.link) + '">' + esc(g.linkName || g.link) + "</a>";
    if (g.link2) h += '<a class="act" href="' + esc(g.link2) + '">' + esc(g.link2Name || g.link2) + "</a>";
    if (g.id === "permission") h += '<button type="button" class="act" data-permit="1">Allow</button>';
    if (g.copy) h += '<button type="button" class="act" data-copy="' + esc(g.copy) + '">Copy</button>';
    h += "</div>";
    if (g.copy) h += '<div class="tree">' + esc(g.copy) + "</div>";
    h += "</article>";
    return h;
  }
  function drawSetup(root) {
    var s = call("setup.state", {});
    if (!s || (!s.lines && !s.gate)) s = call("setup.check", {});
    if (!s) { root.innerHTML = "<h1>Setup</h1>" + disconnected(); return; }
    var html = "<h1>Setup</h1>";
    if (s.why) html += '<p class="why">' + esc(s.why) + "</p>";
    if (s.gate && s.gate.id) {
      html += gateCard(s.gate);
      root.innerHTML = html;
      return;
    }
    var lines = s.lines || [];
    if (!lines.length) html += empty("No inventory yet.");
    lines.forEach(function (it) {
      html += '<article class="card"><h2>' + esc(it.words || it.id) + '</h2><p class="meta">' + esc(it.state || "") + "</p></article>";
    });
    var old = s.old || [];
    html += "<h1>Old leftovers</h1>";
    if (!old.length) html += empty("None.");
    old.forEach(function (o) {
      html += '<article class="card"><h2>' + esc(o.path) + "</h2>";
      html += '<p class="meta">' + esc(sizeOf(o.bytes)) + (o.what ? " · " + esc(o.what) : "") + "</p>";
      html += '<button type="button" class="act" data-remove="' + esc(o.path) + '">Remove</button></article>';
    });
    html += '<div class="row"><button type="button" class="act" data-start="setup.run">Run setup</button>';
    html += '<button type="button" class="quiet" data-check="1">Look again</button></div><div id="job"></div>';
    root.innerHTML = html;
  }
  function draw(root) {
    if (panel === "health") drawHealth(root);
    else if (panel === "roster") drawTree(root, "Apps in step", "roster");
    else if (panel === "setup") drawSetup(root);
    else if (panel === "care") drawTree(root, "Upkeep", "care.last");
    else if (panel === "learn") drawTree(root, "Learning export", "learn.state");
    else if (panel === "survival") drawTree(root, "Survival", "survival");
    else if (panel === "net") drawTree(root, "Network", "net.probe");
    else if (panel === "about") drawTree(root, "About", "core.info");
  }
  function stopWatch() { if (watch) { clearInterval(watch); watch = 0; } }
  function gateId(s) { return s && s.gate && s.gate.id ? s.gate.id : ""; }
  function stepRunning(s) {
    var steps = (s && s.steps) || [];
    for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].state === "running") return true;
    return false;
  }
  /** after Run setup or Allow, the gate is known only once the job's answer is in */
  function watchSetup(root) {
    stopWatch();
    var n = 0, seen = false, was = gateId(call("setup.state", {}));
    watch = setInterval(function () {
      if (panel !== "setup") { stopWatch(); return; }
      n++;
      var s = call("setup.state", {});
      var id = gateId(s), running = stepRunning(s);
      if (running) seen = true;
      if (id !== was || (seen && !running)) { stopWatch(); draw(root); }
      else if (n > 45) stopWatch();
    }, 1200);
  }
  /** Setup until this Core's inventory is ready; otherwise Health. No answer yet is Setup. */
  function firstPanel(state) {
    return state && state.ready === true ? "health" : "setup";
  }
  function boot() {
    panel = firstPanel(call("setup.state", {}));
    var root = document.getElementById("main");
    document.querySelectorAll("nav button").forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-panel") === panel); });
    document.querySelector("nav").addEventListener("click", function (ev) {
      var b = ev.target.closest("button[data-panel]"); if (!b) return;
      panel = b.getAttribute("data-panel");
      stopWatch();
      document.querySelectorAll("nav button").forEach(function (x) { x.classList.toggle("on", x === b); });
      draw(root);
    });
    root.addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-repair")) {
        var id = b.getAttribute("data-repair");
        b.disabled = true;
        start("health.repair", { id: id }, function () { draw(root); });
      } else if (b.hasAttribute("data-leave")) {
        call("health.leave", { id: b.getAttribute("data-leave") });
        draw(root);
      } else if (b.hasAttribute("data-remove")) {
        call("setup.removeOld", { path: b.getAttribute("data-remove") });
        draw(root);
      } else if (b.hasAttribute("data-check")) {
        call("setup.check", {});
        draw(root);
      } else if (b.hasAttribute("data-permit")) {
        call("setup.permit", {});
        watchSetup(root);
      } else if (b.hasAttribute("data-copy")) {
        var line = b.getAttribute("data-copy");
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(line); } catch (e) {}
        b.textContent = "Copied";
      } else if (b.hasAttribute("data-mode")) {
        call("health.mode", { mode: b.getAttribute("data-mode") });
        draw(root);
      } else if (b.hasAttribute("data-start")) {
        var method = b.getAttribute("data-start");
        var job = document.getElementById("job");
        if (job) job.innerHTML = '<p class="meta">working…</p>';
        start(method, {}, function (r) {
          if (method === "setup.run") { draw(root); watchSetup(root); return; }
          if (job) job.innerHTML = '<div class="card"><div class="tree">' + tree(r) + "</div></div>";
        });
      }
    });
    draw(root);
  }
  W.firstPanel = firstPanel;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window === "undefined" ? globalThis : window);
