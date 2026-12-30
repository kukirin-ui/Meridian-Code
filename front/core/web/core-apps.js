/* CORE_APPS  core-apps.js: Meridian's other apps on Core's page. They are not a setting: they stand under the header on every
   page, each with its picture, its name and what it does now, and a tap opens it. What a tile says comes from Core's roster
   (care/maintenance): installed or not, in step with this Core or not, and what Core keeps it at work for.
     CoreApps.rail(roster) -> html      the row under the header (roster null: not read yet)
     CoreApps.page(roster, why) -> html each app with its version and, when something is wrong, the reason
     CoreApps.state(app) -> [dot, word]
     CoreApps.click(b) -> null | { note, page }   a tap on an app */
(function (W) {
  "use strict";
  if (W.CoreApps) return;
  /* the family in the order of the rail: id, name, icon (front/theme MERIDIAN_ICONS), package, what it is for */
  var APPS = [
    ["chat", "Chat", "chat", "com.meridian.chat", "Talk with the models on this phone."],
    ["parallel", "Parallel", "console", "com.meridian.parallel", "Build and repair code, and keep the library."],
    ["gaming", "Gaming", "game", "com.meridian.shell.gaming", "Speed, heat and a profile for each game."],
    ["nullcloud", "NullCloud", "library", "com.meridian.nullcloud", "Read, sum up and keep pages and files."]
  ];
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function icon(id) {
    var s = W.MERIDIAN_ICONS && W.MERIDIAN_ICONS.lucide, d = s && s.icons[id]; if (!d) return "";
    return '<svg viewBox="' + s.viewBox + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  }
  /* the dot's colour and the word beside it, from what Core knows */
  function state(a) {
    if (!a) return ["", "Checking"];
    if (a.status === "MISSING") return ["", "Not installed"];
    if (a.works) return ["run", "Working"];
    if (a.status === "REGISTERED") return /^updated after/.test(a.why || "") ? ["ok", "Updated"] : ["warn", "Open it once"];   /* it works; it was only not opened since */
    if (a.status === "STALE") return ["warn", /release .* while Core/.test(a.why || "") ? "Needs update" : "Open it once"];
    if (a.status === "DEGRADED") return ["bad", "Needs a look"];
    if (a.status === "ACTIVE") return ["ok", "Open"];
    return a.status === "IDLE" ? ["ok", "Ready"] : ["", "Not known"];
  }
  /* what is wanted most of each app: its shortcuts on Core's ring. The names are the app's own (its MeridianShortcut table) */
  var AT = { chat: [["home", "Talk"], ["newchat", "New chat"], ["aurora", "Aurora"]], parallel: [["fixer", "Fixer"], ["coder", "Coder"], ["media", "Media"], ["labs", "Android Lab"], ["console", "Console"]],
    gaming: [["system", "Profiles"], ["battery", "Battery"], ["hardware", "Hardware"], ["tools", "Tools"]], nullcloud: [["read", "Read a page"], ["library", "Library"], ["studio", "Studio"], ["radar", "Morning radar"]] };
  function of(r, id) { return r && r.apps ? r.apps[id] || null : null; }
  function rail(r) {
    return APPS.map(function (x) {
      var s = state(of(r, x[0]));
      return '<button type="button" data-app-open="' + x[0] + '" aria-label="Open ' + x[1] + ", " + s[1] + '">' + icon(x[2]) + "<b>" + x[1] + '</b><span><i class="u-dot ' + s[0] + '"></i>' + s[1] + "</span></button>";
    }).join("") + '<button type="button" class="u-apps-all" data-go="apps" aria-label="More about the apps"><em aria-hidden="true">›</em></button>';
  }
  function page(r, why) {
    if (!r) return '<div class="u-box"><h3>Apps</h3><div class="u-note">' + esc(why || "Checking the apps") + "</div></div>";
    return APPS.map(function (x) {
      var a = of(r, x[0]) || { status: "MISSING" }, s = state(a), fine = s[0] === "ok", gone = a.status === "MISSING";
      return '<div class="u-box u-app"><div class="u-app-top">' + icon(x[2]) + "<div><b>" + x[1] + "</b><span>" + esc(x[4]) + '</span></div><p><i class="u-dot ' + s[0] + '"></i>' + esc(s[1]) + (a.version ? "<small>" + esc(a.version) + "</small>" : "") + "</p></div>"
        + (a.works ? '<div class="u-note">' + esc(a.works) + "</div>" : fine || gone || !a.why ? "" : '<div class="u-note">' + esc(String(a.why).charAt(0).toUpperCase() + String(a.why).slice(1)) + ".</div>")
        + (gone ? '<div class="u-note">Install it from Meridian\'s release page, with the same version as Core.</div>' : '<div class="tw-acts"><button type="button" class="tw-b pri" data-app-open="' + x[0] + '">Open ' + x[1] + "</button></div>") + "</div>";
    }).join("");
  }
  function click(b) {
    if (!b.hasAttribute("data-app-open")) return null;
    var id = b.getAttribute("data-app-open"), x = APPS.filter(function (a) { return a[0] === id; })[0], A = W.MeridianApps; if (!x) return { note: "" };
    try {
      if (A && !A.installed(x[3])) return { note: x[1] + " is not on this phone.", page: "apps" };
      var said = A ? String(A.open(x[3], b.getAttribute("data-app-at") || "home")) : "This page has no way to open another app.";
      return { note: said === "ok" ? "" : said };
    } catch (e) { return { note: x[1] + " did not open: " + (e && e.message || e) }; }
  }
  W.CoreApps = { AT: AT, icon: icon, of: of, rail: rail, page: page, state: state, click: click, APPS: APPS };
})(typeof window === "undefined" ? globalThis : window);
