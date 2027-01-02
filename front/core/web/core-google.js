/* CORE_GOOGLE  core-google.js: GleGoo on Core's Apps page. GleGoo is the one app that speaks with Google, and it is no member of
   the family: it cannot see the other apps. What it may do is decided here, one rule for each of Google's services (core/google).
     CoreGoogle.page(state) -> html        the box: is it here, may anything leave, the rule of each service in its group, what left last
     CoreGoogle.click(b, call) -> null | { note }   a tap on a rule (Core asks the owner in its own window) or on Open */
(function (W) {
  "use strict";
  if (W.CoreGoogle) return;
  var PKG = "com.meridian.glegoo", open = "", group = "";
  var GROUPS = [["gemini", "Gemini", "Google's model: what you write to it and lay beside it."], ["yours", "Your Google", "Mail, files, days, places and your home."], ["make", "To build with", "Manuals, colors, icons and screens for apps."], ["cloud", "Google Cloud", "For programmers. One rule for all of it."]];
  var RULES = [["off", "Off", "Nothing goes there."], ["ask", "Ask me", "You see every request before it leaves."], ["read", "Read freely", "Reading needs no question. A change or a deletion is always asked."]];
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function word(r) { return RULES.filter(function (x) { return x[0] === r; })[0] || RULES[1]; }
  function size(n) { n = Number(n) || 0; return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
  function clock(ms) { var d = new Date(Number(ms) || 0), p = function (n) { return (n < 10 ? "0" : "") + n; }; return p(d.getDate()) + "." + p(d.getMonth() + 1) + ". " + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function page(s) {
    if (!s || !s.services) return "";
    var h = '<div class="u-box u-app"><h3>GleGoo</h3><div class="u-note">The one app that speaks with Google. It cannot see Chat, Parallel, Gaming, NullCloud or your models. What passes between them goes through here.</div>';
    if (!s.online) h += '<div class="u-note">Offline by your choice. Nothing goes to Google, whatever stands below.</div>';
    function one(x) {
      return '<button type="button" data-goog="' + esc(x.id) + '" aria-expanded="' + (open === x.id) + '"><b>' + esc(x.name) + "</b><span>" + word(x.rule)[1] + "</span></button>"
        + (open === x.id ? '<div class="u-note">' + esc(x.about) + " " + word(x.rule)[2] + '</div><div class="tw-acts">' + RULES.map(function (r) {
          return '<button type="button" class="tw-b' + (r[0] === x.rule ? " pri" : "") + '" data-goog-rule="' + r[0] + '" data-of="' + esc(x.id) + '" aria-pressed="' + (r[0] === x.rule) + '">' + r[1] + "</button>"; }).join("") + "</div>" : "");
    }
    /* Gemini and Google Cloud are one rule each; the others open as a group first, so that the box stays one look */
    h += '<div class="u-menu">' + GROUPS.map(function (g) {
      var l = s.services.filter(function (x) { return x.group === g[0]; }); if (!l.length) return "";
      if (g[0] === "gemini") return one({ id: "gemini", name: g[1], about: g[2], rule: l[0].rule }) + one({ id: "meridian", name: "Your Meridian", about: "What GleGoo may use of Meridian: the Fixer, the Sandbox, Media, the Lab, the Translator and the library.", rule: s.meridian || "ask" });
      if (g[0] === "cloud") return one({ id: g[0], name: g[1], about: g[2], rule: l[0].rule });
      var off = l.filter(function (x) { return x.rule === "off"; }).length;
      return '<button type="button" data-goog-group="' + g[0] + '" aria-expanded="' + (group === g[0]) + '"><b>' + g[1] + "</b><span>" + l.length + " services" + (off ? ", " + off + " off" : "") + "</span></button>" + (group === g[0] ? '<div class="u-menu">' + l.map(one).join("") + "</div>" : "");
    }).join("") + "</div>";
    var l = s.seen || [];
    if (l.length) h += '<ul class="u-steps">' + l.slice(0, 5).map(function (x) {
      var n = s.services.filter(function (y) { return y.id === x.service; })[0];
      return '<li class="' + (x.end === "sent" ? "ok" : "wait") + '"><b>' + esc((n ? n.name : "Google") + ": " + String(x.tool).replace(/_/g, " ")) + "</b><span>" + esc(clock(x.at)) + "</span><i>"
        + (x.end === "sent" ? esc(size(x.out)) + " left the phone, " + esc(size(x.in)) + " came back." : x.end === "refused" ? "Not sent: you or a rule said no." : "It did not go through.") + "</i></li>";
    }).join("") + "</ul>";
    var k = s.kept || [], open1 = s.keptOpen;
    h += '<div class="u-menu"><button type="button" data-gkept aria-expanded="' + !!shelf + '"><b>Kept from Google</b><span>' + (k.length ? k.length + (k.length === 1 ? " piece" : " pieces") + ", on this phone" : "Nothing yet") + "</span></button></div>";
    if (shelf) h += '<div class="u-note">What you did in GleGoo stays here without the internet. What came from your mail and files is marked private: no model looks there.</div>' + (k.length ? k.slice(0, 40).map(function (x) {
      return '<div class="u-menu"><button type="button" data-gkeep="' + esc(x.id) + '" aria-expanded="' + (open1 && open1.id === x.id) + '"><b>' + esc(x.title) + "</b><span>" + esc(x.from) + (x["private"] ? ", private" : "") + "</span></button>"
        + (open1 && open1.id === x.id ? '<div class="u-ev"><pre>' + esc(open1.text || open1.why) + '</pre></div><div class="tw-acts"><button type="button" class="tw-b" data-gdrop="' + esc(x.id) + '">Remove</button></div>' : "") + "</div>"; }).join("") : "");
    return h + (s.installed ? '<div class="tw-acts"><button type="button" class="tw-b pri" data-goog-open="1">Open GleGoo</button></div>' : '<div class="u-note">GleGoo is not on this phone.</div>') + "</div>";
  }
  var shelf = false, shown = null;
  /* the rows of what GleGoo made, asked of Core each time the page is drawn */
  function kept(s, call) { var r = call("google.kept", { op: "list" }); s.kept = r && r.rows || []; s.keptOpen = shown; return s; }
  function click(b, call) {
    if (b.hasAttribute("data-gkept")) { shelf = !shelf; shown = null; return { note: "" }; }
    if (b.hasAttribute("data-gkeep")) { var kid = b.getAttribute("data-gkeep"); shown = shown && shown.id === kid ? null : Object.assign({ id: kid }, call("google.kept", { op: "get", id: kid }) || { why: "Core did not answer." }); return { note: "" }; }
    if (b.hasAttribute("data-gdrop")) { var gone = call("google.kept", { op: "drop", id: b.getAttribute("data-gdrop") }); shown = null; return { note: gone && gone.rows ? "" : gone && gone.why || "Core did not answer." }; }
    if (b.hasAttribute("data-goog-rule")) {
      var r = call("google.rule", { service: b.getAttribute("data-of"), rule: b.getAttribute("data-goog-rule") });
      return { note: r && r.services ? "" : (r && r.why) || "Core did not answer." };
    }
    if (b.hasAttribute("data-goog-group")) { var gr = b.getAttribute("data-goog-group"); group = group === gr ? "" : gr; open = ""; return { note: "" }; }
    if (b.hasAttribute("data-goog")) { var id = b.getAttribute("data-goog"); open = open === id ? "" : id; return { note: "" }; }
    if (b.hasAttribute("data-goog-open")) {
      try { var A = W.MeridianApps, said = A ? String(A.open(PKG, "home")) : "This page has no way to open another app."; return { note: said === "ok" ? "" : said }; }
      catch (e) { return { note: "GleGoo did not open: " + (e && e.message || e) }; }
    }
    return null;
  }
  W.CoreGoogle = { page: page, kept: kept, click: click };
})(typeof window === "undefined" ? globalThis : window);
