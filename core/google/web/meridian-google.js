/* MERIDIAN_GOOGLE  meridian-google.js (core/google): a button's way to Google, the same in all five apps.

   The five apps are offline. A button made here never connects anywhere: it shows what would go online, to whom and how much,
   and only after the owner's "Go online" it lays that text into GleGoo, the one app that is. There he sees it once more and
   sends it himself. Without GleGoo on the phone there is no button at all.

     MeridianPage.need("google.give") -> { button({ id, what, text, ideas, cls }) -> html, open({ what, text, ideas }) }
       text    a function that gives the text at the moment of the tap
       ideas   which ways to offer, in this order: ask, docs, sheets, mail, drive, colab
     A station that only prints something writes <button data-google-of="ID" data-google-what="…">: the text of that element is
     offered; the button is hidden where GleGoo is not on the phone. */
(function (W) {
  "use strict";
  if (!W.MeridianPage || !W.MeridianEngines) return;
  var D = W.document, MOST = 50000, PKG = "com.meridian.glegoo", made = {};
  var WAYS = {
    ask: ["Ask Gemini", ""],
    docs: ["Keep in Docs", "Make a new document in Google Docs with exactly this text:"],
    sheets: ["Put in Sheets", "Make a new table in Google Sheets out of this, one value in each cell:"],
    mail: ["Draft a mail", "Make a draft in Gmail with this text. Do not send it:"],
    drive: ["Keep on Drive", "Keep this on my Google Drive as a text file:"],
    colab: ["Run in Colab", "Run this program in Colab and tell me what it prints:"]
  };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function size(n) { return n < 1000 ? n + " characters" : (n / 1000).toFixed(n < 10000 ? 1 : 0) + " thousand characters"; }
  /* is GleGoo on this phone: Android's word (front/shell FamilyOpen, in all five) */
  function here() {
    try { return !!(W.MeridianApps && W.MeridianApps.installed && W.MeridianApps.installed(PKG)); } catch (e) { return false; }
  }
  var CSS = "#mgo{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:flex-end;justify-content:center;background:rgba(2,6,14,.72)}"
    + "#mgo .b{width:100%;max-width:560px;max-height:92vh;display:flex;flex-direction:column;gap:12px;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px));background:#0b0f16;color:#e8eaed;border-radius:22px 22px 0 0;border-top:3px solid;border-image:linear-gradient(90deg,#4285f4 0 25%,#ea4335 0 50%,#fbbc04 0 75%,#34a853 0) 1;font:15px/1.45 system-ui,sans-serif;box-sizing:border-box}"
    + "#mgo h2{margin:0;font-size:19px;font-weight:600}#mgo p{margin:0;color:#b9c0cb}#mgo b{color:#fff}"
    + "#mgo .w{display:flex;flex-wrap:wrap;gap:8px}#mgo .w button{min-height:40px;padding:0 14px;border-radius:999px;border:1px solid #3a4354;background:transparent;color:#dfe3ea;font:inherit}#mgo .w button[aria-pressed=true]{background:#1b3a6b;border-color:#4285f4;color:#fff}"
    + "#mgo pre{margin:0;min-height:60px;overflow:auto;white-space:pre-wrap;word-break:break-word;padding:12px;border:1px solid #2a3240;border-radius:12px;background:#06090f;font:13px/1.45 ui-monospace,monospace;color:#cfd6e1}"
    + "#mgo .a{display:flex;gap:10px}#mgo .a button{flex:1;min-height:48px;border-radius:14px;border:1px solid #3a4354;background:transparent;color:#e8eaed;font:600 15px system-ui,sans-serif}#mgo .a .y{background:#1a56c4;border-color:#1a56c4;color:#fff}";
  function open(o) {
    var text = String(typeof o.text === "function" ? o.text() : o.text || "").trim(), ways = (o.ideas && o.ideas.length ? o.ideas : ["ask"]).filter(function (k) { return WAYS[k]; }), way = ways[0], old = D.getElementById("mgo"), back = D.activeElement;
    if (!text) return Promise.resolve({ verdict: "nothing" });
    var cut = text.length > MOST; if (cut) text = text.slice(0, MOST);
    if (old) old.remove();
    return new Promise(function (done) {
      var box = D.createElement("div"); box.id = "mgo"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "You are about to go online");
      function shut(r) { box.remove(); D.removeEventListener("keydown", key, true); try { if (back && back.focus) back.focus(); } catch (e) { /* its button was drawn anew */ } done(r); }
      function key(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut({ verdict: "offline" }); } }
      function draw(say) {
        box.innerHTML = "<style>" + CSS + '</style><div class="b"><h2>You are about to go online</h2><p>Meridian stays offline. <b>GleGoo</b> sends ' + esc(o.what || "this text") + " to <b>Google</b>: " + esc(size(text.length)) + (cut ? ", the beginning of it" : "") + ".</p>"
          + '<div class="w" role="group" aria-label="What Google should do">' + ways.map(function (k) { return '<button type="button" data-way="' + k + '" aria-pressed="' + (k === way) + '">' + esc(WAYS[k][0]) + "</button>"; }).join("") + "</div>"
          + "<pre>" + esc(text.slice(0, 4000)) + (text.length > 4000 ? "\n…" : "") + "</pre><p>" + (say ? "<b>" + esc(say) + "</b>" : "In GleGoo you see it once more. Nothing goes out before you tap Send there.") + "</p>"
          + '<div class="a"><button type="button" data-no>Stay offline</button><button type="button" class="y" data-yes>Go online</button></div></div>';
      }
      box.addEventListener("click", function (e) {
        var b = e.target && e.target.closest ? e.target.closest("button") : null; if (!b) { if (e.target === box) shut({ verdict: "offline" }); return; }
        if (b.hasAttribute("data-way")) { way = b.getAttribute("data-way"); draw(); return; }
        if (b.hasAttribute("data-no")) { shut({ verdict: "offline" }); return; }
        if (!b.hasAttribute("data-yes") || box.busy) return; box.busy = true;
        W.MeridianEngines.ask("knowledge", "google", { hand: (WAYS[way][1] ? WAYS[way][1] + "\n\n" : "") + text }, { from: "google.give" }).then(function (r) {
          if (r.verdict !== "ready") { box.busy = false; draw(r.output && r.output.why || r.why || "Core did not take it. Nothing was sent."); return; }
          shut({ verdict: "ready" }); go();
        });
      });
      D.addEventListener("keydown", key, true); draw(); (D.body || D.documentElement).appendChild(box); var y = box.querySelector("[data-no]"); if (y && y.focus) y.focus();
    });
  }
  function go() { var said = String(W.MeridianApps.open(PKG, "home")); if (said !== "ok") W.MeridianEngines.ask("aurora", "say", { text: "It waits in GleGoo, but GleGoo did not open. " + said }, { from: "google.give" }); }
  function button(o) { if (!here()) return ""; made[o.id] = o; return '<button type="button" class="' + esc(o.cls || "ghost") + '" data-to-google="' + esc(o.id) + '" aria-label="Google: goes online, asks first">' + (o.icon === false ? "" : '<span aria-hidden="true">↗</span> ') + "<span>Google</span></button>"; }
  if (D.documentElement && D.documentElement.classList && !here() && D.head) { var st = D.createElement("style"); st.textContent = "[data-google-of]{display:none!important}"; D.head.appendChild(st); }
  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-to-google],[data-google-of]") : null, o = b && (made[b.getAttribute("data-to-google")] || null), src = b && !o && D.getElementById(b.getAttribute("data-google-of"));
    if (src) o = { what: b.getAttribute("data-google-what"), ideas: ["ask", "docs"], text: src.textContent }; if (!o) return;
    e.preventDefault(); e.stopPropagation(); open(o);
  }, true);
  W.MeridianPage.provide("google.give", function () { return here() ? { button: button, open: open } : null; });
})(typeof window !== "undefined" ? window : globalThis);
