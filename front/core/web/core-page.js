/* Core's page in a UEFI frame (core-uefi.css): a header with Core's name, the clock, the readings and the mode; EZ mode (one
   screen of the phone and Core) and Advanced mode (tabs across the top, sub-tabs, item help and keys at the bottom). What
   the owner changes here waits in a list and is applied on Save & Exit, like firmware setup. Inside, the Tweaks scheme's
   parts (MeridianTW) draw the rows. Java is reached only through MeridianCore.call and MeridianCore.start. This page shows
   what Core built and reads; it reads no hardware itself (the profile is hardware/platform's, the readings tlm.phone's). */
(function (W) {
  "use strict";
  var TW = function () { return W.MeridianTW; };
  var LOOK_KEY = "meridian-core-uefi";
  var DEF = { style: "neon", scale: 85, motion: "auto", lights: "on" };
  var STYLES = [["neon", "Neon"], ["classic", "Classic"], ["amber", "Amber"], ["matrix", "Matrix"], ["light", "Light"]];
  /* PairNotify (Core's notification) ends a pairing: say it, and build the full profile when it worked */
  W.corePaired = function (ok, detail) {
    pairNote = ok ? "Paired. Core builds the full profile now." : "Not paired: " + (detail || "no answer");
    if (ok) start("platform.ensure", {}, function () { });
    draw();
  };
  var drawnPanel = "", mode = "ez", panel = "main", note = "", cbN = 0, watch = 0, fetchWatch = 0, fetchingPort = 0, platSec = "", pairNote = "", deep = null, stopArm = 0, fitOn = null, fitAsk = false, portsState = null, portsStateAt = 0, portsStatePending = false, portsStateError = "", portStateWatch = 0, setupCheckBusy = false, setupCheckAttempted = false, setupCheckResult = null, setupCheckError = "", healthState = null, healthStateAt = 0, healthStatePending = false, healthStateError = "", healthStateWatch = 0, elevationState = null, elevationStateAt = 0, elevationStatePending = false, elevationStateError = "", elevationStateWatch = 0, knowledgeState = null, knowledgeStateAt = 0, knowledgeStatePending = false, knowledgeStateError = "", playbooksState = null, playbooksStateAt = 0, playbooksStatePending = false, playbooksStateError = "", auroraState = null, auroraStateAt = 0, auroraStatePending = false, auroraStateError = "", rosterState = null, rosterStateAt = 0, rosterStatePending = false, rosterStateError = "", netProbeState = null, netProbePending = false, netProbeError = "", hardVpnState = null, hardVpnNote = "", hardVpnPolls = 0, meridianModeState = "", meridianModeApps = [], meridianModeBusy = false, meridianModeChecked = false, meridianModeNote = "", govState = null, govStateAt = 0, govStatePending = false, govStateError = "", boardState = null, boardStateAt = 0, boardStatePending = false, boardStateError = "", selfTestStarting = false, selfTestWatch = 0, selfTestNote = "";
  var look = loadLook(), pend = {};
  var hist = { cpu: [], gpu: [], bat: [], mem: [], busy: [], c0: [], c1: [], c2: [], level: [] };
  var histAt = { cpu: [], gpu: [], bat: [], mem: [], busy: [], c0: [], c1: [], c2: [], level: [] }, HMAX = 240, lastR = null;
  var clockJob = null, chartFrame = 0;
  /* every repeating job of this page rides the one clock of the page (kernel/clock): one beat a second, on the second */
  function every(seconds, fn, name) { return W.MeridianClock.every(seconds, fn, { name: "core." + name }); }
  function stopJob(j) { if (j && typeof j.stop === "function") j.stop(); return 0; }

  /* the Advanced categories: id, label, their pages ([id, label, deep]); the first page is where the category opens. deep: the
     page is for a specialist and for Aurora, who reads it anyway; it stands under More at the end of the row of pages */
  var moreOf = "", beforeApps = "", mapOpen = false, mapNew = false;
  /* the drawer's signs: one small drawing for each part of Core, in one line weight */
  var MAPI = { main: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', device: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>', models: '<circle cx="12" cy="5" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M11 7l-5 9M13 7l5 9M7 18h10"/>',
    health: '<path d="M3 12h4l3-7 4 14 3-7h4"/>', knowledge: '<path d="M5 4h6a2 2 0 012 2v14a2 2 0 00-2-2H5zM19 4h-4a2 2 0 00-2 2v14a2 2 0 012-2h4z"/>', assistants: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
    style: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 010 16z" fill="currentColor"/>', setup: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>' };
  function mapIcon(id) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (MAPI[id] || "") + "</svg>"; }
  /* the way through Meridian: a ring in a drawer from the left. The eight parts of Core and the four apps stand on it, it turns without
     an end, and what is in front shows its pages or the shortcuts of that app (the owner, 30 December). A tap on another one turns it to
     the front, a tap on the one in front opens it. Under it the three places used last */
  var ring = 0, ringRaf = 0, ringV = 0, ringDrag = null, ringMoved = false, RECENT = "core.recent";
  function recent() { try { return JSON.parse(W.localStorage.getItem(RECENT) || "[]"); } catch (e) { return []; } }
  function used(kind, id, at, name) {
    var one = [kind, id, at, name], l = [one].concat(recent().filter(function (x) { return x[1] !== id || x[2] !== at; })).slice(0, 4);
    try { W.localStorage.setItem(RECENT, JSON.stringify(l)); } catch (e) { }
  }
  function ringItems() {
    var r = bridge() ? currentRosterState() : null;
    return TABS.map(function (x) { return { id: x[0], name: x[1], icon: mapIcon(x[0]), says: "Core", attr: 'id="core-tab-' + x[0] + '" role="tab" data-tab-ui="' + x[0] + '"', chips: x[2].map(function (p) { return ['data-map-page="' + p[0] + '"', p[1], p[0] === panel]; }) }; })
      .concat(W.CoreApps.APPS.map(function (x) { var s = W.CoreApps.state(W.CoreApps.of(r, x[0]));
        return { id: "app-" + x[0], app: true, name: x[1], icon: W.CoreApps.icon(x[2]), says: '<i class="u-dot ' + s[0] + '"></i>' + esc(s[1]), attr: 'data-app-open="' + x[0] + '"', chips: W.CoreApps.AT[x[0]].map(function (p) { return ['data-app-open="' + x[0] + '" data-app-at="' + p[0] + '"', p[1], false]; }) }; }));
  }
  function mapDrawer(t) {
    var l = recent().filter(function (x) { return x[0] === "app" || x[2] !== panel; }).slice(0, 3);
    return '<div class="u-map' + (mapOpen ? " open" : "") + (mapNew ? " new" : "") + '"' + (mapOpen ? "" : " hidden") + '><button type="button" class="u-map-veil" data-map="1" aria-label="Close the ring" tabindex="-1"></button><div class="u-map-in">'
      + '<div class="u-map-h"><b>Meridian</b><button type="button" class="u-map-x" data-map="1" aria-label="Close">\u00d7</button></div>'
      + '<nav class="u-tabs u-ring" role="tablist" aria-label="Core and the apps"><svg class="u-ring-line" aria-hidden="true"><path class="r"/><path class="k"/></svg>' + ringItems().map(function (x, i) {
        var on = !!t && t[0] === x.id;
        return '<div class="u-ring-i' + (x.app ? " app" : "") + '" data-ring="' + i + '"><button type="button" ' + x.attr + ' tabindex="' + (on ? "0" : "-1") + '"' + (x.app ? "" : ' aria-controls="core-panel" aria-selected="' + on + '"') + ' class="' + (on ? "on" : "") + '"><i>' + x.icon + "</i><b>" + esc(x.name) + "<small>" + x.says + "</small></b></button>"
          + '<span class="u-map-p">' + x.chips.map(function (c) { return '<button type="button" ' + c[0] + (c[2] ? ' class="on"' : "") + ">" + esc(c[1]) + "</button>"; }).join("") + "</span></div>";
      }).join("") + "</nav>"
      + (l.length ? '<div class="u-map-l"><small>Used last</small>' + l.map(function (x) { return "<button type=\"button\" " + (x[0] === "app" ? 'data-app-open="' + esc(x[1]) + '" data-app-at="' + esc(x[2]) + '"' : 'data-map-page="' + esc(x[2]) + '"') + ">" + esc(x[3]) + "</button>"; }).join("") + "</div>" : "") + "</div></div>";
  }
  function ringEl() { return mapOpen && W.document.querySelector ? W.document.querySelector(".u-map.open .u-ring") : null; }
  /* every thing's place on the ring now: an ellipse of which the right half is seen; near the poles smaller and fainter */
  function ringLay() {
    var el = ringEl(); if (!el || !el.clientHeight) return;
    var H = el.clientHeight, ry = H / 2 - 26, rx = Math.min(104, el.clientWidth * 0.32), it = el.querySelectorAll(".u-ring-i"), n = it.length, turn = 2 * Math.PI / n;
    for (var i = 0; i < n; i++) {
      var d = ((i - ring) % n + n) % n; if (d > n / 2) d -= n;
      var a = d * turn, c = Math.cos(a), seen = c > 0.06, st = it[i].style;
      st.visibility = seen ? "visible" : "hidden"; if (!seen) continue;
      st.transform = "translate(" + (rx * c).toFixed(1) + "px," + (H / 2 + ry * Math.sin(a)).toFixed(1) + "px)"; st.opacity = (0.38 + 0.62 * c * c).toFixed(2);
      it[i].firstChild.style.transform = "scale(" + (0.62 + 0.38 * c).toFixed(3) + ")"; it[i].classList.toggle("front", Math.abs(d) < 0.5);
    }
    var k = "", m = n * 5; for (var j = 0; j < m; j++) { var b = (j / 5 - ring) * turn, e = Math.cos(b); if (e < 0.04) continue; var q = j % 5 ? 4 : 8; k += "M" + (rx * e - q).toFixed(1) + " " + (H / 2 + ry * Math.sin(b)).toFixed(1) + "h" + q; }
    var pa = el.querySelectorAll(".u-ring-line path"); pa[0].setAttribute("d", "M0 " + (H / 2 - ry) + "A" + rx + " " + ry + " 0 0 1 0 " + (H / 2 + ry)); pa[1].setAttribute("d", k);
  }
  function ringGo(to) {
    if (ringRaf) W.cancelAnimationFrame(ringRaf); ringRaf = 0;
    var n = TABS.length + W.CoreApps.APPS.length, d = ((to - ring) % n + n) % n; if (d > n / 2) d -= n; to = ring + d; ringV = 0;
    if (!W.requestAnimationFrame || W.document.documentElement.classList.contains("u-still")) { ring = to; ringLay(); return; }
    (function f() { ring += (to - ring) * 0.2; if (Math.abs(to - ring) < 0.004) { ring = to; ringRaf = 0; ringLay(); return; } ringLay(); ringRaf = W.requestAnimationFrame(f); })();
  }
  /* let go: it runs on, slows down and stops with one of them in front */
  function ringRun() { ring += ringV; ringV *= 0.94; ringLay(); if (Math.abs(ringV) < 0.02) { ringGo(Math.round(ring)); return; } ringRaf = W.requestAnimationFrame(ringRun); }
  if (W.document && W.document.addEventListener) {
    W.document.addEventListener("pointerdown", function (e) { var el = ringEl(); ringMoved = false; if (!el || !el.contains(e.target)) return; if (ringRaf) W.cancelAnimationFrame(ringRaf); ringRaf = 0; ringDrag = { y: e.clientY, at: ring, h: el.clientHeight, t: Date.now(), last: e.clientY }; ringV = 0; });
    W.document.addEventListener("pointermove", function (e) {
      if (!ringDrag) return; var per = ringDrag.h * 0.235; if (!ringMoved && Math.abs(e.clientY - ringDrag.y) < 7) return; ringMoved = true;
      ring = ringDrag.at - (e.clientY - ringDrag.y) / per; var now = Date.now(), dt = Math.max(1, now - ringDrag.t); ringV = 0.6 * ringV + 0.4 * (-(e.clientY - ringDrag.last) / per) * 16 / dt; ringDrag.t = now; ringDrag.last = e.clientY; ringLay();
    });
    var letGo = function () { if (!ringDrag) return; var was = ringMoved, late = Date.now() - ringDrag.t > 90; ringDrag = null; if (!was) return; if (late || Math.abs(ringV) < 0.02 || W.document.documentElement.classList.contains("u-still")) ringGo(Math.round(ring)); else ringRun(); };
    W.document.addEventListener("pointerup", letGo); W.document.addEventListener("pointercancel", letGo);
  }
  var TABS = [
    ["main", "Main", [["main", "Overview"]]],
    ["device", "Device", [["platform", "Platform"], ["monitor", "Monitor"], ["heat", "Heat Guard"], ["governor", "Governor"], ["net", "Network", 1]]],
    ["models", "Models", [["boot", "Model ports"]]],
    ["health", "Health", [["health", "Health"], ["care", "Upkeep"], ["selftest", "Self-Test"], ["eye", "Eye"], ["board", "Checks"]]],
    ["knowledge", "Knowledge", [["knowledge", "Knowledge"]]],
    ["assistants", "Assistants", [["aurora", "Aurora"], ["claudelink", "Claude"], ["online", "Online access"], ["claudedid", "What it did"], ["claudefound", "Found"]]],
    ["style", "Look", [["theme", "Suite theme"], ["look", "This screen"]]],
    ["setup", "Setup", [["setup", "Setup"], ["termux", "Termux"], ["security", "Security"]]]
  ];
  /* names other apps and Aurora still use for a category that was divided */
  var WAS = { survival: "board", learn: "knowledge", system: "setup", voice: "aurora", claude: "claudelink", apps: "apps", theme: "theme" };
  var HELP = {
    main: "What Meridian does now. Tap a tile for its page; hold any button to read what it does.",
    look: "How this screen looks. Every change waits for Save & Exit.",
    platform: "The Hardware Capability Profile: what this phone is and can do, built once by Core. Each row says where its value came from.",
    monitor: "Live readings from Core (every second while Monitor is visible). They are not stored here.",
    heat: "When the phone gets hot, heavy work in all five apps stands still and goes on by itself when it has cooled.",
    governor: "Which heavy work holds the phone now, and why the rest waits.",
    boot: "Which model runs on which port. Tap a line for its details.",
    health: "What waits for you. Core repairs the rest by itself.",
    board: "Whether Core and each of its parts is sound. Look again asks them now.",
    eye: "What the five apps saw wrong on their own pages, what they repaired, and what they measured before and after.",
    knowledge: "What Core knows: the Mind's records by kind and trust, what upkeep would find, and the fixes the apps proved.",
    theme: "One theme for the whole suite: start from a look, then change colours, effects, shape, type, icons, background or one app's parts. Core's own screen keeps this UEFI look. It changes on Save & Exit.",
    aurora: "Aurora, the voice of all five apps. The master switch turns her off everywhere at once: the microphone is released and nothing listens. Her switches act at once.",
    apps: "Meridian's other apps: what each does now and whether it fits this Core.",
    termux: "Termux integration and its installation checks, handled through Core's existing Termux setup bridge.",
    setup: "What this phone needs for Meridian, and what Core installs.",
    selftest: "Whole-family Self-Test (Quick ~5 min or Full ~50 min), started directly from Core without Termux.",
    care: "The Caretaker's last upkeep run.",
    net: "Core's network probe.",
    claudelink: "Claude, the agent Meridian is built with: whether it is connected to this phone now.",
    claudedid: "Every step an agent took on this phone in its last visit, as Core measured it. What was typed or run is not kept.",
    claudefound: "Faults Claude saw while using Meridian on a phone, and the version that repaired each.",
    online: "Lets Claude or another agent work on this phone while it is on. It asks before it touches, runs or changes anything.",
    security: "Wireless debugging gives Core shell rights without root: the full profile and the live readings need it.",
    exit: "The changes waiting to be applied. Save applies all of them; Discard drops them; Defaults sets the look back."
  };

  function loadLook() {
    var o = {}; try { o = JSON.parse(W.localStorage.getItem(LOOK_KEY) || "{}") || {}; } catch (e) { o = {}; }
    return { style: o.style || DEF.style, scale: Number(o.scale) || DEF.scale, motion: o.motion || DEF.motion, lights: o.lights || DEF.lights };
  }
  function saveLook() { try { W.localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch (e) { } }
  /* the moving light is one setting for all five apps: Core keeps it (core/settings FamilyPrefs), and this page shows that one */
  function familyLights(v) {
    var r = call("family.look", v ? { lights: v } : {}), l = r && r.ok ? r.lights : ""; if (l !== "on" && l !== "off" || l === look.lights) return;
    look.lights = l; saveLook(); applyLook();
  }
  function eff(k) { return pend.hasOwnProperty("look." + k) ? pend["look." + k] : look[k]; }
  function applyLook() {
    var R = W.document && W.document.documentElement;
    if (!R || !R.setAttribute) return;
    R.setAttribute("data-uefi", "1");
    R.setAttribute("data-uefi-style", eff("style"));
    if (R.style && R.style.setProperty) R.style.setProperty("--z", String(Math.max(70, Math.min(100, eff("scale"))) / 100));
    if (R.classList) { R.classList.toggle("u-nolights", eff("lights") === "off"); }
    if (eff("motion") === "auto") R.setAttribute("data-motion-auto", "1"); else if (R.removeAttribute) R.removeAttribute("data-motion-auto");
    still();
  }
  /* the lights stop when the owner says so, or (auto) when the phone is hot, low on battery or throttling; a screen not in
     front (a game) draws nothing at all: Core pauses the page then */
  function still() {
    var R = W.document && W.document.documentElement; if (!R || !R.classList) return;
    var m = eff("motion"), r = lastR, s = m === "off";
    if (m === "auto" && r) {
      var lvl = r.batt ? r.batt.level : 100, charging = r.batt && (r.batt.status === 2 || r.batt.status === 5);
      if ((r.battery || 0) >= 42 || (r.cpu || 0) >= 80 || (r.status || 0) >= 3 || (lvl <= 15 && !charging)) s = true;
    }
    R.classList.toggle("u-still", s);
  }

  function bridge() { return W.MeridianCore && typeof MeridianCore.call === "function"; }
  function call(method, args) {
    if (!bridge()) return null;
    try {
      var result = MeridianCore.call(method, JSON.stringify(args || {}));
      if (result == null || result === "") return null;
      return typeof result === "string" ? JSON.parse(result) : result;
    } catch (e) { return { ok: false, why: String(e.message || e) }; }
  }
  /* Core's work on the work steps (front/steps), so its diagram shows it: what the owner started, how it ended and why.
     A reading (a state, a list) is not work and is not here. Setup and Self-Test say their own steps (followed below). */
  var WORK = { "health.repair": ["Health", "Repair", "assurance"], "mode.apply": ["Phone", "Workstation mode on", "phone"], "mode.restore": ["Phone", "Workstation mode off", "phone"],
    "platform.rebuild": ["Ports", "Build the ports page again", "models"], "ports.change": ["Models", "Change a port", "models"], "ports.shipped": ["Models", "Back to the shipped preset", "models"], "ports.cores": ["Models", "Find the fastest cores", "models"], "ports.compare": ["Models", "Compare the models", "models"],
    "ports.undo": ["Models", "Undo the last change of a port", "models"], "ports.stop": ["Models", "Stop a port", "models"], "ports.deep": ["Models", "Check the model on a port", "models"],
    "ports.fetch": ["Models", "Get a model", "models"], "setup.removeOld": ["Setup", "Remove what an older version left", "assurance"], "setup.tools": ["Setup", "The Coder's tools", "assurance"], "setup.all": ["Setup", "Install everything", "assurance"],
    "termux.connect": ["Setup", "Connect Termux", "run"], "diagnostics.run": ["Health", "Full check", "assurance"], "care.run": ["Health", "Upkeep", "assurance"],
    "online.on": ["Online", "Open the gate for an agent outside", "aurora"], "online.off": ["Online", "Shut the gate", "aurora"], "online.allow": ["Online", "Allow what the agent asked", "aurora"], "online.refuse": ["Online", "Refuse what the agent asked", "aurora"], "online.revoke": ["Online", "Send an agent out", "aurora"] };
  function stepOf(method, args) {
    var S = W.MeridianSteps, w = WORK[method]; if (!S || !w || typeof S.work !== "function") return null;
    var a = args || {}, about = [a.port, a.id, a.value].filter(function (x) { return x != null && x !== ""; }).join(" · ");
    return S.work(w[0], w[1] + (about ? ": " + about : ""), "core", { engine: w[2] });
  }
  /* work Core does step by step while its page only looks (setup, the Self-Test): each of its steps becomes a step here */
  var following = {};
  function follow(key, title, read) {
    var S = W.MeridianSteps; if (following[key] || !S) return;
    var run = S.begin(key, title), at = {}, quiet = 0;
    following[key] = every(2, function () {
      var s = read() || { steps: [] };
      (s.steps || []).forEach(function (x) {
        if (!x || !x.title) return;
        var id = x.id || x.title, over = x.state === "done" || x.state === "failed";
        if (!at[id]) { if (x.state !== "running" && x.state !== "failed" && !x.fresh) return; at[id] = { step: run.step("core", x.title, "", { engine: "assurance" }) }; }
        if (x.words && !over) run.progress(at[id].step, x.words, x.part);
        if (over && !at[id].over) { at[id].over = 1; run.done(at[id].step, x.state === "done", x.words || ""); }
      });
      if (s.running) { quiet = 0; return; }
      if (!s.over && ++quiet < 4) return;
      following[key].stop(); delete following[key];
      run.end(s.ok !== false, s.summary || "");
    }, "steps." + key);
  }
  function followSetup() {
    follow("Setup", "Set up what Meridian needs", function () {
      var s = call("setup.state", {}) || {}, list = s.steps || [], bad = list.filter(function (x) { return x && x.state === "failed"; });
      return { running: stepRunning(s) || setupStarting, ok: !bad.length && !s.error, summary: s.error || (bad.length ? bad[0].title + ": " + (bad[0].detail || "failed") : s.ready ? "Everything is installed" : list.some(function (x) { return x && x.state === "needs" && x.detail === "mobile"; }) ? "Waiting for Wi-Fi. It goes on by itself there, or tap Download on mobile data." : ""),
        steps: list.map(function (x) { return x && { id: x.id, title: x.title || x.id, state: x.state === "done" || x.state === "ok" ? "done" : x.state, words: x.detail || "", part: x.progress == null ? null : Number(x.progress) / 100 }; }) };
    });
  }
  function followSelfTest() {
    var seen = [];
    follow("Self-Test", "Self-Test", function () {
      var s = call("selftest.state", {}) || {}, now = s.running && (s.step || s.scope);
      if (now && seen[seen.length - 1] !== now) seen.push(now);
      return { running: !!s.running || selfTestStarting, ok: s.result === "PASS", summary: s.running ? "" : (s.result ? "Result: " + s.result : "It did not start") + (s.summary ? ". " + s.summary : ""),
        steps: seen.map(function (t, i) { return { id: t + i, title: String(t), fresh: true, state: s.running && i === seen.length - 1 ? "running" : i < seen.length - 1 || s.result === "PASS" ? "done" : "" }; }) };
    });
  }
  function start(method, args, done, raw) {
    if (!W.MeridianCore || typeof MeridianCore.start !== "function") { done({ ok: false, why: "not connected" }); return; }
    var w = stepOf(method, args), told = done;
    /* a repair that only starts something (setup) comes back UNRESOLVED: it runs, it did not fail */
    if (w) done = function (r) { var why = r && (r.why || r.err || r.error); if (r && r.ok === false && !why && r.outcome === "UNRESOLVED") { w.end(true, String(r.note || "started")); told(r); return; } w.end(!!(r && r.ok !== false && !why), r && r.ok !== false && !why ? String(r.note || r.out || "") : String(why || "Core did not answer.")); told(r); };
    var name = "meridianCoreCb" + (++cbN);
    W[name] = function (json) { try { delete W[name]; } catch (e) {} if (raw) { done(typeof json === "string" ? json : ""); return; } var o; try { o = JSON.parse(json); } catch (e2) { o = { ok: false, why: String(json) }; } done(o); };
    MeridianCore.start(method, JSON.stringify(args || {}), name);
  }

  function copyFallback(value, done) {
    var d = W.document, body = d && d.body, area = null, copied = false;
    if (!body || !d.createElement || typeof d.execCommand !== "function") { done(false); return; }
    try {
      area = d.createElement("textarea");
      area.value = value;
      if (area.setAttribute) area.setAttribute("readonly", "");
      if (area.style) { area.style.position = "fixed"; area.style.left = "-9999px"; area.style.opacity = "0"; }
      body.appendChild(area);
      if (area.focus) area.focus();
      if (area.select) area.select();
      copied = !!d.execCommand("copy");
    } catch (e) { copied = false; }
    finally {
      if (area && area.parentNode && area.parentNode.removeChild) area.parentNode.removeChild(area);
      else if (area && body.removeChild) { try { body.removeChild(area); } catch (e2) {} }
    }
    done(copied);
  }
  function copyText(value, done) {
    var clip = W.navigator && W.navigator.clipboard;
    if (clip && typeof clip.writeText === "function") {
      try {
        var result = clip.writeText(value);
        if (result && typeof result.then === "function") { result.then(function () { done(true); }, function () { copyFallback(value, done); }); return; }
        done(true); return;
      } catch (e) { /* try the WebView-compatible fallback */ }
    }
    copyFallback(value, done);
  }
  function esc(t) { return TW().esc(t); }
  function disconnected() { return TW().empty("Not connected", "This preview has no Android bridge. Open the installed Meridian Core app to use its native methods; ?mock=1 is for the stand-in preview."); }
  function tabOf(id) { for (var i = 0; i < TABS.length; i++) for (var j = 0; j < TABS[i][2].length; j++) if (TABS[i][2][j][0] === id) return TABS[i]; return null; }
  function box(title, inner, aside, cls) { return '<div class="u-box' + (cls ? " " + cls : "") + '">' + (title ? "<h3>" + esc(title) + (aside ? "<span>" + esc(aside) + "</span>" : "") + "</h3>" : "") + inner + "</div>"; }
  function kv(pairs) { return '<dl class="u-kv">' + pairs.filter(function (p) { return p[1] !== "" && p[1] != null; }).map(function (p) { return "<dt>" + esc(p[0]) + "</dt><dd" + (p[2] ? ' data-live="' + p[2] + '"' : "") + ">" + esc(p[1]) + "</dd>"; }).join("") + "</dl>"; }
  function bar(pct, live) { pct = Math.max(0, Math.min(100, Number(pct) || 0)); return '<div class="u-bar"' + (live ? ' data-bar="' + live + '"' : "") + '><i style="width:' + pct.toFixed(1) + '%"></i></div>'; }
  function indetBar(label) { return '<div class="u-bar u-bar-indet" role="progressbar" aria-label="' + esc(label || "Working") + '"><i></i></div>'; }
  function graph(id, tall) { return '<canvas class="u-graph' + (tall ? " tall" : "") + '" data-graph="' + id + '"></canvas>'; }

  /* ---------------------------------------------------------------- readings */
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
  /* one number for one thing: the header says what the tiles and Monitor say as long as a live reading is there; Core's own
     line and Android's last broadcast only before it (S26: 70% above 80%, 22° above 34.3°) */
  function headMem(info) { var p = memPct(lastR); return p == null ? memText(info) : "MEM " + p.toFixed(0) + "%"; }
  function headBat(info) { return lastR && readingValue(lastR.battery) ? "BAT " + Math.round(Number(lastR.battery)) + "°" : batText(info); }
  function memText(info) {
    var s = info && info.memory ? String(info.memory) : "";
    var m = s.match(/\bRAM ([\d.]+)% free/);   /* MemoryGovernor.describe's words; "" before its first reading */
    return m ? "MEM " + Math.round(100 - Number(m[1])) + "%" : "MEM —";
  }
  function batText(info) {
    if (!info || info.battery == null || info.battery === -1000) return "BAT —";
    return "BAT " + Math.round(Number(info.battery) / 10) + "°";
  }
  function deg(v) { return v == null || v <= -999 ? "—" : Number(v).toFixed(1) + " °C"; }
  /* memory is one number everywhere: the RAM that is really there (what a model has to fit in). Virtual RAM has a line of its
     own; mixed into one, the same screen said 35 % and 71 % (the owner, 28 December) */
  function memPct(r) { var v = r && (r.physicalUsedPct != null ? r.physicalUsedPct : r.memUsedPct); return v != null && isFinite(Number(v)) ? Number(v) : null; }
  /* the Governor's line (MemoryGovernor.describe) in words that end on the screen: "31 % · enough" */
  function freeWords(info) {
    var s = String(info && info.memory || ""), m = s.match(/\bRAM ([\d.]+)% free/), st = (s.match(/^[A-Z]+/) || [""])[0];
    return m ? Math.round(Number(m[1])) + " % · " + (st === "NORMAL" ? "enough" : st === "LOW" ? "getting tight" : "too little") : "";
  }
  /* the share of the last ten seconds in which programs waited for memory; nothing when the kernel does not tell */
  function memWait(r) { var p = r && r.psi; return p && isFinite(p.some) ? "programs waited for memory " + Math.round(p.some) + " % of the time" : ""; }
  function virtualRam(r) { return r && r.swapTotal ? ((r.swapTotal - r.swapFree) / 1048576).toFixed(1) + " of " + (r.swapTotal / 1048576).toFixed(1) + " GB used" : ""; }
  /* the clock rows of a reading: one current MHz per CPU cluster (C|path|cpus|cur|max|hw|min|capacity) */
  function clusters(r) {
    var out = []; String(r && r.clk || "").split("\n").forEach(function (l) { var f = l.split("|"); if (f[0] === "C" && f.length >= 5) out.push({ cpus: f[2], cur: Math.round((Number(f[3]) || 0) / 1000), max: Math.round((Number(f[5] || f[4]) || 0) / 1000) }); });
    return out;
  }
  /* everything an answer of Core holds, as lines a person reads: "name: value", what is inside something moved in under it */
  function plainWords(v, pad) {
    pad = pad || "";
    if (v == null || v === "") return pad + "nothing";
    if (typeof v !== "object") return pad + (v === true ? "yes" : v === false ? "no" : String(v));
    var keys = Object.keys(v); if (!keys.length) return pad + "nothing";
    return keys.map(function (k) {
      var x = v[k], name = Array.isArray(v) ? (Number(k) + 1) + "." : k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ") + ":";
      return x && typeof x === "object" && Object.keys(x).length ? pad + name + "\n" + plainWords(x, pad + "  ") : pad + name + " " + plainWords(x, "");
    }).join("\n");
  }
  function details(obj) {
    return TW().acts('<button type="button" class="tw-b" data-details="1">Details</button>')
      + '<div class="tw-fold" hidden>' + TW().pre(plainWords(obj)) + "</div>";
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

  function requestHealthState() {
    if (healthStatePending) return;
    healthStatePending = true;
    start("health.state", {}, function (r) {
      healthStatePending = false;
      healthStateAt = Date.now();
      if (r && (Array.isArray(r.items) || typeof r.summary === "string")) { healthState = r; healthStateError = ""; }
      else { healthStateError = (r && r.why) || "Core did not return health state"; }
      if (panel === "main" || panel === "health") draw();
    });
  }
  function stopHealthStateWatch() {
    healthStateWatch = stopJob(healthStateWatch);
  }
  function keepHealthStateFresh() {
    if (panel !== "health" && panel !== "main") { stopHealthStateWatch(); return; }
    if (!healthStateWatch) healthStateWatch = every(2, function () {
      if (panel !== "health" && panel !== "main") { stopHealthStateWatch(); return; }
      if (!healthStatePending && Date.now() - healthStateAt > 30000) requestHealthState();
    }, "health");
    if (!healthStatePending && Date.now() - healthStateAt > 30000) requestHealthState();
  }
  function currentHealthState() {
    keepHealthStateFresh();
    return healthState;
  }

  function requestElevationState() {
    if (elevationStatePending) return;
    elevationStatePending = true;
    start("elev.state", {}, function (r) {
      elevationStatePending = false;
      elevationStateAt = Date.now();
      if (r && typeof r.state === "number") { elevationState = r; elevationStateError = ""; }
      else { elevationStateError = (r && r.why) || "Core did not return elevation state"; }
      if (panel === "security" || (panel === "main" && mode === "ez")) draw();
    });
  }
  function stopElevationStateWatch() {
    elevationStateWatch = stopJob(elevationStateWatch);
  }
  function keepElevationStateFresh() {
    if (panel !== "security" && (panel !== "main" || mode !== "ez")) { stopElevationStateWatch(); return; }
    if (!elevationStateWatch) elevationStateWatch = every(2, function () {
      if (panel !== "security" && (panel !== "main" || mode !== "ez")) { stopElevationStateWatch(); return; }
      if (!elevationStatePending && Date.now() - elevationStateAt > 15000) requestElevationState();
    }, "security");
    if (!elevationStatePending && Date.now() - elevationStateAt > 15000) requestElevationState();
  }
  function currentElevationState() {
    keepElevationStateFresh();
    return elevationState;
  }

  /* Database-backed Knowledge and playbook summaries are fetched through start(), never synchronously in a redraw. */
  function requestKnowledgeState() {
    if (knowledgeStatePending) return;
    knowledgeStatePending = true;
    start("knowledge.state", {}, function (r) {
      knowledgeStatePending = false;
      knowledgeStateAt = Date.now();
      if (r && r.ok && r.mind) { knowledgeState = r; knowledgeStateError = ""; }
      else { knowledgeStateError = (r && r.why) || "Core did not return the Knowledge summary"; }
      if (panel === "knowledge") draw();
    });
  }
  function currentKnowledgeState() {
    if (!knowledgeStatePending && Date.now() - knowledgeStateAt > 30000) requestKnowledgeState();
    return knowledgeState;
  }
  function requestPlaybooksState() {
    if (playbooksStatePending) return;
    playbooksStatePending = true;
    start("playbooks.state", {}, function (r) {
      playbooksStatePending = false;
      playbooksStateAt = Date.now();
      if (r && r.ok && Array.isArray(r.playbooks)) { playbooksState = r; playbooksStateError = ""; }
      else { playbooksStateError = (r && r.why) || "Core did not return the playbooks"; }
      if (panel === "main" && mode === "ez") draw();
    });
  }
  function currentPlaybooksState() {
    if (!playbooksStatePending && Date.now() - playbooksStateAt > 30000) requestPlaybooksState();
    return playbooksState;
  }
  var auroraStateAgain = false;   /* an action came while a request was out: ask again when it lands */
  function requestAuroraState() {
    if (auroraStatePending) return;
    auroraStatePending = true;
    start("aurora.state", {}, function (r) {
      auroraStatePending = false;
      auroraStateAt = Date.now();
      if (auroraStateAgain) { auroraStateAgain = false; auroraStateAt = 0; W.setTimeout(requestAuroraState, 0); }
      if (r && r.ok !== false && (r.enabled != null || r.models || r.voice)) { auroraState = r; auroraStateError = ""; }
      else { auroraStateError = (r && r.why) || "Core did not return Aurora's state"; }
      if (panel === "aurora" || (panel === "main" && mode === "ez")) draw();
    });
  }
  function currentAuroraState() {
    if (!auroraStatePending && Date.now() - auroraStateAt > 15000) requestAuroraState();
    return auroraState;
  }
  function requestRosterState() {
    if (rosterStatePending) return;
    rosterStatePending = true;
    start("roster", {}, function (r) {
      rosterStatePending = false;
      rosterStateAt = Date.now();
      if (r && r.apps && typeof r.apps === "object") { rosterState = r; rosterStateError = ""; }
      else { rosterStateError = (r && r.why) || "Core did not return the family roster"; }
      paintApps(); if (panel === "apps") draw();
    });
  }
  function currentRosterState() {
    if (!rosterStatePending && Date.now() - rosterStateAt > 10000) requestRosterState();
    return rosterState;
  }

  /* ---------------------------------------------------------------- EZ mode */
  function caps() { var p = call("platform.profile", {}); return p && p.caps ? p : null; }
  /* the GPU's heat, or its load on a phone that keeps its heat to itself */
  function gpuWord(r) { return r && !readingValue(r.gpu) && r.gpuBusy != null ? Number(r.gpuBusy).toFixed(0) + " %" : deg(r && r.gpu); }
  function drawEz() {
    if (!bridge()) return disconnected();
    var info = call("core.info", {}) || {}, prof = caps(), c = prof ? prof.caps : {}, r = call("tlm.phone", {});
    if (r && r.at) take(r); else r = lastR;
    var hs = currentHealthState() || {}, el = currentElevationState() || {};
    var aus = currentAuroraState() || {};
    /* first of all: what you want to do, then what is now, then the ways people take most. All in one window */
    var h = '<div class="u-box u-verdict u-lead"><div><b>What do you want to do?</b><span>The Guide leads you there step by step, in all five apps.</span></div><button type="button" class="tw-b pri" data-guide="start">Guide</button></div>';
    h += nowTiles() + '<div class="u-ways">' + [["setup", "Set everything up"], ["boot", "Choose a model"], ["claudelink", "Let Claude help"], ["selftest", "Test the apps"]].map(function (w) {
      return '<button type="button" class="tw-b" data-go="' + w[0] + '">' + esc(w[1]) + "</button>"; }).join("") + "</div>";
    var line = function (id, name, tone, words) { return '<button type="button" class="u-state" data-go="' + id + '"><span class="u-dot ' + tone + '"></span><b>' + name + "</b><small>" + esc(words) + "</small></button>"; };
    h += '<div class="u-states">' + line("health", "Health", hs.needYou ? "bad" : "ok", hs.summary || healthStateError || (healthStateAt ? "Core gave no summary" : "Checking health…"))
      + line("security", "Wireless debugging", el.state === 2 ? "ok" : el.paired ? "warn" : "", el.words || "unknown")
      + line("aurora", "Aurora", aus.enabled === false ? "" : aus.on ? "ok" : "warn", aus.enabled === false ? "off in all five apps" : aus.on ? "listening" : "on, not listening") + "</div>";
    h += box("This phone", kv([["Name", c.name || c.model || ""], ["Chip", (c.soc || "") + (c.gpu ? " · " + c.gpu : "")], ["Memory", (c.ramMb ? Math.round(c.ramMb / 1024) + " GB" : "") + (c.storage ? " · " + c.storage : "")], ["Core", info.version || ""]]));
    return h;
  }

  /* ---------------------------------------------------------------- Main */
  function playbookBox() {
    var s = currentPlaybooksState();
    if (!s) return TW().empty(playbooksStatePending ? "Checking engineering playbooks" : "Playbooks unavailable", playbooksStateError || "Core is reading the Mind.");
    var list = s.playbooks || [], seen = list.filter(function (p) { return p.trust === "OBSERVED" || p.trust === "VERIFIED"; }).length;
    var words = list.length ? list.length + " kept in the Mind · " + seen + " observed by a Sandbox drill" : "Parallel has not stored them yet: open Parallel once.";
    return box("Engineering playbooks", '<div class="u-note">' + esc(words) + "</div>"
      + TW().acts('<button type="button" class="tw-b pri" data-pb="check"' + (list.length ? "" : " disabled") + ">Check the playbooks</button>"), "", "wide");
  }
  /* now, in four tiles, each leading to its own page: what waits for you, the model that answers and how fast it was last, the heat
     against Heat Guard's limit, the free memory */
  var portsNow = null, portsAsked = 0;
  function askPortsNow() {
    if (portsAsked && Date.now() - portsAsked < 15000) return; portsAsked = Date.now();
    start("ports.state", {}, function (r) { if (r && r.ok) { var was = JSON.stringify(portsNow); portsNow = { ports: r.ports || [], answers: (r.answers || []).slice(-1) }; if (panel === "main" && mode === "adv" && JSON.stringify(portsNow) !== was) draw(); } });
  }
  function tile(to, title, value, more, state, live) {
    return '<button type="button" class="u-tile" data-go="' + to + '"><span>' + esc(title) + "</span><b" + (live ? ' data-live="' + live + '"' : "") + ">" + (state ? '<i class="u-dot ' + state + '"></i> ' : "") + esc(value) + "</b><small>" + esc(more || "") + "</small></button>";
  }
  function nowTiles() {
    askPortsNow(); if (!heatState && !heatError) askHeat();
    var r = call("tlm.phone", {}); if (r && r.at) take(r); else r = lastR;
    var hs = currentHealthState(), up = portsNow ? portsNow.ports.filter(function (p) { return p.health === "UP" && p.role === "chat"; }) : [], a = portsNow && portsNow.answers[0], n = hs ? Number(hs.needYou) || 0 : 0;
    var model = !portsNow ? "Looking" : up.length ? String(up[0].model || "").split("/").pop().replace(/\.(gguf|litertlm)$/i, "").replace(/-Q\d.*$/i, "") : "None runs";
    var limit = heatState && heatState.on !== false && heatState.limit, free = r && r.memAvail ? r.memAvail / 1048576 : 0;
    return '<div class="u-tiles">' + tile("health", "Needs you", !hs ? "Checking" : n ? n + (n === 1 ? " thing" : " things") : "Nothing", hs ? "Core repairs the rest by itself" : "", !hs ? "" : n ? "warn" : "ok")
      + tile("boot", "Model", model, a ? "last answer " + a.tps + " tokens a second" : portsNow && !up.length ? "one starts when it is needed" : "", up.length ? "ok" : "")
      + tile("heat", "Battery heat", deg(r && r.battery), limit ? "heavy work pauses at " + limit + " °C" : "Heat Guard", "", "bat")
      + tile("monitor", "Memory free", free ? free.toFixed(1) + " GB" : "—", virtualRam(r) ? "virtual " + virtualRam(r) : "", "") + "</div>";
  }
  function drawMain() {
    if (!bridge()) return disconnected();
    var prof = call("platform.profile", {}), c = prof && prof.caps ? prof.caps : {}, info = call("core.info", {}) || {};
    var h = nowTiles() + box("Help", '<div class="u-note">What you want to do, how each app works and what Aurora understands. Hold any button in Core to read what it does.</div>' + TW().acts('<button type="button" class="tw-b pri" data-guide="start">Guide</button><button type="button" class="tw-b" data-sysmap="1">What it does now</button>'), "", "wide");
    h += box("This phone", kv([["Name", [c.name, c.model].filter(Boolean).join(" · ")], ["Chip", [c.soc, c.cores ? c.cores + " cores" : ""].filter(Boolean).join(" · ")], ["Graphics", [c.gpu, c.vulkan ? "Vulkan " + c.vulkan : ""].filter(Boolean).join(" · ")], ["Memory", [c.ramMb ? Math.round(c.ramMb / 1024) + " GB" : "", c.storage].filter(Boolean).join(" · ")]]) + (prof && prof.caps ? "" : '<div class="u-note">Core has not built the profile yet.</div>'));
    h += box("Core", kv([["Version", info.version || ""], ["Running for", info.upMs ? (info.upMs < 5400000 ? Math.round(info.upMs / 60000) + " min" : Math.round(info.upMs / 3600000) + " h") : ""], ["Uses", (String(info.memory || "").match(/Core (\d+ MB)/) || [])[1] || ""]]));
    if (note) h += TW().pre(note);
    return h;
  }
  function drawLook() {
    var h = TW().title("Style") + TW().seg(STYLES, eff("style"), "data-look-style");
    h += TW().title("Scale", eff("scale") + " %") + TW().seg([[70, "70%"], [80, "80%"], [85, "85%"], [90, "90%"], [100, "100%"]], eff("scale"), "data-look-scale");
    h += TW().title("Moving lights", "all five apps") + TW().seg([["on", "On"], ["off", "Off"]], eff("lights"), "data-look-lights");
    h += TW().title("When they move") + TW().seg([["auto", "Auto"], ["on", "Always"], ["off", "Never"]], eff("motion"), "data-look-motion");
    h += '<div class="u-note">Auto stops them when the phone is hot, throttling, or low on battery and not charging, and when the system asks for less motion.</div>';
    return h;
  }

  /* ---------------------------------------------------------------- Platform */
  function srcTag(r) {
    if (r.need === "shell") return "";
    var s = r.src || "none", t = { app: "APP", prop: "PROP", sys: "SYS", shell: "SHELL", derived: "DERIVED", measured: "MEASURED" }[s];
    return t ? '<i class="u-src ' + esc(s) + '">' + t + "</i>" : "";
  }
  /* how far a row is proven: verified (Meridian measured it), observed (the phone said so), inferred (worked out) */
  function verTag(r) {
    var v = r.verification;
    return v ? '<i class="u-ver ' + esc(v) + '">' + esc(v.toUpperCase()) + "</i>" : "";
  }
  function when(ms) { var d = new Date(Number(ms) || 0), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function rowHtml(r, profAt) {
    var v = r.v === "" ? (r.need === "shell" ? "needs wireless debugging" : "unknown") : r.v;
    var more = "";
    if (r.capability) more += '<div class="u-cap">✓ ' + esc(r.capability) + "</div>";
    if (r.limitation) more += '<div class="u-lim">✕ ' + esc(r.limitation) + "</div>";
    if (r.at && profAt && Number(r.at) !== Number(profAt)) more += '<div class="u-at">' + esc(when(r.at)) + "</div>";
    return "<tr><th>" + esc(r.k) + '</th><td class="' + (r.v === "" ? "need" : "") + '">' + esc(v) + more + '</td><td class="s">' + verTag(r) + srcTag(r) + "</td></tr>";
  }
  var platAsked = false;
  function drawPlatform() {
    if (!bridge()) return disconnected();
    /* once a page visit: Core adds new measurements and rebuilds if the phone changed (cheap when nothing did) */
    if (!platAsked && W.MeridianCore && typeof MeridianCore.start === "function") { platAsked = true; start("platform.ensure", {}, function (r) { if (r && r.sections && panel === "platform") draw(); }); }
    var p = call("platform.profile", {});
    if (!p || !p.sections) return TW().empty("No profile yet", "Core builds it at its start.") + TW().acts('<button type="button" class="tw-b pri" data-plat="build">Build it now</button>') + (note ? TW().pre(note) : "");
    var when = p.at ? new Date(p.at).toISOString().slice(0, 16).replace("T", " ") : "";
    var lvl = p.level === "shell" ? "Read with wireless debugging: every row Core can read." : "App level: rows marked \"needs wireless debugging\" fill in once it is paired (Security).";
    var cnt = { verified: 0, observed: 0, inferred: 0 };
    (p.sections || []).forEach(function (s2) { (s2.rows || []).forEach(function (r) { if (cnt.hasOwnProperty(r.verification)) cnt[r.verification]++; }); });
    lvl += " Rows: " + cnt.verified + " verified (Meridian measured them), " + cnt.observed + " observed (the phone said so), " + cnt.inferred + " inferred.";
    if (platSec) {
      var sec = (p.sections || []).filter(function (s) { return s.id === platSec; })[0];
      if (sec) {
        var rows = (sec.rows || []).map(function (r) { return rowHtml(r, p.at); }).join("");
        return TW().acts('<button type="button" class="tw-b" data-plat="back">◀ Platform</button>') + box(sec.title, '<table class="u-tbl">' + rows + "</table>", (sec.rows || []).length + " items");
      }
      platSec = "";
    }
    var menu = (p.sections || []).map(function (s) {
      var known = (s.rows || []).filter(function (r) { return r.v !== ""; }).length;
      return '<button type="button" data-platsec="' + esc(s.id) + '"><b>' + esc(s.title) + "</b><span>" + known + "/" + (s.rows || []).length + "</span></button>";
    }).join("");
    return box("Platform", '<div class="u-note">' + esc(lvl) + "</div>", when) + box("", '<div class="u-menu">' + menu + "</div>")
      + TW().acts('<button type="button" class="tw-b" data-plat="build">Build again</button>') + (note ? TW().pre(note) : "");
  }

  /* ---------------------------------------------------------------- Monitor */
  function readingValue(v) { return v != null && isFinite(Number(v)) && Number(v) > -999; }
  function hasMonitorReading(r) {
    return !!r && (readingValue(r.cpu) || readingValue(r.gpu) || readingValue(r.battery)
      || memPct(r) != null || !!(r.batt && readingValue(r.batt.level)));
  }
  function latest(k, fallback) {
    var values = hist[k];
    return values && values.length ? values[values.length - 1] : fallback;
  }
  function drawMonitor() {
    if (!bridge()) return disconnected();
    var r = call("tlm.phone", {});
    if (hasMonitorReading(r)) {
      if (!r.at) r = Object.assign({}, r, { at: Date.now() });
      take(r);
    } else r = lastR;
    var h = "", cpu = latest("cpu", r && r.cpu), gpu = latest("gpu", r && r.gpu);
    var mem = latest("mem", r ? memPct(r) : null), bat = latest("bat", r && r.battery);
    var level = latest("level", r && r.batt ? r.batt.level : null);
    /* one speed for all of them, above; each chart: its name, the value now in a live line (it changes every second with the
       chart), and what belongs to it in one line below */
    var n = tapeOf(), at = SPEEDS.indexOf(n);
    h += '<div class="u-tape"><span>The last <b data-tape-is="all">' + (n < 60 ? n + " s" : n / 60 + " min") + '</b></span><button type="button" class="tw-b" data-tape="all" data-faster="0" aria-label="Show more time"' + (at === SPEEDS.length - 1 ? " disabled" : "") + '>−</button><button type="button" class="tw-b" data-tape="all" data-faster="1" aria-label="Show less time"' + (at === 0 ? " disabled" : "") + ">+</button></div><div class=\"u-mon\">";
    function chart(title, key, liveKey, value, more, wide) {
      return '<section class="u-mc' + (wide ? " wide" : "") + '"><h4>' + esc(title) + "</h4>" + (value == null ? "" : '<b data-live="' + liveKey + '">' + esc(value) + "</b>") + graph(key) + (more ? '<p>' + more + "</p>" : "") + "</section>";
    }
    if (readingValue(cpu)) h += chart("Processor", "cpu", "cpu", deg(cpu), r && r.status ? "Android is slowing the phone (step " + esc(r.status) + ")" : "");
    if (readingValue(gpu)) h += chart("Graphics", "gpu", "gpu", deg(gpu));
    if (readingValue(bat)) h += chart("Battery", "bat", "bat", deg(bat));
    if (readingValue(level)) h += chart("Charge", "level", "level", Number(level).toFixed(0) + " %");
    if (readingValue(mem)) h += chart("Memory used", "mem", "mem", Number(mem).toFixed(1) + " %", [r && r.memAvail ? Math.round(r.memAvail / 1024) + " MB free" : "", virtualRam(r) ? "virtual " + esc(virtualRam(r)) : "", esc(memWait(r))].filter(Boolean).join(" · "));
    if (r && r.gpuBusy != null) h += chart("Graphics at work", "busy", "busy", r.gpuBusy + " %");
    var cl = r ? clusters(r) : [];
    if (cl.length) h += chart("Processor clocks", "clk", "", null, cl.map(function (c, i) { return '<span class="u-ck k' + i + '">cores ' + esc(c.cpus) + ' <b data-live="c' + i + '">' + esc(c.cur + " / " + c.max + " MHz") + "</b></span>"; }).join(""), true);
    var some = /class="u-mc/.test(h);
    return some ? h + "</div>" : TW().empty("No reading yet", "Core reads through wireless debugging; the first available reading appears here.");
  }

  /* ---------------------------------------------------------------- Boot: the model ports */
  var KEEP = { always: "kept running", demand: "started when a job needs it", manual: "only when started here" };
  /* a LiteRT-LM port tries the NPU, then the GPU, then the CPU (engine/start-port/script/litert-server.py); what Core's
     profile knows of the NPU is said here, and the start's BACKEND line says which one loaded the model */
  function litertBackends() {
    var pr = call("platform.profile", {}), np = pr && pr.caps && pr.caps.npu;
    var npu = !np ? "NPU: not read yet" : np.usable ? "NPU usable" + (np.vendor ? " (" + np.vendor + ")" : "") : np.present ? "NPU present, not usable" + (np.why ? ": " + np.why : "") : "no NPU";
    return npu + " → GPU → CPU. The NPU also needs the vendor's dispatch libraries in the port's dispatch folder and a model compiled for this chip. Setup creates that folder empty; Meridian does not ship the libraries or a chip model. The pinned file is the CPU and GPU model.";
  }
  /* the Boot tab's model control (core-models.js) works through these */
  function modelsCtx() { return { call: call, start: start, draw: function () { if (panel === "boot") draw(); }, note: function (t) { note = t; } }; }
  /* the search index (port 8086's own account): how far its build is, what went wrong (it reads its log on the phone)
     and the fix it names; polled every 3 s while a build runs */
  var srch = { r: null, ask: false, timer: 0, log: false, arm: "" };
  var FIX = { resume: "Go on with the build", fresh: "Start the build over", "start-embedding": "Start the embedding port" };
  function searchLook() {
    if (srch.ask) return; srch.ask = true;
    start("search.state", {}, function (r) {
      srch.ask = false; srch.r = r;
      var b = r && r.build;
      if (b && b.running && !srch.timer) srch.timer = W.setTimeout(function () { srch.timer = 0; if (panel === "boot") searchLook(); }, 3000);
      if (panel === "boot") draw();
    });
  }
  function searchBox() {
    if (!srch.r && !srch.ask) searchLook();
    var r = srch.r;
    if (!r) return box("Search index", '<div class="u-note">Reading…</div>');
    if (!r.ok) return box("Search index", '<div class="u-note">' + esc(r.why || "no answer") + "</div>" + TW().acts('<button type="button" class="tw-b" data-srch="look">Look again</button>'), r.port ? String(r.port) : "");
    var b = r.build || {}, rows = [["State", r.ready ? "ready" : b.running ? "building" : b.problem ? "needs a fix" : "not ready"], ["Cards", String(r.rows || 0)], ["Index model", r.model || ""], ["Embedding port model", r.embedding_model || ""]];
    if (b.total) rows.push(["Build", b.done + " / " + b.total + " cards" + (b.model ? " · " + b.model : "")]);
    var h = kv(rows) + (b.total ? bar(b.done / b.total * 100) : "");
    if (b.problem) h += '<div class="u-note">' + esc(b.problem) + "</div>";
    var acts = '<button type="button" class="tw-b" data-srch="look">Look again</button>';
    if (b.fix && FIX[b.fix]) acts += '<button type="button" class="tw-b pri" data-srch-fix="' + b.fix + '">' + FIX[b.fix] + "</button>";
    else if (b.fix === "space") h += '<div class="u-note">Free space: Models › empty the trash, then Look again.</div>';
    else if (b.fix === "setup") h += '<div class="u-note">Run Setup once: it puts the knowledge pack in place.</div>';
    if (!b.running && b.fix !== "fresh") acts += '<button type="button" class="tw-b" data-srch-fix="fresh">' + (srch.arm === "fresh" ? "Tap again: build from zero" : "Start over") + "</button>";
    if (r.log && r.log.length) acts += '<button type="button" class="tw-b" data-srch="log">' + (srch.log ? "Hide log" : "Show log") + "</button>";
    h += TW().acts(acts);
    if (srch.log && r.log) h += TW().pre(r.log.join("\n"));
    return box("Search index", h, String(r.port || ""));
  }
  function searchClick(b) {
    if (b.hasAttribute("data-srch")) {
      var w = b.getAttribute("data-srch");
      if (w === "log") srch.log = !srch.log; else { srch.r = null; searchLook(); }
      draw(); return true;
    }
    if (b.hasAttribute("data-srch-fix")) {
      var f = b.getAttribute("data-srch-fix");
      if (f === "fresh" && srch.arm !== "fresh" && !(srch.r && srch.r.build && srch.r.build.fix === "fresh")) { srch.arm = "fresh"; draw(); return true; }
      srch.arm = ""; note = FIX[f] + "…"; draw();
      start("health.repair", { id: "index:" + f }, function (r) {   /* the repair desk (care/maintenance) runs it and writes it to the ledger */ note = r && r.ok ? (r.note || "done") : "Not done: " + ((r && r.why) || "no answer"); srch.r = null; searchLook(); if (panel === "boot") draw(); });
      return true;
    }
    return false;
  }
  function requestPortsState() {
    if (portsStatePending) return;
    portsStatePending = true;
    start("ports.state", {}, function (r) {
      portsStatePending = false;
      if (r && r.ports) { portsState = r; portsStateAt = Date.now(); portsStateError = ""; }
      else { portsStateError = (r && r.why) || "no answer"; }
      if (panel === "boot") draw();
    });
  }
  function stopPortStateWatch() {
    portStateWatch = stopJob(portStateWatch);
  }
  function drawBoot() {
    if (!bridge()) return disconnected();
    if (!portStateWatch) portStateWatch = every(1, function () {
      if (panel !== "boot") { stopPortStateWatch(); return; }
      if (!portsStatePending && Date.now() - portsStateAt > 5000) requestPortsState();
    }, "ports");
    if (!portsState || !portsState.ports) {
      requestPortsState();
      /* Native start() is asynchronous, but the page test/mock bridge may answer synchronously.
         If the callback populated portsState during this call, continue rendering instead of
         letting this outer draw overwrite the callback's completed render with the empty state. */
      if (!portsState || !portsState.ports) {
        return TW().empty("Checking model ports", portsStateError || "Core is checking the local model servers.");
      }
    }
    if (!portsStatePending && Date.now() - portsStateAt > 5000) requestPortsState();
    var s = portsState;
    var dl = call("ports.progress", {}), progress = dl && dl.progress ? dl.progress : {};
    if (!fetchWatch && Object.keys(progress).length) fetchWatch = every(1, function () { if (panel !== "boot") { stopFetchWatch(); return; } draw(); }, "fetch");
    var dm = {}; (deep && deep.ports || []).forEach(function (d) { dm[d.port] = d; });
    var CM = W.CoreModels; if (CM) CM.load(modelsCtx());
    var up = s.ports.filter(function (p) { return p.health !== "DOWN"; }).length;
    /* Fit is read once per look: a failed read leaves fitOn null, so re-asking on every draw redrew the page in a loop and reset its scroll */
    if (fitOn === null && !fitAsk) { fitAsk = true; start("ports.fit", {}, function (r) { if (r && r.ok) fitOn = !!r.on; if (panel === "boot") draw(); }); }
    var fitWord = fitOn === null ? "?" : fitOn ? "on" : "off";
    var ram = fitOn === false ? "Fit is off: Start does not check RAM." : "Start looks first whether the model fits in memory.";
    var h = W.MeridianModelView ? box("The models", W.MeridianModelView.html("core", { answers: s.answers, memory: { totalMb: s.totalMb, freeMb: s.freeMb, asked: CM && CM.measured ? s.ports.map(function (p) { return CM.measured(p.port); }).filter(Boolean)[0] || "" : "", ports: s.ports.map(function (p) { return { port: p.port, model: (CM && CM.now(p)) || p.model || p.role, ownMb: p.ownMb, heldMb: p.heldMb }; }) } })) : "";
    h += box("Model ports", '<div class="u-note">' + up + " of " + s.ports.length + " answer now. " + ram + "</div>"
      + TW().acts('<button type="button" class="tw-b" data-ports="refresh">Look again</button><button type="button" class="tw-b" data-ports="deep">Read processes</button><button type="button" class="tw-b" data-ports="fit">Fit: ' + fitWord + "</button>"), deep ? "processes read" : "");
    s.ports.forEach(function (p) {
      var d = dm[p.port], hl = p.health || "DOWN", cls = hl === "UP" ? "ok" : hl === "DOWN" ? "" : "warn";
      var has = CM ? CM.now(p) : null;   /* the file its preset on the phone names; null: not read yet */
      var rows = [["State", (hl === "UP" ? "answers" : hl === "DOWN" ? "sleeps" : hl.toLowerCase()) + (p.paused ? ", paused for a game" : "")], ["Starts", KEEP[p.keep] || p.keep], ["Sleeps after", p.idle ? p.idle + " min idle" : ""],
        ["Model it came with", has && has === p.model ? "" : p.model || ""], ["Build", p.build || ""], ["Context", p.ctx || ""]];
      if (p.build === "litert") rows.push(["Backends", litertBackends()]);
      if (CM) rows = rows.concat(CM.rows(p));
      if (d) rows.push(["Running", d.pid > 0 ? "pid " + d.pid + " · ctx " + d.ctx + " · " + d.anonMb + " MB RAM" + (d.model ? " · " + d.model : "") : d.foreign ? "another program holds the port" : "nothing"]);
      var acts = "", on = hl === "DOWN" ? '<button type="button" class="tw-b pri" data-port-start="' + p.port + '">Start</button>' : '<button type="button" class="tw-b" data-port-stop="' + p.port + '">' + (stopArm === p.port ? "Tap again to stop" : "Stop") + "</button>";
      if (hl === "DOWN" && CM && CM.gone(p)) on = '<button type="button" class="tw-b" data-mdl-pick="' + p.port + '">Choose</button>';
      if (p.pinned) {
        acts += '<button type="button" class="tw-b" data-port-fetch="' + p.port + '"' + (fetchingPort === p.port || !!progress[p.port] ? " disabled" : "") + '>' + (fetchingPort === p.port || !!progress[p.port] ? "Downloading…" : "Download model") + "</button>";
        if (progress[p.port]) {
          var bits = String(progress[p.port]).split(" "), got = Number(bits[0]) || 0, total = Number(bits[1]) || 0;
          acts += '<div class="u-note">' + esc(bits.slice(2).join(" ")) + (total > 0 ? " · " + sizeOf(got) + " / " + sizeOf(total) : " · " + sizeOf(got)) + "</div>" + bar(total > 0 ? got / total * 100 : 0);
        }
      }
      if (CM) acts += CM.acts(p);
      /* one line a port: its number, what runs there and the one button; the rest is in its drawer */
      var picks = CM ? CM.panel(p) : "";
      h += W.CoreFold.row({ id: "p:" + p.port, dot: cls, title: p.port + " · " + (p.name || p.role), aside: progress[p.port] ? "downloading" : CM && CM.gone(p) ? "no model" : has === null && CM && (p.model || p.role === "chat") ? "reading\u2026" : String(has || p.model || "").replace(/\.(gguf|litertlm)$/i, "").replace(/-Q\d.*$/i, ""),
        act: on, open: !!progress[p.port], body: "<p>" + esc(p.what || "") + "</p>" + kv(rows) + TW().acts(acts) }) + picks;
    });
    if (CM) h += CM.storage();
    h += searchBox();
    if (note) h += TW().pre(note);
    return h;
  }

  /* ---------------------------------------------------------------- Knowledge */
  function num(v) { return Number(v) || 0; }
  /* what the Mind has learned, newest first, 8 at a time (knowledge.learned), and Export: all of it, whole, in one
     Markdown file in Download/Meridian (knowledge.export) */
  var learned = { kind: "", offset: 0 };
  var LEARN_KINDS = [["", "All"], ["card", "Cards"], ["skill", "Skills"], ["ctx", "Contexts"], ["doc", "Documents"]];
  var LEARN_KIND_WORD = { card: "card", skill: "skill", ctx: "context", doc: "document" };
  function learnedBox() {
    var r = call("knowledge.learned", { kind: learned.kind, offset: learned.offset, limit: 8 }) || {};
    var rows = r.rows || [], total = num(r.total), h = TW().seg(LEARN_KINDS, learned.kind, "data-learn-kind");
    if (r.ok === false) h += '<div class="u-note">Not read: ' + esc(r.why || "") + "</div>";
    else if (!rows.length) h += '<div class="u-note">Nothing learned' + (learned.kind ? " of this kind" : "") + " yet.</div>";
    rows.forEach(function (x) {
      var day = x.at ? new Date(num(x.at)).toISOString().slice(0, 10) : "";
      h += TW().row(x.title || x.id, [LEARN_KIND_WORD[x.kind] || x.kind, x.trust, "from " + x.app, day, "used " + num(x.hits) + "×"].concat(x.quarantine ? ["held back"] : []).join(" · "), "");
    });
    var from = total ? learned.offset + 1 : 0, to = Math.min(total, learned.offset + rows.length);
    h += TW().acts((learned.offset > 0 ? '<button type="button" class="tw-b" data-learn-page="-8">Newer</button>' : "")
      + (to < total ? '<button type="button" class="tw-b" data-learn-page="8">Older</button>' : "")
      + '<button type="button" class="tw-b pri" data-learn-export="1">Export all</button>');
    return box("What was learned", h, total ? from + "–" + to + " of " + total : "");
  }
  var learnPart = "have";   /* Knowledge in three windows */
  function drawKnowledge() {
    if (!bridge()) return disconnected();
    var k = currentKnowledgeState();
    if (!k) return TW().empty(knowledgeStatePending ? "Checking the Mind" : "Knowledge unavailable", knowledgeStateError || "Core is reading the Mind, Trust Ledger and fix library.");
    var m = k.mind || {}, t = k.trust || {}, lk = k.look || {}, f = k.fixes || {};
    var tab = learnPart, head = TW().seg([["have", "What it holds"], ["learned", "Learned"], ["teach", "For your model"]], tab, "data-learn-part");
    if (tab === "learned") return head + learnedBox() + (note ? TW().pre(note) : "");
    if (tab === "teach") return head + trainBox() + playbookBox() + (note ? TW().pre(note) : "");
    var h = head + box("The Mind", kv([["Cards", String(num(m.card))], ["Skills", String(num(m.skill))], ["Contexts", String(num(m.ctx))], ["Documents", String(num(m.doc))], ["Outcomes kept", String(num(m.outcomes))], ["Retired", String(num(m.retired))]]), "Core's one store");
    var labels = ["VERIFIED", "OBSERVED", "SOURCE", "UNVERIFIED", "FAILED"], all = 0;
    Object.keys(t).forEach(function (x) { all += num(t[x]); });
    h += box("Trust", labels.concat(Object.keys(t).filter(function (x) { return labels.indexOf(x) < 0; })).filter(function (x) { return t[x] != null; }).map(function (x) {
      return kv([[x, String(num(t[x]))]]) + bar(all ? num(t[x]) / all * 100 : 0);
    }).join("") || '<div class="u-note">No cards yet.</div>', all + " cards and skills");
    h += box("Upkeep would find", kv([["Failing cards", String(num(lk.failing))], ["Outcomes older than 30 days", String(num(lk.oldOutcomes))], ["Free space in the store", (num(lk.freeShare) * 100).toFixed(1) + " %"], ["Retired over 90 days", String(num(lk.oldRetired))]])
      + TW().acts('<button type="button" class="tw-b" data-go="care">Upkeep</button>'));
    if (f.ok === false) h += box("Fix library", '<div class="u-note">Not read: ' + esc(f.why || "") + "</div>");
    else {
      var by = f.byLang || {}, src = f.bySource || {};
      h += box("Fix library", kv([["Proven fixes", String(num(f.total))]].concat(Object.keys(by).map(function (l) { return [l, String(num(by[l]))]; })).concat(Object.keys(src).map(function (x) { return ["from " + x, String(num(src[x]))]; })))
        + '<div class="u-note">The apps add them by themselves (the generator, Diagnose, Code on request); Plan and Diagnose look in them.</div>');
    }
    h += box("The pack", '<div class="u-note">One pack, kept by Core. Chat, Parallel and NullCloud read this same pack. This opens their browser, not a second one.</div>'
      + TW().acts('<button type="button" class="tw-b pri" data-pack="1">Open the pack</button>'));
    if (note) h += TW().pre(note);
    return h;
  }

  /* ---------------------------------------------------------------- Theme: the suite's theme, with Theme Studio's editors (core-theme-studio.js) */
  var studio = { tab: "looks", app: "chat", seedMode: "dark", msg: "", draft: null };
  function themeNow() {
    var cur = call("theme.current", {});
    return cur && cur.name && !cur.reset ? cur : { name: "Meridian", meridian: true };
  }
  function studioDraft() {   /* what the editors change: the staged theme, or a copy of the one in force */
    studio.draft = pend.hasOwnProperty("theme") ? pend.theme : JSON.parse(JSON.stringify(themeNow()));
    return studio;
  }
  function drawTheme() {
    if (!bridge()) return disconnected();
    var S = W.CoreThemeStudio, now = themeNow(), want = pend.hasOwnProperty("theme") ? pend.theme : null;
    var h = box("Suite theme", kv([["Now", now.name], ["After Save", want ? (want.meridian ? "Meridian" : want.name || "Custom") : ""]]) + '<div class="u-note">Every app applies it at once and again when it opens. Core\'s own screen keeps this UEFI look (This screen).</div>');
    h += S ? S.render(studioDraft()) : '<div class="u-note">Theme Studio is not loaded.</div>';
    if (note) h += TW().pre(note);
    return h;
  }
  function studioChanged() { pend.theme = studio.draft; }


  /* ---------------------------------------------------------------- Aurora */
  var auNote = "";
  /* Aurora's Turbo: Core restarts her model port on its fastest cores, every layer on the GPU and the largest context the
     memory allows (up to 65,536); Off brings the port's own preset back. One work job in Core (kind "turbo"). */
  var turbo = { state: "", note: "", busy: false, asked: false };
  function turboAsk(job, on) {
    var r = call("turbo", { job: job || "", on: !!on });
    if (!r || !r.ok || !r.id) { if (!job) { turbo.note = (r && r.why) || "Core did not take the request."; turbo.busy = false; draw(); } return; }
    if (!job) { turbo.busy = true; turbo.note = on ? "Turning Turbo on\u2026" : "Turning Turbo off\u2026"; draw(); }
    (function look(n) {
      var rec = call("ports.result", { id: r.id }) || {};
      if (rec.state === "running" || rec.state === "waiting") {
        if (!job && rec.text) { turbo.note = rec.text; draw(); }
        if (n < 600) W.setTimeout(function () { look(n + 1); }, 1000);
        return;
      }
      if (job === "state") turbo.state = rec.state === "done" ? (/^on /.test(String(rec.text || "")) ? "on" : "off") : "";
      else { turbo.busy = false; turbo.note = rec.state === "done" ? String(rec.text || "") : String(rec.err || rec.text || "Turbo did not finish."); if (rec.state === "done") turbo.state = on ? "on" : "off"; }
      draw();
    })(0);
  }
  var auWatch = 0;
  function au(op, args) {
    var result = call("aurora", { op: op, args: args || {} });
    /* Aurora actions change authoritative state. Invalidate the cached snapshot and repaint from Core's async state route;
       otherwise the controls report success while the page continues showing the previous listening/power state. */
    if (result && result.ok && ["power", "start", "stop", "wake", "bargein", "learning", "download", "approve"].indexOf(op) >= 0) {
      /* the last snapshot stays on screen until the new one arrives: emptying it first drew a short page for a moment,
         which blinked and threw the scroll back to the top (the Voice tab's Download) */
      auroraStateAt = 0;
      if (auroraStatePending) auroraStateAgain = true; else requestAuroraState();
    }
    return result;
  }
  function drawAurora() {
    if (!bridge()) return disconnected();
    var st = currentAuroraState();
    if (!st) return TW().empty(auroraStatePending ? "Checking Aurora" : "Aurora unavailable", auroraStateError || "Core is reading Aurora’s local voice and model state.");
    if (st.ok === false && !st.off) return TW().empty("No answer", st.why || "");
    var on = st.enabled !== false, h = "";
    h += box("Aurora", TW().seg([["on", "On"], ["off", "Off"]], on ? "on" : "off", "data-au-power")
      + '<div class="u-note">' + (on ? "On: she can listen, speak and help in all five apps." : "Off in all five apps: no listening, no wake word, no voice, no button. What she learned and her settings are kept.") + "</div>", on ? "on" : "off");
    if (on) {
      if (!turbo.asked) { turbo.asked = true; W.setTimeout(function () { turboAsk("state"); }, 0); }
      h += box("Turbo", TW().seg([["on", "On"], ["off", "Off"]], turbo.state === "on" ? "on" : "off", "data-au-turbo")
        + '<div class="u-note">Every core, every layer on the GPU and the largest context the memory allows (up to 65,536) for her model. Core restarts her port: 1 to 4 minutes.</div>'
        + (turbo.note ? '<div class="u-note">' + esc(turbo.note) + "</div>" : ""), turbo.busy ? "restarting" : turbo.state === "on" ? "on" : "");
      var listening = !!st.on, w = st.wake || {}, v = st.voice || {}, m = st.models || {};
      h += box("Listening", kv([["Now", listening ? (st.hearing ? "hearing you" : "listening") : "off"], ["Microphone", st.permission ? "allowed" : "not allowed"]])
        + (st.why ? '<div class="u-note">' + esc(st.why) + "</div>" : "")
        + TW().acts(listening ? '<button type="button" class="tw-b" data-au="stop">Stop listening</button>'
          : st.permission ? '<button type="button" class="tw-b pri" data-au="start">Start listening</button>' : '<button type="button" class="tw-b pri" data-au="permit">Allow the microphone</button>'), "");
      h += box("Wake word \u201cAurora\u201d", TW().seg([["on", "On"], ["off", "Off"]], w.on ? "on" : "off", "data-au-wake")
        + TW().title("Sensitivity") + TW().seg([["normal", "Normal"], ["high", "High"]], w.high ? "high" : "normal", "data-au-high")
        + '<div class="u-note">Status: ' + esc(w.status || "off") + "</div>");
      h += box("Voice", kv([["Her voice", v.ready ? "on the phone" : "not downloaded"], ["Speaking", v.speaking ? "yes" : "no"]])
        + TW().title("Interrupt her by speaking") + TW().seg([["on", "On"], ["off", "Off"]], v.bargeIn === false ? "off" : "on", "data-au-barge")
        + TW().acts('<button type="button" class="tw-b pri" id="vsopen" data-au-studio="1">Open Voice studio</button>'));
      h += box("Learning", kv([["Revision", String(st.revision == null ? "" : st.revision)], ["Waiting to be judged", st.pending == null ? "" : String(st.pending)]])
        + TW().seg([["on", "Learns"], ["off", "Paused"]], st.learning === false ? "off" : "on", "data-au-learn")
        + TW().acts('<button type="button" class="tw-b" data-au="proposals">What she wants to change</button>'));
      var packs = Object.keys(m).filter(function (k) { return m[k] && m[k].title; });
      var anyBusy = false;
      var lastModelResult = typeof m.last === "string" ? m.last : "";
      if (packs.length) h += box("On the phone", packs.map(function (k) {
        var p = m[k];
        if (p.busy) anyBusy = true;
        var result = lastModelResult.indexOf(p.title + ": ") === 0 ? lastModelResult.slice(p.title.length + 2) : "";
        var mark = p.ready ? "installed" : p.busy
          ? (typeof p.progress === "number" ? "downloading · " + Math.round(p.progress * 100) + " %" : "downloading")
          : result || (p.mb + " MB · not installed");
        var action = p.ready ? "" : '<button type="button" class="tw-b" data-au-dl="' + esc(k) + '">' + (result.indexOf("not downloaded") === 0 ? "Retry download" : "Download") + '</button>';
        return TW().row(p.title, mark, action);
      }).join("") + (packs.every(function (k) { return m[k].ready; }) ? "" : '<div class="u-note">Core fetches these by itself: from the copy Termux keeps, else from the internet, on Wi-Fi or mobile data (not while roaming). Download starts it now.</div>'), "");
      /* Core publishes progress and the final result through models.last. Keep polling only while a download is active. */
      if (anyBusy && !auWatch) auWatch = W.setTimeout(function () {
        auWatch = 0;
        /* Redrawing alone reuses the cached Aurora snapshot, so download progress never advances.
           Request a fresh owner snapshot; its callback redraws the page with the newly published fraction. */
        if (panel === "aurora" && !auroraStatePending) {
          auroraStateAt = 0;
          requestAuroraState();
        }
      }, 1000);
    }
    if (m && m.last) h += TW().pre(m.last);
    if (auNote) h += TW().pre(auNote);
    return h;
  }

  /* ---------------------------------------------------------------- Health, Apps, Setup (as before, in the frame) */
  function requestGovState() {
    if (govStatePending) return;
    govStatePending = true;
    start("gov.state", {}, function (r) {
      govStatePending = false;
      govStateAt = Date.now();
      if (r && Array.isArray(r.leases)) { govState = r; govStateError = ""; }
      else { govStateError = (r && r.why) || "Core did not return governor state"; }
      if (panel === "governor") draw();
    });
  }
  /* Heat Guard: asked again every 5 s while the page is open, not while a finger is on a slider */
  var heatState = null, heatAsked = 0, heatError = "", heatHeld = false;
  function tookHeat(r) {
    heatAsked = 0;
    if (r && Array.isArray(r.work)) { heatState = r; heatError = ""; } else heatError = (r && r.why) || "Core did not answer";
    if (panel === "heat" && !heatHeld || panel === "main") draw();
  }
  function askHeat() { if (heatAsked && Date.now() - heatAsked < 8000) return; heatAsked = Date.now(); start("heat.state", {}, tookHeat); }
  function setHeat(a) { heatHeld = false; heatAsked = Date.now(); start("heat.set", a, tookHeat); }
  every(5, function () { if (panel === "heat" && mode !== "ez" && !W.document.hidden && !heatHeld) askHeat(); }, "heat");
  function drawHeat() {
    if (!bridge()) return disconnected();
    if (!heatState) { if (!heatError) askHeat(); return TW().empty(heatError ? "Heat Guard did not answer" : "Reading the temperature", heatError); }
    return (heatError ? TW().stat(heatError, "bad") : "") + W.CoreHeat.page(heatState);
  }
  function drawGovernor() {
    if (!bridge()) return disconnected();
    if (!govState && !govStatePending) requestGovState();
    var s = govState;
    if (!s) return TW().empty(govStatePending ? "Reading governor" : "Governor unavailable", govStateError || "Core is checking active leases and resource budget.");
    var leases = Array.isArray(s.leases) ? s.leases : [];
    var running = leases.filter(function (l) { return l && l.state === "running"; }).length;
    var waiting = leases.filter(function (l) { return l && l.state !== "running"; }).length;
    var summary = running === 0 && waiting === 0 ? "No heavy job holds the phone." : running + " running" + (waiting ? ", " + waiting + " waiting or paused" : "");
    var h = box("Heavy work now", '<div class="u-note">' + esc(summary) + "</div>" + kv([["Memory for heavy work", s.ramBudgetMb != null ? (Number(s.ramBudgetMb) / 1024).toFixed(1) + " GB" : ""]]) + TW().acts('<button type="button" class="tw-b" data-gov-refresh="1">Refresh</button>'));
    if (!leases.length) h += '<div class="u-note">Models, builds, downloads, indexing, upkeep and voice stand here while they run or wait.</div>';
    leases.forEach(function (l) {
      var runs = l.state === "running", m = String(l.job || l.id || "job").match(/^(model|cores|compare):(\d+)$/);
      var plain = { caretaker: "Upkeep", "apk-update": "Downloading the apps" }[l.job];
      h += '<div class="u-lease ' + (runs ? "ok" : "wait") + '"><b>' + esc(m ? { model: "The model on ", cores: "Measuring the cores on ", compare: "Comparing the models on " }[m[1]] + m[2] : plain || l.job || l.id || "job") + "</b><i>" + esc(runs ? "runs" : l.state === "paused" ? "paused" : "waits") + "</i><span>" + esc([l.rank === "interactive" ? "you wait for it" : l.rank || "", l.needs || "", l.why || ""].filter(Boolean).join(" · ")) + "</span></div>";
    });
    h += details(s);
    return h;
  }
  function requestBoardState(force) {
    if (boardStatePending) return;
    boardStatePending = true;
    start("board.state", force ? { force: true } : {}, function (r) {
      boardStatePending = false;
      boardStateAt = Date.now();
      if (r && Array.isArray(r.facts)) { boardState = r; boardStateError = ""; }
      else { boardStateError = (r && r.why) || "Core did not return the Board"; }
      if (panel === "board") draw();
    });
  }
  function drawBoard() {
    if (!bridge()) return disconnected();
    if (!boardState && !boardStatePending) requestBoardState(false);
    var s = boardState, h = survivalBoxes();
    if (!s) return h + TW().empty(boardStatePending ? "Looking" : "The parts did not answer", boardStateError || "Core asks each of its parts for its state.");
    var facts = Array.isArray(s.facts) ? s.facts : [], isBad = function (f) { return f.state === "failed" || f.state === "degraded" || f.state === "stale"; };
    var bad = facts.filter(isBad), list = boardAll ? bad.concat(facts.filter(function (f) { return !isBad(f); })) : bad;
    h += box("The parts", '<div class="u-note">' + (facts.length ? facts.length + (facts.length === 1 ? " part" : " parts") + " asked" + (bad.length ? ", " + bad.length + " need attention." : ", all in order.") : "Nothing asked yet: tap Look again.") + "</div>"
      + TW().acts('<button type="button" class="tw-b pri" data-board-refresh="1">Look again</button>' + (facts.length > bad.length ? '<button type="button" class="tw-b" data-board-all="1">' + (boardAll ? "Only what needs attention" : "Show all " + facts.length) + "</button>" : "")));
    list.forEach(function (f) {
      h += '<div class="u-lease ' + (isBad(f) ? "bad" : "ok") + '"><b>' + esc(f.words || f.part || f.owner || "") + "</b><i>" + esc(isBad(f) ? (f.state === "stale" ? "not seen lately" : f.state === "failed" ? "failed" : "weak") : "in order") + "</i><span>" + esc([[f.owner, f.part].filter(Boolean).join(" · "), f.have ? "has " + f.have : "", f.want ? "should have " + f.want : ""].filter(Boolean).join(" · ")) + "</span></div>";
    });
    return h + details(s);
  }
  var boardAll = false;
  function drawHealth() {
    var s = currentHealthState();
    if (!s) return TW().empty(healthStatePending ? "Checking health" : "Health unavailable", healthStateError || "Core is collecting the health, database, and Termux search state.");
    var staged = pend.hasOwnProperty("health.mode");
    var h = W.CoreHealth.page(s, { mode: staged ? pend["health.mode"] : s.mode, staged: staged, startBtn: goBtn });
    if (note) h += TW().pre(note);
    return h;
  }
  /* what the Eye (care/eye) of each app wrote into the family's shared data */
  var eyeOpen = false;
  function eyeAll() {
    var d = W.MeridianData, out = [], apps = {}, o = {}; try { o = JSON.parse(d && d.list("eye") || "{}"); } catch (e) { o = {}; }
    Object.keys(o).forEach(function (a) { var r = null; try { r = JSON.parse(o[a]); } catch (e) { } if (!r) return; apps[a] = r; (r.list || []).forEach(function (x) { out.push(Object.assign({ app: a }, x)); }); });
    return { apps: apps, list: out.sort(function (a, b) { return b.at - a.at; }) };
  }
  function drawEye() {
    var e = eyeAll(), done = e.list.filter(function (x) { return x.how === "repaired"; }), left = e.list.filter(function (x) { return x.how !== "repaired"; }), l = eyeOpen ? left : done, names = Object.keys(e.apps);
    if (!names.length) return TW().empty("Nothing seen yet", "Each app looks at its own page when it has come to rest. Open one and use it for a moment.");
    var slow = names.reduce(function (m, a) { return Math.max(m, Number(e.apps[a].cost) || 0); }, 0);
    return box("The Eye", kv([["Apps that looked", names.map(name).join(", ")], ["Slowest look", slow + " ms"]])
      + TW().acts('<button type="button" class="tw-b' + (eyeOpen ? "" : " pri") + '" data-eye-open="0" aria-pressed="' + !eyeOpen + '">Repaired ' + done.length + '</button><button type="button" class="tw-b' + (eyeOpen ? " pri" : "") + '" data-eye-open="1" aria-pressed="' + eyeOpen + '">Still open ' + left.length + "</button>")
      + '<ul class="u-steps">' + l.slice(0, 12).map(function (x) {
        return '<li class="' + (x.how === "repaired" ? "ok" : "wait") + '"><b>' + esc(x.words || x.kind) + "</b><span>" + esc(name(x.app)) + "</span><i>" + esc(x.why + " Before: " + x.was + "." + (x.after ? " After: " + x.after + (/\.$/.test(x.after) ? "" : ".") : "")) + "</i></li>";
      }).join("") + "</ul>" + (l.length ? "" : '<div class="u-note">' + (eyeOpen ? "Nothing is open." : "Nothing had to be repaired.") + "</div>"));
  }
  function name(a) { return { core: "Core", chat: "Chat", gaming: "Gaming", parallel: "Parallel", nullcloud: "NullCloud" }[a] || a; }
  function drawApps() {
    if (!bridge()) return disconnected();
    return W.CoreApps.page(currentRosterState(), rosterStateError) + (W.CoreGoogle ? W.CoreGoogle.page(W.CoreGoogle.kept(call("google.state", {}) || {}, call)) : "");
  }
  /* the apps under the header, changed in place: they are looked at every ten seconds, and the page is not drawn again for them */
  function paintApps() {
    var el = W.document && W.document.getElementById ? W.document.getElementById("core-apps") : null; if (!el) return;
    var h = W.CoreApps.rail(rosterState); if (el.__was !== h) { el.__was = h; el.innerHTML = h; }
  }
  /* Package IDs are the single source for the Setup drawer grouping; unknown packages stay visible in Other. */
  var PKG_DRAWERS = [
    { title: "Model engine", ids: ["llama-cpp"] },
    { title: "Languages", ids: ["python", "nodejs", "npm"] },
    { title: "Build tools", ids: ["clang", "make", "cmake", "ninja", "binutils"] },
    { title: "Graphics: Vulkan", ids: ["vulkan-headers", "vulkan-loader-android", "shaderc"] },
    { title: "Graphics: OpenCL", ids: ["opencl-headers", "ocl-icd", "clinfo"] },
    { title: "Files and network", ids: ["curl", "git", "unzip", "rsync", "libpopt", "openssl", "openssl-tool"] },
    { title: "System", ids: ["util-linux"] },
    { title: "Termux add-ons", ids: ["termux-api", "termux:api"] }
  ];
  var PKG_DRAWER_BY_ID = {};
  PKG_DRAWERS.forEach(function (drawer) { drawer.ids.forEach(function (id) { PKG_DRAWER_BY_ID[id] = drawer.title; }); });
  var setupDrawerOpen = {};
  function kindOf(id) {
    id = id || "";
    /* termux:api is the Termux package, installed by setup, not the Termux app */
    if (id === "termux:api") return "pkg";
    if (id.indexOf("termux") === 0) return "termux";
    if (id.indexOf("pkg:") === 0) return "pkg";
    if (id.indexOf("model:") === 0) return "model";
    if (id.indexOf("bin:") === 0) return "bin";
    if (id.indexOf("search:") === 0) return "search";
    return "other";
  }
  /* Core's one-tap Termux (update/setup TermuxInstall): each of its steps goes onto the work-steps sheet; when Termux is
     ready, Core's setup goes on by itself */
  var tx = { run: null, ids: [], ended: {}, busy: false, offerOpen: false, remove: [] };
  /* what the owner can do about Android's installer (TermuxInstall.state): open its waiting screen again, and remove a
     Termux add-on from another source that made Android refuse */
  function txActs() {
    var h = "";
    if (tx.busy && tx.offerOpen) h += '<button type="button" class="tw-b pri" data-termux-reopen="1">Open Android\u2019s installer</button>';
    (tx.remove || []).forEach(function (x) { h += '<button type="button" class="tw-b" data-termux-remove="' + esc(x.pkg) + '">Remove ' + esc(x.name || x.pkg) + "</button>"; });
    return h ? TW().acts(h) : "";
  }
  function termuxInstall() {
    var r = call("termux.install", {});
    if (!r || !r.ok) { note = (r && r.why) || "Core did not answer."; draw(); return; }
    if (r.note) { note = r.note; draw(); return; }
    var S = W.MeridianSteps;
    tx = { run: S ? S.begin("Setup", "Set up Termux") : null, ids: [], ended: {}, busy: true, offerOpen: false, remove: [] };
    note = "Setting up Termux\u2026"; draw();
    (function look() {
      var s = call("termux.install.state", {}) || {}, steps = s.steps || [];
      steps.forEach(function (st, i) {
        if (!tx.run) return;
        if (tx.ids[i] == null) tx.ids[i] = tx.run.step("core", st.title, st.words);
        if (st.state === "running") tx.run.progress(tx.ids[i], st.words);
        if (st.state !== "running" && !tx.ended[i]) { tx.run.done(tx.ids[i], st.state === "done", st.words); tx.ended[i] = 1; }
      });
      if (steps.length) note = steps[steps.length - 1].title + ": " + steps[steps.length - 1].words;
      tx.offerOpen = !!s.offerOpen; tx.remove = s.remove || [];
      if (s.running) { draw(); W.setTimeout(look, 1000); return; }
      tx.busy = false;
      var ok = s.result === "ready", why = String(s.result || "").replace(/^(failed|other-source): /, "");
      if (tx.run) tx.run.end(ok, ok ? "Termux is ready" : why);
      note = ok ? "Termux is ready. Core's setup goes on: the Termux permission, its helper and the packages." : why || "Termux was not set up.";
      if (ok) watchSetup();
      draw();
    })();
  }
  function gateRow(g) {
    var ctl = "";
    if (g.link) ctl += '<a class="tw-b" href="' + esc(g.link) + '">' + esc(g.linkName || "Open") + "</a>";
    if (g.link2) ctl += '<a class="tw-b" href="' + esc(g.link2) + '">' + esc(g.link2Name || "Open") + "</a>";
    if (g.id === "permission") ctl += '<button type="button" class="tw-b pri" data-permit="1">Allow</button>';
    if (g.id === "external") ctl += '<button type="button" class="tw-b pri" data-termux-link="1">Connect Termux</button>';
    var one = g.id === "termux" || g.id === "termuxapi";
    if (one) ctl = '<button type="button" class="tw-b pri" data-termux-install="1">' + (tx.busy ? "Setting up\u2026" : "Set up Termux") + "</button>" + ctl;
    if (g.copy) ctl += '<button type="button" class="tw-b" data-copy="' + esc(g.copy) + '">Copy</button>';
    var h = TW().title("Termux") + TW().row(g.title || "Termux", g.words || "", ctl) + (one ? txActs() : "");
    if (one) h += '<div class="u-note">Core downloads Termux and Termux:API from their GitHub releases and checks each file. Android asks you to confirm each install, and the first time to allow Core to install apps.</div>';
    if (g.copy && g.id !== "external") h += TW().pre(g.copy);
    return h;
  }
  var jobBusy = "", setupStarting = false;
  function goBtn(method, label, pri) {
    return '<button type="button" class="tw-b' + (pri ? " pri" : "") + '" data-start="' + esc(method) + '"' + (jobBusy ? " disabled" : "") + ">" + esc(label) + "</button>";
  }
  function setupJob(s) {
    var steps = (s && s.steps) || [], fallback = null;
    for (var i = 0; i < steps.length; i++) {
      if (!steps[i] || steps[i].state !== "running") continue;
      if (steps[i].id === "termuxsetup") return steps[i];
      if (!fallback) fallback = steps[i];
    }
    return fallback;
  }
  function setupStepsByState(s, wanted) {
    var steps = (s && s.steps) || [], out = [];
    for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].state === wanted) out.push(steps[i]);
    return out;
  }
  function pkgMark(st, job) { return st === "ok" ? "installed" : st === "bad" ? "failed" : job ? "installing" : st === "old" ? "to update" : st === "optional" ? "optional" : "to install"; }
  /* the owner's lasting yes to large downloads on mobile data (core/settings Switches mobile-data); null: Core did not say */
  function mobileAlways() {
    try { var r = JSON.parse(W.MeridianData.auralis("switches", "{}")), x = (r.list || []).filter(function (k) { return k.id === "mobile-data"; })[0]; return x ? !!x.on : null; } catch (e) { return null; }
  }
  function setMobileAlways(on) {
    var r; try { r = JSON.parse(W.MeridianData.auralis("switch", JSON.stringify({ what: "mobile-data", on: on }))); } catch (e) { r = null; }
    note = r && r.ok ? r.words : "Not changed: " + (r && (r.why || r.error) || "Core did not answer.");
    if (r && r.ok && on) start("setup.mobile", {}, function () { if (panel === "setup") draw(); });
    draw();
  }
  function drawSetup() {
    var s = call("setup.state", {});
    if (!s || (!s.lines && !s.gate)) {
      if (setupCheckResult) s = setupCheckResult;
      else {
        if (!setupCheckBusy && !setupCheckAttempted) {
          setupCheckAttempted = true;
          setupCheckBusy = true;
          start("setup.check", {}, function (r) {
            setupCheckBusy = false;
            setupCheckResult = r && (r.lines || r.gate) ? r : null;
            setupCheckError = setupCheckResult ? "" : ((r && r.why) || "Termux did not return setup inventory");
            if (panel === "setup") draw();
          });
        }
        return TW().empty(setupCheckBusy ? "Checking setup" : "Setup inventory unavailable", setupCheckError || "Core is checking the Termux inventory.");
      }
    }
    if (!s) return disconnected();
    if (s.gate && s.gate.id) return gateRow(s.gate) + (s.why ? TW().stat(s.why, "bad") : "") + (s.error ? TW().stat(s.error, "bad") : "") + (note ? TW().pre(note) : "");
    var groups = { termux: [], pkg: [], model: [], bin: [], search: [], other: [] };
    (s.lines || []).forEach(function (it) { (groups[kindOf(it.id)] || groups.other).push(it); });
    var titles = [
      ["termux", "1. Termux", "Required"],
      ["pkg", "2. Packages", "Required"],
      ["model", "3. Models", "Required"],
      ["bin", "4. Ports", "Required"],
      ["search", "5. Search", "Required"]
    ];
    var h = "";
    if (s.why) h += TW().stat(s.why, "bad");
    if (s.error) h += TW().stat(s.error, "bad");
    var job = setupJob(s), failedSteps = setupStepsByState(s, "failed"), needsSteps = setupStepsByState(s, "needs");
    var setupRunning = stepRunning(s);
    if (setupStarting && (setupRunning || s.error || s.ready || failedSteps.length || needsSteps.length)) setupStarting = false;
    var activeRunning = setupRunning || setupStarting || jobBusy === "setup.run" || jobBusy === "setup.mobile" || jobBusy === "setup.all";
    if (activeRunning) {
      var liveLine = job ? (job.detail || ((job.title || job.id) + " is running...")) : "Starting setup...";
      h += TW().stat(liveLine, "busy");
      h += (job && typeof job.progress === "number" && isFinite(job.progress)) ? bar(job.progress * 100) : indetBar("Setup in progress");
    }
    failedSteps.forEach(function (st) {
      h += TW().stat((st.title || st.id) + ": " + (st.detail || "Setup failed."), "bad");
    });
    var mobileWait = needsSteps.some(function (st) { return st.detail === "mobile"; });
    if (mobileWait) {
      h += TW().stat("Setup is waiting for Wi-Fi and goes on by itself there. Tap below to download on mobile data now.", "warn");
      h += TW().acts(goBtn("setup.mobile", "Download on mobile data", true) + '<button type="button" class="tw-b" data-mobile-always="1">Always, from now on</button>');
    } else if (mobileAlways() === true) h += TW().row("Large downloads", "start on mobile data too", '<button type="button" class="tw-b" data-mobile-always="0">Ask me again</button>');
    needsSteps.forEach(function (st) {
      if (st.detail === "mobile") return;
      h += TW().stat((st.title || st.id) + ": " + (st.detail || "Waiting to continue."), "warn");
    });
    var lacks = (s.lines || []).filter(function (it) { return it.state !== "ok" && it.state !== "optional"; }).length;
    var allRest = !s.tools || s.tools.some(function (it) { return it.state !== "ok" && it.id !== "tool:jadx"; });
    if (!activeRunning) h += TW().stat(lacks ? lacks + (lacks === 1 ? " part is" : " parts are") + " missing or old. Run setup puts everything in place, in order." : "Everything Meridian needs is in place.", lacks ? "warn" : "ok");
    h += TW().acts(goBtn("setup.run", "Run setup", !!lacks) + (allRest && !s.toolsRun ? goBtn("setup.all", "Install everything") : "") + '<button type="button" class="tw-b" data-check="1">Look again</button>');
    var whole = titles.filter(function (pair) { return !groups[pair[0]].some(function (it) { return it.state !== "ok"; }); });
    if (whole.length) h += TW().row("In place", whole.map(function (pair) { return pair[1] + (groups[pair[0]].length > 1 ? " " + groups[pair[0]].length : ""); }).join(" \u00b7 "), "");
    titles.forEach(function (pair) {
      var list = groups[pair[0]];
      if (whole.indexOf(pair) >= 0) return;
      h += TW().title(pair[1], pair[2]);
      if (pair[0] === "pkg" && list.length) {
        var dl = s.download, pkgGroups = {}, otherPackages = [];
        PKG_DRAWERS.forEach(function (drawer) { pkgGroups[drawer.title] = []; });
        list.forEach(function (it) {
          var id = String(it.id || "").replace(/^pkg:/, ""), title = PKG_DRAWER_BY_ID[id];
          if (title) pkgGroups[title].push(it); else otherPackages.push(it);
        });
        h += '<div class="u-note">From Termux\u2019s own packages, all in one job.' + (dl > 0 ? " To download: " + sizeOf(dl) + "." : "") + "</div>";
        function packageDrawer(title, rows) {
          if (!rows.length) return;
          var installed = rows.filter(function (it) { return it.state === "ok"; }).length;
          var failed = rows.some(function (it) { return it.state === "bad"; });
          var complete = installed === rows.length && !failed;
          var stateClass = failed ? "bad" : complete ? "ok" : "warn";
          if (!Object.prototype.hasOwnProperty.call(setupDrawerOpen, title)) setupDrawerOpen[title] = !complete;
          var open = setupDrawerOpen[title], key = "setup-drawer-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          var rowsHtml = rows.map(function (it) {
            return TW().row(it.words || it.id, pkgMark(it.state, job), "");
          }).join("");
          h += '<section class="u-setup-drawer' + (open ? ' is-open' : '') + '"><button type="button" class="u-setup-drawer-head" data-setup-drawer="' + esc(title) + '" aria-expanded="' + (open ? "true" : "false") + '" aria-controls="' + key + '"><span class="u-setup-drawer-name">' + esc(title) + '</span><span class="u-dot ' + stateClass + '"></span><span class="u-setup-drawer-count">' + installed + ' of ' + rows.length + ' installed</span><span class="u-setup-drawer-arrow" aria-hidden="true">›</span></button><div class="u-setup-drawer-body" id="' + key + '" aria-hidden="' + (open ? "false" : "true") + '">' + rowsHtml + '</div></section>';
        }
        PKG_DRAWERS.forEach(function (drawer) { packageDrawer(drawer.title, pkgGroups[drawer.title]); });
        packageDrawer("Other", otherPackages);
        return;
      }
      var fine = list.filter(function (it) { return it.state === "ok"; });
      if (fine.length) h += TW().row(fine.length === 1 ? fine[0].words || fine[0].id : fine.length + " in place", fine.length === 1 ? "in place" : fine.map(function (it) { return String(it.id || "").replace(/^[a-z]+:/, ""); }).join(" · "), "");
      list.forEach(function (it) {
        if (it.state === "ok") return;
        h += TW().row(it.words || it.id, { missing: "Run setup downloads it", old: "Run setup brings the new one", down: "Run setup starts it", partial: "Run setup goes on with it" }[it.state] || it.state || "", "");
      });
    });
    if (groups.other.length) {
      h += TW().title("Also");
      groups.other.forEach(function (it) {
        h += TW().row(it.words || it.id, it.state === "ok" ? "in place" : it.state || "", "");
      });
    }
    /* the Coder's own tools: optional, never needed for "set up"; one tap installs them in Termux (MeridianSetup.installTools) */
    var tools = s.tools;
    if (tools == null) {
      h += TW().title("6. The Coder's tools (optional)", "Optional · not checked yet");
      h += '<div class="u-note">This inventory is from before the tools list existed. Run setup once (or tap below) to check which of the Coder\'s tools are installed. They are optional and never required for setup.</div>';
      if (!s.toolsRun) h += goBtn("setup.tools", "Check / Install the Coder's tools");
    } else if (tools.length) {
      var absent = tools.filter(function (it) { return it.state !== "ok" && it.id !== "tool:jadx"; }).length;
      h += TW().title("6. The Coder's tools (optional)", absent ? "Optional" : "Optional · all here");
      h += '<div class="u-note">They take apps apart and add languages; the Coder asks before it uses one. jadx is fetched by the Coder itself the first time.</div>';
      if (s.toolsRun) h += '<div class="u-note">' + esc(s.toolsRun.detail || "Installing in Termux…") + (s.toolsRun.since ? " \u00b7 " + Math.max(1, Math.round((Date.now() - s.toolsRun.since) / 60000)) + " min so far" : "") + "</div>";
      if (s.toolsError) h += TW().stat("Not all were installed: " + s.toolsError, "bad");
      var names = function (ok) { return tools.filter(function (it) { return (it.state === "ok") === ok; }).map(function (it) { return it.words || it.id; }).join(" \u00b7 "); };
      if (names(true)) h += TW().row("Here", names(true), "");
      if (names(false)) h += TW().row("Not here", names(false), "");
      if (absent && !s.toolsRun) h += goBtn("setup.tools", "Install the Coder's tools");
    } else {
      h += TW().title("6. The Coder's tools (optional)", "Optional · none found");
      h += '<div class="u-note">Checked: no Coder tools are installed. They are optional.</div>';
      if (!s.toolsRun) h += goBtn("setup.tools", "Install the Coder's tools");
    }
    /* Chat's own model (Qwen3.5-4B and the 14 adapters): asked once, Install or Not now; after that it stays here with
       its Download until it is on the phone (MeridianSetup.answer) */
    var presets = (s.presets || []).filter(function (p) { return p && p.available; });
    if (presets.length) {
      h += TW().title("7. Chat's own model", presets.some(function (p) { return !p.installed && !p.asked; }) ? "Optional · asked once" : "Optional");
      presets.forEach(function (p) {
        var gb = typeof p.gb === "number" ? (p.gb + " GB") : "", id = esc(p.id), acts;
        if (p.installed) acts = "";
        else if (p.busy) acts = '<button type="button" class="tw-b" disabled>Downloading…</button>';
        else if (!p.asked) acts = '<button type="button" class="tw-b pri" data-offer="' + id + '">Install</button><button type="button" class="tw-b" data-offer-no="' + id + '">Not now</button>';
        else acts = '<button type="button" class="tw-b pri" data-offer="' + id + '">Download</button>';
        h += TW().row(p.title || p.id, p.installed ? "on the phone" : gb, acts);
      });
    }
    var old = s.old || [];
    if (old.length) h += TW().title("Files from older Meridian versions") + '<div class="u-note">Folders and scripts that older versions of Meridian left in Termux. Remove frees the space; nothing here is used any more.</div>';
    old.forEach(function (o) {
      h += TW().row(o.path, sizeOf(o.bytes) + (o.what ? " · " + o.what : ""), '<button type="button" class="tw-b" data-remove="' + esc(o.path) + '">Remove</button>');
    });
    if (note) h += TW().pre(note);
    if (activeRunning && !watch) watchSetup();
    return h;
  }
  /* Termux command access is verified through the existing RUN_COMMAND job probe.
     This is a request/handshake channel, not a persistent socket; ADB remains separate. */
  var termuxConnectBusy = false, termuxConnected = null, termuxCheckedAt = 0, termuxConnectWhy = "", termuxConnectCopy = "", termuxNeedsLink = false;
  /* Core's answer to a connection check (MeridianSetup.connectionCheck): connected or why not, and the line to paste in
     Termux when it refuses commands from apps (care/health SelfCheck.TERMUX_LINE) */
  function termuxConnectAnswer(r) {
    termuxConnectBusy = false; termuxCheckedAt = Date.now();
    termuxConnected = !!(r && r.ok && r.connected);
    termuxConnectWhy = termuxConnected ? "" : ((r && r.why) || "Termux did not confirm the connection.");
    termuxConnectCopy = !termuxConnected && r && r.copy ? String(r.copy) : "";
    termuxNeedsLink = !termuxConnected && !!(r && r.external);
  }
  /* Connect Termux, one tap (CoreActivity.linkTermux): Core copies the family's one line and opens Termux; the line brings
     the owner back here (coreTermuxLinked), and Core checks the link again and goes on with Setup by itself */
  function termuxLink() {
    var r = call("termux.link", {});
    if (!r || !r.ok) { note = (r && r.why) || "Core did not answer."; draw(); return; }
    note = "In Termux: tap the screen, Paste, Enter. Termux brings you back here.";
    draw();
  }
  W.coreTermuxLinked = function () {
    termuxConnected = null; termuxConnectWhy = ""; termuxConnectCopy = ""; termuxNeedsLink = false;
    note = "Back from Termux: checking the link\u2026";
    watchSetup(); draw();
  };
  function drawTermux() {
    if (!bridge()) return disconnected();
    var s = call("setup.state", {});
    if (!s || (!s.lines && !s.gate)) s = call("setup.state", {});
    if (!s) return TW().empty("No answer", "Core did not return Termux setup state.");
    var lines = (s.lines || []).filter(function (it) {
      return kindOf(it.id) === "termux" || it.id === "termux:api";
    });
    var status = termuxConnectBusy ? "CONNECTING" : termuxConnected === true ? "CONNECTED" : termuxConnected === false ? "DISCONNECTED" : "NOT CHECKED";
    var tone = termuxConnectBusy ? "busy" : termuxConnected === true ? "ok" : termuxConnected === false ? "bad" : "";
    var h = box("Termux connection",
      TW().stat(status + (termuxCheckedAt ? " · checked " + new Date(termuxCheckedAt).toLocaleTimeString() : ""), tone)
      + (termuxConnectWhy ? TW().stat(termuxConnectWhy, "bad") : "")
      + (termuxNeedsLink ? TW().acts('<button type="button" class="tw-b pri" data-termux-link="1">Connect Termux</button>' + (termuxConnectCopy ? '<button type="button" class="tw-b" data-copy="' + esc(termuxConnectCopy) + '">Copy the line</button>' : "")) : "")
      + TW().acts('<button type="button" class="tw-b pri" data-termux-connect="1"' + (termuxConnectBusy ? " disabled" : "") + '>' + (termuxConnectBusy ? "Connecting…" : termuxConnected ? "Reconnect Termux" : "Connect Termux") + '</button><button type="button" class="tw-b" data-termux-install="1"' + (tx.busy ? " disabled" : "") + '>Set up / check Termux</button><button type="button" class="tw-b" data-go="setup">Open full Setup</button>')
      + txActs()
      + '<div class="u-note">Checked with a real command in Termux. While Core works with Termux it keeps one open line to it; Self-Test measures how fast it is.</div>');
    if (s.gate && s.gate.id && (s.gate.id.indexOf("termux") === 0 || s.gate.id === "permission")) {
      h += gateRow(s.gate);
      if (s.why) h += TW().stat(s.why, "bad");
      return h + (note ? TW().pre(note) : "");
    }
    if (!lines.length) {
      h += TW().empty("No Termux status rows", "Run setup to refresh the Termux inventory.");
    } else {
      var ask = lines.filter(function (it) { return it.state !== "ok"; });
      if (ask.length) h += box("Still needed", ask.map(function (it) {
        return TW().row(it.words || it.id, it.state || "unknown", it.id === "termuxperm" ? '<button type="button" class="tw-b pri" data-permit="1">Allow</button>' : "");
      }).join(""));
    }
    /* what is really there: Android's own answer (termux.install.state) and the connection check above, never Setup's
       inventory rows, which said "Not confirmed" next to CONNECTED (owner, 2026-12-21) */
    var inst = call("termux.install.state", {}) || {};
    h += box("What Core sees", kv([
      ["Termux app", termuxConnected === true ? "Connected" : inst.termux ? "Installed" : inst.ok ? "Not installed" : "Unknown"],
      ["Termux:API", inst.api ? "Installed" : inst.ok ? "Not installed" : "Unknown"],
      ["Core's work in Termux", termuxConnected === true ? "Goes" : "Waits for the connection"],
      ["Wireless debugging", "Has its own page: Security"]]));
    if ( (termuxConnected === null) && !termuxConnectBusy) {
      termuxConnectBusy = true;
      start("termux.connect", {}, function (r) {
        termuxConnectAnswer(r);
        draw();
      });
    }
    if (note) h += TW().pre(note);
    return h;
  }

  function requestNetProbe() {
    if (netProbePending) return;
    netProbePending = true; netProbeError = "";
    start("net.probe", {}, function (r) {
      netProbePending = false;
      if (r == null || (r && r.ok === false)) { netProbeState = null; netProbeError = (r && (r.why || r.err)) || "Core did not return network probe results"; }
      else { netProbeState = r; netProbeError = ""; }
      if (panel === "net") draw();
    });
  }
  function refreshHardVpn() {
    var r = call("net.hard.state", {});
    hardVpnState = r && r.ok ? r : null;
    return hardVpnState;
  }
  function watchHardVpn(expected) {
    hardVpnPolls = 0;
    function poll() {
      if (panel !== "net") return;
      if (hardVpnPolls++ >= 6) {
        if (!hardVpnState || hardVpnState.running !== expected || hardVpnState.stored !== expected) {
          hardVpnNote = expected ? "Android did not confirm the VPN tunnel. Hard offline remains off." : "Android has not yet confirmed that the VPN stopped.";
          draw();
        }
        return;
      }
      refreshHardVpn();
      draw();
      if (hardVpnState && hardVpnState.running === expected && hardVpnState.stored === expected) return;
      if (W.setTimeout) W.setTimeout(poll, 800);
    }
    if (W.setTimeout) W.setTimeout(poll, 500);
  }
  W.coreHardVpnChanged = function (requested, detail) {
    hardVpnNote = String(detail || "");
    hardVpnState = null;
    if (panel === "net") { refreshHardVpn(); draw(); watchHardVpn(requested === true); }
  };
  function drawNetwork() {
    if (!bridge()) return disconnected();
    /* Read the service each time the Network panel is drawn; a delayed service start or Android-side revoke must not leave stale UI. */
    refreshHardVpn();
    if (netProbeState == null && !netProbePending && !netProbeError) requestNetProbe();
    var vpn = hardVpnState || {};
    var active = vpn.running === true;
    var vpnBody = '<div class="u-note">Android itself keeps the five apps and Termux off the internet, by a VPN that leads nowhere. The models on the phone go on working. It takes the place of another VPN while it is on.' + (vpn.consentGranted ? "" : " Android asks you once.") + "</div>"
      + TW().acts(active
        ? '<button type="button" class="tw-b" data-hard-disable="1">Give the internet back</button>'
        : '<button type="button" class="tw-b pri" data-hard-enable="1">Cut the internet off</button>');
    if (hardVpnNote) vpnBody += TW().pre(hardVpnNote);
    if (!hardVpnState) vpnBody += TW().stat("Android did not say whether it is on.", "warn");
    var h = box("No internet at all", vpnBody, active ? "on" : "off");
    h += box("What the network looks like now", netProbePending ? '<div class="u-note">Checking network…</div>' : netProbeState ? valueRows(netProbeState) : TW().stat(netProbeError || "Not looked at yet.", netProbeError ? "warn" : ""));
    h += TW().acts('<button type="button" class="tw-b" data-net-refresh="1"' + (netProbePending ? " disabled" : "") + '>Look again</button>');
    return h;
  }

  /* the gate for an agent outside this phone (peer/online, Core's OnlineApi). The page asks for its state every two seconds while it is on screen */
  var trip = null, claudeAll = false, claudeOpen = "", onlineFor = "", tellDraft = "";   /* Core's Claude category (core-claude.js) draws from the same state */
  var online = null, onlineSeen = "", onlineNote = "", onlineBusy = false, onlineTimer = 0, onlineHours = 2;
  function onlineTook(r, say) {
    onlineBusy = false; if (!r || r.on === undefined) r = { ok: false, why: r && r.why || "Core did not answer.", on: false, net: true, canAsk: true };
    var seen = JSON.stringify(r); if (say) onlineNote = r.ok === false ? r.why : ""; online = r;
    if ((panel === "online" || panel === "claudelink") && (say || seen !== onlineSeen)) {
      var at = W.document && W.document.activeElement; if (!say && at && at.hasAttribute && at.hasAttribute("data-tell-text")) return;   /* he writes his answer: nothing is drawn under his finger */
      onlineSeen = seen; draw();
    }
  }
  function onlineSoon() { if (onlineTimer && onlineFor === panel) return; onlineFor = panel; W.setTimeout(onlineLook, 0); }   /* another page of these: its state is asked at once */
  function onlineLook() {
    if (onlineTimer) W.clearTimeout(onlineTimer); onlineTimer = 0;
    var did = panel === "claudedid"; if ((panel !== "online" && panel !== "claudelink" && !did) || mode !== "adv") return;
    onlineTimer = W.setTimeout(onlineLook, 2000);
    if (W.document && W.document.hidden) return;
    if (did) { start("online.trip", {}, function (r) { r = r || { ok: false, why: "no answer" }; var same = JSON.stringify(r) === JSON.stringify(trip); trip = r; if (!same && panel === "claudedid") draw(); }); return; }
    if (!onlineBusy) start("online.status", {}, function (r) { onlineTook(r, false); });
  }
  function onlineDo(method, args) { if (onlineBusy) return; onlineBusy = true; onlineNote = ""; start(method, args, function (r) { onlineTook(r, true); }); draw(); }
  function drawClaude() {
    if (!bridge()) return disconnected();
    if (panel === "claudefound") return W.CoreClaude.found(claudeOpen);
    onlineSoon();
    return panel === "claudedid" ? W.CoreClaude.did(trip, claudeAll) : W.CoreClaude.link(online, tellDraft) + (onlineNote ? TW().pre(onlineNote) : "");
  }
  function drawOnline() {
    if (!bridge()) return disconnected();
    onlineSoon();
    var s = online || {}, off = onlineBusy ? " disabled" : "", h = "";
    var state = !online ? "Asking Core…" : !s.on ? "Off: nobody can come in" : !s.address ? s.naming >= 0 ? "The tunnel stands, its name is on the way: " + (s.naming < 60 ? s.naming + " s" : Math.floor(s.naming / 60) + " min") : "Opening the tunnel in Termux…" : "On, for " + Math.floor((s.minutesLeft || 0) / 60) + " h " + Math.floor((s.minutesLeft || 0) % 60) + " min more";
    var top = kv([["Online access", state], ["Tools", !s.on ? "" : s.tools ? s.tools + " ready" : s.toolsWhy ? "not ready" : "being read from Parallel…"], ["Last time", !s.on && s.ended ? s.ended : ""]]);
    if (s.on && s.without) top += '<div class="u-note">The phone\'s own tools are ready. Parallel\'s are missing: ' + esc(s.without) + ".</div>";
    if (s.on && !s.tools && s.toolsWhy) top += '<div class="u-note">The tools could not be read: ' + esc(s.toolsWhy) + ". Open Parallel once, then switch this off and on.</div>";
    if (s.on && !s.address && s.naming >= 20) top += '<div class="u-note">Cloudflare makes the address known, since mid December late: minutes, at times over half an hour. Leave this on: switching it off begins the wait again. The address comes here when it works.</div>';
    if (online && !s.on) {
      if (s.net === false) top += '<div class="u-note">The internet is switched off for Meridian, so this cannot open.</div>';
      if (s.canAsk === false) top += '<div class="u-note">Allow notifications for Meridian Core first: it has to be able to ask you.</div>';
      top += TW().acts([1, 2, 8].map(function (n) { return '<button type="button" class="tw-b' + (n === onlineHours ? " pri" : "") + '" data-online-hours="' + n + '" aria-pressed="' + (n === onlineHours) + '">' + n + " h</button>"; }).join("")
        + '<button type="button" class="tw-b pri" data-online-on="1"' + (s.net === false || s.canAsk === false ? " disabled" : off) + ">Switch on</button>");
    } else if (s.on) top += TW().acts('<button type="button" class="tw-b" data-online-off="1">Switch off</button>');
    if (onlineNote) top += TW().pre(onlineNote);
    h += box("Online access", top);
    if (!s.on) {
      if (!online) return h;
      h += box("How it goes", ["Choose how long, then Switch on. Core opens a tunnel and shows an address.", "Copy the address and add it in Claude or another agent as a custom connector.", "The agent asks to come in. Allow it here when both screens show the same number.", "It works with your apps. What changes something is asked on this phone, and only you can answer."].map(function (t, i) { return TW().row((i + 1) + ". " + t, "", ""); }).join(""));
      h += box("What it can do then", kv([["Look and touch", "Meridian's own apps, after one Allow for an hour"], ["Ask every time", "installing, removing, links, commands"], ["Another app", "asked by its name"], ["Never", "banks, passwords, messages, Allow itself"]]));
      return h;
    }
    var ask = s.question;
    if (ask) h += box(ask.client + " wants: " + String(ask.tool).replace(/_/g, " "), TW().pre(ask.text) + onlineAnswer(ask.id, off), "waits for you");
    (s.waiting || []).forEach(function (w) {
      h += box(w.name + " wants to come in", kv([["Number", String(w.number)], ["Answers go to", w.host]]) + '<div class="u-note">Allow only when the sign-in page shows the same number.</div>' + onlineAnswer(w.id, off), "waits for you");
    });
    if (s.address) h += box("Address for the agent", TW().pre(s.address) + '<div class="u-note">Add it in the agent as a custom connector (MCP) and choose OAuth sign-in. It is new each time you switch on.</div>'
      + TW().acts('<button type="button" class="tw-b pri" data-online-copy="1">Copy address</button>'));
    var works = (s.now || [])[0];
    h += box("In Termux", '<div class="u-note">' + esc(works ? works.who + ": " + W.CoreClaude.word(works.tool).toLowerCase() + ", for " + Math.max(1, Math.round((Date.now() - works.at) / 1000)) + " s" : "Nothing runs for an agent now.") + "</div>"
      + TW().acts('<button type="button" class="tw-b" data-online-watch="1"' + off + ">Watch it live</button>"));
    if (s.shut) h += box("", '<div class="u-note">You refused several times, so nobody new may ask until you switch this off and on.</div>');
    h += box("Who is in", (s.agents || []).length ? s.agents.map(function (a) {
      return kv([["Agent", a.name], ["Answers go to", a.host], ["Calls", String(a.calls)], ["Meridian's apps", a.hands ? "may use them for " + a.hands + " min more" : "asks first"]]) + TW().acts('<button type="button" class="tw-b" data-online-revoke="' + esc(a.grant) + '"' + off + ">Send out</button>");
    }).join("") : TW().empty("Nobody", "No agent has come in yet."));
    return h;
  }
  function onlineAnswer(id, off) { return TW().acts('<button type="button" class="tw-b pri" data-online-allow="' + esc(id) + '"' + off + '>Allow</button><button type="button" class="tw-b" data-online-refuse="' + esc(id) + '"' + off + ">Don't allow</button>"); }

  /* upkeep, in words: what the Caretaker did last, what it left and why, and when it does it next (care/maintenance Caretaker) */
  var CARE = { rollup: "Folded old outcomes into what Core learned", optimize: "Tidied the knowledge index", merge: "Joined cards that say the same", retire: "Retired cards that kept failing", vacuum: "Gave back unused database space",
    immune: "Kept failing knowledge out of advice", deepcheck: "Checked the knowledge database and the ledger", episodes: "Retired old work without a result", purge: "Removed long retired records", cache: "Cleared Core's old temporary files",
    sessions: "Cleared old Console scripts in Termux", findtune: "Measured the knowledge search", learn: "Exported the verified work to the training data" };
  function drawCare() {
    if (!bridge()) return disconnected();
    var s = call("care.last", {}) || {}, last = s.last || {}, ran = last.ran || [], left = last.skipped || [], wait = s.pending || [], rest = s.rest || {}, w = function (t) { return CARE[t] || t; };
    var todo = function (t) { return w(t).replace(/^\w+/, function (v) { return { Folded: "Fold", Tidied: "Tidy", Joined: "Join", Retired: "Retire", Gave: "Give", Kept: "Keep", Checked: "Check", Removed: "Remove", Cleared: "Clear", Measured: "Measure", Exported: "Export" }[v] || v; }); };
    var take = function (ms) { ms = num(ms); return ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : Math.round(ms) + " ms"; };
    var h = box("Upkeep", (last.at ? kv([["Last run", when(last.at)], ["Began", last.manual ? "you pressed Run upkeep" : last.rest ? "at rest: charging and idle" : "the daily look"], ["Done", String(ran.length)], ["Left for later", left.length ? String(left.length) : ""],
        ["Next quiet time", rest.sure ? rest.day + " from " + rest.from + ", about " + num(rest.hours) + " h" : ""]]) : '<div class="u-note">It has not run yet. Core does it by itself once a day, and thoroughly when the phone charges and rests.</div>')
      + TW().acts(goBtn("care.run", "Run upkeep", true)));
    ran.forEach(function (t) { h += W.CoreFold.row({ id: "care:" + t.task, dot: t.ok === false ? "bad" : "ok", title: t.ok === false ? todo(t.task) : w(t.task), aside: take(t.ms), body: "<p>" + esc(t.ok === false ? "It did not work: " + (t.note || "no reason was given") : t.note || "done") + "</p>" }); });
    wait.forEach(function (t) { h += W.CoreFold.row({ id: "care:" + t.task, dot: "warn", title: todo(t.task), aside: "asks you", body: "<p>" + esc(t.what || "") + "</p><p>It touches files, so Core asks in a notification first.</p>" }); });
    left.forEach(function (t) { h += W.CoreFold.row({ id: "care:" + t.task, dot: "", title: todo(t.task), aside: "later", body: "<p>" + esc(t.why || "") + "</p>" }); });
    if (note) h += TW().pre(note);
    return h + details(s);
  }
  function trainBox() {
    var s = call("learn.state", {}) || {}, n = num(s.waiting);
    return box("Training data for your model", kv([["Waiting to be exported", n ? n + (n === 1 ? " piece of verified work" : " pieces of verified work") : "nothing new"], ["Last export", num(s.lastAt) ? when(s.lastAt) : "none yet"]])
      + '<div class="u-note">What the apps did and proved becomes training data for your own model: in Download/meridian-train, once a day by itself.</div>' + TW().acts(goBtn("learn.run", "Export now", n > 0)));
  }
  function survivalBoxes() {
    var s = call("survival", {}); if (!s || s.state == null) return "";
    var good = /^(ok|normal|full)$/i.test(String(s.state)), why = s.reasons || [], con = s.constitution || {}, t = s.tasks;
    var h = box("Survival", '<p><i class="u-dot ' + (good ? "ok" : "warn") + '"></i> <b>' + (good ? "Everything Core checks is sound" : "Core holds back: " + String(s.state).toLowerCase().replace(/_/g, " ")) + "</b></p>"
      + why.map(function (x) { return '<div class="u-note">' + esc(typeof x === "object" ? plainWords(x) : x) + "</div>"; }).join("")
      + kv([["Checked thoroughly", num(s.checked) ? when(s.checked) : "not yet"], ["Free storage", num(s.total) ? sizeOf(num(s.free)) + " of " + sizeOf(num(s.total)) : ""], ["Constitution", con.version ? "version " + con.version + (con.suspended ? ", suspended" : "") : ""]]));
    if (s.databases || s.knowledgeWaits) h += box("The knowledge store", (s.databases ? '<div class="u-note">' + esc(String(s.databases).charAt(0).toUpperCase() + String(s.databases).slice(1)) + ".</div>" : "") + (s.knowledgeWaits ? '<div class="u-note">Waits: ' + esc(s.knowledgeWaits) + "</div>" : ""));
    return h;
  }

  function said(r, method, alreadyRunning) {
    if (r == null) return "no answer";
    if (typeof r === "string") {
      var text = r.trim();
      if (text.charAt(0) === "{" || text.charAt(0) === "[") {
        try { r = JSON.parse(text); } catch (e) { return r; }
      } else return r;
    }
    if (r.why) return String(r.why);
    if (method === "health.repair" && r.outcome) return String(r.outcome) + (r.note ? ": " + String(r.note) : "");
    if (method === "setup.run" || method === "setup.mobile" || method === "setup.all") {
      if (alreadyRunning || r.running) return "Setup is already running.";
      if (r.ready) {
        var lines = Array.isArray(r.lines) ? r.lines : [];
        var installed = lines.filter(function (it) { return it && it.state === "ok"; }).length;
        var failed = lines.filter(function (it) { return it && it.state === "bad"; }).length;
        return "Setup finished: " + installed + " installed, " + failed + " failed.";
      }
      if (setupStepsByState(r, "needs").some(function (st) { return st.detail === "mobile"; })) return "Waiting for Wi-Fi.";
      return "Setup started.";
    }
    if (r.note) return String(r.note);
    if (r.outcome) return String(r.outcome);
    return "Done.";
  }
  function followSecurity() {
    [4000, 12000, 30000, 50000].forEach(function (ms) {
      if (typeof W.setTimeout !== "function") return;
      W.setTimeout(function () {
        if (panel !== "security") return;
        if (pairNote === "reconnecting…") pairNote = "";
        draw();
      }, ms);
    });
  }
  /* reading the mode's state is not an action: a tap on Turn on / Turn off is never swallowed by a refresh (its own flag) */
  var meridianModeChecking = false, meridianModeAuto = false, meridianModeLast = "", meridianModeAsk = 0;
  /* by itself or not: read ({}), or set; an answer to an older question never undoes a newer choice */
  function modeAuto(q) {
    var n = ++meridianModeAsk;
    start("mode.auto", q, function (r) {
      if (n !== meridianModeAsk) return;
      if (r && r.ok) { meridianModeAuto = !!r.on; meridianModeLast = String(r.last || ""); } else if ("on" in q) { meridianModeAuto = !q.on; meridianModeNote = (r && r.why) || "That was not saved."; }
      if (panel === "security") draw();
    });
  }
  function requestMeridianMode() {
    if (meridianModeChecking || meridianModeChecked) return;
    meridianModeChecking = true;
    start("mode.state", {}, function (r) {
      meridianModeState = r && r.ok ? String(r.out || "").trim() : "unavailable";
      if (r && r.why) meridianModeNote = r.why;
      modeAuto({});
      start("mode.list", {}, function (apps) {
        meridianModeChecking = false;
        meridianModeChecked = true;
        meridianModeApps = apps && apps.ok && Array.isArray(apps.apps) ? apps.apps : [];
        if (panel === "security") draw();
      });
    });
  }
  function makerHelp() {
    var all = window.CORE_MAKERS, p = caps(), c = p ? p.caps : {}; if (!all) return null;
    return all.of[String(c.brand || "").toLowerCase()] || all.of[String(c.maker || "").toLowerCase()] || ["On every phone", all.every];
  }
  function drawSecurity() {
    if (!bridge()) return disconnected();
    var e = currentElevationState() || {};
    if (!meridianModeChecked && !meridianModeChecking) requestMeridianMode();
    var h = box("Wireless debugging", kv([["State", e.words || (elevationStatePending ? "checking…" : elevationStateError || "unknown")], ["Helper", e.mode === "root" ? "root (uid 0, started through su)" : e.mode === "shell" ? "shell user (uid 2000, started over ADB)" : "checking for root…"], ["ADB link", e.link === true ? "open: Android lists Core as connected" : e.state === 2 ? "closed: not needed, the helper runs without it" : "closed"], ["Paired", e.paired ? "yes" : "no"], ["USB debugging (port 5555)", e.usb ? "adb answers on port 5555" : "no answer"], ["Last address", e.endpoint || ""]])
      + (e.state === 2 && e.link !== true ? '<div class="u-note">Android\'s Wireless debugging page shows Core as connected only while the ADB link is open. Core needs that link once, to start its helper; after that the helper works on its own, also with Wi-Fi off.</div>' : "")
      + '<div class="u-note">Pair opens Wireless debugging. Tap Pair device with pairing code there, then pull the notification shade down and type the six digits into Meridian Core\'s notification: Settings stays open.</div>'
      + '<div class="u-note">No Wi-Fi, or no pairing code: turn on USB debugging in Developer options, connect the phone to a computer once and run <b>adb tcpip 5555</b> (it lasts until the phone restarts), unplug, then tap Connect over USB. The first time Android asks "Allow USB debugging?": tick Always allow.</div>'
      + TW().acts('<button type="button" class="tw-b pri" data-pair="1">Pair</button><button type="button" class="tw-b" data-usb="1">Connect over USB</button><button type="button" class="tw-b" data-reconnect="1">Reconnect</button><button type="button" class="tw-b" data-elev-refresh="1">Refresh state</button>')
      + (pairNote ? '<div class="u-note">' + esc(pairNote) + "</div>" : ""), e.state === 2 ? "running" : "");
    var mm = '<div class="u-note">While Meridian is used, only Meridian and the basics run: keyboard, phone, alarms, home screen, a VPN. Workstation mode stops the other apps, Android keeps them asleep, and what is opened and left again is stopped about once a minute; never the app in front or one that plays sound. Google Play services stay on. Core saves the previous AppOps and standby-bucket settings so Turn off can restore them, including after a reboot.</div>';
    if (e.state !== 2) {
      mm += '<div class="u-note">Pair Core with Wireless debugging first. Workstation mode is unavailable until the shell helper is connected.</div>'
        + TW().acts('<button type="button" class="tw-b" data-pair="1">Pair Core</button>');
    } else {
      mm += '<div class="u-note">Messaging apps are left alone unless you select them. Selecting one can delay or stop its notifications while Workstation mode is on.</div>';
      if (meridianModeApps.length) {
        meridianModeApps.forEach(function (app) {
          mm += '<label class="u-mode-app"><input type="checkbox" data-mode-msg="' + esc(app.pkg) + '"> ' + esc(app.label || app.pkg) + '</label>';
        });
      } else if (meridianModeChecking) mm += '<div class="u-note">Checking installed messaging apps…</div>';
      else mm += '<div class="u-note">No supported messaging apps were found, or Core could not read the list.</div>';
      if (meridianModeState === "ACTIVE") {
        mm += '<div class="u-note">Workstation mode is on. The original restrictions are saved on the phone.</div>'
          + TW().acts('<button type="button" class="tw-b" data-mode-off="1"' + (meridianModeBusy ? " disabled" : "") + '>Turn off and restore</button>');
      } else {
        mm += '<div class="u-note">Apps that are never touched: phone and dialer, default SMS, alarms and clocks, active VPN, keyboard, launcher, accessibility services, Termux and all Meridian apps.</div>'
          + TW().acts('<button type="button" class="tw-b pri" data-mode-on="1"' + (meridianModeBusy ? " disabled" : "") + '>Turn on Workstation mode</button>');
      }
      mm += TW().row("By itself", "On whenever Meridian is used; a quarter of an hour later everything is put back.", '<button type="button" class="tw-b' + (meridianModeAuto ? " pri" : "") + '" data-mode-auto="1" aria-pressed="' + meridianModeAuto + '">' + (meridianModeAuto ? "On" : "Off") + "</button>");
      if (meridianModeLast) mm += '<div class="u-note">' + esc(meridianModeLast) + "</div>";
      if (meridianModeNote) mm += TW().pre(meridianModeNote);
    }
    /* until the helper runs: what this maker's phones ask for that others do not (docs/manual/phones.md) */
    var mk = e.state === 2 ? null : makerHelp();
    if (mk) h += box(mk[0], '<div class="u-note">' + esc(mk[1]) + "</div>");
    h += box("Workstation mode", mm, meridianModeState === "ACTIVE" ? "running" : "");
    h += box("What it gives Core", '<div class="u-note">Shell rights without root: the full Platform profile (drivers, Vulkan, NPU, storage), the live readings (temperatures, clocks) and app control for Gaming. Every command goes through Core\'s guard and its log.</div>');
    return h;
  }
  var NAMES = { "look.style": "Style", "look.scale": "Scale", "look.lights": "Moving lights", "look.motion": "When they move", "health.mode": "Health mode", theme: "Suite theme" };
  function drawExit() {
    var keys = Object.keys(pend);
    var h = box("Changes waiting", keys.length ? keys.map(function (k) {
      var was = k.indexOf("look.") === 0 ? look[k.slice(5)] : "now", to = k === "theme" ? pend[k].name : pend[k];
      return '<div class="u-chg"><b>' + esc(NAMES[k] || k) + "</b><span>" + esc(String(was)) + " → " + esc(String(to)) + "</span></div>";
    }).join("") : '<div class="u-note">Nothing changed.</div>', keys.length + " change" + (keys.length === 1 ? "" : "s"));
    h += TW().acts('<button type="button" class="tw-b pri" data-save="1"' + (keys.length ? "" : " disabled") + '>Save changes</button><button type="button" class="tw-b" data-discard="1"' + (keys.length ? "" : " disabled") + '>Discard</button><button type="button" class="tw-b" data-defaults="1">Look defaults</button>');
    if (note) h += TW().pre(note);
    return h;
  }

  /* ---------------------------------------------------------------- the frame */
  function body() {
    if (mode === "ez") return drawEz();
    if (panel === "main") return drawMain();
    if (panel === "look") return drawLook();
    if (panel === "platform") return drawPlatform();
    if (panel === "monitor") return drawMonitor();
    if (panel === "heat") return drawHeat();
    if (panel === "governor") return drawGovernor();
    if (panel === "boot") return drawBoot();
    if (panel === "health") return drawHealth();
    if (panel === "board") return drawBoard();
    if (panel === "eye") return drawEye();
    if (panel === "apps") return drawApps();
    if (panel === "knowledge") return drawKnowledge();
    if (panel === "theme") return drawTheme();
    if (panel === "aurora") return drawAurora();
    if (panel === "termux") return drawTermux();
    if (panel === "setup") return drawSetup();
    if (panel === "selftest") return drawSelfTest();
    if (panel === "care") return drawCare();
    if (panel === "net") return drawNetwork();
    if (panel === "online") return drawOnline();
    if (panel.indexOf("claude") === 0) return drawClaude();
    if (panel === "security") return drawSecurity();
    if (panel === "exit") return drawExit();
    return drawMain();   /* a page that is no more (Everything, About): Main has what stood there */
  }
  function clockHtml() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return "<b>" + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()) + "</b>" + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  /* a button that is held says in the help line what it does (core-what.js), for a quarter of a minute */
  var heldWhat = null;
  function sayWhat(name, says, off) {
    heldWhat = { name: name.replace(/^[●\s]+|[.›\s]+$/g, "") || "This", says: says + (off ? " Not possible just now." : ""), until: Date.now() + 15000 };
    var e = W.document.querySelector(".u-help"); if (e) { e.className = "u-help u-said"; e.innerHTML = "<b>" + esc(heldWhat.name) + ".</b> " + esc(heldWhat.says); }
  }
  function frame(inner) {
    var info = call("core.info", {}) || {};
    var n = Object.keys(pend).length;
    var h = '<header class="u-hd"><i class="u-run"></i><div class="u-brand"><b>' + esc("Meridian Core") + " <i>UEFI</i></b><span>"
      + esc(info.version ? "v" + info.version : "") + "</span></div>"
      + '<div class="u-side">' + (n ? '<button type="button" class="u-pend" data-go="exit">● ' + n + "</button>" : "")
      + '<div class="u-chips"><span class="pg-t" data-live="hmem">' + esc(headMem(info)) + '</span><span class="pg-t" data-live="hbat">' + esc(headBat(info)) + "</span></div>"
      + '<div class="u-clock" data-live="clock">' + clockHtml() + "</div>"
      + '<div class="u-mode"><button type="button" data-mode-ui="ez" class="' + (mode === "ez" ? "on" : "") + '">EZ</button><button type="button" data-mode-ui="adv" class="' + (mode === "adv" ? "on" : "") + '">ADV</button></div></div></header>';
    var t = tabOf(panel), alone = panel === "apps" ? "Apps" : "Save & Exit";   /* these two are no category's page: no tab is lit on them */
    {
      h += '<button type="button" class="u-where" data-map="1" aria-expanded="' + mapOpen + '"><i>' + mapIcon(t && mode === "adv" ? t[0] : "main") + "</i><b>" + esc(mode === "ez" ? "EZ Mode" : t ? t[1] : alone) + "</b><span>" + TABS.map(function (x) { return "<u" + (x === t ? ' class="on"' : "") + "></u>"; }).join("") + "</span><em>Ring \u203a</em></button>" + (mode === "adv" || mapOpen ? mapDrawer(t) : "");
    }
    var panelAttrs = mode === "adv" ? ' id="core-panel" role="tabpanel" tabindex="0"' + (t ? ' aria-labelledby="core-tab-' + t[0] + '"' : ' aria-label="' + esc(alone) + '"') : "";
    h += '<main class="u-main"' + panelAttrs + '>';
    var pages = t ? t[2].filter(function (p) { return !p[2] || p[0] === panel || moreOf === t[0]; }) : [];
    if (t && pages.length < t[2].length) pages = pages.concat([["more:" + t[0], "More ›"]]);
    if (mode === "adv" && pages.length > 1) h += TW().tabs(pages, panel, "data-tab");
    h += '<div class="tw-page">' + inner + "</div></main>";
    var help = mode === "ez" ? "<b>EZ Mode.</b> The phone and Core on one screen. Advanced Mode has every setting and table." : "<b>" + esc(t ? t[1] : alone) + ".</b> " + esc(HELP[panel] || "");
    /* what the last tap answered stands where the eye is, on every panel; it used to stand under the page's last card, or nowhere */
    if (heldWhat && Date.now() < heldWhat.until) help = "<b>" + esc(heldWhat.name) + ".</b> " + esc(heldWhat.says);
    h += '<footer class="u-ft">' + (note && !(heldWhat && Date.now() < heldWhat.until) ? '<div class="u-help u-said" role="status">' + esc(String(note).slice(0, 400)) + '</div>' : '<div class="u-help">' + help + '</div>') + '<div class="u-keys">'
      + '<button type="button" data-key="back"><kbd>◀</kbd>Back</button>'
      + '<button type="button" data-key="mode"><kbd>F7</kbd>' + (mode === "ez" ? "Advanced" : "EZ Mode") + "</button>"
      + '<button type="button" data-key="exit"><kbd>F10</kbd>Save &amp; Exit</button></div></footer>';
    return h;
  }
  /* Advanced navigation is grouped into fewer horizontal categories. Save & Exit remains only in the footer/F10. */
  /* a redraw replaces the scrolling column, and a drag started on the old column ends there: so nothing redraws the page while a
     finger is on it or it is still scrolling; the redraw waits for the finger to lift, then happens once. A tap (no scroll
     before it) redraws at once. */
  var touching = false, touchAt = 0, scrollAt = 0, drawWait = 0, focusCategoryAfterDraw = false;
  function moving() { var t = Date.now(); return (touching && t - touchAt < 1500) || t - scrollAt < 300; }
  function draw() {
    if (moving()) { if (!drawWait && typeof W.setTimeout === "function") drawWait = W.setTimeout(function () { drawWait = 0; draw(); }, 150); return; }
    drawNow();
  }
  var scrollWanted = 0;
  function drawNow() {
    var root = W.document && W.document.getElementById ? W.document.getElementById("page") : null;
    if (!root || !W.MeridianTW) return;
    /* a redraw keeps where the page and the tab strip were scrolled, while the panel stays the same; before, every redraw
       (Boot's ports report every few seconds) threw the page back to the top, so it could not be scrolled */
    var oldMain = root.querySelector ? root.querySelector(".u-main") : null, oldTabs = root.querySelector ? root.querySelector(".u-tabs") : null;
    var keep = drawnPanel === mode + ":" + panel, y = keep && oldMain ? oldMain.scrollTop : 0, x = oldTabs ? oldTabs.scrollLeft : 0;
    /* a panel that was shorter for one draw (its data on the way) could not hold the place: the next draw goes back to it */
    if (keep && scrollWanted > y) y = scrollWanted;
    root.innerHTML = frame(body());
    drawnPanel = mode + ":" + panel;
    var newMain = root.querySelector ? root.querySelector(".u-main") : null, newTabs = root.querySelector ? root.querySelector(".u-tabs") : null;
    if (newMain && y) newMain.scrollTop = y;
    scrollWanted = newMain && y && newMain.scrollTop < y - 1 ? y : 0;
    if (newTabs && x) newTabs.scrollLeft = x;
    /* another panel: its category comes into sight in the strip, also when a button or Aurora opened it */
    var lit = !keep && newTabs ? root.querySelector(".u-tabs button.on") : null;
    if (lit && (lit.offsetLeft < newTabs.scrollLeft || lit.offsetLeft + lit.offsetWidth > newTabs.scrollLeft + newTabs.clientWidth)) newTabs.scrollLeft = Math.max(0, lit.offsetLeft - (newTabs.clientWidth - lit.offsetWidth) / 2);
    paint();
    syncLive();
    ringLay();
    /* it slides in once, when it is opened: every redraw of the page behind slid it in again (the owner, 30 December) */
    mapNew = false;
    if (panel === "theme" && W.CoreThemeStudio) W.CoreThemeStudio.paint(root, studio);
    if (focusCategoryAfterDraw) {
      focusCategoryAfterDraw = false;
      var activeTab = root.querySelector ? root.querySelector('[data-tab-ui="' + (tabOf(panel) || [""])[0] + '"]') : null;
      if (activeTab && typeof activeTab.focus === "function") activeTab.focus();
    }
  }
  /* Theme Studio's sliders and colours: a slider updates its number as it moves and redraws when let go */
  function onInput(ev) {
    var e = ev.target;
    if (e && e.hasAttribute && e.hasAttribute("data-tell-text")) { tellDraft = e.value; return; }
    if (panel === "heat") { heatHeld = ev.type === "input" && e.type === "range"; var ha = W.CoreHeat.slide(e, ev.type === "change"); if (ha) setHeat(ha); return; }
    if (panel !== "theme" || !W.CoreThemeStudio || !e || !e.getAttribute || !e.closest || !e.closest("[data-ts-root]")) return;
    if (ev.type === "input" && !e.hasAttribute("data-ts-rng")) return;
    studioDraft();
    if (W.CoreThemeStudio.input(e, studio)) { studioChanged(); if (ev.type === "change") draw(); }
  }

  /* ---------------------------------------------------------------- live: the clock, the readings, the graphs */
  function take(r) {
    if (!r || !r.at || (lastR && lastR.at === r.at)) { if (r && r.at) lastR = r; return; }
    lastR = r;
    function push(k, v) {
      if (v == null || isNaN(v)) return;
      var now = Number(r.at) || Date.now(), values = hist[k], times = histAt[k];
      values.push(Number(v)); times.push(now);
      while (times.length && (times.length > HMAX || now - times[0] > SPEEDS[SPEEDS.length - 1] * 1000 + 8000)) { times.shift(); values.shift(); }
    }
    push("cpu", r.cpu); push("gpu", r.gpu); push("bat", r.battery); push("mem", memPct(r)); push("busy", r.gpuBusy);
    push("level", r.batt && r.batt.level);
    clusters(r).slice(0, 3).forEach(function (c, i) { push("c" + i, c.cur); });
    still();
  }
  function css(name, fb) {
    try { var v = W.getComputedStyle(W.document.documentElement).getPropertyValue(name); return (v && v.trim()) || fb; } catch (e) { return fb; }
  }
  /* A chart runs like a tape: 30 s wide, always moving, its head a pulsing point at the right edge. It plays a little behind the
     readings, so the head always glides between two values that are known and never jumps or waits.
     The curve goes through every reading and never past it (monotone cubic), the scale follows softly, and where nothing was read
     (the page was away) the line has a gap instead of a straight stroke across it. span: the least range the y axis shows, so
     a steady reading stays a calm line and not a cliff */
  var TAPE = 30000, HOLE = 6000;
  /* how much time one chart shows: − slower (more of it), + faster (less of it), each chart its own (the owner, 28 December) */
  var SPEEDS = [10, 15, 30, 60, 120], tapes = {};
  try { tapes = JSON.parse(W.localStorage.getItem("core.chart.tape") || "{}") || {}; } catch (e) { tapes = {}; }
  function tapeOf() { var key = "all", v = Number(tapes[key]); return SPEEDS.indexOf(v) >= 0 ? v : 30; }
  function tapeStep(faster) {
    var key = "all", i = SPEEDS.indexOf(tapeOf()) + (faster ? -1 : 1); if (i < 0 || i >= SPEEDS.length) return tapeOf();
    tapes[key] = SPEEDS[i]; try { W.localStorage.setItem("core.chart.tape", JSON.stringify(tapes)); } catch (e) { } return SPEEDS[i];
  }
  /* how far behind: two gaps between readings, so both neighbours of the part that is drawn are known and the curve is never
     redrawn under the eye. It changes softly: a late reading slows the tape for a moment, it does not throw it back */
  function behind(at) {
    var n = at.length, d = 0, now = Date.now();
    for (var k = Math.max(1, n - 6); k < n; k++) { var x = at[k] - at[k - 1]; if (x > 0 && x < HOLE) d = Math.max(d, x); }
    var want = d ? Math.min(4600, Math.max(1500, d * 2.1)) : 1500;
    if (at.lag == null || now - at.lagAt > HOLE) at.lag = want; else at.lag += (want - at.lag) * (1 - Math.exp(-(now - at.lagAt) / 2500));
    at.lagAt = now; return at.lag;
  }
  /* the slope at each reading: zero at a peak, the gentler of its two sides elsewhere */
  function slopes(at, v) {
    var n = v.length, m = [], d = [];
    for (var k = 0; k < n - 1; k++) d.push((v[k + 1] - v[k]) / Math.max(1, at[k + 1] - at[k]));
    for (k = 0; k < n; k++) {
      var a = k && at[k] - at[k - 1] <= HOLE ? d[k - 1] : null, b = k < n - 1 && at[k + 1] - at[k] <= HOLE ? d[k] : null;
      m.push(a == null || b == null || a * b <= 0 ? 0 : 2 * a * b / (a + b));
    }
    return m;
  }
  function onCurve(at, v, m, k, t) {
    var dt = Math.max(1, at[k + 1] - at[k]), u = Math.min(1, Math.max(0, (t - at[k]) / dt)), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * v[k] + (u3 - 2 * u2 + u) * dt * m[k] + (3 * u2 - 2 * u3) * v[k + 1] + (u3 - u2) * dt * m[k + 1];
  }
  /* the points of one line at the moment t: runs of [time, value], cut where nothing was read; the last run ends at t itself */
  function runsAt(at, v, t, wide) {
    var m = slopes(at, v), runs = [], run = [], from = t - (wide || TAPE), STEP = 250;
    for (var k = 0; k < v.length; k++) {
      if (at[k] > t) break;
      var next = k + 1 < v.length ? at[k + 1] : Infinity;
      if (next < from) continue;
      run.push([at[k], v[k]]);
      if (next - at[k] > HOLE) { if (next === Infinity ? t - at[k] > HOLE : true) { runs.push(run); run = []; } else run.push([t, v[k]]); continue; }
      for (var q = at[k] + STEP; q < Math.min(next, t); q += STEP) run.push([q, onCurve(at, v, m, k, q)]);
      if (next > t) run.push([t, onCurve(at, v, m, k, t)]);
    }
    if (run.length) runs.push(run);
    return runs;
  }
  /* where nothing was read the line is thin and dashed from the last value to the next one: it says that a reading was late, and
     the chart has no hole (a late reading left the right third of every chart empty; S26, 28 December) */
  function bridges(at, v, t, wide) {
    var out = [];
    for (var k = 0; k < v.length && at[k] <= t; k++) {
      var next = k + 1 < v.length ? at[k + 1] : Infinity; if (next < t - (wide || TAPE) || (next === Infinity ? t : next) - at[k] <= HOLE) continue;
      out.push([[at[k], v[k]], next > t ? [t, next === Infinity ? v[k] : v[k] + (v[k + 1] - v[k]) * (t - at[k]) / (next - at[k])] : [next, v[k + 1]]]);
    }
    return out;
  }
  function lines(cv, series, span) {
    if (!cv || !cv.getContext) return;
    var dpr = W.devicePixelRatio || 1, w = cv.clientWidth || 300, h = cv.clientHeight || 64, pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    var g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    var now = Date.now(), all = [], drawn = [], wide = tapeOf() * 1000;
    series.forEach(function (s) {
      if (!s.v.length || !s.at) return;
      var t = now - behind(s.at), runs = runsAt(s.at, s.v, t, wide);
      if (!runs.length && now - s.at[s.at.length - 1] < HOLE) { t = now; runs = [[[now, s.v[s.v.length - 1]]]]; }   /* the very first reading */
      runs.forEach(function (r) { r.forEach(function (p) { all.push(p[1]); }); });
      drawn.push({ s: s, runs: runs, t: t, late: bridges(s.at, s.v, t, wide) });
    });
    g.strokeStyle = tint("--u-line", "rgba(110,170,255,.17)"); g.lineWidth = 1;
    for (var i = 1; i < 4; i++) { var y = Math.round(h * i / 4) + .5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    if (!all.length) return;
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), want = span || 1;
    if (hi - lo < want) { var mid = (hi + lo) / 2; lo = mid - want / 2; hi = mid + want / 2; }
    var pad = (hi - lo) * .14; lo -= pad; hi += pad;
    /* the scale glides to where it has to be; a value is never drawn outside meanwhile (clamped below) */
    var key = cv.getAttribute && cv.getAttribute("data-graph"), sc = scale[key], f = sc ? 1 - Math.exp(-Math.min(1000, now - sc.at) / 260) : 1;
    if (sc) { lo = sc.lo + (lo - sc.lo) * f; hi = sc.hi + (hi - sc.hi) * f; }
    scale[key] = { lo: lo, hi: hi, at: now };
    var R = w - 7, Y = function (v) { return Math.max(3, Math.min(h - 3, h - (v - lo) / (hi - lo) * h)); };
    drawn.forEach(function (d) {
      var c = d.s.c, X = function (t) { return R - (d.t - t) / wide * R; }, head = null;
      if (g.setLineDash) d.late.forEach(function (b) {
        g.beginPath(); g.moveTo(X(b[0][0]), Y(b[0][1])); g.lineTo(X(b[1][0]), Y(b[1][1]));
        g.strokeStyle = c; g.lineWidth = 1.4; g.globalAlpha = .5; g.setLineDash([3, 5]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; if (b[1][0] >= d.t) head = b[1];
      });
      d.runs.forEach(function (run) {
        g.beginPath(); run.forEach(function (p, k) { if (k) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); });
        g.lineJoin = g.lineCap = "round"; g.strokeStyle = c;
        g.globalAlpha = .16; g.lineWidth = 7; g.stroke(); g.globalAlpha = 1; g.lineWidth = 1.8; g.stroke();   /* the glow is a wide faint stroke: a blur costs many times more on every frame */
        if (drawn.length === 1 && run.length > 1) {
          g.lineTo(X(run[run.length - 1][0]), h); g.lineTo(X(run[0][0]), h); g.closePath();
          var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c); gr.addColorStop(1, "transparent");
          g.globalAlpha = .18; g.fillStyle = gr; g.fill(); g.globalAlpha = 1;
        }
        if (!head || run[run.length - 1][0] > head[0]) head = run[run.length - 1];
      });
      if (!head || head[0] < d.t - 50) return;
      var hx = X(head[0]), hy = Y(head[1]), beat = quiet() ? 0 : now % 1200 / 1200;
      g.fillStyle = g.strokeStyle = c;
      if (beat) { g.globalAlpha = .55 * (1 - beat); g.lineWidth = 1.2; g.beginPath(); g.arc(hx, hy, 2.5 + 4.5 * beat, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
      g.beginPath(); g.arc(hx, hy, 2.4, 0, Math.PI * 2); g.fill();
    });
  }
  var scale = {}, tints = {}, tintAt = 0;
  /* a theme colour, looked up once a second and not on every frame */
  function tint(name, fb) { var t = Date.now(); if (t - tintAt > 1000) { tints = {}; tintAt = t; } return tints[name] || (tints[name] = css(name, fb)); }
  /* motion is off: the page's own setting or Android's */
  function quiet() {
    try { var r = W.document.documentElement; if (r.classList.contains("u-still") || r.classList.contains("u-nolights") || r.getAttribute("data-motion") === "reduce") return true;
      return !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function paint() {
    var D = W.document; if (!D || !D.querySelectorAll) return;
    var a = tint("--u-a", "#4fd1ff"), b = tint("--u-b", "#a78bfa"), wn = tint("--u-warn", "#ffcf5a");
    var map = { cpu: [{ v: hist.cpu, at: histAt.cpu, c: a }], gpu: [hist.gpu.length ? { v: hist.gpu, at: histAt.gpu, c: b } : { v: hist.busy, at: histAt.busy, c: b }],
      bat: [{ v: hist.bat, at: histAt.bat, c: wn }], mem: [{ v: hist.mem, at: histAt.mem, c: a }],
      level: [{ v: hist.level, at: histAt.level, c: wn }], busy: [{ v: hist.busy, at: histAt.busy, c: b }],
      temps: [{ v: hist.cpu, at: histAt.cpu, c: a }, { v: hist.gpu, at: histAt.gpu, c: b }, { v: hist.bat, at: histAt.bat, c: wn }],
      clk: [{ v: hist.c0, at: histAt.c0, c: a }, { v: hist.c1, at: histAt.c1, c: b }, { v: hist.c2, at: histAt.c2, c: wn }] };
    var spans = { cpu: 10, gpu: 10, bat: 6, mem: 10, busy: 20, level: 10, temps: 12, clk: 600 };
    Array.prototype.forEach.call(D.querySelectorAll("canvas[data-graph]"), function (cv) { var k = cv.getAttribute("data-graph"); lines(cv, map[k] || [], spans[k]); });
  }
  function live() {
    var D = W.document; if (!D || D.hidden || !D.querySelectorAll) return;
    if (!(mode === "ez" || (mode === "adv" && panel === "monitor"))) return;
    var r = call("tlm.phone", {}); if (!r || !r.at) return;
    take(r);
    var set = function (k, t) { Array.prototype.forEach.call(D.querySelectorAll('[data-live="' + k + '"]'), function (el) { el.textContent = t; }); };
    set("cpu", deg(r.cpu)); set("gpu", mode === "ez" ? gpuWord(r) : deg(r.gpu)); set("bat", deg(r.battery));
    var mp = memPct(r); if (mp != null) { set("mem", mode === "ez" ? mp.toFixed(0) : mp.toFixed(1) + " %"); Array.prototype.forEach.call(D.querySelectorAll('[data-bar="mem"] i'), function (el) { el.style.width = mp.toFixed(1) + "%"; }); }
    var dk = r.disk; if (dk && dk.dataTotal) { var du = (dk.dataTotal - dk.dataFree) / dk.dataTotal * 100; set("disk", du.toFixed(0)); Array.prototype.forEach.call(D.querySelectorAll('[data-bar="disk"] i'), function (el) { el.style.width = du.toFixed(1) + "%"; }); }
    if (mp != null) set("hmem", headMem()); if (readingValue(r.battery)) set("hbat", headBat());
    if (r.gpuBusy != null) set("busy", r.gpuBusy + " %");
    if (r.batt && readingValue(r.batt.level)) set("level", Number(r.batt.level).toFixed(0) + " %");
    clusters(r).forEach(function (c, i) { set("c" + i, c.cur + " / " + c.max + " MHz"); });
    paint();
  }
  /* the header's clock and the live readings: one job on the page's clock, every second. It reads Core only while
     something on screen shows readings (EZ, Monitor); the header's clock and MEM/BAT need no read of their own. */
  function second() {
    var D = W.document; if (!D) return;
    /* while a finger moves the page nothing on it is written anew, but the reading goes on: it had stopped too, and every chart
       had a hole as long as the scroll (the owner found it, 28 December) */
    if (moving()) { if (charts() && bridge()) { var r = call("tlm.phone", {}); if (r && r.at) take(r); } return; }
    var ck = D.querySelector('[data-live="clock"]'); if (ck) ck.innerHTML = clockHtml();
    if (bridge()) currentRosterState();
    live();
  }
  function stopChartMotion() {
    if (chartFrame && typeof W.cancelAnimationFrame === "function") W.cancelAnimationFrame(chartFrame);
    chartFrame = 0;
  }
  var chartPaintedAt = 0;
  function chartMotion(t) {
    chartFrame = 0;
    if (!charts()) return;
    /* at most 60 frames a second, also on a 120 Hz screen; 30 while a finger scrolls the page: the chart goes on, and the scroll
       keeps the time it needs */
    var now = typeof t === "number" ? t : Date.now();
    if (now - chartPaintedAt >= (moving() ? 30 : 15)) { chartPaintedAt = now; paint(); }
    if (typeof W.requestAnimationFrame === "function") chartFrame = W.requestAnimationFrame(chartMotion);
  }
  /* the pages with charts (EZ and Monitor), in front, and motion is not switched off: then the charts run by themselves */
  function charts() { return !!W.document && !W.document.hidden && (mode === "ez" || (mode === "adv" && panel === "monitor")) && !quiet(); }
  function startChartMotion() {
    if (!chartFrame && charts()
        && typeof W.requestAnimationFrame === "function") chartFrame = W.requestAnimationFrame(chartMotion);
  }
  function syncLive() {
    if (!clockJob) clockJob = every(1, second, "second");
    if (!charts()) stopChartMotion(); else startChartMotion();
  }
  function startLive() { syncLive(); }

  /* ---------------------------------------------------------------- setup's watch (as before) */
  function stopSelfTestWatch() { selfTestWatch = stopJob(selfTestWatch); }
  function selfTestSig(st) {
    if (!st) return "";
    return [st.running ? "1" : "0", st.size || "", st.result || "", st.reportAt || 0, st.downloadPath || "", st.interrupted ? "1" : "0"].join("|");
  }
  function watchSelfTest() {
    stopSelfTestWatch();
    var prev = selfTestSig(call("selftest.state", {}) || {}), idle = 0;
    selfTestWatch = every(2, function () {
      if (panel !== "selftest") { stopSelfTestWatch(); return; }
      var st = call("selftest.state", {}) || {};
      var sig = selfTestSig(st);
      if (sig !== prev) { prev = sig; idle = 0; draw(); return; }
      if (!st.running && ++idle > 2) stopSelfTestWatch();
    }, "selftest");
  }
  function drawSelfTest() {
    if (!bridge()) return disconnected();
    var st = call("selftest.state", {}) || {};
    var running = !!st.running, busy = running || selfTestStarting;
    var szLabel = st.size === "full" ? "Full" : "Quick";
    var stepLabel = st.step ? " · " + st.step : "";
    var statusText = running
      ? (st.stopping ? "Stopping the " + szLabel.toLowerCase() + " test and putting things back…" : "The " + szLabel.toLowerCase() + " test is running" + stepLabel + ". Stop, or another app, ends it at once.")
      : selfTestStarting ? "Say yes in Core's window and it starts."
      : st.interrupted ? "The last test was cut off before its end."
      : st.result === "PASS" ? "The last test passed."
      : st.result === "STOPPED" ? "The last test was stopped."
      : st.result === "FAIL" ? "The last test found faults: they are below."
      : st.result === "BLOCKED" ? "The last test could not run: the reason is below."
      : "Ready.";
    var tone = running || selfTestStarting ? "busy" : st.result === "PASS" ? "ok" : (st.interrupted || st.result === "FAIL" || st.result === "BLOCKED") ? "bad" : "";
    var h = box("Self-Test",
      TW().stat(statusText, tone)
      + (selfTestNote ? TW().stat(selfTestNote, running ? "busy" : "") : "")
      + TW().acts(
        '<button type="button" class="tw-b pri" data-selftest="quick"' + (busy ? " disabled" : "") + '>' + (running && st.size === "quick" ? "Quick running…" : "Quick, 5 min") + '</button>'
        + '<button type="button" class="tw-b" data-selftest="full"' + (busy ? " disabled" : "") + '>' + (running && st.size === "full" ? "Full running…" : "Full, 50 min") + '</button>'
        + '<button type="button" class="tw-b" data-selftest-stop="1"' + (!running || st.stopping ? " disabled" : "") + '>' + (st.stopping ? "Stopping…" : "Stop") + '</button>'
        + '<button type="button" class="tw-b" data-selftest-aurora="1">Run with Aurora</button>'
        + '<button type="button" class="tw-b" data-selftest-refresh="1">Refresh</button>'
      )
      + '<div class="u-note">It walks through all five apps by itself, taps, looks and measures. Connect wireless debugging first (Setup, Security), leave the phone unlocked and do not touch the screen.</div>');
    var lastWhen = running ? "In progress" : st.reportAt ? new Date(st.reportAt).toLocaleString() : "None yet";
    h += box("The report", kv([
      ["Last one", lastWhen],
      ["Where", st.downloadPath || "Download/Meridian/selftest-<time>.txt"]
    ]) + (st.summary ? TW().pre(st.summary) : ""));
    if (running && !selfTestWatch) watchSelfTest();
    return h;
  }
  function stopWatch() { watch = stopJob(watch); }
  function stopFetchWatch() { fetchWatch = stopJob(fetchWatch); fetchingPort = 0; }
  function gateId(s) { return s && s.gate && s.gate.id ? s.gate.id : ""; }
  function stepRunning(s) {
    var steps = (s && s.steps) || [];
    for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].state === "running") return true;
    return false;
  }
  function watchSetup() {
    stopWatch();
    var prev = "", idle = 0;
    watch = every(1, function () {
      if (panel !== "setup") { setupStarting = false; stopWatch(); return; }
      var s = call("setup.state", {}) || {};
      var running = stepRunning(s) || !!s.toolsRun;   /* the Coder's tools install is followed too */
      var stepSig = ((s.steps || []).map(function (st) { return st ? [st.id, st.state, st.detail || "", st.progress == null ? "" : st.progress].join(":") : ""; })).join("|");
      var sig = stepSig + "|" + String(s.error || "") + "|" + String(s.why || "") + "|" + gateId(s) + "|" + (running ? "1" : "0") + "|" + (s.tools || []).map(function (t) { return t.state; }).join(",");
      if (running || s.error || s.ready || setupStepsByState(s, "failed").length || setupStepsByState(s, "needs").length) setupStarting = false;
      if (sig !== prev) { prev = sig; idle = 0; draw(); return; }
      /* nothing running: stop after a few quiet reads. A running job is followed until it changes, with no 54-second cut-off. */
      if (!running && ++idle > 3) {
        if (setupStarting) { setupStarting = false; draw(); }
        stopWatch();
      }
    }, "setup");
  }
  /** Setup until this Core's inventory is ready; otherwise EZ Mode. No answer yet is Setup. */
  function firstPanel(state) {
    return state && state.ready === true ? "main" : "setup";
  }
  function show(id) { mode = "adv"; panel = id; note = ""; heldWhat = null; auNote = ""; selfTestNote = ""; platSec = ""; stopArm = 0; stopWatch(); stopSelfTestWatch(); stopFetchWatch(); stopPortStateWatch(); stopHealthStateWatch(); stopElevationStateWatch(); draw(); }
  function stage(k, v) {
    var cur = k.indexOf("look.") === 0 ? look[k.slice(5)] : null;
    if (k.indexOf("look.") === 0 && String(cur) === String(v)) delete pend[k]; else pend[k] = v;
    applyLook(); draw();
  }
  function eModeBusy() { return meridianModeBusy; }
  function onClick(ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("button") : null;
    if (!b || b.disabled) return;
    var at = function (n) { return b.getAttribute(n); };
    if (mapOpen && !ringMoved && b.closest) {   /* one that is not in front comes to the front first */
      var ri = b.closest(".u-ring-i"); if (ri && !ri.classList.contains("front")) { ringGo(Number(ri.getAttribute("data-ring"))); return; }
      if (b.hasAttribute("data-app-open")) { var ai = at("data-app-open"), ap = at("data-app-at") || "home", an = (W.CoreApps.AT[ai] || []).filter(function (p) { return p[0] === ap; })[0]; used("app", ai, ap, an && ap !== "home" ? an[1] : ai.charAt(0).toUpperCase() + ai.slice(1)); mapOpen = false; W.setTimeout(draw, 300); }
    }
    if (b.hasAttribute("data-mode-ui")) { mode = at("data-mode-ui"); note = ""; draw(); return; }
    if (b.hasAttribute("data-tab-ui")) { var t = TABS.filter(function (x) { return x[0] === at("data-tab-ui"); })[0]; if (t) { mapOpen = false; focusCategoryAfterDraw = true; show(t[2][0][0]); } return; }
    if (W.CoreFold.click(b)) { draw(); return; }
    var goog = W.CoreGoogle && W.CoreGoogle.click(b, call); if (goog) { note = goog.note; draw(); return; }
    var went = W.CoreApps.click(b); if (went) { note = went.note; if (went.page) { var said1 = note; show(went.page); note = said1; } if (note) draw(); return; }
    if (b.hasAttribute("data-tab") && at("data-tab").indexOf("more:") === 0) { moreOf = at("data-tab").slice(5); draw(); return; }
    if (b.hasAttribute("data-tab")) { show(at("data-tab")); return; }
    if (b.hasAttribute("data-go")) {
      /* the arrow beside the apps opens their page, and takes back to where one was (the owner, 30 December: a second tap did nothing) */
      if (at("data-go") === "apps") { if (panel === "apps") { show(beforeApps && beforeApps !== "apps" ? beforeApps : "main"); return; } beforeApps = panel; }
      show(at("data-go")); return;
    }
    if (mapOpen && ringMoved) { ringMoved = false; return; }   /* the end of a turn is no tap */
    if (b.hasAttribute("data-map")) { mapOpen = !mapOpen; if (mapOpen) { ring = Math.max(0, TABS.indexOf(tabOf(panel))); mapNew = true; } draw(); return; }
    if (b.hasAttribute("data-map-page")) { var mp = at("data-map-page"), mt = tabOf(mp); mapOpen = false; used("core", mt ? mt[0] : "", mp, (mt ? mt[2].filter(function (p) { return p[0] === mp; })[0] : ["", mp])[1]); show(mp); return; }
    if (b.hasAttribute("data-au-studio")) { if (W.MeridianVoiceStudio && W.MeridianVoiceStudio.open) W.MeridianVoiceStudio.open(); return; }
    if (b.hasAttribute("data-learn-kind")) { learned.kind = at("data-learn-kind"); learned.offset = 0; draw(); return; }
    if (b.hasAttribute("data-learn-page")) { learned.offset = Math.max(0, learned.offset + Number(at("data-learn-page"))); draw(); return; }
    if (b.hasAttribute("data-learn-export")) {
      var ex = call("knowledge.export", {}) || {};
      note = ex.ok ? "Exported: " + ex.file + " (everything, with its full text)." : "Not exported: " + (ex.why || "Core did not answer");
      draw();
      return;
    }
    if (b.hasAttribute("data-pack")) {
      var Kp = W.MeridianKnowledge;
      if (!Kp || typeof Kp.browse !== "function") { note = "The knowledge pack is not on this page."; draw(); return; }
      try { Kp.browse({ app: "core" }); note = ""; }
      catch (e1) { note = "The pack did not open: " + (e1 && e1.message ? e1.message : "error"); draw(); }
      return;
    }
    if (b.hasAttribute("data-key")) {
      var k = at("data-key");
      if (k === "mode") { mode = mode === "ez" ? "adv" : "ez"; draw(); }
      else if (k === "exit") show("exit");
      else if (k === "back") window.meridianBack();
      return;
    }
    if (b.hasAttribute("data-board-all")) { boardAll = !boardAll; draw(); return; }
    if (b.hasAttribute("data-tape")) { tapeStep(at("data-faster") === "1"); draw(); paint(); return; }
    if (b.hasAttribute("data-look-style")) { stage("look.style", at("data-look-style")); return; }
    if (b.hasAttribute("data-look-scale")) { stage("look.scale", Number(at("data-look-scale"))); return; }
    if (b.hasAttribute("data-look-lights")) { stage("look.lights", at("data-look-lights")); return; }
    if (b.hasAttribute("data-look-motion")) { stage("look.motion", at("data-look-motion")); return; }
    if (b.hasAttribute("data-mode")) { pend["health.mode"] = at("data-mode"); draw(); return; }
    if (b.hasAttribute("data-au-power")) { var pr2 = au("power", { on: at("data-au-power") === "on" }); auNote = pr2 && pr2.ok ? (at("data-au-power") === "on" ? "Aurora is on." : "Aurora is off in all five apps.") : (pr2 && pr2.why) || "no answer"; draw(); return; }
    if (b.hasAttribute("data-au-turbo")) { if (!turbo.busy && (at("data-au-turbo") === "on") !== (turbo.state === "on")) turboAsk("", at("data-au-turbo") === "on"); return; }
    if (b.hasAttribute("data-au-wake")) { au("wake", { on: at("data-au-wake") === "on" }); draw(); return; }
    if (b.hasAttribute("data-au-high")) { au("wake", { high: at("data-au-high") === "high" }); draw(); return; }
    if (b.hasAttribute("data-au-barge")) { au("bargein", { on: at("data-au-barge") === "on" }); draw(); return; }
    if (b.hasAttribute("data-au-learn")) { au("learning", { on: at("data-au-learn") === "on" }); draw(); return; }
    if (b.hasAttribute("data-au-dl")) {
      var dr = au("download", { id: at("data-au-dl") });
      auNote = dr && dr.ok ? "" : (dr && dr.why) || "Download could not start.";
      draw(); return;
    }
    if (b.hasAttribute("data-au-ok")) { var ar = au("approve", { key: at("data-au-ok"), value: Number(at("data-au-v")) }); auNote = ar && ar.ok ? "Approved." : (ar && ar.why) || "no answer"; draw(); return; }
    if (b.hasAttribute("data-au")) {
      var aop = at("data-au");
      if (aop === "permit") { au("permit"); auNote = "Android asks you now; then tap Start listening."; draw(); return; }
      if (aop === "proposals") {
        var pp = au("proposals"), list = (pp && pp.proposals) || [];
        auNote = ""; draw();
        var root = W.document.getElementById("page"), extra = list.length ? list.map(function (x) { return TW().row(x.key, (x.current == null ? "—" : x.current) + " → " + x.value, '<button type="button" class="tw-b" data-au-ok="' + esc(x.key) + '" data-au-v="' + esc(x.value) + '">Approve</button>'); }).join("") : TW().empty("Nothing to judge", "She has no change waiting.");
        if (root) { root.innerHTML = root.innerHTML.replace("</div></main>", box("What she wants to change", extra) + "</div></main>"); }
        return;
      }
      var rr = au(aop); auNote = rr && rr.ok ? (aop === "start" ? "She is listening." : "Stopped.") : (rr && rr.why) || "no answer"; draw(); return;
    }
    if (panel === "theme" && W.CoreThemeStudio && b.closest && b.closest("[data-ts-root]")) { studioDraft(); if (W.CoreThemeStudio.click(b, studio)) studioChanged(); draw(); return; }
    if (b.hasAttribute("data-save")) {
      var pending = pend, remaining = {}, failures = [], savedLook = false;
      Object.keys(pending).forEach(function (key) {
        if (key.indexOf("look.") === 0) {
          look[key.slice(5)] = pending[key]; savedLook = true;
        } else if (key === "health.mode") {
          var hr = call("health.mode", { mode: pending[key] });
          if (!hr || !hr.ok) { remaining[key] = pending[key]; failures.push("Health mode was not saved: " + ((hr && hr.why) || "no answer")); }
        } else if (key === "theme") {
          var t = pending[key], T = W.MeridianTheme, pr;
          try { pr = T && typeof T.publish === "function" ? T.publish(t.meridian ? null : t) : { ok: false, why: "the theme module is not loaded" }; }
          catch (e) { pr = { ok: false, why: String(e && e.message ? e.message : e) }; }
          if (!pr || !pr.ok) { remaining[key] = pending[key]; failures.push("The theme was not published: " + ((pr && pr.why) || "no answer")); }
        }
      });
      pend = remaining;
      if (savedLook) { saveLook(); if (pending.hasOwnProperty("look.lights")) familyLights(look.lights); }
      applyLook();
      note = failures.length ? (Object.keys(pending).length > Object.keys(remaining).length ? "Other changes were saved. " : "") + failures.join(" ") : "Saved.";
      draw(); return;
    }
    if (b.hasAttribute("data-discard")) { pend = {}; applyLook(); note = "Discarded."; draw(); return; }
    if (b.hasAttribute("data-defaults")) { Object.keys(DEF).forEach(function (key) { if (String(look[key]) !== String(DEF[key])) pend["look." + key] = DEF[key]; else delete pend["look." + key]; }); applyLook(); draw(); return; }
    if (b.hasAttribute("data-ports")) {
      var pop = at("data-ports");
      if (pop === "refresh") { note = ""; portsStateAt = 0; if (fitOn === null) fitAsk = false; draw(); return; }
      if (pop === "fit") {
        var next = fitOn === false ? "on" : "off";
        note = next === "off" ? "turning Fit off…" : "turning Fit on…"; draw();
        start("ports.fit", { op: next }, function (r) { if (r && r.ok) fitOn = !!r.on; note = r && r.ok ? r.note : "Fit was not changed: " + ((r && r.why) || "no answer"); draw(); });
        return;
      }
      note = "reading in Termux…"; draw();
      start("ports.deep", {}, function (r) { deep = r && r.ports ? r : null; note = r && r.ports ? "" : "Not read: " + ((r && r.why) || "no answer"); draw(); });
      return;
    }
    if (W.CoreModels && W.CoreModels.click(b, modelsCtx())) return;
    if (searchClick(b)) return;
    if (b.hasAttribute("data-port-start")) {
      portsStateAt = 0;
      var sp = Number(at("data-port-start")), sr = call("ports.start", { port: sp });
      var sn = sr && sr.ok ? (fitOn === false ? "Fit is off: Core starts " + sp + " without a RAM check" : sr.note) : "";
      note = sr && sr.ok ? sn + " (job " + sr.id + ")." : "Not started: " + ((sr && sr.why) || "no answer"); draw(); return;
    }
    if (b.hasAttribute("data-port-fetch")) {
      var fp = Number(at("data-port-fetch"));
      if (fetchingPort) return;
      fetchingPort = fp; note = "downloading the model for " + fp + "…"; draw();
      fetchWatch = every(1, function () { if (panel !== "boot" || !fetchingPort) { stopFetchWatch(); return; } draw(); }, "fetch");
      start("ports.fetch", { port: fp }, function (r) { stopFetchWatch(); note = r && r.ok ? r.note : "Not downloaded: " + ((r && r.why) || "no answer"); draw(); });
      return;
    }
    if (b.hasAttribute("data-port-stop")) {
      var tp = Number(at("data-port-stop"));
      if (stopArm !== tp) { stopArm = tp; draw(); return; }
      stopArm = 0; portsStateAt = 0; note = "stopping " + tp + "…"; draw();
      start("ports.stop", { port: tp }, function (r) { note = r && r.ok ? r.note : "Not stopped: " + ((r && r.why) || "no answer"); deep = null; draw(); });
      return;
    }
    if (b.hasAttribute("data-platsec")) { platSec = at("data-platsec"); draw(); return; }
    if (b.hasAttribute("data-plat")) {
      if (at("data-plat") === "back") { platSec = ""; draw(); return; }
      note = "building…"; draw();
      start("platform.rebuild", {}, function (r) { note = r && r.sections ? "Built (" + r.level + " level)." : JSON.stringify(r); draw(); });
      return;
    }
    if (b.hasAttribute("data-pb")) { var pr = call("playbooks.check", {}); note = pr && pr.ok ? "Sent to Parallel: it opens and runs the four drills in its Sandbox." : (pr && pr.why) || "not sent"; if (mode === "ez") show("main"); else draw(); return; }
    if (b.hasAttribute("data-pair")) {
      var pr0 = call("elev.pairStart", {}) || {};
      pairNote = pr0.ok ? "Wireless debugging is open: type the code into Meridian Core's notification." : (pr0.why || "Pairing did not start.");
      draw();
      return;
    }
    if (b.hasAttribute("data-usb")) {
      var ur = call("elev.usb", {}) || {};
      pairNote = ur.ok ? (ur.note || "connecting over USB…") : (ur.why || "USB connect did not start.");
      draw();
      followSecurity();
      return;
    }
    if (b.hasAttribute("data-reconnect")) {
      call("elev.reconnect", {});
      pairNote = "reconnecting…";
      draw();
      followSecurity();
      return;
    }
    if (b.hasAttribute("data-setup-drawer")) {
      var drawerTitle = at("data-setup-drawer");
      setupDrawerOpen[drawerTitle] = !setupDrawerOpen[drawerTitle];
      draw(); return;
    }
    if (b.hasAttribute("data-details")) {
      var fold = b.parentElement && b.parentElement.nextElementSibling;
      if (fold) fold.hidden = !fold.hidden;
      return;
    }
    if (b.hasAttribute("data-repair")) {
      var id = at("data-repair");
      b.disabled = true;
      start("health.repair", { id: id }, function (r) { note = said(r, "health.repair"); draw(); });
      return;
    }
    if (b.hasAttribute("data-health-refresh")) { healthState = null; healthStateAt = 0; requestHealthState(); draw(); return; }
    var ht = panel === "heat" ? W.CoreHeat.tap(b, heatState) : null; if (ht) { setHeat(ht); return; }
    if (b.hasAttribute("data-gov-refresh")) { govState = null; govStateAt = 0; govStateError = ""; requestGovState(); draw(); return; }
    if (b.hasAttribute("data-board-refresh")) { boardState = null; boardStateAt = 0; boardStateError = ""; requestBoardState(true); draw(); return; }
    if (b.hasAttribute("data-net-refresh")) { netProbeState = null; netProbeError = ""; requestNetProbe(); draw(); return; }
    if (b.hasAttribute("data-tell")) {
      var words = b.hasAttribute("data-tell-say") ? at("data-tell-say") : tellDraft.trim(); if (!words) { note = "Write an answer first, or tap one."; draw(); return; }
      tellDraft = ""; onlineDo("online.answer", { id: at("data-tell"), text: words }); return;
    }
    if (b.hasAttribute("data-eye-open")) { eyeOpen = at("data-eye-open") === "1"; draw(); return; }
    if (b.hasAttribute("data-claude-all")) { claudeAll = !claudeAll; draw(); return; }
    if (b.hasAttribute("data-claude-open")) { claudeOpen = at("data-claude-open"); draw(); return; }
    if (b.hasAttribute("data-learn-part")) { learnPart = at("data-learn-part"); draw(); return; }
    if (b.hasAttribute("data-online-hours")) { onlineHours = Number(at("data-online-hours")) || 2; draw(); return; }
    if (b.hasAttribute("data-online-on")) { onlineDo("online.on", { hours: onlineHours }); return; }
    if (b.hasAttribute("data-online-off")) { onlineBusy = false; onlineDo("online.off", {}); return; }
    if (b.hasAttribute("data-online-watch")) { onlineDo("online.watch", {}); return; }
    if (b.hasAttribute("data-online-allow")) { onlineDo("online.allow", { id: at("data-online-allow") }); return; }
    if (b.hasAttribute("data-online-refuse")) { onlineDo("online.refuse", { id: at("data-online-refuse") }); return; }
    if (b.hasAttribute("data-online-revoke")) { onlineDo("online.revoke", { grant: at("data-online-revoke") }); return; }
    if (b.hasAttribute("data-online-copy")) { copyText(online && online.address || "", function (ok) { b.textContent = ok ? "Copied" : "Copy unavailable"; }); return; }
    if (b.hasAttribute("data-mobile-always")) { setMobileAlways(b.getAttribute("data-mobile-always") === "1"); return; }
    if (b.hasAttribute("data-hard-enable")) {
      hardVpnNote = "Requesting Android VPN permission…";
      var enable = call("net.hard.enable", {});
      if (!enable || enable.ok === false) hardVpnNote = (enable && enable.why) || "Core could not request Android VPN permission.";
      hardVpnState = null; draw(); watchHardVpn(true); return;
    }
    if (b.hasAttribute("data-hard-disable")) {
      hardVpnNote = "Stopping hard offline…";
      var disable = call("net.hard.disable", {});
      if (!disable || disable.ok === false) hardVpnNote = (disable && disable.why) || "Core could not stop the VPN service.";
      hardVpnState = null; draw(); watchHardVpn(false); return;
    }
    if (b.hasAttribute("data-mode-on")) {
      if (meridianModeBusy || eModeBusy()) return;
      var selectedMessages = [], msgNodes = W.document.querySelectorAll ? W.document.querySelectorAll('[data-mode-msg]') : [];
      Array.prototype.forEach.call(msgNodes, function (n) { if (n.checked) selectedMessages.push(n.getAttribute("data-mode-msg")); });
      meridianModeBusy = true; meridianModeNote = "Applying Workstation mode…"; draw();
      if (meridianModeAuto) modeAuto({ on: true, messaging: selectedMessages.join(",") });
      start("mode.apply", { messaging: selectedMessages.join(",") }, function (r) {
        meridianModeBusy = false;
        meridianModeState = r && r.ok && /ACTIVE/.test(r.out || "") ? "ACTIVE" : "unavailable";
        meridianModeNote = meridianModeState === "ACTIVE" ? "Workstation mode is on. Previous settings are saved for restore." :
          (r && r.why) || (/APPLY_PARTIAL/.test(r && r.out || "") ? "Workstation mode could not be applied to every app, and not every app could be put back. The saved settings are kept: tap Turn off and restore." : "Workstation mode could not be turned on. Nothing was changed.");
        meridianModeChecked = false; requestMeridianMode(); draw();
      });
      return;
    }
    if (b.hasAttribute("data-mode-auto")) {
      meridianModeAuto = !meridianModeAuto; draw();
      modeAuto({ on: meridianModeAuto });
      return;
    }
    if (b.hasAttribute("data-mode-off")) {
      if (meridianModeBusy) return;
      meridianModeBusy = true; meridianModeNote = "Restoring the previous app settings…"; draw();
      if (meridianModeAuto) { meridianModeAuto = false; modeAuto({ on: false }); }   /* off means off, not off for a minute */
      start("mode.restore", {}, function (r) {
        meridianModeBusy = false;
        meridianModeState = r && r.ok && /OFF/.test(r.out || "") ? "OFF" : "ACTIVE";
        meridianModeNote = meridianModeState === "OFF" ? "Previous app settings restored." : (r && r.why) || "Restore was incomplete. The saved snapshot is still available; try again.";
        meridianModeChecked = false; requestMeridianMode(); draw();
      });
      return;
    }
    if (b.hasAttribute("data-elev-refresh")) { elevationState = null; elevationStateAt = 0; meridianModeChecked = false; requestElevationState(); requestMeridianMode(); draw(); return; }
    if (b.hasAttribute("data-leave")) { var lv = call("health.leave", { id: at("data-leave") }); note = lv && lv.ok ? "Hidden for a day." : "It was not hidden: " + ((lv && lv.why) || "no answer") + "."; healthState = null; healthStateAt = 0; requestHealthState(); draw(); return; }
    if (b.hasAttribute("data-ev-open")) {
      var ei = at("data-ev-open"), H = W.CoreHealth; if (H.record(ei)) { H.record(ei, null); draw(); return; }
      H.record(ei, { busy: true }); draw();
      start("health.evidence", { id: ei }, function (r) { H.record(ei, { text: r && r.ok ? r.text : "The record could not be read: " + ((r && r.why) || "no answer") }); draw(); }); return;
    }
    if (b.hasAttribute("data-ev-copy")) { var ec = at("data-ev-copy"), er = W.CoreHealth.record(ec); if (er) copyText(er.text, function (ok) { er.copied = ok !== false; if (ok === false) note = "It could not be copied."; draw(); }); return; }
    if (b.hasAttribute("data-ev-ask")) {
      var ea = at("data-ev-ask"), it = ((currentHealthState() || {}).items || []).filter(function (x) { return x.id === ea; })[0];
      if (it && W.MeridianAurora && W.MeridianAurora.finding) W.MeridianAurora.finding(it); else note = "Aurora is switched off (Assistants, Aurora)."; draw(); return;
    }
    if (b.hasAttribute("data-remove")) {
      if (setupCheckBusy) return;
      var removePath = at("data-remove");
      setupCheckBusy = true; note = "Removing the checked Termux leftover…"; draw();
      start("setup.removeOld", { path: removePath }, function (r) {
        setupCheckBusy = false;
        setupCheckResult = r && (r.lines || r.gate) ? r : null;
        setupCheckError = setupCheckResult ? "" : ((r && r.why) || "The leftover was not removed");
        note = r && r.ok ? "Removed: " + removePath : setupCheckError;
        draw();
      });
      return;
    }
    if (b.hasAttribute("data-check")) {
      if (setupCheckBusy) return;
      setupCheckBusy = true; setupCheckAttempted = true; setupCheckResult = null; setupCheckError = ""; note = "Checking Termux inventory…"; draw();
      start("setup.check", {}, function (r) {
        setupCheckBusy = false;
        setupCheckResult = r && (r.lines || r.gate) ? r : null;
        setupCheckError = setupCheckResult ? "" : ((r && r.why) || "Termux did not return setup inventory");
        note = setupCheckResult ? "" : setupCheckError;
        draw();
      });
      return;
    }
    if (b.hasAttribute("data-termux-connect")) {
      if (termuxConnectBusy) return;
      termuxConnectBusy = true; termuxConnectWhy = ""; termuxConnected = null; draw();
      start("termux.connect", {}, function (r) {
        termuxConnectAnswer(r);
        note = termuxConnected ? "Termux connection verified." : termuxConnectWhy;
        draw();
      });
      return;
    }
    if (b.hasAttribute("data-selftest")) {
      if (selfTestStarting) return;
      var curSt = call("selftest.state", {}) || {};
      if (curSt.running) { selfTestNote = "Self-Test is already running."; draw(); return; }
      var stSize = at("data-selftest") === "full" ? "full" : "quick";
      selfTestStarting = true;
      selfTestNote = "Starting Self-Test (" + stSize + ")…";
      draw(); followSelfTest();
      start("selftest.start", { size: stSize }, function (r) {
        selfTestStarting = false;
        if (r && r.alreadyRunning) selfTestNote = "Self-Test is already running.";
        else if (r && r.ok && r.started) selfTestNote = "Self-Test (" + stSize + ") started. Report will be saved to " + (r.downloadPath || "Download/Meridian/selftest-<time>.txt") + ".";
        else selfTestNote = "Self-Test did not start: " + ((r && (r.why || r.err)) || "cancelled");
        if (r && (r.running || r.started)) watchSelfTest();
        draw();
      });
      return;
    }
    if (b.hasAttribute("data-selftest-aurora")) {
      if (W.MeridianAurora && typeof W.MeridianAurora.open === "function") {
        W.MeridianAurora.open();
        if (typeof W.MeridianAurora.hear === "function") W.MeridianAurora.hear("run self-test", true);
      } else {
        selfTestNote = "Aurora is not available on this page.";
        draw();
      }
      return;
    }
    if (b.hasAttribute("data-selftest-stop")) {
      var sr = call("selftest.stop", {}) || {};
      selfTestNote = sr && sr.stopped ? "Stopping Self-Test and cleaning up in-progress changes…" : "No Self-Test is currently running.";
      draw();
      return;
    }
    if (b.hasAttribute("data-selftest-refresh")) { selfTestNote = ""; draw(); return; }
    if (b.hasAttribute("data-termux-install")) { if (!tx.busy) termuxInstall(); return; }
    if (b.hasAttribute("data-termux-link")) { termuxLink(); return; }
    if (b.hasAttribute("data-termux-reopen")) { var ro = call("termux.install.reopen", {}); if (ro && !ro.ok && ro.why) { note = ro.why; draw(); } return; }
    if (b.hasAttribute("data-termux-remove")) { var rm = call("termux.install.remove", { pkg: at("data-termux-remove") }); if (rm && !rm.ok && rm.why) { note = rm.why; draw(); } return; }
    if (b.hasAttribute("data-permit")) { call("setup.permit", {}); watchSetup(); return; }
    if (b.hasAttribute("data-copy")) {
      var line = at("data-copy");
      b.disabled = true;
      copyText(line, function (ok) { b.disabled = false; b.textContent = ok ? "Copied" : "Copy unavailable"; });
      return;
    }
    if (b.hasAttribute("data-offer")) {
      var offer = at("data-offer");
      call("setup.answer", { id: offer, yes: true });
      note = "Installing the model.";
      draw();
      return;
    }
    if (b.hasAttribute("data-offer-no")) {
      call("setup.answer", { id: at("data-offer-no"), yes: false });
      note = "Not now. It stays here with its Download.";
      draw();
      return;
    }
    if (b.hasAttribute("data-start")) {
      if (jobBusy) return;
      var method = at("data-start");
      var isSetupStart = method === "setup.run" || method === "setup.mobile" || method === "setup.all";
      var setupAlreadyRunning = isSetupStart && stepRunning(call("setup.state", {}) || {});
      jobBusy = method;
      if (isSetupStart) setupStarting = true;
      note = method === "setup.mobile" ? "Starting setup on mobile data..." : method === "setup.run" ? "Starting setup..." : method === "setup.all" ? "Setup first, then every other package. It goes on by itself." : method === "setup.tools" ? "Installing the Coder's tools in Termux…" : method === "diagnostics.run" ? "Running the check in Termux…" : method === "care.run" ? "Running upkeep…" : method === "learn.run" ? "Exporting what the apps learned…" : "working…";
      draw();
      if (isSetupStart) { watchSetup(); followSetup(); }
      start(method, {}, function (r) {
        jobBusy = "";
        if (isSetupStart && (!r || !Array.isArray(r.steps) || r.ready || r.why || r.error || stepRunning(r) || setupStepsByState(r, "failed").length || setupStepsByState(r, "needs").length)) setupStarting = false;
        if (method === "diagnostics.run") note = r && r.ok ? "The check finished." : "The check did not finish: " + ((r && (r.why || r.err)) || "no answer");
        else note = said(r, method, setupAlreadyRunning);
        draw();
        if (isSetupStart || method === "setup.tools") watchSetup();
      });
    }
  }
  /* the phone's Back in Core: the open part of Device, then EZ Mode, then out (what lies on top of the page is closed first,
     by meridian-deck.js, which wraps this) */
  window.meridianCanBack = function () { return !!platSec || mode === "adv"; };
  window.meridianBack = function () {
    if (mapOpen) { mapOpen = false; draw(); return true; }
    if (platSec) { platSec = ""; draw(); return "true"; }
    if (mode === "adv") { mode = "ez"; note = ""; draw(); return "true"; }
    return "false";
  };
  function onKey(ev) {
    if (ev.key === "F10") { if (ev.preventDefault) ev.preventDefault(); show("exit"); return; }
    if (ev.key === "F7") { if (ev.preventDefault) ev.preventDefault(); mode = mode === "ez" ? "adv" : "ez"; note = ""; draw(); return; }
    if (mode !== "adv") return;
    if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
      var target = ev.target, tag = target && String(target.tagName || "").toLowerCase();
      var role = target && target.getAttribute ? target.getAttribute("role") : "";
      var topLevelTab = target && target.hasAttribute && target.hasAttribute("data-tab-ui");
      if (tag === "input" || tag === "textarea" || tag === "select" || role === "textbox"
          || (target && (target.isContentEditable === true || target.contentEditable === "true"))
          || (role === "tab" && !topLevelTab)) return;
      if (ev.preventDefault) ev.preventDefault();
      var focusedTab = topLevelTab;
      var i = Math.max(0, TABS.indexOf(tabOf(panel)));
      if (ev.key === "ArrowRight") {
        if (focusedTab) focusCategoryAfterDraw = true;
        show(TABS[(i + 1) % TABS.length][2][0][0]);
      } else {
        if (focusedTab) focusCategoryAfterDraw = true;
        show(TABS[(i + TABS.length - 1) % TABS.length][2][0][0]);
      }
    }
  }
  /* the theme module publishes through MeridianData.pub; on Core's page that is Core's own bridge, for prm.theme only */
  function dataShim() {
    if (W.MeridianData || !bridge()) return;
    var packMirrorText = "", packMirrorPending = false, packMirrorVersion = -1, packMirrorLoadedVersion = -1, packMirrorRetryAt = 0, packIndexRetry = 0;
    function requestPackMirror() {
      if (packMirrorPending || packMirrorVersion < 0 || packMirrorLoadedVersion === packMirrorVersion || Date.now() < packMirrorRetryAt) return;
      packMirrorPending = true;
      var requestedVersion = packMirrorVersion;
      start("knowledge.pack", {}, function (raw) {
        packMirrorPending = false;
        if (requestedVersion !== packMirrorVersion) { requestPackMirror(); return; }
        if (typeof raw === "string" && raw.length > 0) {
          packMirrorText = raw;
          packMirrorLoadedVersion = packMirrorVersion;
          packMirrorRetryAt = 0;
          try { W.dispatchEvent(new Event("meridian-pack-ready")); } catch (e) {}
        } else {
          packMirrorRetryAt = Date.now() + 500;
          setTimeout(requestPackMirror, 500);
        }
      }, true);
    }
    function mirrorIndex() {
      var index = "";
      try { index = MeridianCore.call("mirror.index", "{}") || ""; } catch (e) {}
      if (!index) {
        if (!packIndexRetry) packIndexRetry = setTimeout(function () { packIndexRetry = 0; mirrorIndex(); }, 500);
        return "";
      }
      try {
        var o = JSON.parse(index), v = o && o.sections ? Number(o.sections.pack) : -1;
        if (v >= 0 && v !== packMirrorVersion) {
          packMirrorVersion = v;
          packMirrorText = "";
          packMirrorLoadedVersion = -1;
          packMirrorRetryAt = 0;
        }
        requestPackMirror();
      } catch (e2) {}
      return index;
    }
    W.MeridianData = {
      pub: function (port, json) { return MeridianCore.call("data.pub", JSON.stringify({ port: port, v: json })); },
      mirrorIndex: mirrorIndex,
      mirrorSection: function (name) {
        if (name !== "pack") return "";
        if (packMirrorText) { var value = packMirrorText; packMirrorText = ""; return value; }
        requestPackMirror();
        return "";
      }
    };
    mirrorIndex();
  }
  function boot() {
    dataShim();
    var first = firstPanel(call("setup.state", {}));
    if (first === "setup") { mode = "adv"; panel = "setup"; } else { mode = "ez"; panel = "main"; }
    applyLook(); familyLights();
    if (W.document.addEventListener && W.CoreWhat) W.CoreWhat.wire(W.document, sayWhat);
    if (W.document.addEventListener) { W.document.addEventListener("click", onClick); W.document.addEventListener("keydown", onKey); W.document.addEventListener("input", onInput); W.document.addEventListener("change", onInput);
      /* a finger that moves the page, or a wheel, is the owner choosing a new place: the place a short panel could not hold
         (scrollWanted) is forgotten, or the next redraw pulled the page back down to it (Theme Studio, 2026-12-20) */
      var down = function () { touching = true; touchAt = Date.now(); }, up = function () { touching = false; },
        move = function () { down(); scrollWanted = 0; };
      W.document.addEventListener("touchstart", down, { passive: true }); W.document.addEventListener("touchmove", move, { passive: true });
      W.document.addEventListener("wheel", function () { scrollWanted = 0; }, { passive: true });
      W.document.addEventListener("touchend", up, { passive: true }); W.document.addEventListener("touchcancel", up, { passive: true });
      W.document.addEventListener("scroll", function () { scrollAt = Date.now(); }, true);
      W.document.addEventListener("visibilitychange", function () { syncLive(); if (!W.document.hidden) familyLights(); });
    }
    drawNow();
    startLive();
  }
  /* the numbers the Eye may hold against the phone: what stands on the page, and a reading of its own */
  (function () {
    var E = W.MeridianEye; if (!E || !E.truth) return;
    function on(k) { return function () { var el = W.document.querySelector('[data-live="' + k + '"]'), m = el && /-?\d+(\.\d+)?/.exec(el.textContent); return m ? Number(m[0]) : null; }; }
    function now(f) { return function () { var r = call("tlm.phone", {}); return r && r.at ? f(r) : null; }; }
    E.truth("Memory in the header", on("hmem"), now(memPct), 4, draw); E.truth("Battery's heat in the header", on("hbat"), now(function (r) { return readingValue(r.battery) ? r.battery : null; }), 1.5, draw);
    E.truth("Battery's level", on("level"), now(function (r) { return r.batt && readingValue(r.batt.level) ? r.batt.level : null; }), 1, draw);
    E.truth("Storage in use", on("disk"), now(function (r) { return r.disk && r.disk.dataTotal ? (r.disk.dataTotal - r.disk.dataFree) / r.disk.dataTotal * 100 : null; }), 1.5, draw);
  })();
  /* Allowlisted panel navigation for cross-app cmd.core deck-go requests (never executes arbitrary clicks). */
  var DECK_PANELS = {};
  Object.keys(WAS).forEach(function (k) { DECK_PANELS[k] = WAS[k]; });
  TABS.forEach(function (t) {
    DECK_PANELS[t[0].toLowerCase()] = t[2][0][0];
    DECK_PANELS[t[1].toLowerCase()] = t[2][0][0];
    t[2].forEach(function (s) {
      DECK_PANELS[s[0].toLowerCase()] = s[0];
      DECK_PANELS[s[1].toLowerCase()] = s[0];
    });
  });
  function coreDeckGo(target) {
    var k = String(target || "").trim().toLowerCase();
    var id = Object.prototype.hasOwnProperty.call(DECK_PANELS, k) ? DECK_PANELS[k] : "";
    if (!id) return false;
    show(id);
    return true;
  };
  W.coreDeckGo = coreDeckGo;
  if (W.MeridianPage && MeridianPage.provide) MeridianPage.provide("app.go", function () { return coreDeckGo; });
  W.firstPanel = firstPanel;
  W.coreView = show;
  /* long-press Core's icon: Health; "aurora" opens Aurora's conversational window inside Core (falling back to her settings panel). */
  if (W.MeridianShortcut) W.MeridianShortcut.ready({
    health: function () { W.coreView("health"); },
    heat: function () { W.coreView("heat"); },   /* Heat Guard's notification */
    knowledge: function () { W.coreView("knowledge"); },
    models: function () { W.coreView("boot"); },
    guide: function () { var G = null; try { G = MeridianPage.need("shell.guide"); } catch (e) { G = null; } if (G) G.open("start"); },
    aurora: function () {
      if (W.MeridianAurora && typeof W.MeridianAurora.open === "function" && (!W.MeridianAurora.enabled || W.MeridianAurora.enabled())) W.MeridianAurora.open();
      else W.coreView("aurora");
    }
  });
  W.coreMode = function (m) { mode = m === "adv" ? "adv" : "ez"; draw(); };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window === "undefined" ? globalThis : window);
