/* MERIDIAN_APP_REPAIR  meridian-app-repair.js: the Fixer's page "Own apps": from an app of Meridian that fell over to a new one that
   does not, on this phone. Aurora tells it, step by step; the steps themselves are tools/repair/loop.py's, and a step counts only
   when that script measured it. The page shows its record (show --json) and nothing else: no step is drawn that did not happen.
     MeridianPage.need("fixer.apps") -> { html(), bind(), tell(record) }
   The test and the repair are written by an agent over Online access (repair_app); signing is the owner's, in Termux. */
(function (W) {
  "use strict";
  var D = W.document, STEPS = [["found", "Found"], ["proved", "Shown by a test"], ["repaired", "Repaired"], ["built", "Built here"], ["signed", "Signed by you"], ["closed", "Works again"]];
  var APPS = [["core", "Core"], ["chat", "Chat"], ["gaming", "Gaming"], ["parallel", "Parallel"], ["nullcloud", "NullCloud"], ["glegoo", "GleGoo"]];
  var REPO = 'cd "$HOME/Meridian-Code" 2>/dev/null || { echo "NO: There is no ~/Meridian-Code on this phone."; exit 0; }; [ -f tools/repair/loop.py ] || { echo "NO: This source has no repair loop yet. Update it first."; exit 0; }; python3 tools/repair/loop.py ';
  var SIGN = "cd ~/Meridian-Code && python3 tools/repair/loop.py sign";
  var rec = null, asked = false, busy = "", no = "", app = "glegoo", timer = 0, told = null;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function name(a) { var x = APPS.filter(function (y) { return y[0] === a; })[0]; return x ? x[1] : a; }
  function last(r) { var l = null; STEPS.forEach(function (s) { if (r && r.steps && r.steps[s[0]]) l = s[0]; }); return l; }
  function time(s) { s = Math.round(Number(s) || 0); return s < 90 ? s + " seconds" : Math.round(s / 60) + " minutes"; }
  /* what Aurora says: only what the record holds */
  function tell(r) {
    if (!r || !r.steps) return "";
    var k = last(r), p = (r.places || [])[0], file = p ? p.file.split("/").pop() : "";
    if (k === "found") return p ? "I found it. " + name(r.app) + " fell over in " + file + ", line " + p.line + ". Next comes a test that shows it every time." : name(r.app) + " fell over, but its trace names no line of ours. It has to be looked for by hand.";
    if (k === "proved") return "Now the fault can be shown every time: a new test fails just where " + name(r.app) + " did. Nothing is repaired yet.";
    if (k === "repaired") return "The repair holds. The test passes now, and so does everything beside it. " + (r.steps.repaired.files || []).length + ((r.steps.repaired.files || []).length === 1 ? " file" : " files") + " changed, in a copy of the source.";
    if (k === "built") return "The new " + name(r.app) + " is built, here on the phone, in " + time(r.steps.built.seconds) + ". Now it is your turn: only you can sign it.";
    if (k === "signed") return "Thank you. Install it, and then do the same taps once more.";
    if (k === "closed") return "It works. From the fall to here it took " + time(r.steps.closed.at - r.steps.found.at) + ", all of it on this phone.";
    return "";
  }
  function row(s) {
    var d = rec && rec.steps[s[0]], next = rec && !d && (STEPS[STEPS.findIndex(function (x) { return x[0] === s[0]; }) - 1] || ["found"])[0] === last(rec);
    return '<li class="' + (d ? "ok" : next ? "now" : "") + '"><b>' + s[1] + "</b><span>" + (d ? esc(new Date(d.at * 1000).toTimeString().slice(0, 8)) + ", " + esc(d.seconds) + " s" : "") + "</span></li>";
  }
  function html() {
    var k = last(rec), h = '<div class="fxapps" id="fxapps">';
    if (!asked) return h + '<article class="pmcard"><p class="pmfine">Looking whether a repair is going on.</p></article></div>';
    if (rec) {
      h += '<article class="pmcard"><b>' + esc(name(rec.app)) + '</b><p class="fxtell">' + esc(tell(rec)) + '</p><ol class="fxway">' + STEPS.map(row).join("") + "</ol></article>";
      if (k === "found" || k === "proved") h += '<article class="pmcard"><p class="pmfine">' + (k === "found" ? "The test" : "The repair") + ' comes from your agent over Online access. Each one is shown to you before it runs.</p></article>';
      if (k === "repaired") h += '<button type="button" class="btn" data-fxa="build"' + (busy ? " disabled" : "") + ">" + (busy === "build" ? "Building" : "Build the new " + esc(name(rec.app))) + "</button>";
      if (k === "built") h += '<article class="pmcard"><p class="pmfine">In Termux. Your key and its password stay there.</p><pre class="fxcmd">' + esc(SIGN) + '</pre><button type="button" class="btn" data-fxa="copy">Copy</button></article>';
      if (k === "signed") h += '<button type="button" class="btn" data-fxa="close"' + (busy ? " disabled" : "") + ">I did the same taps again, and it works</button>";
      if (no || rec.no) h += '<article class="pmcard"><p class="fxno">' + esc(no || rec.no) + "</p></article>";
      return h + '<div class="fxrow"><button type="button" class="btn" data-fxa="look">Look again</button><button type="button" class="btn" data-fxa="drop">' + (k === "closed" ? "Put it away" : "End this repair") + "</button></div></div>";
    }
    h += '<article class="pmcard"><b>One of my apps fell over</b><p class="pmfine">I look for its newest crash file in Download, find the line in the source on this phone, and stay with it until the same taps work again.</p><div class="fxpick">' + APPS.map(function (a) { return '<button type="button" data-fxapp="' + a[0] + '" aria-pressed="' + (a[0] === app) + '">' + a[1] + "</button>"; }).join("") + "</div></article>";
    if (no) h += '<article class="pmcard"><p class="fxno">' + esc(no) + "</p></article>";
    return h + '<button type="button" class="btn" data-fxa="start"' + (busy ? " disabled" : "") + ">" + (busy === "start" ? "Looking" : "Find it") + "</button></div>";
  }
  function draw() { var el = D.getElementById("fxapps"); if (el) el.outerHTML = html(); }
  function sh(args, ms, kind) {
    var J = W.MeridianJobs; if (!J || !J.available || !J.available()) return Promise.resolve({ text: "NO: Meridian Core is needed for this.", ok: false });
    return J.run("termux", kind ? { script: REPO + args, jobKind: kind } : { script: REPO + args }, { timeoutMs: ms || 60000, prefix: "repair", steps: false });
  }
  function refusal(r) { var m = /^NO: ([\s\S]*)/m.exec(r.text || ""); return m ? m[1].trim().slice(0, 900) : r.ok === false && r.err ? String(r.err) : ""; }
  function look() {
    return sh("show --json", 60000).then(function (r) {
      var was = told, v = null; try { v = JSON.parse(r.text); } catch (e) { v = null; }   /* no repair going on is said in words, not in JSON */
      if (!v && !/^NO: No repair/m.test(r.text || "")) no = refusal(r);
      rec = v && v.steps ? v : null; asked = true; told = rec ? rec.crash + last(rec) : "";
      if (rec && was !== null && told !== was) MeridianEngines.ask("aurora", "say", { text: tell(rec) }, { from: "app-repair" });   /* she speaks when a step was just done, not each time the page opens */
      draw(); again();
    });
  }
  function again() { W.clearTimeout(timer); if (D.getElementById("fxapps") && rec && last(rec) !== "closed" && !D.hidden) timer = W.setTimeout(look, 8000); }
  function act(what) {
    if (what === "look") { no = ""; look(); return; }
    if (what === "copy") { try { W.navigator.clipboard.writeText(SIGN); } catch (e) { no = "It could not be copied. Hold the line to select it."; draw(); } return; }
    if (busy) return;
    busy = what; no = ""; draw();
    sh(what === "start" ? "start " + app : what === "close" ? "close 'the same taps, by the owner'" : what, what === "build" ? 3600000 : 90000, what === "build" ? "build" : "").then(function (r) { busy = ""; no = refusal(r); look(); });
  }
  function bind() {
    if (!D.getElementById("fxa-css")) { var st = D.createElement("style"); st.id = "fxa-css";
      st.textContent = ".fxapps{display:grid;gap:12px}.fxtell{margin:6px 0 10px;font-size:1.02em;line-height:1.5}.fxway{list-style:none;margin:0;padding:0;display:grid;gap:8px}.fxway li{display:flex;justify-content:space-between;gap:12px;opacity:.5;padding-left:16px;position:relative}.fxway li::before{content:'';position:absolute;left:0;top:.35em;width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.5}.fxway li.ok{opacity:1}.fxway li.ok::before{background:#8fc7a3;opacity:1}.fxway li.now{opacity:.85}.fxway b{font-weight:600}.fxway span{opacity:.7;font-variant-numeric:tabular-nums}.fxno{margin:0;white-space:pre-wrap}.fxcmd{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0;user-select:text}.fxrow,.fxpick{display:flex;flex-wrap:wrap;gap:8px}.fxpick{margin-top:10px}.fxpick button{min-height:42px;padding:0 14px;border-radius:10px;border:1px solid rgba(140,160,190,.3);background:none;color:inherit;font:inherit}.fxpick button[aria-pressed=true]{background:rgba(140,160,190,.18);font-weight:600}.fxrow .btn{flex:1}";
      (D.head || D.documentElement).appendChild(st); }
    look();
  }
  D.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-fxa],[data-fxapp]"); if (!b) return;
    if (b.hasAttribute("data-fxapp")) { app = b.getAttribute("data-fxapp"); no = ""; draw(); } else act(b.getAttribute("data-fxa"));
  });
  W.MeridianPage.provide("fixer.apps", function () { return { html: html, bind: bind, tell: tell }; });
})(window);
