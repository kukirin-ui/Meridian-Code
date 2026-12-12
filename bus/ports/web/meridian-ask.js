/* MERIDIAN_ASK  meridian-ask.js: ask a model through Core by job name, in one place.
   An app names a job (engine/router/conf/jobs.json: agent, judge, media, ...); Core picks the server, wakes it, holds it
   and writes the answer to the app's tlm.work.<app> port. This file starts that job (MeridianWork.start "http"), waits
   for the answer on the bus and gives back the model's text. It never names a port, a model file or a setting.

     MeridianAsk.job(job, body, opts) -> Promise<{ ok, text, why, route, ms }>
       body  an OpenAI chat body ({ messages, max_tokens, temperature, grammar, ... }); model and stream are set here
       opts  { timeoutMs (default 180000: a cold start of a big model takes a while), onWait(rec), cancel: { now() } }
     MeridianAsk.available() -> "" when Core can be asked, else why not, in words
     MeridianAsk.text(raw) -> the reply's text without a model's <think> part

   The same wait loop lived in the Fixer, Chat and the media stage; new code uses this one. */
(function (W) {
  "use strict";
  if (W.MeridianAsk) return;

  function app() {
    try { if (W.MeridianWork && typeof MeridianWork.app === "function") { var a = String(MeridianWork.app() || ""); if (a) return a; } } catch (e) { }
    return String(W.MERIDIAN_APP || "parallel");
  }
  function available() {
    var Work = W.MeridianWork, Bus = W.MeridianBus;
    if (!Work || typeof Work.start !== "function" || !Bus || typeof Bus.read !== "function") return "Meridian Core is not in this page";
    try { if (typeof Work.available === "function" && String(Work.available()) !== "1") return "Meridian Core is not installed, or this app may not use it yet"; }
    catch (e) { return "Meridian Core is not installed, or this app may not use it yet"; }
    return "";
  }
  /* the model's words: the OpenAI answer's message, without the <think> part some models write first */
  function text(raw) {
    var t = String(raw == null ? "" : raw);
    try { var j = JSON.parse(t); var m = (((j.choices || [])[0] || {}).message) || {}; t = String(m.content != null ? m.content : (j.content != null ? j.content : t)); } catch (e) { }
    return t.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^[\s\S]*<\/think>/, "").trim();
  }
  function job(name, body, opts) {
    opts = opts || {};
    var no = available();
    if (no) return Promise.resolve({ ok: false, why: no });
    var b = {}; Object.keys(body || {}).forEach(function (k) { b[k] = body[k]; });
    b.model = "local"; b.stream = false;
    var id = "ask" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t0 = Date.now(), port = "tlm.work." + app();
    var started;
    try { started = String(MeridianWork.start("http", id, JSON.stringify({ job: String(name), path: "/v1/chat/completions", body: JSON.stringify(b) }))); }
    catch (e) { started = ""; }
    if (started !== "ok") return Promise.resolve({ ok: false, why: "Core did not take the job" + (started ? ": " + started : "") });
    var limit = Number(opts.timeoutMs) || 180000;
    return new Promise(function (resolve) {
      var t = setInterval(function () {
        var rec = null; try { var e = MeridianBus.read(port, id); rec = e ? e.data : null; } catch (x) { rec = null; }
        if (opts.cancel && opts.cancel.now && opts.cancel.now()) { stop(); resolve({ ok: false, why: "stopped", cancelled: true }); return; }
        if (rec && rec.state && rec.state !== "running") {
          clearInterval(t);
          var route = rec.route || null, ms = Date.now() - t0;
          if (rec.state !== "done" || rec.code >= 400) { resolve({ ok: false, why: String(rec.err || rec.text || "the model did not answer").slice(0, 400), code: rec.code || 0, route: route, ms: ms }); return; }
          var words = text(rec.text);
          resolve(words ? { ok: true, text: words, route: route, ms: ms } : { ok: false, why: "the model sent an empty answer", route: route, ms: ms });
          return;
        }
        if (rec && opts.onWait) try { opts.onWait(rec); } catch (x2) { }
        if (Date.now() - t0 > limit) { stop(); resolve({ ok: false, why: "the model did not answer in " + Math.round(limit / 1000) + " s" }); }
      }, 500);
      function stop() { clearInterval(t); try { if (MeridianWork.cancel) MeridianWork.cancel(id); } catch (x3) { } }
    });
  }

  W.MeridianAsk = { job: job, available: available, text: text };
})(typeof window === "undefined" ? globalThis : window);
