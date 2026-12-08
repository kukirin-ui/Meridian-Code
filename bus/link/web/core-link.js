/* Meridian Core onboarding card. Usage: MeridianCoreCard.html(opts) returns markup ("" when not
   needed or dismissed); call MeridianCoreCard.wire(root, onChange) after the markup is in the page.
   opts: { need: "installed" | "running", lang: "en" | "hr", why: {en, hr} } */
(function () {
  var KEY = "m-core-card-dismissed";
  var T = {
    en: { title: "This needs Meridian Core", install: "Install Core", open: "Open Core", later: "Not now",
          sheetTitle: "Get Meridian Core", close: "Close", have: "I have the APK",
          where: "Core comes in the same package as this app: open the folder MeridianCore, unzip MeridianCore.zip and install MeridianCore.apk. It is signed with the same key as this app.",
          steps: "1. Tap I have the APK: your Downloads open. 2. Tap MeridianCore.apk and allow installing from that app if Android asks. 3. Open Core and pair it once (6-digit code from Wireless debugging).",
          noDl: "Could not open Downloads. Open MeridianCore.apk from your file manager.",
          paired: "Core is installed but not started. Open it and tap Start Core.",
          notPaired: "Core is installed but not paired yet. Open it to pair once." }
  };
  var cache = { at: 0, need: "", state: "" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function tr(lang) { return T["en"]; }
  function state(need) {
    if (!window.MeridianCoreLink) return "running";
    var now = Date.now();
    if (cache.need === need && now - cache.at < 15000) return cache.state;
    var s = "running";
    try { s = String(MeridianCoreLink.state(need === "running")); } catch (e) {}
    cache = { at: now, need: need, state: s };
    return s;
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) cache.at = 0; });
  function css() {
    if (document.getElementById("mcc-style")) return;
    var st = document.createElement("style");
    st.id = "mcc-style";
    st.textContent =
      ".mcc{border:1px solid rgba(127,127,127,.35);border-radius:14px;padding:14px;margin:12px 0;display:flex;flex-direction:column;gap:10px}" +
      ".mcc b{font-size:1rem}.mcc p{margin:0;opacity:.8;font-size:.88rem;line-height:1.35}" +
      ".mcc-row{display:flex;gap:10px;flex-wrap:wrap}" +
      ".mcc-btn{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid rgba(127,127,127,.45);background:transparent;color:inherit;font:inherit}" +
      ".mcc-btn.pri{border-color:currentColor;font-weight:600}" +
      ".mcc-veil{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:flex-end;justify-content:center}" +
      ".mcc-sheet{width:100%;max-width:560px;box-sizing:border-box;margin:12px;padding:18px;border-radius:18px;border:1px solid rgba(127,127,127,.35);background:#111;color:#eee;display:flex;flex-direction:column;gap:12px}" +
      ".mcc-sheet p{margin:0;font-size:.9rem;line-height:1.4;opacity:.9}";
    document.head.appendChild(st);
  }
  function sheet(lang) {
    var t = tr(lang);
    css();
    var v = document.createElement("div");
    v.className = "mcc-veil";
    v.innerHTML = '<div class="mcc-sheet" role="dialog" aria-label="' + esc(t.sheetTitle) + '"><b>' + esc(t.sheetTitle) + '</b><p>' + esc(t.where) + '</p><p>' + esc(t.steps) + '</p>' +
      '<div class="mcc-row"><button type="button" class="mcc-btn pri" data-mcc="have">' + esc(t.have) + '</button><button type="button" class="mcc-btn" data-mcc="close">' + esc(t.close) + '</button></div></div>';
    v.addEventListener("click", function (e) {
      var a = e.target && e.target.getAttribute && e.target.getAttribute("data-mcc");
      if (e.target === v || a === "close") { v.remove(); return; }
      if (a === "have") {
        var ok = false;
        try { ok = MeridianCoreLink.downloads(); } catch (x) {}
        if (!ok) { var p = document.createElement("p"); p.textContent = t.noDl; v.firstChild.appendChild(p); }
      }
    });
    document.body.appendChild(v);
  }
  window.MeridianCoreCard = {
    html: function (o) {
      o = o || {};
      var need = o.need === "running" ? "running" : "installed";
      try { if (localStorage.getItem(KEY) === "1") return ""; } catch (e) {}
      var s = state(need);
      if (s === "running" || (need === "installed" && s !== "missing")) return "";
      css();
      var t = tr(o.lang), why = (o.why && (o.why[String(o.lang || "en").slice(0, 2)] || o.why.en)) || "";
      var missing = s === "missing";
      var extra = missing ? "" : '<p>' + esc(s === "paired" ? t.paired : t.notPaired) + '</p>';
      return '<div class="mcc" data-mcc-card="1"><b>' + esc(t.title) + '</b><p>' + esc(why) + '</p>' + extra +
        '<div class="mcc-row"><button type="button" class="mcc-btn pri" data-mcc="' + (missing ? "install" : "open") + '">' + esc(missing ? t.install : t.open) + '</button>' +
        '<button type="button" class="mcc-btn" data-mcc="later">' + esc(t.later) + '</button></div></div>';
    },
    wire: function (root, lang, onChange) {
      (root || document).querySelectorAll("[data-mcc-card] [data-mcc]").forEach(function (b) {
        b.onclick = function () {
          var a = b.getAttribute("data-mcc");
          if (a === "install") { if (window.MeridianInstall && MeridianInstall.downloadPackage) { try { MeridianInstall.downloadPackage("com.meridian.core"); } catch (e) { sheet(lang); } } else sheet(lang); }
          else if (a === "open") { try { MeridianCoreLink.open(); } catch (e) {} cache.at = 0; }
          else if (a === "later") {
            try { localStorage.setItem(KEY, "1"); } catch (e) {}
            var card = b.closest("[data-mcc-card]"); if (card) card.remove();
            if (onChange) onChange();
          }
        };
      });
    }
  };
})();
