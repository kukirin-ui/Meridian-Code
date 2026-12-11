/* Meridian family roster and command catalog (Chat, 2026-11-13). The start of the command layer, not the whole of it.
   - roster(): which of the five apps are on THIS phone, read every time (MeridianFamilyUi.status from the family shell,
     else MeridianPhone.appInstalled). Nothing assumes all five are there.
   - catalog(): the named commands Chat can really use now, per app, with ready / why-not. What is not wired says so.
     Chat keeps no copy of Gaming's settings: Gaming owns them (a change from Chat will be a request on its cmd.gaming port).
   - answer(text): the typed commands Chat answers itself (family: apps, family: commands, core: status) and the plain
     "not installed / Core missing / not commandable yet" replies; null = not handled here (chat.js sends nullcloud:).
   - promptLine(size): the live roster and the commands for the model, so it only offers apps that are installed.
   - proposals(reply): RUN_COMMAND: lines a model wrote → buttons the person taps (and confirms); the model never runs them.
   Changing anything still goes through the person's tap and Core; Termux/agent commands keep their own yes. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("shell.roster", function () { return window.MeridianRoster; });
(function () {
  "use strict";
  if (window.MeridianRoster) return;
  var APPS = [
    { id: "core", name: "Meridian Core", pkg: "com.meridian.core" },
    { id: "chat", name: "Meridian Chat", pkg: "com.meridian.chat" },
    { id: "gaming", name: "Meridian Gaming", pkg: "com.meridian.shell.gaming" },
    { id: "parallel", name: "Parallel", pkg: "com.meridian.parallel" },
    { id: "nullcloud", name: "NullCloud", pkg: "com.meridian.nullcloud" }
  ];
  var SELF = "chat";
  var ALIAS = { obitelj: "family", family: "family", apps: "family", core: "core", chat: "chat", gaming: "gaming", parallel: "parallel", nullcloud: "nullcloud" };

  function app(k) { k = String(k || "").toLowerCase(); for (var i = 0; i < APPS.length; i++) if (APPS[i].id === k || APPS[i].pkg === k) return APPS[i]; return null; }
  function yes(v) { return v === true || v === 1 || v === "1" || v === "true"; }

  /* ---- what is on this phone now */
  function coreInfo() {
    var data = false, helper = false, inst = false;
    try { data = !!window.MeridianData && String(MeridianData.available()) === "1"; } catch (e) {}
    try { if (window.MeridianAsync) helper = Number(MeridianAsync.state()) === 1; else if (window.MeridianElevate) helper = Number(MeridianElevate.state()) === 1; } catch (e) {}
    try { inst = yes(window.MeridianPhone && MeridianPhone.appInstalled && MeridianPhone.appInstalled("com.meridian.core")); } catch (e) {}
    return { installed: inst || data, data: data, helper: helper };
  }
  /* "self" | "missing" | "installed" | "connected" */
  function state(a) {
    if (a.id === SELF) return "self";
    var U = window.MeridianFamilyUi;
    if (U && U.status) { try { var s = String(U.status(a.id)); if (s === "missing" || s === "installed" || s === "connected") return s; } catch (e) {} }
    if (a.id === "core") { var c = coreInfo(); return !c.installed ? "missing" : c.data && c.helper ? "connected" : "installed"; }
    try { return yes(window.MeridianPhone && MeridianPhone.appInstalled && MeridianPhone.appInstalled(a.pkg)) ? "installed" : "missing"; } catch (e) { return "missing"; }
  }
  function roster() { return APPS.map(function (a) { var s = state(a); return { id: a.id, name: a.name, pkg: a.pkg, state: s, installed: s !== "missing" }; }); }
  function has(id) { var a = app(id); return !!a && state(a) !== "missing"; }

  /* ---- the catalog: one entry per command Chat knows, with ready and why-not */
  function catalog() {
    var c = coreInfo(), out = [];
    function add(appId, how, kind, ready, why, what) { out.push({ app: appId, how: how, kind: kind, ready: !!ready, why: ready ? "" : why, what: what }); }
    add("chat", "family: apps", "read", true, "", "which of the five apps are on this phone");
    add("chat", "family: commands", "read", true, "", "this command list");
    add("chat", "family: cluster", "read", !!window.MeridianClusterSwitch, "no cluster sheet in this app",
      "the cluster phones, which are up, and who would take which job by role (sends nothing)");
    add("core", "core: status", "read", true, "", "is Core installed, sharing data, helper running");
    add("nullcloud", "nullcloud: <action> <url>", "handoff", has("nullcloud"), "NullCloud is not installed",
      "leaves a task in NullCloud's inbox (through Core) or opens NullCloud; the result stays in NullCloud");
    add("gaming", "gaming: —", "stub", false, !has("gaming") ? "Gaming is not installed" : "Gaming's settings are changed in Gaming; Chat can only open it",
      "changing Gaming's settings from Chat: not wired yet (it will go through Core)");
    add("parallel", "parallel: —", "stub", false, !has("parallel") ? "Parallel is not installed" : "Parallel cannot be driven from Chat yet; Chat can only open it",
      "plan, build, run: not wired yet");
    return out;
  }

  /* ---- replies Chat gives itself */
  function rosterText() {
    var L = { self: "this app", missing: "not installed", installed: "installed", connected: "installed, connected to Core" };
    var r = roster(), n = r.filter(function (a) { return a.installed; }).length, c = coreInfo();
    var lines = r.map(function (a) { return "- " + a.name + ": " + L[a.state]; });
    var head = ("On this phone: " + n + " of the 5 Meridian apps.");
    var tail = !c.installed ? (("Without Meridian Core there is no system access and no shared data" + (has("nullcloud") ? ": NullCloud can only be opened." : ".")))
      : !c.helper ? ("Core is installed but its helper is not running: commands that change the system wait until you connect it.") : "";
    return head + "\n" + lines.join("\n") + (tail ? "\n\n" + tail : "");
  }
  function catalogText() {
    var list = catalog();
    return ("Commands Chat knows (type them like this):") + "\n" + list.map(function (x) {
      return "- `" + x.how + "` — " + x.what + (x.ready ? "" : " · " + ("not now: ") + x.why);
    }).join("\n") + "\n\n" + ("Nothing that changes the system is run by the model on its own: you send the command, or tap the button and confirm.");
  }
  function coreText() {
    var c = coreInfo();
    if (!c.installed) return "Meridian Core is not installed on this phone. Without it there is no system access, no shared data and no long work for the other apps.";
    return (("Meridian Core: installed · shared data " + (c.data ? "yes" : "no") + " · helper " + (c.helper ? "running" : "not running"))) + ". " + ("Core has no model of its own.");
  }
  var NL_APPS = /^\s*(which|what)\s+(meridian\s+)?apps\s+(are\s+|do\s+i\s+have\s+)?(installed|here|on\s+this\s+phone)\s*\??\s*$|^\s*koje\s+(su\s+)?(meridian\s+)?aplikacije\s+(su\s+|imam\s+)?(instalirane|tu|na\s+(ovom\s+)?telefonu)\s*\??\s*$/i;
  /* text → reply string, or null when chat.js should handle it (installed gaming:/nullcloud:, or a normal message) */
  function answer(text) {
    var t = String(text || "").trim();
    if (NL_APPS.test(t)) return rosterText();
    var m = t.match(/^(family|obitelj|apps|core|chat|gaming|parallel|nullcloud)\s*:\s*(.*)$/i);
    if (!m) return null;
    var who = ALIAS[m[1].toLowerCase()], rest = m[2].trim().toLowerCase();
    if (who === "family" || who === "chat") {
      if (/^(commands?|naredbe|help|pomo[cć]|\?)$/.test(rest)) return catalogText();
      if (/^(cluster|klaster|phones|telefoni)$/.test(rest)) {
        var CS = window.MeridianClusterSwitch;
        if (!CS || !CS.planText) return "This app has no cluster sheet.";
        try { return CS.planText(); } catch (e) { return String(e && e.message || e); }
      }
      if (!rest || /^(apps?|list|popis|aplikacije|status|installed|instalirano)$/.test(rest)) return rosterText();
      return ("No command \"") + m[1] + ": " + m[2] + ("\". Type family: commands.");
    }
    if (who === "core") return coreText();
    var a = app(who);
    if (!has(who)) return a.name + (" is not installed on this phone, so Chat did not run anything.");
    if (who === "gaming")
      return "Gaming's settings are changed in Gaming. Changing them from Chat is not wired yet (it will go through Meridian Core). Nothing ran.";
    if (who === "parallel")
      return "Parallel cannot be driven from Chat yet. Chat can only open it (an Open button under a reply, or the apps drawer). Nothing ran.";
    return null;
  }

  /* ---- for the model */
  function promptLine(size) {
    var r = roster(), c = coreInfo();
    var have = r.map(function (a) { return a.name.replace(/^Meridian /, "") + (a.state === "self" ? " (this app)" : a.installed ? "" : " NOT INSTALLED"); }).join(", ");
    if (size === "mini") return "APPS ON THIS PHONE (checked now): " + have + ". Hand off only to installed apps.";
    var cmds = catalog().filter(function (x) { return x.ready && x.kind !== "read"; }).map(function (x) { return x.how; });
    return "APPS ON THIS PHONE (checked by the app now, not assumed): " + have + "." + (!c.installed ? " Meridian Core is missing: no system access or shared data; say so if a task needs it." : !c.helper ? " Core's helper is not running: system changes wait until the user connects it." : "")
      + " Only offer or hand off to installed apps; for a missing one say plainly it is not installed."
      + (cmds.length ? " Commands the user can run: " + cmds.join("; ") + ". To propose one, end with one line RUN_COMMAND: <app>: <command> <option> (for example RUN_COMMAND: nullcloud: summary https://example.org). The user gets a Run button and confirms; never say it ran." : " No app commands are ready on this phone right now.")
      + (has("parallel") ? " Parallel cannot be commanded yet (Open button only)." : "");
  }
  var RUN_RX = /^[ \t>*_`-]*RUN_COMMAND[*_`]*\s*:\s*[*_`]*\s*([a-z]+)\s*:?\s*([^`*\n]*?)[*_`]*\s*$/i;
  /* reply → { clean, cmds: ["nullcloud: summary https://…"], refused: ["…why…"] } */
  function proposals(reply) {
    var keep = [], cmds = [], refused = [];
    String(reply || "").split("\n").forEach(function (l) {
      var m = l.match(RUN_RX);
      if (!m) { keep.push(l); return; }
      var who = String(m[1]).toLowerCase(), rest = String(m[2] || "").trim(), cmd = who + ": " + rest, a = app(who);
      if (!a || who === "chat" || who === "core") { refused.push(cmd + (" — not a known command")); return; }
      if (!has(who)) { refused.push(cmd + " — " + a.name + (" is not installed")); return; }
      var row = catalog().filter(function (x) { return x.app === who && x.kind !== "read"; })[0];
      if (!row || !row.ready) { refused.push(cmd + " — " + (row ? row.why : ("not ready"))); return; }
      if (cmds.indexOf(cmd) < 0 && cmds.length < 3) cmds.push(cmd);
    });
    return { clean: keep.join("\n").replace(/\n{3,}/g, "\n\n").trim(), cmds: cmds, refused: refused };
  }

  window.MeridianRoster = { apps: APPS, roster: roster, has: has, core: coreInfo, catalog: catalog, answer: answer, promptLine: promptLine,
    proposals: proposals, rosterText: rosterText, catalogText: catalogText };
})();
