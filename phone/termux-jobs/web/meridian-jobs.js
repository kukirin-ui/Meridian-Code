/* MERIDIAN_JOBS  meridian-jobs.js (3.0.30): the one way a family app sends a request through Meridian Core's WorkService.

   Before this file, Chat, Parallel, NullCloud and Aurora each kept their own copy of "start an http job, then poll
   tlm.work.<app> until it ends". They now all use this one.

   window.MeridianJobs
     available()                      true when Core is installed, has the family key and its WorkService answers
     app()                            this app's name as Core sees it
     http(spec, o) -> Promise         spec: { url } for a fixed address (https, or a page on this phone),
                                            or { job, path } for a model request: Core's ModelGate picks the model server
                                            for the job (bus/ports/conf/ports.json "jobs"); the app never names a model port;
                                      plus body (object, string or null = GET), headers (object), stream (bool),
                                      fold (bool: a chat answer whose words show in onProgress(record).text while they come; it
                                      still ends as the one whole answer. An older Core ignores it: then there are no words before the end)
                                      o: { timeoutMs (default 15 min), onProgress(record), onStart(id), onEnd(id),
                                           pick (a model job's port, as models.choose decided it; used while it can still take it),
                                           prefix (job id prefix), id (the caller's own job id, kept in its records),
                                      steps (a MeridianSteps run, or false) }
                                      while one run of MeridianSteps works on the page, each call is one of its steps
                                      resolves { ok, text, code, err, ms, route } and never rejects; route is Core's
                                      routing record for a model job ({ job, port, tried, why, model, measure, order }) or null
     model(job, path, body, o)        http({ job, path, body }, o)
     run(kind, req, o)                any of Core's work kinds (termux { script }, wake { job }), same answer as http
     wait(id, o)                      wait on a job this app started earlier (one that outlived its page: Chat reopened while
                                      Core still answers): the same answer as http; o: { timeoutMs, onProgress }
     cancel(id)
     running()                        how many of this page's jobs Core works on now (front/shell meridian-rest.js: not a time to rest)
     ANSWER, cap(n)                   the ceiling on a model's answer: 65536 tokens. cap(n) asks for n, at most that;
                                      no n means the ceiling (the model stops when its answer is done, nothing is padded)
     prep(script), out(record)        what every Termux script gets before it starts, and a finished record as the Console's text
     script(cmd, maxMs, cancelled)    one quiet Termux script, whole (run.script asks the same); channel() what carries it
     heed(look)                       look() the moment one of this app's Core jobs changes; answers what ends it
     quiet                            { core, open(script), poll(handle), cancel(handle) }: a job read by polling, only through
                                      Core (the Sandbox's channel on a page without Parallel's Console: front/parallel engine.html)
     hot(record)                      Core's sentence when a job waits for the phone to cool, else ""; its time limit stands still
     words(text)                      a model answer's words: the OpenAI message's content, without a <think> part

   A job that Core refuses ("unknown job", "the online models are switched off", "no model for this job") resolves with
   ok false and Core's reason in err, so every caller can say exactly why. */
