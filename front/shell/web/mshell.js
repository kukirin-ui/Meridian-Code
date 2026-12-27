/* MERIDIAN_FAMILY_UI  mshell.js 2.5.0: the family shell, the same in Chat, Gaming, Parallel and NullCloud.
   One copy: kit/hubweb/mshell.js, inlined verbatim in the four pages (it replaces the old family rows).
   - The Meridian logo, top-left, opens the apps drawer: every Meridian app with Installed / Connected and an Open button.
     Installed = Android has the package. Connected = the app has checked in with Meridian Core's shared data (each app
     does that by itself when it starts and Core is there); for Core itself, Connected = its helper is running.
   - Top-right, every app: the settings button and the link badge: 'Termux on|off|...' and 'Core on|off', each with its dot
     (linkWords, the one place that names them). One tap connects or checks Termux; the drawer has each app's state.
   - Meridian Core is required (the owner, 27 December): an app opened on a phone without it shows one page that gets Core
     (coreGate). Core that only restarts is not that: the app goes on with what it has until Core answers (bus/link).
   - No family list on any page and no "built in" text; the drawer is the only place.
   window.MeridianFamilyUi: open(), close(), status(pkg), head(), plate() / rowHtml() (empty: the old lists are gone). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("shell.familyui", function () { return window.MeridianFamilyUi; });
(function () {
  "use strict";
  if (window.MeridianFamilyUi && window.MeridianFamilyUi.shell) return;
  var D = document;
  var APPS = [
    { id: "core", name: "Meridian Core", pkg: "com.meridian.core", accent: "#C5CAD3", purpose: "Gives the apps system access (wireless debugging) and keeps their shared data and long work." },
    { id: "chat", name: "Meridian Chat", pkg: "com.meridian.chat", accent: "#8B6CFF", purpose: "Chat with local and online models." },
    { id: "gaming", name: "Meridian Gaming", pkg: "com.meridian.shell.gaming", accent: "#FF5A1F", purpose: "Reads and tunes CPU, GPU, heat and game profiles." },
    { id: "parallel", name: "Parallel", pkg: "com.meridian.parallel", accent: "#3B9EFF", purpose: "Console, plans, builds and tools in Termux." },
    { id: "nullcloud", name: "NullCloud", pkg: "com.meridian.nullcloud", accent: "#22D3A6", purpose: "Reads, summarizes and keeps pages and files on this phone." }
  ];
  var path = String(location && location.pathname || "");
  var SELF = window.MERIDIAN_APP ? (window.MERIDIAN_APP === "core" ? "" : window.MERIDIAN_APP) : (/www_gaming\//.test(path) ? "gaming" : /www_parallel\//.test(path) ? "parallel" : /www_nullcloud\//.test(path) ? "nullcloud" : /\/www\//.test(path) ? "chat" : "");
  function app(k) { for (var i = 0; i < APPS.length; i++) if (APPS[i].id === k || APPS[i].pkg === k) return APPS[i]; return null; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function haptic() { try { if (window.MeridianPhone && MeridianPhone.haptic) MeridianPhone.haptic(); } catch (e) { } }

  /* ---- what is true right now ---- */
  function dataUp() { try { return !!window.MeridianData && String(MeridianData.available()) === "1"; } catch (e) { return false; } }
  function helperUp() {
    try { if (window.MeridianAsync) return Number(MeridianAsync.state()) === 1; } catch (e) { }
    try { if (window.MeridianCoreLink) return String(MeridianCoreLink.state(true)) === "running"; } catch (e) { }
    return false;
  }
  function installed(a) {
    if (a.id === SELF) return true;
    if (a.id === "core" && dataUp()) return true;
    try { if (window.MeridianPhone && MeridianPhone.appInstalled) return !!MeridianPhone.appInstalled(a.pkg); } catch (e) { }
    /* the shell's own bridge, in every app: NullCloud has no MeridianPhone and called every other app "Not installed" */
    try { return !!(window.MeridianApps && MeridianApps.installed && MeridianApps.installed(a.pkg)); } catch (e) { return false; }
  }
  /* the tlm.app.<app> port (bus/ports/conf/ports.json): each app says it is here, only it may say so */
  function checkedIn(a) { try { return !!(window.MeridianBus && MeridianBus.read("tlm.app." + a.id)); } catch (e) { return false; } }
  /* "missing" | "installed" | "connected" */
  function status(k) {
    var a = app(k); if (!a) return "missing";
    if (!installed(a)) return "missing";
    if (a.id === "core") return dataUp() && helperUp() ? "connected" : "installed";
    return checkedIn(a) ? "connected" : "installed";
  }
  function checkIn() {
    var me = app(SELF); if (!me || !dataUp()) return;
    try { if (window.MeridianBus) MeridianBus.publish("tlm.app." + me.id, { app: me.id, at: Date.now(), v: installedVersion() }); } catch (e) { }
  }
  /* 3.0.17: the version this app reports is the one Android has installed (the bridge's version(): PackageInfo.versionName).
     It was written here as "2.5.0" when the shell was made and never changed, so every app told Core it was 2.5.0 */
  function installedVersion() {
    try { if (window.MeridianPhone && MeridianPhone.version) { var v = String(MeridianPhone.version() || ""); if (v) return v; } } catch (e) { }
    try { if (window.NC && NC.version) { var n = String(NC.version() || ""); if (n) return n; } } catch (e) { }
    return "";
  }

  /* ---- look: family tokens only (the page's --accent, --fs-r and glass) ---- */
  function css() {
    if (D.getElementById("mshell-style")) return;
    var st = D.createElement("style"); st.id = "mshell-style";
    st.textContent = [
      "[data-mshell-logo]{cursor:pointer;-webkit-tap-highlight-color:transparent;border-radius:12px}",
      "[data-mshell-logo]:focus-visible{outline:2px solid var(--accent,#fff);outline-offset:2px}",
      ".mshell-head{display:flex;align-items:center;gap:8px;flex:none}",
      ".mshell-btn{min-height:40px;min-width:40px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 12px;border-radius:var(--fs-r,14px);border:1px solid rgba(255,255,255,.14);background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.02));color:inherit;font:inherit;font-size:13px;white-space:nowrap;cursor:pointer}",
      ".mshell-btn.icon{padding:0;width:40px}",
      /* J6: a touch area of at least 48 x 48 (Android's guideline), the button's look unchanged */
      ".mshell-btn{position:relative}.mshell-btn:after{content:'';position:absolute;left:50%;top:50%;width:max(100%,48px);height:max(100%,48px);transform:translate(-50%,-50%)}",
      ".mshell-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}",
      ".mshell-dot{width:8px;height:8px;border-radius:50%;background:#8a8f99;flex:none}",
      ".mshell-dot.on{background:#3ad07a;box-shadow:0 0 8px #3ad07a}",
      /* html:root header: the shell v14 page rules style header buttons as html:root header .ghost; this sheet comes later */
      "html:root .mshell-lnk2,html:root header .mshell-lnk2{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;padding:2px 10px;line-height:1.15;font-size:.7rem}",
      ".mshell-lnk2>span{display:flex;align-items:center;gap:5px;white-space:nowrap}.mshell-lnk2 b{font-weight:600;color:var(--muted,#9aa3b5)}",
      ".mshell-lnk2 .mshell-dot{display:inline-block;width:7px;height:7px}.mshell-dot.warn{background:#ffb347;box-shadow:0 0 6px #ffb347}",
      "#mshell-veil{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.55);opacity:0;transition:opacity .18s}",
      "#mshell-veil.open{opacity:1}",
      "#mshell-drawer{position:fixed;z-index:10051;top:0;bottom:0;left:0;width:min(340px,88vw);box-sizing:border-box;padding:calc(env(safe-area-inset-top,0px) + 16px) 16px calc(env(safe-area-inset-bottom,0px) + 16px);display:flex;flex-direction:column;gap:8px;overflow-y:auto;background:rgba(14,14,18,.92);backdrop-filter:blur(22px) saturate(1.3);-webkit-backdrop-filter:blur(22px) saturate(1.3);border-right:1px solid rgba(255,255,255,.1);border-radius:0 var(--fs-r,14px) var(--fs-r,14px) 0;color:#E9E7E2;transform:translateX(-102%);transition:transform .2s ease}",
      "#mshell-drawer.open{transform:none}",
      "@media (prefers-reduced-motion:reduce){#mshell-drawer,#mshell-veil{transition:none}}",
      "#mshell-drawer h2{margin:0 0 8px;font-size:15px;font-weight:650;letter-spacing:.02em}",
      ".mshell-app{display:grid;grid-template-columns:auto 1fr auto;gap:4px 10px;align-items:center;padding:12px;border-radius:var(--fs-r,14px);border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.035)}",
      ".mshell-app b{font-weight:650;font-size:14px}",
      ".mshell-ico{grid-row:1/span 3;align-self:start;width:44px;height:44px;border-radius:12px;display:block;box-shadow:0 4px 14px rgba(0,0,0,.35)}",
      ".mshell-app[data-mshell-status=missing] .mshell-ico{opacity:.5;filter:grayscale(.7)}",
      ".mshell-app p{grid-column:2/-1;margin:0;font-size:12px;line-height:1.35;opacity:.72}",
      ".mshell-st{grid-column:2/-1;display:flex;align-items:center;gap:6px;font-size:12px;opacity:.9}",
      ".mshell-app .mshell-btn{min-height:36px;font-size:12.5px}",
      ".mshell-note{margin:4px 0 0;font-size:11.5px;line-height:1.4;opacity:.6}",
      "#mshell-toast{position:fixed;z-index:10060;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 88px);transform:translate(-50%,12px);max-width:min(92vw,420px);padding:10px 14px;border-radius:var(--fs-r,14px);background:rgba(14,14,18,.94);border:1px solid rgba(255,255,255,.14);color:#E9E7E2;font-size:13px;line-height:1.4;opacity:0;pointer-events:none;transition:opacity .18s,transform .18s}",
      "#mshell-toast.on{opacity:1;transform:translate(-50%,0)}",
      /* 3.0.00 the whole family from the release (Update.java): one panel at the top of the drawer, a dot on the logo */
      ".mshell-upd{display:grid;gap:8px;padding:12px;border-radius:var(--fs-r,14px);border:1px solid color-mix(in srgb,var(--accent,#48d8ff) 40%,transparent);background:color-mix(in srgb,var(--accent,#48d8ff) 8%,transparent)}",
      ".mshell-upd b{font-size:14px;font-weight:650}.mshell-upd p{margin:0;font-size:12px;line-height:1.4;opacity:.8}",
      ".mshell-upl{display:flex;flex-wrap:wrap;gap:6px}.mshell-upl span{font-size:11.5px;padding:4px 8px;border-radius:999px;background:rgba(255,255,255,.06)}.mshell-upl span.go{background:color-mix(in srgb,var(--accent,#48d8ff) 22%,transparent)}",
      ".mshell-upbar{height:4px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden}.mshell-upbar i{display:block;height:100%;background:var(--accent,#48d8ff);transition:width .3s}",
      "#mshell-gate{position:fixed;inset:0;z-index:2147482000;display:grid;place-items:center;padding:24px;background:#04060B}",
      "#mshell-gate>div{display:grid;justify-items:center;gap:12px;max-width:340px;text-align:center}#mshell-gate .mshell-ico{width:72px;height:72px;border-radius:18px}#mshell-gate b{font-size:19px;font-weight:650}#mshell-gate p{margin:0;font-size:14px;line-height:1.45;opacity:.85;width:100%}#mshell-gate .mshell-upbar{display:block;margin-top:12px}",
      "#mshell-gate .mshell-btn.go,.mshell-upd .mshell-btn.go{background:var(--accent,#48d8ff);color:#04121a;border-color:transparent;font-weight:650}",
      "[data-mshell-logo][data-mshell-upd]{position:relative}[data-mshell-logo][data-mshell-upd]::after{content:\"\";position:absolute;top:2px;right:2px;width:9px;height:9px;border-radius:50%;background:var(--accent,#48d8ff);box-shadow:0 0 8px var(--accent,#48d8ff)}"
    ].join("\n");
    D.head.appendChild(st);
  }

  /* ---- the drawer ---- */
  var WORD = { missing: "Not installed", installed: "Installed", connected: "Connected" };
  function rowHtml2(a) {
    var st = status(a.id), self = a.id === SELF, act = "";
    if (self) act = st === "connected" ? '<span class="mshell-st" style="grid-column:auto">This app</span>' : '<button type="button" class="mshell-btn" data-mshell-act="connect">Connect</button>';
    else if (st !== "missing") act = '<button type="button" class="mshell-btn" data-mshell-act="open" data-mshell-pkg="' + esc(a.pkg) + '">Open</button>';
    var detail = st === "connected" ? (a.id === "core" ? "Connected · helper running" : "Connected to Meridian Core")
      : st === "installed" ? (a.id === "core" ? "Installed · helper not running" : dataUp() ? "Installed · not connected yet (opens once to connect)" : "Installed · Meridian Core is needed to connect") : WORD.missing;
    return '<div class="mshell-app" data-mshell-app="' + a.id + '" data-mshell-status="' + st + '"><img class="mshell-ico" src="img/apps/' + a.id + '.webp" alt="" draggable="false"><b style="color:' + a.accent + '">' + esc(a.name) + '</b>' + act
      + '<p>' + esc(a.purpose) + '</p><span class="mshell-st"><i class="mshell-dot' + (st === "connected" ? " on" : "") + '"></i>' + esc(detail) + '</span></div>';
  }
  function drawerHtml() {
    var order = APPS.slice().sort(function (x, y) { return (x.id === SELF ? -1 : 0) - (y.id === SELF ? -1 : 0); });
    return '<h2>Meridian apps</h2>' + updHtml() + order.map(rowHtml2).join("")
      + '<p class="mshell-note">Each app is a separate app. Installed: Android has it. Connected: it has checked in with Meridian Core and shares its data and long work there.</p>';
  }
  function open() {
    css(); checkIn(); close(true); updCheck(false);
    var v = D.createElement("div"); v.id = "mshell-veil";
    var d = D.createElement("aside"); d.id = "mshell-drawer"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Meridian apps");
    d.innerHTML = drawerHtml();
    D.body.appendChild(v); D.body.appendChild(d);
    v.addEventListener("click", function () { close(); });
    requestAnimationFrame(function () { v.classList.add("open"); d.classList.add("open"); });
    haptic();
  }
  function close(now) {
    var v = D.getElementById("mshell-veil"), d = D.getElementById("mshell-drawer");
    if (!v && !d) return;
    if (now) { if (v) v.remove(); if (d) d.remove(); return; }
    if (v) v.classList.remove("open"); if (d) d.classList.remove("open");
    setTimeout(function () { if (v) v.remove(); if (d) d.remove(); }, 220);
  }
  function refresh() { var d = D.getElementById("mshell-drawer"); if (d) d.innerHTML = drawerHtml(); paintHead(); coreGate(); }

  /* ---- 3.0.00: the whole family from the public release, from inside any app (Update.java does the network and checks).
     Missing apps and older versions in one list, one tap to get them all. Each APK is checked before Android sees it: its
     SHA-256 against the release, its package, and the family's signing key. With Core's helper running, Core installs them
     all at once with no questions (pm install as the shell user); without it, Android's installer asks once per app.
     The release is read when the drawer opens (at most every 30 minutes) and quietly every 6 hours, for the dot on the logo. */
  var U = { rel: null, at: 0, busy: "", msg: "", prog: {}, res: {}, files: null, checking: false };
  var UPD_KEY = "mshell-update";
  function upd() { return window.MeridianUpdate && typeof MeridianUpdate.check === "function" ? MeridianUpdate : null; }
  function vers() { try { return JSON.parse(upd().versions()); } catch (e) { return null; } }
  function newer(a, b) { var x = String(a || "0").split("."), y = String(b || "0").split("."); for (var i = 0; i < 3; i++) { var d = (Number(x[i]) || 0) - (Number(y[i]) || 0); if (d) return d > 0; } return false; }
  /* what the release would change: [{ id, name, from, to, missing }] */
  function plan() {
    var v = vers(), r = U.rel; if (!v || !r || !r.ok) return null;
    return APPS.filter(function (a) { return r.assets["meridian-" + a.id + ".apk"]; }).map(function (a) {
      var x = v.apps[a.id] || {}; return { id: a.id, name: a.name.replace(/^Meridian /, ""), from: x.installed ? x.version : "", to: r.version, missing: !x.installed, go: !x.installed || newer(r.version, x.version) };
    });
  }
  function mb(n) { return (n / 1048576).toFixed(n > 104857600 ? 0 : 1).replace(/\.0$/, "") + " MB"; }
  function updHtml() {
    if (!upd()) return "";
    if (!U.rel) return '<div class="mshell-upd"><b>Meridian family</b><p>' + (U.checking ? "Reading the latest release…" : esc(U.msg || "Open to check for the latest release.")) + '</p></div>';
    if (!U.rel.ok) return '<div class="mshell-upd"><b>Meridian family</b><p>' + esc(U.rel.err || "The release could not be read.") + '</p><button type="button" class="mshell-btn" data-mshell-act="ucheck">Try again</button></div>';
    var pl = plan() || [], go = pl.filter(function (x) { return x.go; }), size = go.reduce(function (n, x) { return n + ((U.rel.assets["meridian-" + x.id + ".apk"] || {}).size || 0); }, 0);
    var h = '<div class="mshell-upd"><b>Meridian ' + esc(U.rel.version || U.rel.tag) + '</b><div class="mshell-upl">' + pl.map(function (x) {
      var r = U.res[x.id], p = U.prog[x.id];
      var word = r ? (r.ok ? "✓ " : "✗ ") + x.name : p && U.busy === "download" ? x.name + " " + Math.round(100 * p.done / (p.total || 1)) + "%" : x.missing ? x.name + ": get" : x.go ? x.name + " " + x.from + " → " + x.to : x.name + " ✓";
      return '<span class="' + (x.go && !r ? "go" : "") + '">' + esc(word) + '</span>'; }).join("") + '</div>';
    if (U.busy === "download") { var all = go.reduce(function (n, x) { return n + ((U.prog[x.id] || {}).done || 0); }, 0); h += '<div class="mshell-upbar"><i style="width:' + Math.round(100 * all / (size || 1)) + '%"></i></div><p>Downloading and checking ' + mb(all) + ' of ' + mb(size) + '…</p>'; }
    else if (U.busy === "install") h += '<p>Installing… ' + (helperUp() ? "Meridian Core installs them one after another." : "Android asks once for each app.") + '</p>';
    else if (go.length) h += '<p>' + go.length + (go.length === 1 ? " app" : " apps") + ' · ' + mb(size) + ' · checked against the release and the family key before installing.' + (helperUp() ? " Core installs them with no questions." : " Android asks once for each app; updates after that go through by themselves.") + '</p>'
      + '<button type="button" class="mshell-btn go" data-mshell-act="uall">' + (go.some(function (x) { return x.missing; }) ? "Get the whole family" : "Update all") + '</button>';
    else h += '<p>Every Meridian app is on the latest release.</p>';
    if (U.msg) h += '<p>' + esc(U.msg) + '</p>';
    return h + '</div>';
  }
  function updCheck(quiet) {
    var u = upd(); if (!u || U.checking) return;
    if (!quiet && U.rel && Date.now() - U.at < 1800000) return;
    U.checking = true; U.quiet = !!quiet; if (!quiet) refresh();
    try { u.check(); } catch (e) { U.checking = false; }
  }
  function logoDot() {
    var pl = plan(), any = !!(pl && pl.some(function (x) { return x.go && !x.missing; }));   /* an app you have is behind the release */
    D.querySelectorAll("[data-mshell-logo]").forEach(function (el) { if (any) el.setAttribute("data-mshell-upd", ""); else el.removeAttribute("data-mshell-upd"); });
  }
  /* Core is not on the phone: one page instead of an app that half works. It asks Android itself (Update.versions), so a Core
     that is only asleep or restarting never brings it up, and it leaves by itself once Core is installed. */
  function coreMissing() { if (!SELF || !upd()) return false; var v = vers(), c = v && v.apps && v.apps.core; return !!c && c.installed === false; }
  function coreGate() {
    var g = D.getElementById("mshell-gate"), need = coreMissing();
    if (!need) { if (g) { g.remove(); U.msg = ""; } return; }
    css();
    if (!g) { g = D.createElement("div"); g.id = "mshell-gate"; g.setAttribute("role", "dialog"); g.setAttribute("aria-modal", "true"); g.setAttribute("aria-label", "Meridian Core is needed"); D.body.appendChild(g); if (!U.rel) updCheck(true); }
    var me = (app(SELF) || {}).name || "This app", a = U.rel && U.rel.ok && U.rel.assets["meridian-core.apk"], p = U.prog.core, bad = U.res.core && !U.res.core.ok, say, btn = "";
    if (U.busy === "download") say = "Downloading and checking: " + mb((p || {}).done || 0) + " of " + mb((a || {}).size || 0) + '.<span class="mshell-upbar"><i style="width:' + Math.round(100 * ((p || {}).done || 0) / ((a || {}).size || 1)) + '%"></i></span>';
    else if (U.busy === "install") say = "Android asks you to install it. Come back here when it is done.";
    else if (a) { say = bad || U.msg ? esc(U.msg || U.res.core.msg) : "It comes from the same place as this app and is checked before it is installed."; btn = "Get Meridian Core · " + mb(a.size); }
    else if (U.checking || !U.rel) say = "Looking for it…";
    else { say = esc(U.rel.err || "The release could not be read.") + " Check the internet."; btn = "Try again"; }
    g.innerHTML = '<div><img class="mshell-ico" src="img/apps/core.webp" alt=""><b>Meridian Core first</b><p>' + esc(me) + " works through Meridian Core: it holds the phone's link, the models and the library that all Meridian apps share.</p><p>" + say + "</p>"
      + (btn ? '<button type="button" class="mshell-btn go" data-mshell-act="' + (a ? "ucore" : "ucheck") + '">' + esc(btn) + "</button>" : "") + "</div>";
  }
  function updAll(only) {
    var u = upd(), pl = plan(); if (!u || !pl || U.busy) return;
    var ids = pl.filter(function (x) { return x.go && (!only || x.id === only); }).map(function (x) { return x.id; }); if (!ids.length) return;
    U.busy = "download"; U.prog = {}; U.res = {}; U.msg = ""; refresh();
    var r = ""; try { r = String(u.download(JSON.stringify({ apps: ids }))); } catch (e) { r = "error"; }
    if (r !== "ok") { U.busy = ""; U.msg = "The download could not start."; refresh(); }
  }
  /* the checked files go in: Core's helper silently (other apps, then Core, then this app, which restarts), or Android's installer */
  function installFiles(files) {
    var ids = Object.keys(files); if (!ids.length) { U.busy = ""; refresh(); return; }
    var order = ids.filter(function (i) { return i !== SELF && i !== "core"; }).concat(ids.indexOf("core") >= 0 && SELF !== "core" ? ["core"] : [], ids.indexOf(SELF) >= 0 ? [SELF] : []);
    U.busy = "install"; refresh();
    if (helperUp() && window.MeridianExec) {
      var step = function (k) {
        if (k >= order.length) { U.busy = ""; U.msg = "Done. Open each app once so it connects to Core."; refresh(); return; }
        var id = order[k], f = files[id];
        if (id === SELF) { U.msg = "This app updates last and restarts."; refresh(); }
        MeridianExec.op("pm.install", [String(f)], function (res) {   /* Core checks the file and installs with this app as installer */
          U.res[id] = { ok: /Success/.test(res.out), msg: String(res.out || res.why || "").trim().slice(0, 140) }; refresh(); step(k + 1);
        });
      };
      step(0); return;
    }
    var v = vers();
    if (v && !v.canInstall) { U.busy = ""; U.msg = "Allow this app to install apps (the switch Android just opened), then tap the button again. Your downloads are kept."; refresh(); try { upd().allowInstalls(); } catch (e) { } return; }
    try { upd().install(JSON.stringify({ apps: order })); } catch (e) { U.busy = ""; U.msg = "Android's installer could not start."; refresh(); }
  }
  window.__meridianUpdate = function (kind, raw) {
    var j = {}; try { j = JSON.parse(raw); } catch (e) { }
    if (kind === "check") { U.checking = false; U.rel = j; U.at = Date.now(); try { localStorage.setItem(UPD_KEY, JSON.stringify({ at: U.at })); } catch (e) { } logoDot(); if (!U.quiet) refresh(); else { var d = D.getElementById("mshell-drawer"); if (d) refresh(); else coreGate(); } }
    else if (kind === "progress") { U.prog[j.app] = j; var d2 = D.getElementById("mshell-drawer"); if (d2) refresh(); else coreGate(); }
    else if (kind === "downloaded") {
      var bad = Object.keys(j.errs || {});
      bad.forEach(function (id) { U.res[id] = { ok: false, msg: j.errs[id] }; });
      if (bad.length) U.msg = "Not installed: " + bad.map(function (id) { return ((app(id) || {}).name || id) + " (" + j.errs[id] + ")"; }).join("; ") + ".";
      installFiles(j.files || {});
    }
    else if (kind === "installed") { U.res[j.app] = { ok: !!j.ok, msg: j.msg }; if (!j.ok) U.msg = ((app(j.app) || {}).name || j.app) + ": " + j.msg + "."; refresh(); }
    else if (kind === "done") { U.busy = ""; if (!U.msg) U.msg = "Done. Open each new app once so it connects to Core."; refresh(); logoDot(); }
  };
  /* quietly, a few seconds after the app starts, at most every 6 hours: the dot on the logo when a newer release is out */
  setTimeout(coreGate, 700);
  setTimeout(function () { var last = 0; try { last = (JSON.parse(localStorage.getItem(UPD_KEY) || "{}") || {}).at || 0; } catch (e) { } if (Date.now() - last > 21600000) updCheck(true); }, 5000);
  function openPkg(pkg) { try { if (window.MeridianPhone && MeridianPhone.openApp) MeridianPhone.openApp(pkg); } catch (e) { } }

  /* ---- header pieces: settings + the link badge (Termux and Core, each with its state; a tap connects or checks Termux) ---- */
  var GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>';
  /* The links a header shows, never one "Connected" for everything, each read from its one source:
     Termux: the app's own measured link (txState: on, busy, off; Parallel passes its bond: ask, setup, missing);
     Core: MeridianWork.available(), the family's Core (a page whose Core link is something else passes core: true/false).
     words: a page with its own language passes its words; the family's are English. */
  var LINK_WORDS = { termux: "Termux", core: "Core", on: "on", off: "off", checking: "checking", allow: "no permission", setup: "not set up", missing: "not installed" };
  function linkWords(termux, opt) {
    opt = opt || {}; var w = {}, k;
    for (k in LINK_WORDS) w[k] = (opt.words && opt.words[k]) || LINK_WORDS[k];
    var coreOn = opt.core;
    if (typeof coreOn !== "boolean") { coreOn = false; try { coreOn = !!window.MeridianWork && MeridianWork.available() === "1"; } catch (e) { coreOn = false; } }
    var tw = termux === "on" ? w.on : termux === "busy" ? w.checking : termux === "ask" ? w.allow : termux === "setup" ? w.setup : termux === "missing" ? w.missing : w.off;
    var core = coreOn ? w.on : w.off, showTermux = opt.termux !== false;
    return { termux: tw, core: core, termuxOn: termux === "on", termuxWarn: termux === "ask" || termux === "setup" || termux === "busy", coreOn: coreOn, showTermux: showTermux, words: w,
      sentence: (showTermux ? w.termux + " " + tw + ", " : "") + w.core + " " + core };
  }
  /* the badge's lines (inside a .mshell-lnk2 button): a dot and a word for each link */
  function linkHtml(lw) {
    css();
    function line(name, word, on, warn) { return '<span><i class="mshell-dot' + (on ? " on" : warn ? " warn" : "") + '"></i>' + esc(name) + ' <b>' + esc(word) + '</b></span>'; }
    return (lw.showTermux ? line(lw.words.termux, lw.termux, lw.termuxOn, lw.termuxWarn) : "") + line(lw.words.core, lw.core, lw.coreOn, false);
  }
  function connLabel(lw, st) { return lw.sentence + ". " + (st === "on" ? "Tap to check Termux" : st === "busy" ? "Checking Termux" : "Tap to connect Termux"); }
  function head(opt) {
    css(); opt = opt || {};
    var st = txState(), lw = linkWords(st);
    return '<span class="mshell-head">' + (opt.settings === false ? "" : '<button type="button" class="mshell-btn icon" data-mshell-set aria-label="Settings">' + GEAR + '</button>')
      + '<button type="button" class="mshell-btn mshell-lnk2" data-mshell-conn title="' + esc(lw.sentence) + '" aria-label="' + esc(connLabel(lw, st)) + '">' + linkHtml(lw) + '</button></span>';
  }
  function paintHead() {
    var st = txState(), lw = linkWords(st), html = linkHtml(lw);
    D.querySelectorAll("[data-mshell-conn]").forEach(function (b) { if (b.innerHTML !== html) b.innerHTML = html; b.title = lw.sentence; b.setAttribute("aria-label", connLabel(lw, st)); });
  }
  /* the logo in the header becomes the drawer button (pages that build their header in code call MeridianFamilyUi.logoAttrs()) */
  function armLogo() {
    css();
    D.querySelectorAll("header .brandlogo, header [data-mark]").forEach(function (el) {
      if (el.hasAttribute("data-mshell-logo")) return;
      el.setAttribute("data-mshell-logo", ""); el.setAttribute("role", "button"); el.setAttribute("tabindex", "0"); el.setAttribute("aria-label", "Meridian apps");
    });
  }

  D.addEventListener("click", function (ev) {
    var t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
    if (t.closest("[data-mshell-logo]")) { ev.preventDefault(); ev.stopPropagation(); open(); return; }
    var a = t.closest("[data-mshell-act]");
    if (a) {
      ev.preventDefault(); ev.stopPropagation(); haptic();
      var k = a.getAttribute("data-mshell-act");
      if (k === "open") openPkg(a.getAttribute("data-mshell-pkg"));
      else if (k === "uall") updAll();
      else if (k === "ucore") updAll("core");
      else if (k === "ucheck") { U.rel = null; U.at = 0; updCheck(false); }
      else if (k === "connect") { checkIn(); if (status(SELF) === "connected" && status("core") === "connected") refresh(); else if (status("core") === "missing") refresh(); else openPkg("com.meridian.core"); }
      return;
    }
    if (t.closest("[data-mshell-conn]")) { ev.preventDefault(); ev.stopPropagation(); haptic(); var st = txState(); if (st === "busy") return; if (st === "on") txVerify(true); else txConnect(); return; }
    if (t.closest("[data-mshell-set]")) { ev.preventDefault(); ev.stopPropagation(); haptic(); if (typeof MeridianPage.need("app.settings") === "function") MeridianPage.need("app.settings")(); return; }
  }, true);
  /* Back on an inner page: the app's own back step */
  D.addEventListener("click", function (ev) {
    if (!ev.target || !ev.target.closest || !ev.target.closest("[data-winback]")) return;
    ev.preventDefault();
    try { if (typeof MeridianPage.need("app.back") === "function") MeridianPage.need("app.back")(); else if (typeof MeridianPage.need("app.go") === "function") MeridianPage.need("app.go")("home"); } catch (e) {}
  });
  D.addEventListener("keydown", function (ev) { if ((ev.key === "Enter" || ev.key === " ") && ev.target && ev.target.hasAttribute && ev.target.hasAttribute("data-mshell-logo")) { ev.preventDefault(); open(); } if (ev.key === "Escape") close(); });
  D.addEventListener("visibilitychange", function () { if (!D.hidden) { checkIn(); refresh(); } });
  function fillHeads() { D.querySelectorAll("[data-mshell-head]").forEach(function (el) { if (!el.firstChild) el.innerHTML = head({ settings: el.getAttribute("data-mshell-head") !== "conn" }); }); }
  function start() { armLogo(); fillHeads(); checkIn(); paintHead(); if (window.MeridianPage && MeridianPage.afterPaint) MeridianPage.afterPaint(watchCore); else watchCore(); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", start); else start();
  try { new MutationObserver(function () { armLogo(); fillHeads(); }).observe(D.documentElement, { childList: true, subtree: true }); } catch (e) { }

  /* ---- Termux: one tap to connect, a state that is measured, and a job slot that cannot stay stuck ----
     State: "on" only after Termux really answered a job; "off" after a refusal; it is kept per app in localStorage.
     Connect (the header button): if Termux already takes commands from Meridian, a short job proves it and nothing opens.
     Otherwise the setup line is copied and Termux opens; paste, Enter, and the line brings you back to this app. */
  var TX_KEY = "mshell-termux", txBusy = false, txOverride = "";
  var REFUSED = /allow-external-apps|command permission is off|Termux is not installed/i, ASLEEP = /Termux was asleep/i;
  /* with Core there, Core carries the app's Termux jobs and says whether Termux ran the last one (cap.now); an app that has not
     asked Termux itself yet would else show "off" beside a Termux that works */
  var txCore = null;
  function txFromCore(c) { var v = c && typeof c.termux === "boolean" ? c.termux : null; if (v === txCore) return; txCore = v; paintHead(); }
  function watchCore() { try { if (window.MeridianBus && SELF !== "gaming") MeridianBus.subscribe("cap.now", txFromCore); } catch (e) { } }
  function txState() { return txBusy ? "busy" : txCore !== null && coreThere() ? (txCore ? "on" : "off") : txStored(); }
  function coreThere() { try { return !!window.MeridianWork && MeridianWork.available() === "1"; } catch (e) { return false; } }
  function txStored() { if (txOverride) return txOverride; try { return localStorage.getItem(TX_KEY) === "on" ? "on" : "off"; } catch (e) { return "off"; } }
  function txSet(on) {
    var was = txStored(), now = on ? "on" : "off";
    try { localStorage.setItem(TX_KEY, now); } catch (e) { txOverride = now; }
    paintHead();
    if (was !== now) try { D.dispatchEvent(new CustomEvent("mshell-termux", { detail: { state: now } })); } catch (e) { }
  }
  /* the family's one link line, from the app's own bridge (phone/termux-jobs PageJob.linkLine: allow-external-apps, then
     Termux opens this app again); the page keeps no copy of it */
  function txLine() { try { return String((window.MeridianPhone && MeridianPhone.linkLine && MeridianPhone.linkLine()) || ""); } catch (e) { return ""; } }
  /* with Core on the phone, Core links Termux for the whole family (Core › Setup › Termux): an app does not hand its own
     line to Termux then, it opens Core */
  function coreLinks() { return SELF !== "" && status("core") !== "missing"; }
  function toast(msg) {
    css();
    var el = D.getElementById("mshell-toast");
    if (!el) { el = D.createElement("div"); el.id = "mshell-toast"; el.setAttribute("role", "status"); D.body.appendChild(el); }
    el.textContent = msg; el.className = "on";
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 3800);
  }
  /* what a finished job says about the link */
  function txSeen(out) { out = String(out || ""); if (REFUSED.test(out)) txSet(false); else if (!ASLEEP.test(out)) txSet(true); }
  function txCode(r) { if (r === "setup" || r === "refused" || r === "permission" || r === "missing" || r === "denied" || r === "no-termux" || r === "blocked") txSet(false); }

  var orig = {};
  function armTermux() {
    if (SELF === "gaming") return;   /* 3.0.30: Gaming has no Termux route (its work goes through Core's helper) */
    var phone = window.MeridianPhone;
    if (!phone || window.__mshellPhoneArmed === phone || !phone.startJob) return;
    window.__mshellPhoneArmed = phone;   /* a flag on the page, not on the bridge: a bridge answers any property */
    orig.start = phone.startJob.bind(phone);
    orig.mark = phone.markLinked ? phone.markLinked.bind(phone) : function () { };
    orig.ask = phone.askTermuxPermission ? phone.askTermuxPermission.bind(phone) : function () { return ""; };
    orig.first = phone.firstConnect ? phone.firstConnect.bind(phone) : null;
    orig.stat = phone.jobStatus ? phone.jobStatus.bind(phone) : function () { return "{\"done\":true,\"out\":\"\",\"code\":1}"; };
    orig.cancel = phone.cancelJob ? phone.cancelJob.bind(phone) : function () { return "none"; };
    var lastRead = 0;
    phone.jobStatus = function () {
      lastRead = Date.now();
      var raw = orig.stat(), s = null;
      try { s = JSON.parse(raw); } catch (e) { s = null; }
      if (s && s.done && !/^status error/.test(String(s.out || ""))) txSeen(s.out);
      return raw;
    };
    phone.startJob = function (cmd) {
      try { orig.mark(); } catch (e) { }
      var r = "";
      try { r = String(orig.start(cmd)); } catch (e) { return "error"; }
      if (r === "setup") { try { orig.mark(); } catch (e2) { } try { r = String(orig.start(cmd)); } catch (e3) { r = "setup"; } }
      /* "busy" while nobody has read the job's status for 15 s: the last job finished (or was lost) and its answer was never
         read, so the one slot stays taken until the app restarts. Reading the status frees a finished job; a lost one is stopped. */
      if (r === "busy" && Date.now() - lastRead > 15000) {
        try { phone.jobStatus(); } catch (e) { }
        try { r = String(orig.start(cmd)); } catch (e) { r = "busy"; }
        if (r === "busy") { try { orig.cancel(); } catch (e) { } try { r = String(orig.start(cmd)); } catch (e) { r = "busy"; } }
      }
      if (r === "ok" || r === "open") lastRead = Date.now();
      txCode(r);
      return r;
    };
    if (orig.first) phone.firstConnect = function (line, msg) { return txConnect(line, msg); };
  }
  /* the shell's own test job: never frees a slot (an app's running job is left alone; busy is simply busy) */
  function quickStart(cmd) {
    var r = "";
    try { orig.mark(); r = String(orig.start(cmd)); if (r === "setup") { orig.mark(); r = String(orig.start(cmd)); } } catch (e) { r = "error"; }
    txCode(r);
    return r;
  }
  /* NullCloud: its own bridge (NC.termuxJob, answers in window.ncJob) */
  function armNc() {
    var nc = window.NC;
    if (!nc || window.__mshellNcArmed === nc) return;
    window.__mshellNcArmed = nc;
    ["termux", "termuxJob"].forEach(function (k) {
      if (typeof nc[k] !== "function") return;
      var f = nc[k].bind(nc);
      nc[k] = function () { var r = String(f.apply(null, arguments)); txCode(r); return r; };
    });
    var hook = function (fn) { return function (id, json) {
      try {
        var o = JSON.parse(json) || {};
        if (o.errmsg && !o.out) { if (REFUSED.test(o.errmsg)) txSet(false); }
        else txSeen(String(o.out || "") + String(o.err || ""));
        if (id === window.__mshellNcCheck) { window.__mshellNcCheck = ""; txBusy = false; paintHead(); if (txState() === "on") toast("Termux connected"); else txHandOff(txLine(), "Copied. Paste it in Termux and press Enter; Termux brings you back."); return; }
      } catch (e) { }
      return fn ? fn.apply(this, arguments) : undefined;
    }; };
    var app = window.ncJob || null;
    try { Object.defineProperty(window, "ncJob", { configurable: true, get: function () { return hook(app); }, set: function (f) { app = f; } }); } catch (e) { }
  }
  /* copy the setup line and open Termux */
  function txHandOff(line, msg) {
    var P = window.MeridianPhone, nc = window.NC;
    if (coreLinks()) { toast("Core links Termux for every app: in Core, open System \u203a Termux and tap Connect Termux."); openPkg("com.meridian.core"); return "core"; }
    if (!line) { toast("This app could not give the Termux line. Update it, or connect Termux from Core."); return "error"; }
    if (orig.first) {
      var r = ""; try { r = String(orig.first(line, msg)); } catch (e) { r = ""; }
      if (r === "missing") { toast("Termux is not installed. Get it from GitHub (Core › Setup installs it for you) or F-Droid, not the Play Store."); txSet(false); return "missing"; }
      if (r) return r;
    }
    var copied = false;
    try { if (P && P.clip) { P.clip(line); copied = true; } else if (P && P.copy) { P.copy(line); copied = true; } } catch (e) { }
    if (!copied) try { navigator.clipboard.writeText(line); copied = true; } catch (e) { }
    var opened = false;
    try { if (P && P.openTermux) { P.openTermux(); opened = true; } } catch (e) { }
    if (!opened && nc && nc.openApp) try { opened = String(nc.openApp("com.termux", "")) === "ok"; } catch (e) { }
    toast(copied ? (opened ? msg : "Copied. Open Termux, paste and press Enter.") : "Open Termux and run the setup line.");
    return opened ? "asked" : "copied";
  }
  /* the header button when Termux is not connected (also what the apps' own Connect buttons call) */
  function txConnect(line, msg) {
    line = line || txLine(); msg = msg || "Copied. Paste it in Termux and press Enter; Termux brings you back.";
    var P = window.MeridianPhone;
    if (!orig.start) {   /* NullCloud: one check job first; the hand-off only when Termux does not answer in 5 s */
      var nc = window.NC;
      if (!nc || !nc.termuxJob) return txHandOff(line, msg);
      var id = "mshell" + Date.now(), r0 = "";
      window.__mshellNcCheck = id;
      try { r0 = String(nc.termuxJob(id, "echo MERIDIAN_TERMUX_OK")); } catch (e) { r0 = ""; }
      if (r0 === "no-termux") { window.__mshellNcCheck = ""; toast("Termux is not installed. Get it from GitHub (Core › Setup installs it for you) or F-Droid, not the Play Store."); return "missing"; }
      if (r0 !== "sent") { window.__mshellNcCheck = ""; return txHandOff(line, msg); }
      txBusy = true; paintHead();
      setTimeout(function () { txBusy = false; paintHead(); if (window.__mshellNcCheck === id) { window.__mshellNcCheck = ""; txHandOff(line, msg); } }, 5000);
      return "open";
    }
    try { orig.ask(); } catch (e) { }
    /* Termux may already take commands from Meridian (set up from another app): then one short job proves it, no trip. */
    var r = ""; r = quickStart("echo MERIDIAN_TERMUX_OK");
    if (r === "busy") { toast("Termux is busy with a job. Try again when it finishes."); return "busy"; }
    if (r !== "ok") return txHandOff(line, msg);
    txBusy = true; paintHead();
    var n = 0, timer = window.MeridianClock.every(1, function () {
      n += 1;
      var s = null; try { s = JSON.parse(P.jobStatus()); } catch (e) { s = null; }
      if ((!s || !s.done) && n < 6) return;
      timer.stop(); txBusy = false;
      if (s && s.done && /MERIDIAN_TERMUX_OK/.test(String(s.out || ""))) { txSet(true); toast("Termux connected"); try { if (typeof appLinked === "function") appLinked(); } catch (e) { } return; }
      if (!s || !s.done) { try { orig.cancel(); } catch (e) { } }
      paintHead();
      txHandOff(line, msg);
    }, { name: "front.shell.termux-connect" });
    return "open";
  }
  /* the header button when Termux is connected: a real round trip */
  function txVerify(say) {
    var P = window.MeridianPhone, nc = window.NC;
    if (orig.start) {
      var r = ""; r = quickStart("echo MERIDIAN_TERMUX_OK");
      if (r === "busy") { if (say) toast("Termux is connected and busy with a job."); return; }
      if (r !== "ok") { if (say) toast("Termux did not take the command (" + (r || "error") + ")."); txSet(false); if (say) txConnect(); return; }
      txBusy = true; paintHead();
      var t0 = Date.now(), n = 0, timer = window.MeridianClock.every(1, function () {
        n += 1;
        var s = null; try { s = JSON.parse(P.jobStatus()); } catch (e) { s = null; }
        if ((!s || !s.done) && n < 10) return;
        timer.stop(); txBusy = false;
        if (s && s.done && /MERIDIAN_TERMUX_OK/.test(String(s.out || ""))) { txSet(true); if (say) toast("Termux answered in " + ((Date.now() - t0) / 1000).toFixed(1) + " s"); return; }
        if (!s || !s.done) { try { orig.cancel(); } catch (e) { } }
        txSet(false); if (say) toast("Termux did not answer. Tap Connect.");
      }, { name: "front.shell.termux-verify" });
      return;
    }
    if (nc && nc.termuxJob) {
      var id = "mshell" + Date.now();
      var prev = window.__mshellNcCheck; window.__mshellNcCheck = id;
      var r2 = String(nc.termuxJob(id, "echo MERIDIAN_TERMUX_OK"));
      if (r2 !== "sent" && r2 !== "asking") { window.__mshellNcCheck = prev || ""; if (say) toast("Termux did not take the command (" + r2 + ")."); return; }
      if (say) toast("Asking Termux…");
      setTimeout(function () { if (window.__mshellNcCheck === id) { window.__mshellNcCheck = ""; if (say) toast("Termux did not answer. Tap Connect."); } }, 10000);
    }
  }
  /* Termux's setup line ends by reopening this app with meridian_linked: prove the link, then let the app finish its own flow */
  var appLinked = window.meridianLinked || null;
  function linkedHook() {
    setTimeout(function () { if (txState() !== "on") txVerify(false); }, 900);
    if (typeof appLinked === "function") return appLinked.apply(this, arguments);
  }
  try { Object.defineProperty(window, "meridianLinked", { configurable: true, get: function () { return linkedHook; }, set: function (f) { appLinked = f; } }); } catch (e) { }
  armTermux(); armNc();
  D.addEventListener("DOMContentLoaded", function () { armTermux(); armNc(); paintHead(); });
  setTimeout(function () { armTermux(); armNc(); }, 0);

  window.MeridianFamilyUi = { shell: true, apps: APPS, self: SELF, open: open, close: close, status: status, head: head, refresh: refresh,
    linkWords: linkWords, linkHtml: linkHtml, termux: txState, connectTermux: function () { return txConnect(); }, checkTermux: function (say) { return txVerify(say !== false); }, termuxLine: txLine, _core: txFromCore, coreLinksTermux: coreLinks, toast: toast,
    plate: function () { return ""; }, rowHtml: function () { return ""; } };
})();
