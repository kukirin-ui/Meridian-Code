/* meridian-rest.js: only the app the owner looks at works. When another Meridian app comes to the front, this one says whether it
   may rest; then Android closes its screen and its memory is free (front/shell Rest.java). What it did in the open stays: its
   services, Core's jobs, the models. When it is opened again the last picture of it stands there at once and the page comes back
   under it at the same place, with what was typed.
     window.MeridianRest
       hold(fn)    a part of the page that may be in the middle of something: fn() gives the reason in words, or ""
       state()     { may, why, place }: asked by Android when the app is left
       why()       what keeps it awake now, "" when nothing
   Android's side is window.MeridianRestHost: place() what to go back to ("" for a fresh start), ready() the page stands. */
(function (W) {
  "use strict";
  var D = W.document, H = W.MeridianRestHost, holds = [], KEEP_CHARS = 20000;

  function hold(fn) { if (typeof fn === "function") holds.push(fn); }
  function why() {
    var i, r;
    for (i = 0; i < holds.length; i++) { try { r = holds[i](); } catch (e) { r = "a part of the page did not say whether it is done"; } if (r) return String(r); }
    try { var S = W.MeridianSteps; if (S && S.current && S.current()) return "a task is running"; } catch (e) { }
    try { var J = W.MeridianJobs; if (J && J.running && J.running() > 0) return "Core is working for this page"; } catch (e) { }
    var p = D.querySelectorAll("input[type=password]"); for (i = 0; i < p.length; i++) if (p[i].value) return "a password stands in a field";   /* never written down, so it stays here */
    var m = D.querySelectorAll("audio,video"); for (i = 0; i < m.length; i++) if (!m[i].paused && !m[i].ended && !m[i].muted) return "something is playing";
    return "";
  }

  /* ---------- the place: the open tab, how far down, what was typed ---------- */
  function tabs() { var n = D.querySelector("nav.mf-nav") || D.querySelector("nav"); return n ? Array.prototype.slice.call(n.querySelectorAll("button")) : []; }
  function shown(e) { return !!(e && e.getClientRects().length); }
  function scroller() {
    var best = null, all = D.querySelectorAll(".winbody,.x-main,main,#msgs,[data-scroll]"), i;
    for (i = 0; i < all.length; i++) if (shown(all[i]) && all[i].scrollHeight > all[i].clientHeight + 4 && all[i].scrollTop > 0) best = all[i];
    return best;
  }
  function path(e) { if (!e) return ""; return e.id ? "#" + e.id : e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/)[0] : e.tagName.toLowerCase(); }
  function place() {
    var o = { tab: -1, top: 0, at: "", typed: {} }, n = 0;
    tabs().forEach(function (b, i) { if (b.classList.contains("on") || b.getAttribute("aria-current") === "page" || b.getAttribute("aria-selected") === "true") o.tab = i; });
    var s = scroller(); if (s) { o.top = Math.round(s.scrollTop); o.at = path(s); }
    Array.prototype.forEach.call(D.querySelectorAll("textarea[id],input[id]"), function (f) {
      if (f.tagName === "INPUT" && !/^(text|search|url|)$/.test(f.getAttribute("type") || "")) return;
      if (!shown(f) || !f.value || f.value === f.defaultValue || n + f.value.length > KEEP_CHARS) return;
      n += f.value.length; o.typed[f.id] = f.value;
    });
    return o;
  }
  function state() { var w = why(), o = { may: !w, why: w, place: null }; try { o.place = place(); } catch (e) { o.may = false; o.why = "its place could not be read"; } return JSON.stringify(o); }

  function back(o) {
    var t = tabs(), b = t[o.tab];
    if (b && !b.classList.contains("on")) b.click();
    W.requestAnimationFrame(function () {
      Object.keys(o.typed || {}).forEach(function (id) {
        var f = D.getElementById(id); if (!f || f.value) return;
        f.value = String(o.typed[id]); f.dispatchEvent(new W.Event("input", { bubbles: true }));
      });
      if (o.top > 0 && o.at) { var s = D.querySelector(o.at); if (s) s.scrollTop = o.top; }
      stands();
    });
  }
  /* two frames later the page is really on the screen: the picture over it may go */
  function stands() { W.requestAnimationFrame(function () { W.requestAnimationFrame(function () { try { if (H && H.ready) H.ready(); } catch (e) { } }); }); }
  function wake() {
    var o = null; try { o = JSON.parse(String(H && H.place ? H.place() : "") || "null"); } catch (e) { o = null; }
    if (o) { try { back(o); return; } catch (e) { } }
    stands();
  }
  if (D.readyState === "complete") wake(); else W.addEventListener("load", function () { wake(); });

  W.MeridianRest = { hold: hold, why: why, state: state, place: place, back: back };
})(window);
