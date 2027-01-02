/* GLEGOO_COLAB  glegoo-colab.js: one program on a computer at Google, step by step. No screen here: what it needs is handed in.
     GleGooColab.run({ code, kind: "cpu" | "gpu", ask, step, id }) -> Promise of { ok, out, err, value, error, runtime, why }
       ask(tool, args) -> Promise of { text, data } or { why }      every step goes through GleGoo's one way out
       step(n, state, words)                                        0 find, 1 start, 2 run; state: now | did | bad
       id() -> a new UUID
     A computer that already runs there and is of the right kind is used again; it stays until the owner stops it or Google does.
     Google cuts a call off after a time while the program goes on: the same call again takes its answer up (execute_code). */
(function (W) {
  "use strict";
  var KIND = { cpu: "VARIANT_CPU", gpu: "VARIANT_GPU" };
  function spec(r) { return r && r.runtimeSpec || {}; }
  /* what the owner may have of this kind: the plain shape first, and the T4 before rarer cards, which are seldom free */
  function choose(specs, kind) {
    return (specs || []).filter(function (s) { return s && s.eligible && s.key && s.key.variant === KIND[kind]; }).map(function (s) { return s.key; }).sort(function (a, b) {
      function w(k) { return (k.shape === "SHAPE_STANDARD" ? 0 : 10) + (k.accelerator === "NONE" || k.accelerator === "T4" ? 0 : 1); }
      return w(a) - w(b); })[0] || null;
  }
  function named(k) { return !k || !k.accelerator || k.accelerator === "NONE" ? "processor only" : "graphics card " + k.accelerator; }
  function again(why) { return /DEADLINE_EXCEEDED|UNAVAILABLE|could not be reached/i.test(String(why || "")); }

  async function run(o) {
    var r, found, name, i;
    o.step(0, "now", "");
    r = await o.ask("list_runtimes", {}); if (r.why) { o.step(0, "bad", ""); return { ok: false, why: r.why, signin: r.signin }; }
    found = ((r.data && r.data.runtimes) || []).filter(function (x) { return spec(x).variant === KIND[o.kind]; })[0];
    if (found) { o.step(0, "did", "one is running"); o.step(1, "did", named(spec(found))); name = found.name; }
    else {
      r = await o.ask("list_runtime_specs", {}); if (r.why) { o.step(0, "bad", ""); return { ok: false, why: r.why }; }
      var k = choose(r.data && r.data.runtimeSpecs, o.kind);
      if (!k) { o.step(0, "bad", ""); return { ok: false, why: o.kind === "gpu" ? "Google gives your account no graphics card now. Choose Processor, or try later." : "Google gives your account no computer now. Try later." }; }
      o.step(0, "did", "none was running"); o.step(1, "now", named(k));
      var req = o.id(), args = { requestId: req, runtime: { runtimeSpec: k } };
      for (i = 0; i < 4; i++) { r = await o.ask("create_runtime", args); if (!r.why || !again(r.why)) break; }   /* the same request id: Google goes on with the one it began */
      name = r.data && r.data.name;
      if (r.why || !name) { o.step(1, "bad", ""); return { ok: false, why: /FAILED_PRECONDITION/.test(r.why || "") ? "Google has no such computer free for you now. Try later, or choose Processor." : r.why || "Google started none." }; }
      o.step(1, "did", named(k));
    }
    o.step(2, "now", "");
    var run1 = { session: name + "/sessions/glegoo", code: o.code, executionId: o.id() };
    for (i = 0; i < 12; i++) { r = await o.ask("execute_code", run1); if (!r.why || !again(r.why)) break; }
    if (r.why) { o.step(2, "bad", ""); return { ok: false, why: r.why, runtime: name }; }
    var d = r.data || {}, e = d.executionError;
    o.step(2, e ? "bad" : "did", e ? "it ended with a fault" : "");
    return { ok: !e, out: d.stdout || "", err: d.stderr || "", value: d.result || "", error: e ? (e.name || "Error") + ": " + (e.value || "") : "", cut: !!d.outputTruncated, runtime: name };
  }
  W.GleGooColab = { run: run, choose: choose };
})(typeof window === "undefined" ? globalThis : window);
