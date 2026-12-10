/* The Tweaks page scheme. One set of parts for every app: header, section bar, sub-tabs, titles, rows, controls.
   Every text argument is escaped here. A control, a tail, an attribute string and acts() html are HTML the caller built. */
(function (W) {
  "use strict";
  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) {
      return c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;";
    });
  }
  function pair(it) { return Array.isArray(it) ? [it[0], it[1]] : [it, it]; }
  function buttons(items, on, attr, tab, extra) {
    return (items || []).map(function (it) {
      var p = pair(it), id = p[0], label = p[1], selected = String(id) === String(on);
      return '<button type="button"' + (extra ? " " + extra : "") + (attr ? " " + attr + '="' + esc(id) + '"' : "") + ' class="' + (selected ? "on" : "") + '"' + (tab ? ' role="tab" aria-selected="' + selected + '"' : "") + ">" + esc(label) + "</button>";
    }).join("");
  }
  function title(t, aside, tail) {
    return '<div class="tw-t"><b>' + esc(t) + "</b>" + (aside ? "<span>" + esc(aside) + "</span>" : "") + (tail || "") + "</div>";
  }
  function row(name, sentence, control, key) {
    return '<div class="tw-opt' + (sentence ? "" : " tight") + '"' + (key ? ' data-twk="' + esc(key) + '"' : "") + '><div class="tw-l"><b>' + esc(name) + '<em class="tw-ok">✓ saved</em></b>' + (sentence ? "<span>" + esc(sentence) + "</span>" : "") + "</div>" + (control || "") + "</div>";
  }
  function toggle(attr, on) {
    return '<label class="tw-tg"><input type="checkbox" ' + (attr || "") + (on ? " checked" : "") + "><i></i></label>";
  }
  function seg(items, on, attr, extra) {
    return '<div class="tw-seg">' + buttons(items, on, attr, false, extra) + "</div>";
  }
  function stat(text, kind) {
    return '<div class="tw-stat' + (kind && kind !== "ok" ? " " + esc(kind) : "") + '">' + esc(text) + "</div>";
  }
  function pre(text) { return '<pre class="tw-pre">' + esc(text) + "</pre>"; }
  function empty(t, sentence) {
    return '<div class="tw-empty"><b>' + esc(t) + "</b><span>" + esc(sentence || "") + "</span></div>";
  }
  function acts(html) { return '<div class="tw-acts">' + (html || "") + "</div>"; }
  function finding(name, sentence, actsHtml) {
    return '<div class="tw-find"><b>' + esc(name) + "</b>" + (sentence ? "<span>" + esc(sentence) + "</span>" : "") + (actsHtml ? '<div class="tw-acts">' + actsHtml + "</div>" : "") + "</div>";
  }
  function nav(sections, on, attr, label) {
    var n = (sections && sections.length) || 1;
    return '<div class="tw-nav" role="tablist"' + (label ? ' aria-label="' + esc(label) + '"' : "") + ' style="--tw-n:' + n + '">' + buttons(sections, on, attr, true) + "</div>";
  }
  function tabs(items, on, attr, extra) {
    return '<div class="tw-tabs">' + buttons(items, on, attr, true, extra) + "</div>";
  }
  function head(t, stripHtml, leadHtml) {
    var strip = stripHtml == null ? "" : '<div class="pg-strip">' + stripHtml + "</div>";
    return '<div class="tw-hd">' + (leadHtml || "") + '<b class="tw-title">' + esc(t) + "</b>" + strip + "</div>";
  }
  function fp(t, sub, body) {
    return '<div class="tw-fp" role="dialog" aria-label="' + esc(t) + '"><div class="tw-fph"><div><b>' + esc(t) + "</b><span>" + esc(sub) + '</span></div><button type="button" class="tw-x" data-pgfpx="1" aria-label="Close">×</button></div><div class="tw-fpb2">' + (body || "") + "</div></div>";
  }
  W.MeridianTW = { esc: esc, title: title, row: row, finding: finding, toggle: toggle, seg: seg, stat: stat, pre: pre, empty: empty, acts: acts, nav: nav, tabs: tabs, head: head, fp: fp };
})(typeof window === "undefined" ? globalThis : window);
