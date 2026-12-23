/* MeridianQA: Self-Test's page hook (CLAUDE2-TASKS-8, docs/history/reviews/SELFTEST-RECON.md outcome B, built for both outcomes).
   Core asks a page to run one of the page's own fixed checks: a message of kind "qa" on cmd.<app> with id, check and arg.
   - Only Core may send it: Core's PortRules refuses kind qa from any other app, and this page drops an entry whose writer
     (the app Core saw calling) is not Core.
   - Only a check this app registered runs (MeridianQA.add, a fixed name). An unknown name is answered "refused". arg is
     data for that check, never run as code.
   - It acts only while its page is in front (Self-Test has just opened it); a hidden page leaves the message for later.
   - Each check has a time limit (default 25 s, at most 180 s); the answer goes to evr.qa: {id, check, ok, blocked, said, ms}.
   A check returns {ok, said} or {blocked: true, said: "what is missing; the one action that unblocks it"}, or a Promise
   of that. Built in: "ping" (the bus round trip Self-Test's Core area asks every app for) and "state" (a fingerprint of
   what the page keeps between starts: the saved entries' names and sizes, for Self-Test's Recovery). */
(function () {
  "use strict";
  var W = window, D = document, APP = String(W.MERIDIAN_APP || "core");
  var LIMIT = 25000, MAX = 180000, NAME = /^[a-z][a-z0-9.]{1,38}$/;
  var checks = {}, busy = {};

  function add(name, fn, opts) {
    if (!NAME.test(String(name)) || typeof fn !== "function") throw new Error("MeridianQA.add: a check needs a fixed name (a-z, 0-9, .) and a function");
    var ms = opts && opts.maxMs > 0 ? Math.min(MAX, opts.maxMs) : LIMIT;
    checks[name] = { fn: fn, ms: ms };
  }
  /* what the page keeps between starts, as a fingerprint: Self-Test's Recovery compares it before a force-stop and after */
  add("state", function () {
    var keys = [], h = 5381, i, k, v;
    try { for (i = 0; i < W.localStorage.length; i++) keys.push(W.localStorage.key(i)); } catch (e) { }
    keys.sort();
    keys.forEach(function (key) { if (/^(meridian-qa|m-qa)/.test(key)) return; v = ""; try { v = String(W.localStorage.getItem(key)).length; } catch (e) { } k = key + ":" + v; for (var j = 0; j < k.length; j++) h = ((h * 33) ^ k.charCodeAt(j)) >>> 0; });
    return { ok: true, said: keys.length + " saved entries, fingerprint " + h.toString(16) };
  });
  add("ping", function () { return { ok: true, said: APP + " page answers" + (W.MERIDIAN_VERSION ? " (" + W.MERIDIAN_VERSION + ")" : "") }; });

  function bus() { return W.MeridianBus || null; }
  function say(id, check, r, t0) {
    var a = { id: String(id).slice(0, 40), check: String(check).slice(0, 40), ok: !!(r && r.ok), said: String((r && r.said) || "").slice(0, 2000), ms: Math.max(0, Date.now() - t0) };
    if (r && r.blocked) { a.blocked = true; a.ok = false; }
    var B = bus(); if (B) B.record("evr.qa", a);
    return a;
  }

  /* one message: refuse what is not Core's or not registered; else run the check once, within its time limit */
  function handle(env) {
    var B = bus(), m = env && env.data, t0 = Date.now();
    if (!B || !m || m.kind !== "qa") return null;
    B.take("cmd." + APP, env.key);
    if (env.from !== "core") return null;   /* Core refuses it from others; this is the second lock */
    var id = String(m.id || ""), name = String(m.check || ""), arg = typeof m.arg === "string" ? m.arg : "";
    if (!id || busy[id]) return null;
    var c = Object.prototype.hasOwnProperty.call(checks, name) ? checks[name] : null;
    if (!c) return Promise.resolve(say(id, name, { ok: false, said: "refused: " + APP + " has no check named " + name.slice(0, 40) }, t0));
    busy[id] = true;
    return exec(c, arg).then(function (r) { delete busy[id]; return say(id, name, r, t0); });
  }

  /* one check, within its time limit: always settles, with {ok, said} or {blocked, said} */
  function exec(c, arg) {
    return new Promise(function (done) {
      var over = false, timer = setTimeout(function () { over = true; done({ ok: false, said: "no result within " + Math.round(c.ms / 1000) + " s" }); }, c.ms);
      function end(r) { if (over) return; clearTimeout(timer); done(r && typeof r === "object" ? r : { ok: false, said: "the check gave no result" }); }
      try { Promise.resolve(c.fn(arg)).then(end, function (e) { end({ ok: false, said: "the check threw: " + String(e && e.message || e).slice(0, 300) }); }); }
      catch (e) { end({ ok: false, said: "the check threw: " + String(e && e.message || e).slice(0, 300) }); }
    });
  }

  /* every qa message in this app's inbox, oldest first, while the page is in front */
  function scan() {
    var B = bus(); if (!B || D.visibilityState === "hidden") return [];
    var out = [];
    (B.inbox("cmd." + APP) || []).forEach(function (env) { if (env && env.data && env.data.kind === "qa") { var r = handle(env); if (r) out.push(r); } });
    return out;
  }

  function start() {
    var B = bus(); if (!B) return;
    B.subscribe("cmd." + APP, function () { scan(); });
    D.addEventListener("visibilitychange", function () { if (D.visibilityState !== "hidden") scan(); });
    scan();
  }

  /* run a registered check here, without the bus (the app's own tests, a person trying it from the console) */
  function run(name, arg) { var c = Object.prototype.hasOwnProperty.call(checks, name) ? checks[name] : null; return c ? exec(c, typeof arg === "string" ? arg : "") : Promise.resolve({ ok: false, said: "refused: no check named " + name }); }
  if (W.MeridianPage) W.MeridianPage.provide("shell.qa", function () { return W.MeridianQA; });
  W.MeridianQA = { add: add, scan: scan, handle: handle, run: run, names: function () { return Object.keys(checks).sort(); } };
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", start); else start();
})();
