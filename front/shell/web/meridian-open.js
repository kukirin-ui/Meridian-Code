/* MeridianShortcut: what an app's icon shortcut (long-press the icon) or Core's Aurora tile opens.
   The app hands in its screens once, at the end of its start (they are used after the rest of its start has run): MeridianShortcut.ready({ name: function () { ... } }).
   Android's side (front/shell Opener.java, window.MeridianOpen) keeps the screen a shortcut named until the page takes
   it; this takes it when the page has started, and again whenever Android says a new one came (window.meridianOpen).
   A name the app does not have is ignored. In a browser (no MeridianOpen) nothing happens. */
(function (W) {
  "use strict";
  var table = null, started = false;
  function take() {
    if (!table || !started) return "";
    var w = "";
    try { w = W.MeridianOpen && typeof W.MeridianOpen.take === "function" ? String(W.MeridianOpen.take() || "") : ""; } catch (e) { w = ""; }
    if (w && Object.prototype.hasOwnProperty.call(table, w)) { try { table[w](); } catch (e) { } }
    return w;
  }
  W.meridianOpen = take;
  W.MeridianShortcut = {
    ready: function (t) {
      table = t || table || {};   /* ready() with no table: the same screens again */
      if (started) { take(); return; }
      /* after the rest of the app's start has run (the app calls this at the end of its start) */
      setTimeout(function () { started = true; take(); }, 0);
    },
    /* the same screens from inside the page (the system map's button); false: this app has no such screen */
    go: function (w) {
      if (!table || !Object.prototype.hasOwnProperty.call(table, w)) return false;
      try { table[w](); return true; } catch (e) { return false; }
    },
    names: function () { return table ? Object.keys(table) : []; }
  };
})(typeof window !== "undefined" ? window : globalThis);
