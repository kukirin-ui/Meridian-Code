/* meridian-vm-lab.js: Parallel's Labs › Android VM tab (window.MeridianVmLab), phase 0 of the Android VM lab.
   What it shows, in order, each step only when the one before it is done:
     1 This phone   AVF's facts from window.MeridianVm.probe() (lab/vm Probe): the one fact that stops a VM, in words.
     2 Permissions  MANAGE_VIRTUAL_MACHINE and USE_CUSTOM_VIRTUAL_MACHINE. Allow shows what Core will do; Grant asks Core's
                    typed operation vm.grant (phone/elevation Ops: fixed text, only for Parallel). Nothing is granted
                    without the second tap.
     3 Test guest   Alpine Linux's arm64 "virt" kernel and initramfs, pinned by size and SHA-256 (lab/vm Guest), about 20 MB.
     4 VM           Start boots it in a foreground service (it outlives this screen), Stop ends it; its console follows.
   The page never names a file, a URL or a command: the bridge only has probe, status, console, prepare, start, stop. */
(function (W) {
  "use strict";
  var D = W.document;
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function vm() { return W.MeridianVm || null; }
  function ask(fn, arg) { try { var b = vm(); return b ? JSON.parse(arg === undefined ? b[fn]() : b[fn](arg)) : null; } catch (e) { return null; } }
  var P = null, S = null, lines = [], next = 0, asking = false, note = "", timer = 0;

  function mb(n) { return (Number(n || 0) / 1048576).toFixed(1) + " MB"; }
  function step(n, title, line, body, done) {
    return '<div class="lbx-item vml-step' + (done ? " on" : "") + '"><div class="lbx-it"><b>' + n + ' · ' + E(title) + (done ? ' ✓' : '') + '</b><span>' + E(line) + '</span></div>' + (body || "") + '</div>';
  }
  function html() {
    P = ask("probe"); S = ask("status");
    clearTimeout(timer); timer = setTimeout(tick, 0);
    if (!vm()) return '<section class="pmcard" id="vml"><b class="pmlbl">Android VM</b><p class="pmfine">This build of Parallel has no VM bridge (lab/vm). Nothing was run.</p></section>';
    return '<section class="pmcard" id="vml"><b class="pmlbl">Android VM</b>'
      + '<p class="pmfine">A virtual machine on this phone through Android\'s own Virtualization Framework (AVF): no root, its own kernel, its own memory. Phase 0 boots a small Linux to prove the phone can; a full Android guest comes next.</p>'
      + body() + '</section>';
  }
  function body() {
    if (!P) return '<p class="lte-fine">The VM bridge did not answer.</p>';
    var g = (S && S.guest) || {}, v = (S && S.vm) || {}, phase = v.phase || "IDLE";
    var avf = !P.unsupported, granted = P.ready, ready = !!g.ready, live = phase === "STARTING" || phase === "RUNNING" || phase === "STOPPING";
    var facts = "Android " + E(P.sdk) + " · feature " + (P.feature ? "yes" : "no") + " · manager " + (P.manager ? "yes" : "no") + " · non-protected VMs " + (P.nonProtectedVm ? "yes" : "no");
    var h = step(1, "This phone", avf ? "AVF is here: this phone can run a non-protected VM." : P.why, '<p class="lte-fine">' + facts + '</p>', avf);
    if (!avf) return h;
    var perm = granted ? "Parallel holds both permissions." : "Parallel needs MANAGE_VIRTUAL_MACHINE and USE_CUSTOM_VIRTUAL_MACHINE; only Core can give them.";
    var pb = "";
    if (!granted) pb = asking
      ? '<p class="lte-fine">Core will run, as the shell user: pm grant com.meridian.parallel for those two permissions, nothing else. Android gives them for development; you can take them back here.</p><div class="lbx-row"><button type="button" class="ghost" data-vml="grant">Grant</button><button type="button" class="ghost" data-vml="cancel">Cancel</button></div>'
      : '<div class="lbx-row"><button type="button" class="ghost" data-vml="allow" data-needs="shell">Allow</button></div>';
    else pb = '<div class="lbx-row"><button type="button" class="ghost" data-vml="revoke" data-needs="shell"' + (live ? " disabled" : "") + '>Take back</button></div>';
    h += step(2, "Permissions", perm, pb, granted);
    if (!granted) return h + (note ? '<p class="lte-fine">' + E(note) + '</p>' : "");
    var gl = g.preparing ? (g.step || "Downloading") + " · " + mb(g.done) + " of " + mb(g.total) : g.error ? "The download failed: " + g.error : ready ? E(g.name) + " is downloaded and checked." : "Alpine Linux's kernel and initramfs, " + mb(g.total) + ", checked by SHA-256.";
    h += step(3, "Test guest", gl, ready || g.preparing ? "" : '<div class="lbx-row"><button type="button" class="ghost" data-vml="prepare">Download</button></div>', ready);
    if (!ready) return h + (note ? '<p class="lte-fine">' + E(note) + '</p>' : "");
    var vl = phase === "IDLE" ? "Boots the guest with 256 MB and one CPU; it keeps running when you leave this screen." : phase + (v.why ? ": " + v.why : "");
    var vb = '<div class="lbx-row">' + (live ? '<button type="button" class="ghost" data-vml="stop"' + (phase !== "RUNNING" ? " disabled" : "") + '>Stop</button>' : '<button type="button" class="ghost" data-vml="start">Start</button>') + '</div>'
      + '<pre class="lbx-out vml-con" id="vmlcon">' + E(lines.join("\n")) + '</pre>';
    h += step(4, "VM", vl, vb, phase === "RUNNING");
    return h + (note ? '<p class="lte-fine">' + E(note) + '</p>' : "");
  }
  function paint() {
    var el = D.getElementById("vml"); if (!el) return false;
    var con = D.getElementById("vmlcon"), stick = !con || con.scrollTop + con.clientHeight >= con.scrollHeight - 8;
    var t = D.createElement("div"); t.innerHTML = html(); el.replaceWith(t.firstChild);
    con = D.getElementById("vmlcon"); if (con && stick) con.scrollTop = con.scrollHeight;
    return true;
  }
  function pull() {
    var c = ask("console", next); if (!c) return;
    if (c.missed > 0) lines.push("… " + c.missed + " older lines are gone");
    (c.lines || []).forEach(function (l) { lines.push((l.src === "lab" ? "» " : "") + l.text); });
    if (lines.length > 4000) lines = lines.slice(-4000);
    next = c.next;
  }
  /* polls only while this tab is on screen: 1 s while something moves, else every 5 s */
  function tick() {
    clearTimeout(timer);
    if (!D.getElementById("vml") || D.hidden) return;
    pull();
    var g = (S && S.guest) || {}, phase = ((S && S.vm) || {}).phase || "IDLE";
    var moving = g.preparing || phase === "STARTING" || phase === "RUNNING" || phase === "STOPPING";
    var con = D.getElementById("vmlcon");
    if (con && moving) { var stick = con.scrollTop + con.clientHeight >= con.scrollHeight - 8; con.textContent = lines.join("\n"); if (stick) con.scrollTop = con.scrollHeight; }
    if (!moving || !con) paint(); else { var s2 = ask("status"); if (s2 && JSON.stringify(s2) !== JSON.stringify(S)) paint(); }
    timer = setTimeout(tick, moving ? 1000 : 5000);
  }
  function act(what) {
    note = "";
    if (what === "allow") { asking = true; return paint(); }
    if (what === "cancel") { asking = false; return paint(); }
    if (what === "grant" || what === "revoke") {
      asking = false;
      if (!W.MeridianExec) { note = "Core's helper is not reachable from this app."; return paint(); }
      note = what === "grant" ? "Asking Core…" : "Taking the permissions back…"; paint();
      return MeridianExec.op(what === "grant" ? "vm.grant" : "vm.revoke", [], function (r) { note = r.ok ? "" : "Core: " + (r.why || r.err || "no answer"); paint(); });
    }
    var r = ask(what); if (r && !r.ok) note = r.why || "Refused.";
    if (what === "start") { lines = []; next = 0; }
    paint(); clearTimeout(timer); timer = setTimeout(tick, 300);
  }
  D.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest("[data-vml]"); if (b && !b.disabled) act(b.getAttribute("data-vml")); });
  D.addEventListener("visibilitychange", function () { if (!D.hidden) tick(); });
  W.MeridianVmLab = { html: html, refresh: paint };
})(window);
