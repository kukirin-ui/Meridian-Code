/* meridian-router.js: the Models engine's asks in every app: which running model gets a job, how it did, and the model ports. */
/* ---------- models.choose and models.outcome: the Models engine's asks ----------
   Core decides which running model gets a job, for every app and for jobs no page asked about (Choice.java, called by core/work); choose
   only asks it before the request is built, for a caller that makes it for that model. "learned": the measured record put
   this model first or keeps it there, and evidence says how it did; "defaults": the table's order.
   outcome keeps a check's verdict (a run, the Sandbox, the renderer, the owner) under the model Core says answered. */
(function (W) {
  "use strict";
  function choose(q, ctx) {
    var job = String(q.job || ""), req = { job: job };
    if (!job) throw new Error("choose needs a job");
    if (Number(q.pick) > 0) req.pick = String(Math.floor(Number(q.pick)));
    if (q.image) req.image = "1";
    if (q.text) req.text = String(q.text).slice(0, 8000);
    if (Number(q.chars) > 0) req.chars = String(Math.floor(Number(q.chars)));
    return ctx.ask("run", "job", { kind: "route", req: req }).then(function (a) {
      var r = a.output; if (!r) throw new Error(a.why || "Core did not answer");
      var t = r.route || {}, port = r.ok ? Number(r.text) || 0 : 0;
      if (!port) throw new Error(r.err || "no model for this job");
      return { verdict: t.why ? "learned" : "defaults", evidence: String(t.why || ""), used: t.model ? [t.model] : [], port: port, model: String(t.model || ""), order: t.order || [port], tried: t.tried || [], route: t };
    });
  }
  function outcome(q, ctx) {
    /* how an adapter's work ended: { slot, pass, by, why } or { slot, note, by } (engine/adapter-manager keeps the count) */
    if (q.slot) {
      var A = W.MeridianPage.need("adapters"); if (!A) throw new Error("no adapters on this page");
      if (q.note) A.note(q.slot, q.note, q.by || ""); else A.outcome(q.slot, q.pass === true, q.by || "", q.why);
      return { verdict: "kept", evidence: String(q.by || "") };
    }
    var t = q.route || {}, kind = String(t.measure || t.job || ""), model = String(t.model || ""), reward = typeof q.pass === "boolean" ? (q.pass ? 1 : 0) : Number(q.reward);
    if (!kind || !model) throw new Error("nobody said which model answered: not kept");
    if (!(reward >= 0 && reward <= 1)) throw new Error("no verdict: not kept");
    if (!q.evidence) throw new Error("a verdict says what checked it: not kept");
    return ctx.ask("knowledge", "outcome", { action: "model:" + kind, ctx: model.slice(0, 64), reward: reward, evidence: String(q.evidence).slice(0, 200) }).then(function (r) {
      if (!r.output) throw new Error(r.why || "Core did not keep it");
      return r.output;
    });
  }
  /* models.state and models.serve: the ports, read and started by Core only (core/work: "ports", "wake", "sleep"), so every
     app sees the same and nothing starts around the Fit, the Governor or the owner's keep and idle (engine/residency-manager) */
  function core(ctx, kind, req) {
    return ctx.ask("run", "job", { kind: kind, req: req || {} }).then(function (a) { if (!a.output) throw new Error(a.why || "Core did not answer."); return a.output; });
  }
  function state(q, ctx) {
    return core(ctx, "ports").then(function (r) {
      var d = null; if (!r.ok) throw new Error(r.err || "Core did not answer.");
      try { d = JSON.parse(r.text); } catch (e) { }
      if (!d || !Array.isArray(d.ports)) throw new Error("This Core cannot say which models run. Install the same version of Core and of this app.");
      var l = q.port ? d.ports.filter(function (p) { return p.port === Number(q.port); }) : d.ports;
      if (!l.length) throw new Error("There is no model port " + q.port + ".");
      return { ports: l, freeMb: Number(d.freeMb) > 0 ? d.freeMb : 0, used: l.map(function (p) { return p.running; }).filter(Boolean), evidence: "each port's own /health, /slots and /props, asked now" };
    });
  }
  function serve(q, ctx) {
    var on = q.on !== false, what = String(q.port || q.job || "");
    if (!what || !on && !(Number(what) > 0)) throw new Error(on ? "serve needs a port or a job" : "serve needs the port to stop");
    return core(ctx, on ? "wake" : "sleep", on ? { job: what, on: !!q.fresh } : { job: what }).then(function (r) {
      var t = r.route || {}, why = String(t.why || (r.ok ? "" : r.err || "")), port = Number(t.port) || Number(q.port) || 0;
      if (why || !port) return { verdict: "fail", on: on, port: port, state: "", why: why || "Core did not say which port it is.", said: String(r.text || ""), evidence: String(r.text || "").trim().split("\n").slice(-3).join("\n") };
      /* the start says READY only after the port's own /health and its role's test; Core looks once more, so what is told is so now */
      return state({ port: port }, ctx).then(function (s) {
        var p = s.ports[0], good = on ? p.state === "loaded" : p.state === "stopped";
        return Object.assign({}, p, { verdict: good ? "pass" : "fail", on: on, said: String(r.text || ""), freeMb: s.freeMb, used: s.used, evidence: s.evidence,
          why: good ? "" : p.why || "Port " + port + (on ? " was started, but does not answer now." : " was stopped, but something still answers there.") });
      });
    });
  }
  W.MeridianEngines.answer("models", "state", state);
  W.MeridianEngines.answer("models", "serve", serve);
  W.MeridianEngines.answer("models", "choose", choose);
  W.MeridianEngines.answer("models", "outcome", outcome);
})(typeof window !== "undefined" ? window : globalThis);
