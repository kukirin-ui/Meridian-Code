/* MERIDIAN_PRIV  meridian-priv.js: the suite's capability probe and its one execution engine (Chat, Gaming, Parallel,
   NullCloud; inlined, pinned per app).

   Capability probe (MeridianCap): what this phone allows right now, one of three levels:
     root  - su works (granted to Meridian through Core's helper or Termux)
     shell - Meridian Core's helper is running (the shell user, uid 2000, the same rights as adb)
     none  - neither: only what any app may do
   The level is set on <html data-cap="...">, and every element marked data-needs="shell" or data-needs="root" that the
   phone cannot run is removed from view by one CSS rule, in every app. Whether the helper runs, each app asks its own
   bridge. Whether the phone has root, only Meridian Core finds out (it grants access; HubActivity.capProbe runs su once
   per helper session) and keeps the answer in its data provider (ns "cap", key "now"). The apps read it; they never run
   su by themselves to find out, so a rooted phone shows no surprise root prompt from an app.

   Execution engine (MeridianExec): every privileged command of every app goes the same way, chosen when it runs:
     need "shell" -> Core's helper (MeridianAsync, else the older synchronous channels)
     need "root"  -> Core's helper running it through su (only when root was proven)
   It never falls back to Termux for a privileged command: Termux runs as an ordinary app, so the command would only be
   refused. The answer is always { ok, code, out, err, via, why }. */
