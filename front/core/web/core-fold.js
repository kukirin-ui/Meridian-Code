/* CORE_FOLD  core-fold.js: one drawer for every list on Core's page (a problem of Health, the model files, the adapters of a
   model). Closed it is one line: a dot, a name, a few words. Open it shows the rest. What is open stays open over a redraw.
     CoreFold.row({ id, dot: ok|warn|bad|run|"", title, aside, act, body, open }) -> html
        act   html of the one button that stands on the line itself, also when it is closed
        open  true: open until the owner closes it
     CoreFold.click(b) -> bool       a tap on a drawer's line; the caller draws again */
(function (W) {
  "use strict";
  if (W.CoreFold) return;
  var open = {};
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function row(o) {
    var is = Object.prototype.hasOwnProperty.call(open, o.id) ? open[o.id] : !!o.open;
    return '<section class="u-fold' + (is ? " is-open" : "") + '"><div class="u-fold-line"><button type="button" class="u-fold-head" data-fold="' + esc(o.id) + '" data-fold-was="' + (is ? 1 : 0) + '" aria-expanded="' + is + '">'
      + '<i class="u-dot ' + esc(o.dot || "") + '"></i><b>' + esc(o.title) + "</b>" + (o.aside ? "<span>" + esc(o.aside) + "</span>" : "") + '<em aria-hidden="true">›</em></button>' + (o.act || "") + "</div>"
      + (is ? '<div class="u-fold-body">' + (o.body || "") + "</div>" : "") + "</section>";
  }
  function click(b) {
    if (!b.hasAttribute("data-fold")) return false;
    open[b.getAttribute("data-fold")] = b.getAttribute("data-fold-was") !== "1"; return true;
  }
  W.CoreFold = { row: row, click: click };
})(typeof window === "undefined" ? globalThis : window);
