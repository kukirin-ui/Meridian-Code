/* MERIDIAN_FRAME  meridian-frame.js: switches the family frame (meridian-frame.css) on in Chat, Gaming, Parallel and NullCloud.
   - Which frame: html[data-family] names the app; Chat → console, Gaming → hud, Parallel → workbench, NullCloud → vault.
     Core has its own UEFI page and gets none.
   - On unless the suite theme says frame "classic" (Core › Theme › Shape); it follows the theme as it changes ("meridian-theme").
   - Adds what CSS alone cannot: the light round the window (.mf-chase), its two corner brackets, the light along the header
     (.mf-run) and the window's tag ("HUD"). Pages that redraw their window get them back (a MutationObserver).
   - html.mf-still stops the lights: the app's own motion setting at "reduce", or the system asking for reduced motion.
   MeridianFrame.kind() → "hud"|…|""   MeridianFrame.on() → bool   MeridianFrame.refresh() */
(function (W) {
  "use strict";
  if (W.MeridianFrame) return;
  var D = W.document, R = D && D.documentElement;
  var KINDS = { chat: ["console", "CONSOLE"], gaming: ["hud", "HUD"], parallel: ["workbench", "WORKBENCH"], nullcloud: ["vault", "VAULT"] };
  function family() { return R && R.getAttribute ? String(R.getAttribute("data-family") || "") : ""; }
  function kind() { var k = KINDS[family()]; return k ? k[0] : ""; }
  function wanted() {
    if (!kind()) return false;
    try { var t = W.MeridianTheme && W.MeridianTheme.current ? W.MeridianTheme.current() : null; if (t && t.frame === "classic") return false; } catch (e) { }
    return true;
  }
  function still() {
    var m = R.getAttribute("data-motion");   /* "full": moves although Android asks for less motion */
    var sys = false; try { sys = !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { }
    return R.getAttribute("data-mlights") === "off" || sys && m !== "full";
  }
  function el(tag, cls, text) { var e = D.createElement(tag); e.className = cls; if (text) e.textContent = text; e.setAttribute("aria-hidden", "true"); return e; }
  function dress() {
    if (!R.hasAttribute("data-mframe")) return;
    var tag = KINDS[family()] ? KINDS[family()][1] : "";
    Array.prototype.forEach.call(D.querySelectorAll(".win"), function (w) {
      if (!w.querySelector(":scope > .mf-chase")) { w.appendChild(el("div", "mf-chase")); w.appendChild(el("i", "mf-corner tl")); w.appendChild(el("i", "mf-corner br")); }
      var top = w.querySelector(":scope > .wintop");
      if (top && !top.querySelector(".mf-tag")) top.appendChild(el("span", "mf-tag", tag));
    });
    /* Chat's page has no .win: its main part is the window, and gets the same light round its edge */
    var m = D.querySelector("#main.x-main"); if (m && !m.querySelector(":scope > .mf-chase")) m.appendChild(el("div", "mf-chase"));
    var h = D.querySelector("body > header, #app > header.x-top");
    if (h && !h.querySelector(":scope > .mf-run")) { if (W.getComputedStyle && W.getComputedStyle(h).position === "static") h.style.position = "relative"; h.appendChild(el("i", "mf-run")); }
  }
  function undress() { Array.prototype.forEach.call(D.querySelectorAll(".mf-chase,.mf-corner,.mf-tag,.mf-run"), function (e) { if (e.parentNode) e.parentNode.removeChild(e); }); }
  function refresh() {
    if (!R) return;
    if (wanted()) { R.setAttribute("data-mframe", kind()); dress(); } else { R.removeAttribute("data-mframe"); undress(); }
    if (R.classList) R.classList.toggle("mf-still", still());
  }
  /* a label is never cut: with Android's larger text the tabs' names ("HARDWARE", "SECURITY") and a window's title ran out of
     their box. All tabs of one bar get the same smaller size, a title first gives up its wide spacing. Measured only when
     the words or the width change. */
  function room(e) { var s = W.getComputedStyle(e); return e.clientWidth - (parseFloat(s.paddingLeft) || 0) - (parseFloat(s.paddingRight) || 0); }
  function wide(e) { var r = D.createRange(); r.selectNodeContents(e); return Math.max(r.getBoundingClientRect().width, e.scrollWidth > e.clientWidth ? e.scrollWidth - e.clientWidth + room(e) : 0); }   /* scrollWidth also counts a mark drawn before the words */
  function shrink(list, floor) {
    var f = 1; list.forEach(function (e) { var a = room(e), w = wide(e); if (a > 0 && w > a) f = Math.min(f, a / w); });
    if (f < 1) { f = Math.max(floor, f * 0.98); list.forEach(function (e) { e.style.setProperty("font-size", (parseFloat(W.getComputedStyle(e).fontSize) * f).toFixed(2) + "px", "important"); }); }
  }
  function fit() {
    if (!D.createRange || !W.getComputedStyle) return;
    var each = function (box, list, floor, tight) {
      var key = box.clientWidth + "|" + list.map(function (e) { return e.textContent; }).join("|");
      if (!box.clientWidth || box.mfFit === key) return;
      box.mfFit = key;
      list.forEach(function (e) { e.style.removeProperty("font-size"); if (tight) e.style.removeProperty("letter-spacing"); });
      if (tight) list.forEach(function (e) { if (wide(e) > room(e)) e.style.setProperty("letter-spacing", ".04em", "important"); });
      shrink(list, floor);
    };
    Array.prototype.forEach.call(D.querySelectorAll("nav.mf-nav"), function (n) { each(n, Array.prototype.slice.call(n.querySelectorAll("button")), 0.6, false); });
    Array.prototype.forEach.call(D.querySelectorAll(".wintop > b"), function (b) { each(b, [b], 0.7, true); });
  }
  var queued = 0;
  function soon() { if (queued) return; queued = 1; (W.requestAnimationFrame || W.setTimeout)(function () { queued = 0; if (R.hasAttribute("data-mframe")) dress(); fit(); }); }
  function boot() {
    refresh(); fit();
    if (W.addEventListener) W.addEventListener("resize", soon);
    try { if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { Array.prototype.forEach.call(D.querySelectorAll("nav.mf-nav,.wintop > b"), function (e) { e.mfFit = ""; }); soon(); }); } catch (e) { }
    try { if (W.MutationObserver && D.body) new W.MutationObserver(soon).observe(D.body, { childList: true, subtree: true }); } catch (e) { }
    try { if (W.MutationObserver) new W.MutationObserver(function () { if (R.classList) R.classList.toggle("mf-still", still()); }).observe(R, { attributes: true, attributeFilter: ["data-motion", "data-mlights"] }); } catch (e) { }
  }
  if (W.addEventListener) W.addEventListener("meridian-theme", refresh);
  /* I7 the app's own mark in its header, the one place for all apps: its icon, img/apps/<app>.webp (the family's icons
     every app already carries; tools/gen/art.py makes them from each launcher art). The same picture in the dark and the
     light theme. app: chat, parallel, gaming, nullcloud or core; cls: the app's own class for the size */
  function mark(app, cls) {
    app = /^(chat|parallel|gaming|nullcloud|core)$/.test(String(app)) ? String(app) : "chat";
    return '<img class="' + (cls ? String(cls).replace(/[^a-z0-9 _-]/gi, "") + " " : "") + 'mf-appmark" src="img/apps/' + app + '.webp" alt="" draggable="false">';
  }
  W.MeridianFrame = { kind: kind, on: function () { return !!(R && R.hasAttribute("data-mframe")); }, refresh: refresh, mark: mark };
  if (D && D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else if (D) boot();
})(window);
