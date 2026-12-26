/* MERIDIAN_OUTSIDE  meridian-outside.js: the tools of this app for an agent outside the phone (peer/online).

   Core has the door: the sign-in, the owner's Allow before anything runs or changes, and the limits (native/gate, GateServer). It
   hands two asks here, to the app whose engines do the work:
     aurora.tools   {} -> { tools }                                     what this phone offers now (kernel/model-tools mcp)
     aurora.tool    { tool, args, client, visit, allowed } -> { ok, text, from, png }
   A tool that is more than reading is refused unless Core says the owner allowed exactly this call. Another app never gets here;
   this page itself (Self-Test) may only read. Each visit has its own session, so what one agent read never marks another's turn. */
(function (W) {
  "use strict";
  var T = W.MeridianTools, visits = {}, ROOM = 24000, KEEP = 12;
  function mayAsk(ctx, reads) { if (ctx.far ? ctx.from !== "core" : !reads) throw new Error("Only Meridian Core hands work of an outside agent on."); }
  function visit(id, ctx) {
    var v = visits[id]; if (!v) { var ids = Object.keys(visits); if (ids.length >= KEEP) delete visits[ids[0]]; v = visits[id] = {}; }
    /* one session a call, with this visit's memory: two calls at once each keep their own time and their own Stop */
    return T.session({ room: ROOM, again: true, away: true, memory: v, ask: function (e, a, i, s) { return W.MeridianEngines.ask(e, a, i, { from: "outside", seconds: Math.max(1, Math.min(s || 60, ctx.left())), signal: ctx.signal }); } });
  }
  function shell(cmd, ctx, seconds) {
    return W.MeridianEngines.ask("run", "script", { script: cmd, kind: "outside" }, { from: "outside", seconds: Math.max(1, Math.min(seconds, ctx.left())), signal: ctx.signal }).then(function (r) {
      var o = r.output || {}; if (o.state !== "ran") return { ok: false, text: "It was not run: " + (o.why || r.why || "Termux did not answer") };
      var t = String(o.out || ""); return { ok: o.code === 0, text: (t.length > ROOM ? t.slice(0, ROOM / 2) + "\n… (" + (t.length - ROOM) + " characters left out)\n" + t.slice(-ROOM / 2) : t || "(no output)") + (o.code ? "\nexit " + o.code : "") };
    });
  }
  /* what changes something, after the owner's Allow */
  var ACT = {
    write_file: function (a, ctx) { var j = T.fileJob(a.path, a.content); return j ? shell(j.cmd, ctx, 120) : Promise.resolve({ ok: false, text: "The file's text could not be packed." }); },
    build_program: function (a, ctx) {
      return W.MeridianEngines.ask("build", "program", { prompt: a.description, lang: a.language }, { from: "outside", seconds: ctx.left(), signal: ctx.signal }).then(function (r) {
        var f = r.output && r.output.files || []; if (!f.length) return { ok: false, text: "No program came out: " + (r.output && r.output.note || r.why) };
        return { ok: r.verdict === "pass", text: (r.verdict === "pass" ? "The program passed its tests." : "The program did not pass its tests.") + " " + (r.output.note || "") + "\n" + f.map(function (x) { return "FILE " + x.path + "\n" + x.text; }).join("\n\n").slice(0, ROOM) };
      });
    }
  };
  W.MeridianEngines.answer("aurora", "tools", function (i, ctx) { mayAsk(ctx, true); return { verdict: "read", tools: T.mcp().filter(function (t) { return t.name !== "run_command"; }) }   /* a command is Core's own: it also runs while this app stands still */; });
  W.MeridianEngines.answer("aurora", "tool", function (i, ctx) {
    var call = { name: String(i.tool || ""), arguments: i.args && typeof i.args === "object" ? i.args : {} }, v = T.validate(call);
    mayAsk(ctx, T.reads(call.name));
    if (!v.ok) return { verdict: "wrong", ok: false, text: "Not run: " + v.errors.join("; ") };
    if (!T.reads(call.name) && i.allowed !== true) throw new Error("The owner has not allowed this call.");
    return (ACT[call.name] ? ACT[call.name](call.arguments, ctx) : visit(String(i.visit || ""), ctx).run(call)).then(function (r) {
      var png = r.media && r.media.png ? String(r.media.png).replace(/^data:image\/png;base64,/, "") : "";
      return { verdict: r.ok ? "done" : "failed", ok: !!r.ok, text: String(r.text || ""), from: r.from || "phone", png: png };
    });
  });
})(window);
