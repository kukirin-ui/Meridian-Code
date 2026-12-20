/* NullCloud's Self-Test check (CLAUDE2-TASKS-8), through MeridianQA (front/shell meridian-qa.js).
   nullcloud.read: a fixed pasted text is summarised by NullCloud's own model path (llmStream: Core's job or NullCloud's own
   server on this phone), and the page makes no web request while it does (window.fetch and XMLHttpRequest are watched for
   any address that is not this phone's). Nothing is saved to NullCloud's library. */
(function (W) {
  "use strict";
  var Q = W.MeridianQA;
  if (!Q) return;
  var LOCAL = /^(https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/|blob:|data:|file:|[^:]*$)/i;
  Q.add("nullcloud.read", function (text) {
    if (typeof W.llmStream !== "function") return { ok: false, said: "NullCloud's model path is not in this page" };
    var web = [], f0 = W.fetch, x0 = W.XMLHttpRequest && W.XMLHttpRequest.prototype.open;
    if (f0) W.fetch = function (u) { var url = String(u && u.url || u); if (!LOCAL.test(url)) web.push(url); return f0.apply(this, arguments); };
    if (x0) W.XMLHttpRequest.prototype.open = function (m, u) { if (!LOCAL.test(String(u))) web.push(String(u)); return x0.apply(this, arguments); };
    function back() { if (f0) W.fetch = f0; if (x0) W.XMLHttpRequest.prototype.open = x0; }
    var t0 = Date.now();
    return Promise.resolve(W.llmStream([{ role: "system", content: "You summarise the source you are given. Use only the source." },
      { role: "user", content: "SOURCE (Self-Test):\n" + String(text || "") + "\n\nTASK: Summarize the source in one sentence." }], 200, null)).then(function (r) {
      back();
      var out = String(r && r.text || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim(), s = Math.round((Date.now() - t0) / 100) / 10;
      if (!r || !r.ok) {
        var why = String(r && r.error || "no answer");
        return /model|engine|server|not running|off/i.test(why) ? { blocked: true, said: "NullCloud has no model to read with (" + why.slice(0, 160) + "). To unblock: start the model in Core › Models, or pick one in NullCloud." } : { ok: false, said: why.slice(0, 300) };
      }
      if (web.length) return { ok: false, said: "it read the text but made a web request: " + web.slice(0, 2).join(", ") };
      var good = /lighthouse|palagru/i.test(out);
      return { ok: good, said: (good ? "summarised without the internet in " + s + " s: " : "the summary does not say what the text is about: ") + "\"" + out.slice(0, 160) + "\"" };
    }, function (e) { back(); return { ok: false, said: "NullCloud's model path threw: " + String(e && e.message || e).slice(0, 300) }; });
  }, { maxMs: 170000 });
})(window);