(function () {
  "use strict";
  if (window.MeridianCap) return;
  var W = window, D = document;

  /* ---------- Core's helper: the one privileged channel ---------- */
  function shellUp() {
    try { if (W.MeridianAsync) return Number(MeridianAsync.state()) === 1; } catch (e) { }
    try { if (W.MeridianPhone && MeridianPhone.coreElevationState) return Number(MeridianPhone.coreElevationState()) === 1; } catch (e) { }
    try { if (W.MeridianElevate) return Number(MeridianElevate.state()) === 1; } catch (e) { }
    try { if (W.MeridianCoreLink && MeridianCoreLink.coreState) return Number(MeridianCoreLink.coreState()) === 1; } catch (e) { }
    return false;
  }
  var waits = {}, seq = 0, prev = W.__coreAsync;
  function route(id, r) {
    if (String(id).indexOf("mpriv") === 0) { var f = waits[id]; delete waits[id]; if (f) try { f(r || { ok: 0 }); } catch (e) { } return; }
    if (typeof prev === "function") return prev.apply(this, arguments);
  }
  /* results come back through one global per app; ours start with "mpriv", the app's own handler keeps everything else,
     also when the app sets it after this file */
  try { Object.defineProperty(W, "__coreAsync", { configurable: true, get: function () { return route; }, set: function (fn) { if (fn !== route) prev = fn; } }); }
  catch (e) { W.__coreAsync = route; }

  function norm(r, via) {
    r = r || {};
    var code = r.exit != null ? Number(r.exit) : r.code != null ? Number(r.code) : (r.ok ? 0 : 1);
    return { ok: !!r.ok && code === 0, code: code, out: String(r.out || ""), err: String(r.err || ""), via: r.ok ? via : "none", why: !r.ok ? String(r.err || "Core did not answer") : code !== 0 ? (String(r.err || "").trim() || "exit " + code) : "" };
  }
  function viaCore(script, cb, live) {
    if (W.MeridianAsync) {
      var id = "mpriv" + (++seq); waits[id] = function (r) { cb(norm(r, "core")); };
      try { MeridianAsync[live ? "live" : "run"](id, script); return; } catch (e) { delete waits[id]; }
    }
    setTimeout(function () {
      var r = null;
      try { if (W.MeridianPhone && MeridianPhone.coreRun) r = JSON.parse(MeridianPhone.coreRun(script)); } catch (e) { r = null; }
      if (!r) try { if (W.MeridianCoreLink && MeridianCoreLink.coreRun) r = JSON.parse(MeridianCoreLink.coreRun(script)); } catch (e) { r = null; }
      if (!r) try { if (W.MeridianElevate) { var o = JSON.parse(MeridianElevate.run(script) || "{}"); r = { ok: o.code != null, exit: o.code, out: o.out, err: o.err }; } } catch (e) { r = null; }
      cb(r ? norm(r, "core") : { ok: false, code: -1, out: "", err: "", via: "none", why: "no Core channel in this app" });
    }, 0);
  }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }

  /* ---------- the probe ---------- */
  var cap = { level: "none", root: false, shell: false, at: 0 };
  /* Core's record of this phone: the cap.now port (Core owns it; meridian-bus.js reads it and tells us when it changes) */
  function fromCore() { var e = W.MeridianBus ? MeridianBus.read("cap.now") : null; return e && e.data && typeof e.data.root === "boolean" ? e.data : null; }
  var listeners = [];
  function evaluate() {
    var before = cap.level, o = fromCore();
    cap.shell = shellUp();
    cap.root = !!(o && o.root);
    cap.level = cap.root && cap.shell ? "root" : cap.shell ? "shell" : "none";
    cap.at = Date.now();
    if (D.documentElement) D.documentElement.setAttribute("data-cap", cap.level);
    if (cap.level !== before) listeners.forEach(function (f) { try { f(cap.level, before); } catch (e) { } });
    return cap.level;
  }
  /* Core changed its record: apply it now, not on the next tick */
  if (W.MeridianBus) MeridianBus.subscribe("cap.now", function () { evaluate(); });

  /* ---------- gating: one rule removes what the phone cannot run ---------- */
  function css() {
    if (D.getElementById("mpriv-css") || !D.head) return;
    var st = D.createElement("style"); st.id = "mpriv-css";
    /* data-needs: shown only when the phone can run it. data-hint="shell": shown only while Core's helper is missing
       (the one thing the user can fix; a phone without root gets no hint about root, the settings are simply gone) */
    st.textContent = 'html:not([data-cap="shell"]):not([data-cap="root"]) [data-needs="shell"],html:not([data-cap="root"]) [data-needs="root"],html[data-cap="shell"] [data-hint="shell"],html[data-cap="root"] [data-hint="shell"]{display:none!important}';
    D.head.appendChild(st);
  }

  /* ---------- the engine ---------- */
  function has(need) { evaluate(); return need === "root" ? cap.level === "root" : need === "shell" ? cap.level !== "none" : true; }
  function run(script, need, cb, opt) {
    need = need === "root" ? "root" : "shell";
    var lvl = evaluate();
    if (need === "shell" && lvl === "none") { cb({ ok: false, code: -1, out: "", err: "", via: "none", why: "Meridian Core's helper is not running. Open Core and connect it." }); return; }
    if (need === "root" && lvl !== "root") { cb({ ok: false, code: -1, out: "", err: "", via: "none", why: cap.shell ? "This phone has no root, so this cannot run." : "Needs root through Meridian Core's helper, which is not running." }); return; }
    var body = need === "root" ? "su -c " + q(script) : script;
    viaCore(body, function (r) { if (r.via !== "none") r.via = need === "root" ? "core+su" : "core"; cb(r); }, opt && opt.live);
  }
  function runP(script, need, opt) { return new Promise(function (res) { run(script, need, res, opt); }); }

  function start() { css(); evaluate(); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", start); else start();
  setInterval(function () { if (!D.hidden) evaluate(); }, 3000);
  D.addEventListener("visibilitychange", function () { if (!D.hidden) evaluate(); });

  W.MeridianCap = {
    level: function () { return evaluate(); }, has: has, root: function () { evaluate(); return cap.level === "root"; }, shell: function () { evaluate(); return cap.shell; },
    onChange: function (f) { listeners.push(f); }, state: function () { evaluate(); return JSON.parse(JSON.stringify(cap)); }
  };
  /* one of Core's typed operations (Ops.java): the name and its arguments, never a command; same answer shape as run */
  function op(name, args, cb, o) {
    if (!W.MeridianAsync || typeof MeridianAsync.op !== "function") { cb({ ok: false, code: -1, out: "", err: "", via: "none", why: "Meridian Core's helper is not in this build." }); return; }
    var id = "mprivop" + (++seq); waits[id] = function (r) { cb(norm(r, "core")); };
    try { MeridianAsync.op(id, String(name), JSON.stringify((args || []).map(String)), !!(o && o.live)); }
    catch (e) { delete waits[id]; cb({ ok: false, code: -1, out: "", err: "", via: "none", why: String(e && e.message || e) }); }
  }
  function opP(name, args, o) { return new Promise(function (res) { op(name, args, res, o); }); }
  /* a command the page cannot run by itself (the Labs shell, a Labs knowledge card's check): the app's own native dialog
     (CoreAsync.confirmRun) shows it, and only its Run button sends it to Core. Cancel answers declined: true. */
  function confirm(title, command, cb) {
    if (!has("shell")) { cb({ ok: false, code: -1, out: "", err: "", via: "none", why: "Meridian Core's helper is not running. Open Core and connect it." }); return; }
    if (!W.MeridianAsync || typeof MeridianAsync.confirmRun !== "function") { cb({ ok: false, code: -1, out: "", err: "", via: "none", why: "This app cannot ask before running a command." }); return; }
    var id = "mprivok" + (++seq);
    waits[id] = function (r) { r = r || {}; if (r.declined) cb({ ok: false, code: -1, out: "", err: "", via: "none", declined: true, why: String(r.err || "Not run: you cancelled it.") }); else cb(norm(r, "core")); };
    try { MeridianAsync.confirmRun(id, String(title || ""), String(command || "")); }
    catch (e) { delete waits[id]; cb({ ok: false, code: -1, out: "", err: "", via: "none", why: String(e && e.message || e) }); }
  }
  /* through MeridianExec.confirm, so a wrapper on it (meridian-watch.js) sees these too */
  function confirmP(title, command) { return new Promise(function (res) { W.MeridianExec.confirm(title, command, res); }); }
  W.MeridianExec = { run: run, runP: runP, op: op, opP: opP, confirm: confirm, confirmP: confirmP };
})();