(function (W) {
  "use strict";
  if (W.MeridianJobs) return;
  var seq = 0, live = {};

  function work() { return W.MeridianWork || null; }
  function available() {
    var M = work(); if (!M || !M.start || !W.MeridianBus) return false;
    try { return String(M.available ? M.available() : "1") === "1"; } catch (e) { return false; }
  }
  /* the app's name: its work bridge says it, else the bus (the same name: the page's own app) */
  function app() {
    try { var M = work(); if (M && M.app) { var a = String(M.app()); if (a) return a; } } catch (e) { /* the bridge may fail: the bus name is next */ }
    try { return W.MeridianBus && MeridianBus.me ? String(MeridianBus.me() || "") : ""; } catch (e) { return ""; }
  }
  /* the family's work steps (front/steps hands them down under "steps.sheet"); none on a page without them */
  function sheet() { try { return W.MeridianPage ? W.MeridianPage.need("steps.sheet") : null; } catch (e) { return null; } }
  function record(a, id) { try { var e = MeridianBus.read("tlm.work." + a, id); return e ? e.data : null; } catch (x) { return null; } }

  function http(spec, o) {
    spec = spec || {};
    var body = spec.body == null ? "" : typeof spec.body === "string" ? spec.body : JSON.stringify(spec.body);
    var req = { body: body };
    if (spec.job) { req.job = String(spec.job); req.path = String(spec.path || "/v1/chat/completions"); if (o && Number(o.pick) > 0) req.pick = String(o.pick); }
    else req.url = String(spec.url || "");
    if (spec.headers) req.headers = typeof spec.headers === "string" ? spec.headers : JSON.stringify(spec.headers);
    if (spec.stream) req.stream = true;
    if (spec.fold) req.fold = true;
    return run("http", req, o);
  }
  /* any of Core's work kinds: "http", "termux" ({ script }), "wake" ({ job: a job name or a port }); the same record and
     the same answer as http (text is the script's output for termux and wake) */
  function run(kind, req, o) {
    o = o || {};
    return new Promise(function (resolve) {
      if (!available()) { resolve({ ok: false, text: "", code: 0, err: "Meridian Core is needed for this (install or open Core).", ms: 0, route: null }); return; }
      var a = app(), id = o.id ? String(o.id) : (o.prefix || a || "job") + "-" + Date.now().toString(36) + "-" + (++seq).toString(36), t0 = Date.now();
      var started = "";
      try { started = String(work().start(kind, id, JSON.stringify(req))); } catch (e) { started = ""; }
      if (started !== "ok") { resolve({ ok: false, text: "", code: 0, err: "Meridian Core did not take the request.", ms: 0, route: null }); return; }
      /* the run that is working on this page (MeridianSteps) gets this call as one of its steps; o.steps: false keeps it out */
      var st = null, sid = "", said = "";
      try { st = o.steps === false ? null : o.steps || (sheet() ? sheet().current() : null); if (st) sid = st.step(req.job ? "model" : "core", stepTitle(kind, req), ""); } catch (e) { st = null; }
      if (o.onStart) { try { o.onStart(id); } catch (e) { } }
      follow(a, id, t0, !st ? o : Object.assign({}, o, { onProgress: function (r) {
        var w = hot(r); if (w !== said) { said = w; try { if (st.progress) st.progress(sid, w); } catch (e) { } }
        if (o.onProgress) o.onProgress(r);
      } }), function (r) {
        if (st) { try { st.done(sid, r.ok, stepWords(r)); } catch (e) { } }
        resolve(r);
      });
    });
  }
  function running() { return Object.keys(live).length; }
  /* why this job waits for the phone to cool (Core's Heat Guard), "" when it does not. While it does, no time limit runs */
  function hot(r) { return r && r.state === "running" && r.gate && r.gate.state === "hot" ? String(r.gate.why || "Waiting for the phone to cool.") : ""; }
  /* the one wait on a Core job: its record in tlm.work.<app> until it ends or the limit passes (then it is cancelled) */
  function follow(a, id, t0, o, end) {
    var done = false, tick = 0, unsub = null, limit = o.timeoutMs || 900000, seen = Date.now();
    live[id] = true;
    function finish(r) {
      if (done) return; done = true; delete live[id]; if (tick && tick.stop) tick.stop(); if (unsub) { try { unsub(); } catch (e) { /* leaving the bus must not stop the answer */ } }
      if (o.onEnd) { try { o.onEnd(id); } catch (e) { /* an end hook must not stop the answer */ } }
      end(r);
    }
    function check() {
      if (done) return;
      var r = record(a, id), now = Date.now();
      if (hot(r)) { t0 += now - seen; if (W.MeridianEngines && W.MeridianEngines.stand) W.MeridianEngines.stand(now - seen); }
      seen = now;
      if (r && r.state === "running") { if (o.onProgress) { try { o.onProgress(r); } catch (e) { } } }
      else if (r) {
        finish({ ok: r.state === "done" && !(r.code >= 400), text: String(r.text || ""), code: r.code || 0, ms: r.ms || (Date.now() - t0),
                 err: r.state === "cancelled" ? "Stopped." : String(r.err || (r.code >= 400 ? "HTTP " + r.code : "")), route: r.route || null });
        return;
      }
      if (Date.now() - t0 > limit) { try { work().cancel(id); } catch (e) { /* cancel may fail: the wait still ends */ } finish({ ok: false, text: "", code: 0, err: "No answer in " + Math.round(limit / 1000) + " s.", ms: Date.now() - t0, route: null }); }
    }
    try { unsub = MeridianBus.subscribe("tlm.work." + a, check); } catch (e) { /* no bus notices: the clock still looks */ }
    tick = W.MeridianClock.every(1, check, { name: "phone.job", hidden: true });   /* change notices can be missed while the WebView sleeps */
    check();
  }
  function wait(id, o) {
    o = o || {};
    return new Promise(function (resolve) {
      if (!W.MeridianBus || !id) { resolve({ ok: false, text: "", code: 0, err: "Meridian Core is needed for this (install or open Core).", ms: 0, route: null }); return; }
      var a = app(), r = record(a, id);
      if (!r) { resolve({ ok: false, text: "", code: 0, err: "Core has no record of this job.", ms: 0, route: null }); return; }
      follow(a, String(id), Date.now() - (r.ms || 0), o, resolve);
    });
  }
  /* what a Core call is, in the steps sheet's words */
  function stepTitle(kind, req) {
    if (kind === "http" && req.job) return "Model: Core's job " + req.job;
    if (kind === "http") { var m = /^\w+:\/\/([^/]+)/.exec(req.url || ""); return "Fetch " + (m ? m[1] : "a page"); }
    if (kind === "wake") return "Wake " + (req.job || "a model");
    if (kind === "termux") return "Termux job";
    return "Core: " + kind;
  }
  function stepWords(r) {
    var rt = r.route, where = rt && rt.port ? "Port " + rt.port + (rt.tried && rt.tried.length > 1 ? " (tried " + rt.tried.join(", ") + ")" : "") + (rt.why ? ": " + rt.why : "") + ". " : "";
    return where + (r.ok ? "Answered in " + Math.round((r.ms || 0) / 100) / 10 + " s." : String(r.err || "No answer."));
  }
  function model(job, path, body, o) { return http({ job: job, path: path, body: body }, o); }
  var ANSWER = W.MeridianEngines ? W.MeridianEngines.ANSWER : 65536, cap = W.MeridianEngines ? W.MeridianEngines.cap : function (n) { return Math.min(Number(n) || ANSWER, ANSWER); };   /* the kernel's (node tools load this file alone) */
  function words(raw) {
    var t = String(raw == null ? "" : raw);
    try { var j = JSON.parse(t), m = (((j.choices || [])[0] || {}).message) || {}; t = String(m.content != null ? m.content : j.content != null ? j.content : t); } catch (e) { /* not JSON: the text stays as it is */ }
    return t.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^[\s\S]*<\/think>/, "").trim();
  }
  /* What every script gets before it starts:
     - no terminal: nobody can answer a prompt there, so a command that asks a question reads "end of input" and moves on
       instead of waiting forever;
     - termux-setup-storage asks to rebuild ~/storage when it already exists; that question is skipped when storage is linked. */
  function prep(cmd) {
    cmd = String(cmd).replace(/(^|[\n;&|]\s*)termux-setup-storage\b/g, function (a, pre) { return pre + '{ [ -d "$HOME/storage/shared" ] && echo "Shared storage is already linked." || termux-setup-storage; }'; });
    return "exec </dev/null\n" + cmd;
  }
  function out(r) {
    var t = String(r.text || "");
    if (r.err) t += (t ? "\n" : "") + r.err;
    if (!/\nexit \d+\s*$/.test(t)) t += "\nexit " + (r.state === "done" && r.code >= 0 ? r.code : r.state === "cancelled" ? 130 : 1);
    return t;
  }
  var quiet = {
    core: available,
    open: function (cmd, meta, opt) {
      if (!available()) return "missing";
      var id = "q-" + Date.now().toString(36) + "-" + (++seq).toString(36), req = { script: prep(cmd), stream: true };
      if (opt && opt.jobKind) req.jobKind = String(opt.jobKind);
      try { if (String(work().start("termux", id, JSON.stringify(req))) !== "ok") return "Meridian Core did not take the command."; } catch (e) { return "Meridian Core did not take the command."; }
      return { id: id };
    },
    poll: function (h) {
      var r = record(app(), h.id);
      if (!r || r.state === "running") return JSON.stringify({ done: false, hot: hot(r), out: r ? String(r.text || "") : "" });
      return JSON.stringify({ done: true, out: out(r), code: r.state === "done" ? r.code : r.state === "cancelled" ? 130 : r.code > 0 ? r.code : 1 });   /* refused or stopped is never exit 0 */
    },
    cancel: function (h) { try { if (h && h.id) work().cancel(h.id); } catch (e) { /* already gone: nothing to cancel */ } }
  };
  /* ---------- one quiet script, whole ----------
     Through the page's own runner when it has one (Parallel's Console: jobOpen, jobPoll, jobCancel), else through Core. Resolves
     { out, code } when it ends; rejects when it cannot start or runs past maxMs (then it is cancelled). cancelled (optional):
     asked at each look; when it says yes the job is cancelled in Termux too and the promise rejects with "Stopped by the owner." */
  var STOPPED = "Stopped by the owner.", LATE = "The Sandbox job ran past its time limit and was stopped.", BUSY_WAIT_MS = 180000;   /* how long to wait for a runner that holds another job */
  var REASONS = { busy: "Termux is busy with another command.", full: "Too many commands are running.", missing: "Termux is not installed.",
                  setup: "Termux is not connected to Parallel yet (Setup).", permission: "Android has not allowed Parallel to run Termux commands." };
  function channel() {
    var P = W.MeridianPage, f = function (n) { return P && typeof P.need(n) === "function" ? P.need(n) : null; };
    if (!f("parallel.jobOpen") || !f("parallel.jobPoll")) return available() ? quiet : null;
    return { open: f("parallel.jobOpen"), poll: f("parallel.jobPoll"), cancel: f("parallel.jobCancel") || function () { }, core: f("parallel.core") || function () { return false; } };
  }
  /* look() each time one of this app's jobs in Core changes, the moment Core says so; the answer ends it. null: nobody says */
  function heed(look) { try { return W.MeridianBus ? W.MeridianBus.subscribe("tlm.work." + app(), look) : null; } catch (e) { return null; } }
  function script(cmd, maxMs, cancelled) {
    return new Promise(function (resolve, reject) {
      var h = channel(); if (!h) { reject(new Error("Meridian Core is needed to reach Termux from here: install or open Core.")); return; }
      var t0 = Date.now(), handle = null, timer = 0, started = 0, seen = 0, unsub = null, soon = 0, ended = false;
      function isCancelled() { try { return typeof cancelled === "function" && !!cancelled(); } catch (e) { return false; } }
      function over(f, x) { if (ended) return; ended = true; if (timer && timer.stop) timer.stop(); clearTimeout(soon); if (unsub) { try { unsub(); } catch (e) { /* leaving the bus must not drop the end */ } } f(x); }
      /* Core says when the job's record changes; a runner without Core says nothing, so it is looked at quickly at first and
         then more and more seldom. The clock's second stays as the net under both (a notice can be missed while the page sleeps) */
      function watch() {
        unsub = h.core && h.core() ? heed(look) : null;
        timer = W.MeridianClock.every(1, look, { name: "fixer.sandbox", hidden: true });
        if (!unsub) (function again(ms) { soon = setTimeout(function () { look(); if (!ended && ms < 1000) again(ms * 1.6); }, ms); })(30);
        look();
      }
      (function open() {
        if (isCancelled()) { reject(new Error(STOPPED)); return; }
        var r; try { r = h.open(cmd, null, {}); } catch (e) { r = String(e && e.message || e); }
        if (r && typeof r === "object") { handle = r; handle.kind = "sandbox"; started = seen = Date.now(); watch(); return; }
        if (r === "busy" && Date.now() - t0 < BUSY_WAIT_MS) { setTimeout(open, 900); return; }
        reject(new Error(REASONS[r] || String(r || "Termux did not take the job.")));
      })();
      function look() {
        if (ended) return;
        var st = null; try { st = JSON.parse(h.poll(handle)); } catch (e) { st = null; }
        if (st && st.done) { over(resolve, { out: String(st.out || "").replace(/\r/g, ""), code: Number(st.code) }); return; }
        if (st && st.hot) { started += Date.now() - seen; if (W.MeridianEngines && W.MeridianEngines.stand) W.MeridianEngines.stand(Date.now() - seen); }
        seen = Date.now();
        var no = isCancelled() ? STOPPED : Date.now() - started > maxMs ? LATE : "";
        if (no) { try { h.cancel(handle); } catch (e) { /* stopping the script may fail: the error still goes */ } over(reject, new Error(no)); }
      }
    });
  }
  /* run.script, in every app; Chat's page answers it with its own slot and pill instead (chat-phone-termux-jobs.js, loaded later) */
  if (W.MeridianEngines) W.MeridianEngines.answer("run", "script", function (q, ctx) {
    var sig = ctx.signal;
    return script(String(q.script || ""), Math.max(1, ctx.left() - 3) * 1000, function () { return !!(sig && sig.aborted); }).then(function (r) {
      return { verdict: "ran", state: "ran", code: r.code, out: r.out, why: "", evidence: "Termux ran it, exit " + r.code };
    }, function (e) { var m = String(e && e.message || e), st = m === STOPPED ? "stopped" : m === LATE ? "late" : "refused"; return { verdict: st, state: st, code: null, out: "", why: m }; });
  });
  function cancel(id) { try { if (live[id]) work().cancel(id); } catch (e) { /* cancel may miss: the page still marks it stopped */ } }

  /* run.job: another engine's way to a job (its steps are the asker's business, so the sheet is left out). An asker that
     stops, or whose time is over, stops the job in Core too: nothing goes on that nobody waits for */
  if (W.MeridianEngines) W.MeridianEngines.answer("run", "job", function (q, ctx) {
    var id = "";
    if (ctx.signal) ctx.signal.addEventListener("abort", function () { if (id) cancel(id); });
    return W.MeridianJobs.run(String(q.kind || ""), q.req || {}, { timeoutMs: Math.max(1, ctx.left() - 0.3) * 1000, prefix: ctx.from, steps: false, onProgress: q.onProgress, onStart: function (x) { id = x; } });
  });
  /* run.model: an engine's way to a model. The page's run shows it as one of its steps, unless steps is false */
  if (W.MeridianEngines) W.MeridianEngines.answer("run", "model", function (q, ctx) {
    var J = W.MeridianJobs, id = "";
    if (!q.job) throw new Error("a model request names its job");
    if (ctx.signal) ctx.signal.addEventListener("abort", function () { if (id) J.cancel(id); });
    return J.model(String(q.job), q.path || "/v1/chat/completions", q.body, { timeoutMs: Math.max(1, ctx.left() - 0.3) * 1000, prefix: q.prefix || ctx.from, steps: q.steps, pick: q.pick, onEnd: q.onEnd, onProgress: q.onProgress,
      onStart: function (x) { id = x; if (q.onStart) q.onStart(x); } }).then(function (r) { return Object.assign({}, r, { words: r.ok ? J.words(r.text) : "" }); });
  });

  W.MeridianJobs = { running: running, available: available, app: app, http: http, run: run, wait: wait, model: model, cancel: cancel, ANSWER: ANSWER, cap: cap, words: words, prep: prep, out: out, quiet: quiet, hot: hot, channel: channel, script: script, heed: heed };
  if (typeof module !== "undefined" && module.exports) module.exports = W.MeridianJobs;
})(typeof window !== "undefined" ? window : globalThis);
