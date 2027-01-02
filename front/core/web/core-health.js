/* CORE_HEALTH  core-health.js: Core's Health page. What Core can repair it repairs by itself; the page shows only what waits
   for the owner, one line each, and what Core works on now. Small notes stay out of sight: they are counted in one line,
   Aurora knows them all (care/health meridian-health.js reads the same record), and one tap lists them.
     CoreHealth.page(s, o) -> html      s = health.state; o = { mode, staged, busy, startBtn(method, label) }
     CoreHealth.sort(s) -> { you, core, info }   who each finding is for (the record's "who", care/health SelfCheck.who) */
(function (W) {
  "use strict";
  if (W.CoreHealth) return;
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function btn(attrs, text, pri) { return '<button type="button" class="tw-b' + (pri ? " pri" : "") + '" ' + attrs + ">" + esc(text) + "</button>"; }
  function bare(t) { return String(t || "").trim().replace(/\.$/, ""); }
  function sort(s) {
    var r = { you: [], core: [], info: [] };
    (s && s.items || []).forEach(function (it) { r[it.who === "core" || it.who === "info" ? it.who : it.who === "you" || Number(it.level) >= 2 ? "you" : "info"].push(it); });
    return r;
  }
  /* the one button of a line: what the owner does about it */
  function main(it) {
    if (it.busy) return "";
    if (it.id === "termux-missing" || it.id === "termuxapi") return btn('data-termux-install="1"', "Set up", true);
    if (it.id === "termuxperm") return btn('data-permit="1"', "Allow", true);
    if (it.id === "crash") return btn('data-repair="crash"', "Seen");
    if (/^portmodel:/.test(it.id)) return btn('data-go="boot"', "Choose", true);
    if (it.fix != null) return btn('data-repair="' + esc(it.id) + '"', "Repair", true);
    if (/Self-Test/.test(it.where || "")) return btn('data-go="selftest"', "Test");
    return it.where === "setup" ? btn('data-go="setup"', "Setup") : "";
  }
  function line(it, dot, parked) {
    var body = it.why ? "<p>" + esc(it.why) + "</p>" : "", l = it.last;
    if (it.fix) body += "<p><b>Repair does:</b> " + esc(bare(it.fix)) + ".</p>";
    else if (it.where && it.where !== "setup" && !/^Ask Aurora/.test(it.where)) body += "<p><b>Where:</b> " + esc(bare(it.where)) + ".</p>";
    if (l && l.note) body += "<p><b>Last try:</b> " + esc(bare(l.note)) + ".</p>";
    /* what a finding offers: see the record itself, ask her with one tap (nothing to copy by hand), put it away */
    var ev = seen[it.id];
    if (ev) body += '<div class="u-ev" data-ev="' + esc(it.id) + '">' + (ev.busy ? '<p role="status">Reading what happened…</p>' : "<pre>" + esc(ev.text) + "</pre>" + '<div class="tw-acts">' + btn('data-ev-copy="' + esc(it.id) + '"', ev.copied ? "Copied" : "Copy") + ((MeridianPage.need("google.give") || { button: function () { return ""; } }).button({ id: "health." + it.id, cls: "tw-b", what: "the record of this finding", ideas: ["ask", "docs"], text: function () { return ev.text; } })) + "</div>") + "</div>";
    if (!parked) body += '<div class="tw-acts">' + btn('data-ev-open="' + esc(it.id) + '"', ev && !ev.busy ? "Close the record" : "Investigate") + btn('data-ev-ask="' + esc(it.id) + '"', "Ask Aurora") + (it.where === "setup" ? btn('data-go="setup"', "Open Setup") : "") + btn('data-leave="' + esc(it.id) + '"', /^portmodel:/.test(it.id) ? "Not needed" : "Hide for a day") + "</div>";
    return W.CoreFold.row({ id: "h:" + it.id, dot: dot, title: bare(it.title || it.id), aside: it.busy ? bare(it.busy.step) || "working" : "", act: parked ? "" : main(it), body: body });
  }
  /* the records the owner opened: id -> { busy, text, copied } */
  var seen = {};
  function part(title, list, dot) { return list.length ? '<div class="tw-t">' + esc(title) + "</div>" + list.map(function (it) { return line(it, dot); }).join("") : ""; }
  function page(s, o) {
    var g = sort(s), left = s.left || [], self = o.mode === "write", n = g.you.length, notes = g.info.length + left.length;
    var head = n ? (n === 1 ? "One thing needs you" : n + " things need you") : "Nothing needs you";
    var under = g.core.length ? (g.core.length === 1 ? "Core works on one more by itself." : "Core works on " + g.core.length + " more by itself.") : n ? "" : "Everything Core checks works.";
    var h = '<div class="u-box u-verdict"><i class="u-dot ' + (n ? "warn" : "ok") + '"></i><div><b>' + head + "</b>" + (under ? "<span>" + under + "</span>" : "") + "</div>" + btn('data-health-refresh="1"', "Look again") + "</div>";
    h += part("For you", g.you, "warn") + part("Core is on it", g.core, "run");
    if (notes) h += W.CoreFold.row({ id: "h:notes", dot: "", title: notes === 1 ? "One small note" : notes + " small notes", aside: "Aurora knows them",
      body: g.info.map(function (it) { return line(it, ""); }).join("") + left.map(function (it) { return line(it, "", true); }).join("") });
    h += '<div class="u-ask"><div><b>Core repairs by itself</b><span>' + (self ? "It repairs what it knows, at most three times a day each, and never deletes your files." : "It only tells you. You tap Repair.") + "</span></div>"
      + '<button type="button" class="u-sw' + (self ? " on" : "") + '" role="switch" aria-checked="' + self + '" aria-label="Core repairs by itself" data-mode="' + (self ? "read" : "write") + '"><i></i></button></div>';
    if (o.staged) h += '<div class="u-note">This changes on Save &amp; Exit.</div>';
    return h + '<div class="tw-acts">' + o.startBtn("diagnostics.run", "Save a full report") + "</div>";
  }
  W.CoreHealth = { page: page, sort: sort, record: function (id, v) { if (v === null) delete seen[id]; else if (v) seen[id] = v; return seen[id]; } };
})(typeof window === "undefined" ? globalThis : window);
