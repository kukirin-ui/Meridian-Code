/* Meridian Family shell v14, runtime part. Shared by Chat, Gaming, Parallel and NullCloud: each page includes this one
   file (front/<app>/web/assets.json "include") after setting window.__FAM_APP in a small script of its own.
   1. In-app dialogs: Android WebView ignores window.confirm() (always "no") and window.prompt() (always null)
      unless the host app answers them, and none of the five shells do. mfConfirm / mfPrompt replace them.
   2. A tap on a button while a text field has focus must reach the button (the keyboard closing used to move
      the layout between finger-down and finger-up, so the first tap was lost).
   3. Pinch zoom inside the card (Gaming, NullCloud, Chat; Parallel has its own) and a persisted text scale.
   4. Short labels for the bottom bar. */
(function () {
  "use strict";
  var APP = window.__FAM_APP || "app";
  var doc = document, root = doc.documentElement;
  function $(s, r) { return (r || doc).querySelector(s); }
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------- 1. dialogs ---------- */
  var dlgOpen = null;
  function dialog(opts) {
    return new Promise(function (resolve) {
      if (dlgOpen) { try { dlgOpen(null); } catch (e) {} }
      var veil = el("div", "mf-veil"), box = el("div", "mf-dlg");
      box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
      var msg = el("p", "mf-msg", opts.message); box.appendChild(msg);
      var input = null;
      if (opts.input) {
        input = el("input", "mf-in"); input.type = "text"; input.value = opts.value || "";
        input.autocapitalize = "off"; input.autocomplete = "off"; input.spellcheck = false; input.enterKeyHint = "done";
        box.appendChild(input);
      }
      var row = el("div", "mf-row");
      var no = el("button", "mf-btn", opts.cancel || "Cancel"); no.type = "button";
      var yes = el("button", "mf-btn mf-yes" + (opts.danger ? " mf-danger" : ""), opts.ok || "OK"); yes.type = "button";
      row.appendChild(no); row.appendChild(yes); box.appendChild(row); veil.appendChild(box);
      var done = false;
      function finish(v) {
        if (done) return; done = true; dlgOpen = null;
        try { veil.remove(); } catch (e) {}
        try { if (window.MeridianPhone && MeridianPhone.hideKeyboard) MeridianPhone.hideKeyboard(); } catch (e) {}
        resolve(v);
      }
      dlgOpen = finish;
      no.onclick = function () { finish(opts.input ? null : false); };
      yes.onclick = function () { finish(opts.input ? input.value : true); };
      veil.addEventListener("click", function (ev) { if (ev.target === veil) finish(opts.input ? null : false); });
      box.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape") finish(opts.input ? null : false);
        if (ev.key === "Enter" && input) { ev.preventDefault(); finish(input.value); }
      });
      doc.body.appendChild(veil);
      setTimeout(function () { try { (input || yes).focus(); if (input) input.select(); } catch (e) {} }, 30);
    });
  }
  window.mfConfirm = function (message, o) { o = o || {}; return dialog({ message: String(message), ok: o.ok || "OK", cancel: o.cancel || "Cancel", danger: !!o.danger }); };
  window.mfPrompt = function (message, value, o) { o = o || {}; return dialog({ message: String(message), input: true, value: value == null ? "" : String(value), ok: o.ok || "OK", cancel: o.cancel || "Cancel" }); };

  /* ---------- 2. taps that must not be lost ---------- */
  function isText(n) { return !!n && /^(INPUT|TEXTAREA)$/.test(n.tagName) && !/^(checkbox|radio|button|submit)$/.test(n.type || ""); }
  function pressable(t) { return t && t.closest ? t.closest("button, .btn, .ghost, .ico, .chip, a[href], summary, [role=button], nav button") : null; }
  function keepFocus(ev) {
    var a = doc.activeElement;
    if (!isText(a)) return;
    var b = pressable(ev.target);
    if (!b || isText(ev.target)) return;
    ev.preventDefault();                      /* keeps the text field focused until the click has been delivered */
  }
  doc.addEventListener("pointerdown", keepFocus, true);
  doc.addEventListener("mousedown", keepFocus, true);
  doc.addEventListener("click", function (ev) {
    var a = doc.activeElement;
    if (!isText(a)) return;
    var b = pressable(ev.target);
    if (!b || a.id === "line" || (b.closest && b.closest("#dock"))) return;   /* console prompt keeps the keyboard */
    setTimeout(function () {
      var cur = doc.activeElement;
      if (isText(cur) && cur === a) { try { cur.blur(); } catch (e) {} try { MeridianPhone.hideKeyboard(); } catch (e) {} }
    }, 80);
  }, false);

  /* ---------- 3. pinch zoom ---------- */
  var ZMIN = 0.65, ZMAX = 2.0, ZSTART = 0.8, KEY = "m-fs-zoom-" + APP;
  function zoomGet() { try { var v = parseFloat(localStorage.getItem(KEY)); if (v >= ZMIN && v <= ZMAX) return v; } catch (e) {} return ZSTART; }
  function zoomSet(v, save) {
    v = Math.max(ZMIN, Math.min(ZMAX, Math.round(v * 100) / 100));
    root.style.setProperty("--fs-zoom", String(v));
    if (save) { try { localStorage.setItem(KEY, String(v)); } catch (e) {} }
    return v;
  }
  window.mfZoom = { get: zoomGet, set: function (v) { return zoomSet(v, true); }, reset: function () { return zoomSet(ZSTART, true); } };
  if (APP !== "parallel" && APP !== "gaming") {   /* Gaming and Parallel zoom each page themselves */
    zoomSet(zoomGet(), false);
    var pin = null;
    function dist(t) { var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx * dx + dy * dy); }
    doc.addEventListener("touchstart", function (ev) {
      if (ev.touches.length === 2 && ev.target.closest && ev.target.closest(".win, #app")) {
        pin = { d: dist(ev.touches), z: zoomGet() };
      } else pin = null;
    }, { passive: true });
    doc.addEventListener("touchmove", function (ev) {
      if (!pin || ev.touches.length !== 2) return;
      ev.preventDefault();
      zoomSet(pin.z * dist(ev.touches) / pin.d, false);
    }, { passive: false });
    function end() { if (pin) { var v = parseFloat(root.style.getPropertyValue("--fs-zoom")) || ZSTART; zoomSet(v, true); pin = null; } }
    doc.addEventListener("touchend", end, { passive: true });
    doc.addEventListener("touchcancel", end, { passive: true });
    var lastTap = 0;                          /* double tap on the card title resets the zoom */
    doc.addEventListener("click", function (ev) {
      var t = ev.target.closest && ev.target.closest(".wintop");
      if (!t) return;
      var now = Date.now();
      if (now - lastTap < 350) { window.mfZoom.reset(); }
      lastTap = now;
    }, true);
  }

  /* ---------- 4. short bar labels ---------- */
  var SHORT = { "API Platforms": "APIs", "Dashboard": "Dash", "Preferences": "Prefs" };
  function shorten() {
    var btns = doc.querySelectorAll("nav button");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i], w = b.getBoundingClientRect().width;
      if (w && w < 62) {
        for (var n = b.firstChild; n; n = n.nextSibling) {
          if (n.nodeType === 3 && SHORT[n.nodeValue.trim()]) { b.setAttribute("title", n.nodeValue.trim()); n.nodeValue = SHORT[n.nodeValue.trim()]; }
          else if (n.nodeType === 1 && n.children.length === 0 && SHORT[(n.textContent || "").trim()]) { b.setAttribute("title", n.textContent.trim()); n.textContent = SHORT[n.textContent.trim()]; }
        }
      }
    }
  }
  var mo = new MutationObserver(function () { shorten(); });
  function arm() { var n = $("nav"); if (n) { shorten(); mo.observe(n, { childList: true, subtree: true, characterData: true }); } }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", arm); else arm();
  window.addEventListener("resize", shorten);

  /* ---------- 5. keyboard: bar and card make room (Chat and NullCloud; Gaming and Parallel track it themselves) ---------- */
  if (APP === "chat" || APP === "nullcloud") {
    var baseH = window.innerHeight, nativeKb = 0;
    function kbSync() {
      var f = isText(doc.activeElement);
      if (window.innerHeight > baseH) baseH = window.innerHeight;
      var vv = window.visualViewport;
      var inset = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      var shrink = baseH - window.innerHeight;
      var px = Math.max(nativeKb, inset);
      var open = f && (px > 48 || shrink > 120);
      doc.body.classList.toggle("ime", open);
      doc.body.classList.toggle("kbopen", open);
      root.style.setProperty("--kb", (open ? px : 0) + "px");
      if (open && f) {
        var r = doc.activeElement.getBoundingClientRect();
        var limit = (vv ? vv.offsetTop + vv.height : window.innerHeight) - 12;
        var sc = doc.activeElement.closest(".winbody") || doc.activeElement.closest(".sheet .panel");
        if (sc && r.bottom > limit) sc.scrollTop += r.bottom - limit + 24;
      }
    }
    window.meridianKeyboard = function (px) { nativeKb = Math.max(0, Number(px) || 0); kbSync(); setTimeout(kbSync, 120); };
    doc.addEventListener("focusin", function () { kbSync(); setTimeout(kbSync, 80); setTimeout(kbSync, 320); });
    doc.addEventListener("focusout", function () { setTimeout(kbSync, 120); });
    window.addEventListener("resize", kbSync);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", kbSync);
  }
})();

