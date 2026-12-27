/* MeridianWhatsNew: the first open after an update shows one card with up to three highlights of this version, once.
   The card's words come from whatsnew.json, which the build makes from docs/highlights/<version>.md, the same file the
   release uses (tools/build/whatsnew_card.py, tools/build/build-app.sh); a version without highlights shows nothing. The very first
   open of the app only remembers the version: there was no update. */
(function (W) {
  "use strict";
  if (W.MeridianWhatsNew) return;
  var KEY = "meridian.whatsnew.seen";
  /* read once is read in all five apps: the version is kept in Core's shared data too */
  function shared(v) { try { var d = W.MeridianData; if (!d) return null; if (v) { d.put("aurora", "whatsnew", v); return v; } return String(d.get("aurora", "whatsnew") || "") || null; } catch (e) { return null; } }
  function store() { try { return W.localStorage || null; } catch (e) { return null; } }
  /* open: true while the card lies over the page, null until it is known whether it will (Aurora waits for both) */
  /* what to do with the card: null nothing, "" remember the version without showing, else the card to show */
  function decide(card, seen) {
    if (!card || !card.version) return null;
    if (seen === card.version) return null;
    if (seen == null) return "";
    return card.lines && card.lines.length ? card : "";
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function html(card) {
    return '<div class="mwn-card" role="dialog" aria-label="What is new"><b class="mwn-t">New in ' + esc(card.version) + '</b><ul>'
      + card.lines.slice(0, 3).map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + '</ul><button type="button" class="mwn-x">Got it</button></div>';
  }
  function show(card) {
    var D = W.document; if (!D || !D.body) return;
    if (!D.getElementById("mwn-css")) {
      var st = D.createElement("style"); st.id = "mwn-css";
      st.textContent = "#mwn{position:fixed;left:12px;right:12px;top:calc(76px + env(safe-area-inset-top));z-index:2147481000}"
        + ".mwn-card{padding:14px 16px 12px 18px;background:var(--mf-panel,var(--th-panel,#0e121c));color:var(--mf-fg,var(--th-text,#eef1f8));border:1px solid var(--mf-line,rgba(255,255,255,.12));position:relative}"
        + ".mwn-card:before{content:'';position:absolute;left:0;top:0;width:3px;height:70%;background:var(--mf-a,var(--th-accent,#4fd1ff));box-shadow:0 0 10px var(--mf-a,var(--th-accent,#4fd1ff))}"
        + ".mwn-t{display:block;font-size:14px;margin-bottom:6px;color:var(--mf-a,var(--th-accent,#4fd1ff))}.mwn-card ul{margin:0 0 10px;padding-left:18px;font-size:13px;line-height:1.4}"
        + ".mwn-x{min-height:40px;padding:0 16px;border:1px solid var(--mf-line,rgba(255,255,255,.2));background:transparent;color:inherit}";
      D.head.appendChild(st);
    }
    var box = D.createElement("div"); box.id = "mwn"; box.innerHTML = html(card);
    D.body.appendChild(box); W.MeridianWhatsNew.open = true;
    box.querySelector(".mwn-x").addEventListener("click", function () { box.remove(); W.MeridianWhatsNew.open = false; shared(card.version); });
  }
  function start() {
    if (typeof W.fetch !== "function") { W.MeridianWhatsNew.open = false; return; }
    W.fetch("whatsnew.json").then(function (r) { return r && r.ok ? r.json() : null; }).then(function (card) {
      var ls = store(), seen = null; try { seen = ls ? ls.getItem(KEY) : null; } catch (e) { }
      var d = decide(card, seen); if (d === null) return;
      try { if (ls) ls.setItem(KEY, card.version); } catch (e) { }
      if (d && shared() !== card.version) show(d);
    }).catch(function () { }).then(function () { if (W.MeridianWhatsNew.open === null) W.MeridianWhatsNew.open = false; });
  }
  W.MeridianWhatsNew = { decide: decide, html: html, start: start, open: null };
  if (W.document && W.document.readyState === "complete") setTimeout(start, 1500); else if (W.addEventListener) W.addEventListener("load", function () { setTimeout(start, 1500); });
})(typeof window !== "undefined" ? window : globalThis);
