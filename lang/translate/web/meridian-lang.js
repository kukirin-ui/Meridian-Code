/* MERIDIAN_LANG  meridian-lang.js (3.0.00, shared): the apps' side of Core · Translator.
   The family's own models speak English only. With Core's Translator on (tell Aurora: turn on the translator) an app can:
     MeridianLang.forModel(text)          -> Promise<{ text, from, ok, why? }>  the owner's message in English for a model
     MeridianLang.forOwner(text, from)    -> Promise<{ text, ok, why? }>        the model's English back in the owner's language
     MeridianLang.translate(text, to)     -> Promise<{ ok, text, engine, why? }> to: "en" or "hr"
     MeridianLang.status()                -> { ok, on, pack, glossary } or null without Core 3.0.00
     MeridianLang.ready()                 -> true when the Translator is on and its Croatian pack is on the phone
   Code, commands, paths, URLs, flags, card ids, OPEN_APP and LEARN_CARD never reach the engine (Core protects them).
   Whatever fails (no Core, Translator off, no pack, a damaged translation) gives the text back unchanged with ok:false and
   the reason, so a caller shows the original instead of a broken translation. Nothing is stored here. */
(function (W) {
  "use strict";
  var PIECE = 6000;   /* characters per call to Core; a longer text goes in pieces at paragraph ends, one after another */

  function bridge() { var D = W.MeridianData; return D && typeof D.lang === "function" ? D : null; }
  function J(s) { try { return JSON.parse(String(s || "")); } catch (e) { return null; } }
  function call(op, args) { var D = bridge(); if (!D) return null; try { return J(D.lang(op, JSON.stringify(args || {}))); } catch (e) { return null; } }

  /* 3.0.00: a translation runs in Core without holding the page (MeridianData.langAsync); an older bridge answers in place */
  var waiting = {}, seq = 0;
  W.__meridianLang = function (id, raw) { var f = waiting[id]; if (f) { delete waiting[id]; f(J(raw)); } };
  var ASYNC_MS = 150000;
  function callAsync(op, args) {
    var D = bridge();
    if (!D) return Promise.resolve(null);
    if (typeof D.langAsync !== "function") return Promise.resolve(call(op, args));
    return new Promise(function (resolve) {
      var id = "l" + (++seq) + "-" + Date.now().toString(36);
      /* Java answers within LANG_MS (120 s); past ASYNC_MS the page stops waiting, and a late answer finds no one */
      var timer = setTimeout(function () { if (waiting[id]) { delete waiting[id]; resolve(null); } }, ASYNC_MS);
      waiting[id] = function (r) { clearTimeout(timer); resolve(r); };
      try { D.langAsync(op, JSON.stringify(args || {}), id); } catch (e) { clearTimeout(timer); delete waiting[id]; resolve(null); }
    });
  }

  function status() { return call("status", {}); }
  function ready() { var s = status(); return !!(s && s.ok && s.on && s.pack === "ready"); }

  function pieces(text) {
    var t = String(text || ""), out = [], cur = "";
    t.split(/(\n\n)/).forEach(function (p) {
      if (cur.length + p.length > PIECE && cur) { out.push(cur); cur = ""; }
      cur += p;
    });
    if (cur) out.push(cur);
    return out;
  }

  /* the pieces go to Core one after another; the page is never held while Core translates */
  function translate(text, to, from) {
    var src = String(text == null ? "" : text);
    return new Promise(function (resolve) {
      if (!bridge()) { resolve({ ok: false, text: src, why: "Meridian Core 3.0.00 is not installed" }); return; }
      var parts = pieces(src), done = [], engines = {}, i = 0;
      (function next() {
        if (i >= parts.length) { resolve({ ok: true, text: done.join(""), engine: Object.keys(engines).join("+") || "same" }); return; }
        var args = { text: parts[i], to: to }; if (from) args.from = from;
        callAsync("translate", args).then(function (r) {
          if (!r || r.ok !== true) { resolve({ ok: false, text: src, why: (r && r.why) || "Core did not answer" }); return; }
          done.push(r.text); engines[r.engine] = 1; i++;
          next();
        });
      })();
    });
  }

  function detect(text) { var r = call("detect", { text: String(text || "") }); return r && r.ok ? r.lang : "en"; }

  function forModel(text) {
    var d = call("detect", { text: String(text || "") }), from = d && d.ok ? d.lang : "en";
    /* Croatian typed without č ć š đ ž is misread by the engine (LangText.unmarked): the model gets it as it was written */
    if (from === "en" || d.unmarked) return Promise.resolve({ ok: true, text: String(text || ""), from: "en" });
    return translate(text, "en", from).then(function (r) { r.from = from; return r; });
  }
  function forOwner(text, from) {
    if (!from || from === "en") return Promise.resolve({ ok: true, text: String(text || "") });
    return translate(text, from, "en");
  }

  /* knowledge.translate: into English for a model, or back for the owner. What failed comes back as it was written. */
  W.MeridianEngines.answer("knowledge", "translate", function (i) {
    var t = String(i.text || ""), back = i.to === "owner";
    if (back ? !i.lang || i.lang === "en" : !t.trim()) return { verdict: "not-needed", text: t, from: "en" };
    if (!ready()) return { verdict: "not-ready", text: t, from: "" };
    return (back ? forOwner(t, i.lang) : forModel(t)).then(function (r) {
      if (!r.ok) throw new Error(r.why || "the translation failed");
      return { verdict: !back && r.from === "en" ? "not-needed" : "done", text: r.text, from: back ? "en" : r.from, used: r.engine ? [r.engine] : [] };
    });
  });

  W.MeridianLang = { status: status, ready: ready, detect: detect, translate: translate, forModel: forModel, forOwner: forOwner };
})(typeof window !== "undefined" ? window : globalThis);
