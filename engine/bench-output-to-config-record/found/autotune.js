// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 259-259 (keepUndo)
  function keepUndo(m) { var a = store(); a.undo[m.id] = { tune: JSON.parse(JSON.stringify(m.tune || {})), env: JSON.parse(JSON.stringify((X.build && X.build.env) || {})), at: Date.now() }; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 260-266 (write)
  function write(m, set, env) {
    m.tune = Object.assign({}, m.tune || {}); Object.keys(set).forEach(function (k) { m.tune[k] = set[k] === undefined || set[k] === null ? "" : String(set[k]); });
    var ch = Object.keys(env || {}).length;
    if (ch && W.TweaksPro) { var b = TweaksPro.cfg(); Object.keys(env).forEach(function (k) { b.env[k] = env[k]; }); }
    saveX();
    if (ch && W.TweaksPro) termuxRun(TweaksPro.envScript(TweaksPro.cfg()), 60);
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 267-271 (undo)
  function undo(m, repaint) {
    var a = store(), u = a.undo[m.id]; if (!u) return false;
    m.tune = u.tune; if (X.build) { X.build.env = u.env; if (W.TweaksPro) termuxRun(TweaksPro.envScript(TweaksPro.cfg()), 60); }
    delete a.undo[m.id]; delete a.last[m.id]; saveX(); say("Undone: " + m.name + " has its earlier settings again.", repaint); return true;
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 278-279 (label)
  function label(s) { return (s.backend === "cpu" ? "CPU" : s.backend === "hybrid" ? "CPU+GPU" + (s.ngl ? " · " + s.ngl + " layers on the GPU" : "") : s.backend === "gpu-ffn" ? "GPU + CPU (feed-forward on the CPU)" : s.backend === "gpu-attn" ? "GPU + CPU (attention on the CPU)" : "GPU all layers")
      + (s.ncmoe != null && s.ncmoe !== "" ? " · experts of " + s.ncmoe + " layers on the CPU" : "") + (s.nommap ? " · held in memory" : "") + (s.b ? " · batch " + s.b : "") + (s.poll != null && s.poll !== "" ? " · poll " + s.poll : "") + (s.prio ? " · priority " + s.prio : "") + (s.strict ? " · strict cores" : "") + (s.bin ? " · " + binName(s.bin) : "") + " · " + s.threads + " threads" + (s.cpumask ? " · cores " + s.cpumask : "") + (s.ub ? " · ub " + s.ub : "") + (s.fa && s.fa !== "auto" ? " · FA " + s.fa : "") + (s.sme === "off" ? " · SME2 off" : ""); }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 282-282 (rank)
  function rank(list) { return list.filter(function (t) { return t.r && score(t.r) < Infinity; }).sort(function (a, b) { return (a.r.hot - b.r.hot) || (score(a.r) - score(b.r)); }); }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 283-283 (markBest)
  function markBest() { var r = rank(ST.tests.filter(function (t) { return t.stage !== "C"; })); ST.best = r[0] || null; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 369-391 (decide)
  function decide(m, d, C, repaint) {
    ST.cur = -1;
    var nowC = C.filter(function (t) { return t.tag === "cnow"; })[0], cand = rank(C.filter(function (t) { return t.tag !== "cnow"; }));
    var best = cand[0];
    if (!best) { ST.run = false; say("The confirm runs did not finish: nothing changed." + firstErr(C), repaint); return; }
    ST.best = best;
    var nb = nowC && nowC.r && score(nowC.r) < Infinity ? nowC.r : null;
    /* 3.0.32 the choices: every setup that ran, best first, kept for this model, each with its own Use this */
    var a = store(); a.cands = a.cands || {};
    a.cands[m.id] = { at: Date.now(), now: nb ? pack({ label: "Your settings now", s: nowC.s, r: nb }) : null,
      list: choices(m) };
    saveX();
    if (a.choose !== false) {
      ST.run = false;
      say("Done: " + ST.tests.length + " tests. Pick the setup you want below, each with its numbers; ★ is the fastest typical turn" + (nb ? " (your settings now: " + nb.tg.toFixed(1) + " writing, " + Math.round(nb.pp) + " reading)" : "") + ".", repaint);
      return;
    }
    if (nb && score(best.r) > score(nb) * 0.97) {
      ST.run = false;
      say("Your settings are already as fast as anything tried: " + nb.tg.toFixed(1) + " t/s writing, " + Math.round(nb.pp) + " t/s reading (best other: " + best.r.tg.toFixed(1) + " / " + Math.round(best.r.pp) + "). Kept them.", repaint); return;
    }
    use(m, pack(best), nb, d, repaint);
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 392-399 (choices)
  /* confirmed setups first (3 runs, on each binary), then the rest that ran, one row per setup */
  function choices(m) {
    var noBin = function (t) { var s2 = Object.assign({}, t.s); delete s2.bin; return args(m, s2) + "|" + (s2.sme || "") + "|" + JSON.stringify(t.env || {}); };
    var C = rank(ST.tests.filter(function (t) { return t.stage === "C" && t.tag !== "cnow"; })), seen = {};
    C.forEach(function (t) { seen[noBin(t)] = 1; });
    var rest = rank(ST.tests.filter(function (t) { return t.stage !== "C" && t.tag !== "now"; })).filter(function (t) { var k = noBin(t); if (seen[k]) return false; seen[k] = 1; return true; });
    return C.concat(rest).slice(0, 12).map(pack);
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 400-400 (pack)
  function pack(t) { return { label: label(t.s), s: t.s, env: t.env || {}, r: { pp: t.r.pp, tg: t.r.tg, pp2: t.r.pp2 || 0, tg2: t.r.tg2 || 0, hot: !!t.r.hot, reps: t.r.reps || 1 } }; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 401-415 (use)
  /* apply one setup to the model (the winner, or the one the owner picked) */
  function use(m, c, nb, d, repaint) {
    var s = c.s, set = { backend: s.backend, threads: s.threads, cores: s.cpumask ? maskCores(s.cpumask) : "", ub: s.ub || "", fa: s.fa || "auto", bin: s.bin || "", b: s.b || "", poll: s.poll != null ? s.poll : "", prio: s.prio || "", cpustrict: s.strict ? "on" : "", ncmoe: s.ncmoe != null ? s.ncmoe : "", mmap: s.nommap ? "off" : "" };
    /* the More options fields are written only when the setup has them: applying a setup never clears the owner's own */
    ["b", "poll", "prio", "cpustrict", "ncmoe", "mmap"].forEach(function (k) { if (set[k] === "" || set[k] == null) delete set[k]; });
    if (s.backend === "hybrid") set.ngl = nglOf(m, s); else if (s.backend === "gpu" || s.backend === "gpu-ffn" || s.backend === "gpu-attn") set.ngl = 99;
    if (s.sme) set.sme = s.sme;
    var cx = d ? fitCtx(m, d, meshTuneFor(m)) : 0; if (cx) set.ctx = cx;
    keepUndo(m); write(m, set, c.env);
    var gain = nb ? Math.round((score(nb) / score(c.r) - 1) * 100) : 0;
    store().last[m.id] = { at: Date.now(), label: label(s), side: s.backend === "cpu" ? "CPU" : s.backend === "hybrid" ? "CPU+GPU" : "GPU", bin: s.bin || "", pp: c.r.pp, tg: c.r.tg, base: nb ? { pp: nb.pp, tg: nb.tg } : null, hot: !!c.r.hot, ctx: cx || 0, tests: ST.tests.length, full: ST.full };
    saveX(); ST.run = false;
    say("Applied to " + m.name + ": " + label(s) + (cx ? " · context " + cx : "") + ". " + c.r.tg.toFixed(1) + " t/s writing, " + Math.round(c.r.pp) + " t/s reading"
      + (nb ? " (was " + nb.tg.toFixed(1) + " / " + Math.round(nb.pp) + ", a typical turn " + gain + "% " + (gain >= 0 ? "faster" : "slower") + ")" : "") + ". Undo puts the earlier settings back. Load the model again to use it.", repaint);
  }
