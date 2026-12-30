/* The optimizer's hands on the page: how a model runs fastest on this phone.

   What to try, what a result is worth and what wins is decided in one place, Core's engine.tune (native/tune, Rust). This
   file only reads the phone, runs the llama-bench line it is given in Termux, hands back what came out, and shows it.
   Everything that measures a model's speed goes through optimize(): Auto-tweak (goal all), the speed test (speed), the
   thread sweep (threads) and the search model's test (read), so their numbers are the same numbers.

   One llama-bench run measures many settings with the model loaded once (it reads the model again only when a model
   option changes), so a search takes about ten loads, not fifty. Before each run it waits (up to 60 s) until the CPU is at
   its starting temperature + 3 C, and a run is marked throttled when Android lowered the big cores' clock meanwhile.
   A search that was stopped goes on where it was for six hours: its results are kept with the model.

     MeridianAutoTune.optimize({ goal, m, now, full, more, script, on, stopped }) -> Promise<Core's answer, with .out>
     MeridianAutoTune.start(m, full, repaint) / stop / undo / use(m, choice)     Auto-tweak and what it applies
     MeridianAutoTune.card(def) / wire(repaint, def)                             its card on Tweaks > Auto */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("bench.autotune", function () { return window.MeridianAutoTune; });
(function (W) {
  "use strict";
  var COOL_C = 42, COOL_MAX = 60, KEEP_MS = 6 * 3600000;
  var ST = fresh();
  function fresh() { return { run: false, stop: false, msg: "", det: null, a: null, modelId: "", full: false }; }
  function store() { if (!X.autotune || typeof X.autotune !== "object") X.autotune = {}; var a = X.autotune; a.undo = a.undo || {}; a.last = a.last || {}; a.open = a.open || {}; return a; }
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function live() { return MeridianPage.need("chat.live"); }
  function base(p) { return String(p || "").replace(/^.*\//, ""); }

  /* ---------------------------------------------------------------- the phone and its llama.cpp */
  var DETECT = [
    "set +f",
    'command -v llama-bench >/dev/null 2>&1 && echo "BENCH yes"',
    /* 3.0.32 the two llama.cpps a model can run on: Termux's package and the owner's own build (Tweaks › Build) */
    '[ -x "${PREFIX:-/usr}/bin/llama-bench" ] && echo "BIN|package"; [ -x $HOME/.meridian/bin/llama-bench ] && echo "BIN|build"',
    'echo "BUILD|$(llama-server --version 2>&1 | grep -m1 -oE "version: [0-9]+" | tr -dc 0-9)"',
    'timeout 20 llama-server --list-devices 2>&1 | grep -E "^ +[A-Za-z]+[0-9]*: " | sed "s/^ */DEV|/"',
    'command -v vulkaninfo >/dev/null 2>&1 && vulkaninfo --summary 2>/dev/null | grep -m1 deviceName | sed "s/.*= */GPU|/"'
  ].join("\n");
  /* The phone is Core's: what it is (chip, CPU features) is the profile (MeridianPlatform), what it does now (clocks,
     memory, temperature) the readings (MeridianTelemetry);
     DETECT asks Termux only about llama.cpp: llama-bench, the two builds, the backends it lists, the Vulkan GPU name. */
  function phoneFacts(d) {
    var T = W.MeridianTelemetry, P = W.MeridianPlatform, now = T ? T.now() : null, p = P ? P.props() : {}, ck = T ? T.clocks() : { cpu: [] };
    d.maker = p["ro.soc.manufacturer"] || ""; d.soc = p["ro.soc.model"] || ""; d.hw = p["ro.hardware"] || ""; d.plat = p["ro.board.platform"] || ""; d.model = p["ro.product.model"] || "";
    ck.cpu.forEach(function (c) { (c.ids || []).forEach(function (id) { d.cpus.push({ id: id, max: (c.hw || 0) * 1000, cap: (c.limit || 0) * 1000 }); if (c.part) d.parts[id] = c.part; }); });
    d.feat = P ? P.features() : "";
    if (now) { d.memTotal = now.memTotal || 0; d.memAvail = now.memAvail || 0; d.tempC = now.cpu || 0; }
    d.fromCore = !!now;
    return d;
  }
  function parseDetect(out) {
    var d = phoneFacts({ soc: "", hw: "", plat: "", maker: "", model: "", cpus: [], parts: {}, feat: "", memTotal: 0, memAvail: 0, bench: false, build: 0, bins: [], devs: [], gpu: "", tempC: 0 });
    String(out || "").split("\n").forEach(function (l) {
      var f = l.split("|");
      if (/^BENCH yes/.test(l)) d.bench = true;
      else if (f[0] === "BUILD") d.build = Number(f[1]) || 0;
      else if (f[0] === "BIN") d.bins.push(f[1]);
      else if (f[0] === "DEV") d.devs.push(f.slice(1).join("|").trim());
      else if (f[0] === "GPU") { d.gpu = f.slice(1).join("|").trim(); try { if (d.gpu) localStorage.setItem("m-gpu", d.gpu); } catch (er) { } }   /* 3.0.32 Chat's S26 set reads it (chat.js gpuName) */
    });
    d.cpus.sort(function (a, b) { return a.id - b.id; });
    d.hasVk = d.devs.some(function (x) { return /vulkan/i.test(x); });
    d.hasOcl = d.devs.some(function (x) { return /opencl/i.test(x); });
    d.hasGpu = d.hasVk || d.hasOcl;
    d.sme = /\bsme2?\b/.test(d.feat);
    return d;
  }
  function bigCpu(d) { return (d.cpus || []).reduce(function (a, c) { return !a || c.max > a.max || (c.max === a.max && c.id > a.id) ? c : a; }, null); }
  function haystack(d) { return [d.soc, d.hw, d.plat, d.maker, "|", d.gpu].concat(d.devs || []).join(" "); }
  /* what Core's optimizer wants to know about the phone */
  function facts(d) {
    return { cpus: (d.cpus || []).map(function (c) { return { id: c.id, max: c.max }; }), sme: !!d.sme, gpu: !!(d.hasGpu || !d.devs.length), opencl: !!d.hasOcl,
      xclipse: /xclipse/i.test(d.gpu + " " + d.devs.join(" ")), build: d.build || 0, bins: d.bins || [] };
  }
  /* a model's settings in the optimizer's words (the same names the model keeps them under) */
  function settings(m, tu) {
    tu = tu || meshTuneFor(m); var a = tu.adv || {}, L = (m.meta && m.meta.layers) || 32, ngl = Number(meshNgl(m, tu)), split = tu.backend === "gpu-ffn" || tu.backend === "gpu-attn";
    return { backend: split ? tu.backend : ngl === 0 ? "cpu" : ngl >= L ? "gpu" : "hybrid", ngl: ngl, threads: tu.threads, tb: a.tb || "", cores: tu.cores || "", ub: tu.ub || "", b: tu.b || "", fa: tu.fa, ctk: tu.ctk,
      sme: tu.sme && tu.sme !== "auto" ? tu.sme : "", bin: tu.bin || "", poll: a.poll || "", prio: a.prio || "", cpustrict: a.cpustrict || "", ncmoe: a.ncmoe || "", mmap: a.mmap || "" };
  }
  /* what was measured here before for this model: the fastest card Core keeps, as one more setup to try */
  function known(m) {
    var K = W.MeridianBenchCard, L = (m.meta && m.meta.layers) || 32; if (!K || !K.read) return [];
    var c = K.read(MAIN_PORT, { model: base(m.file), ok: true }).filter(function (x) { return Number(x.threads) > 0 && x.ngl !== ""; }).sort(function (a, b) { return b.tg - a.tg; })[0];
    return c ? [{ name: "Measured here before", set: { backend: Number(c.ngl) === 0 ? "cpu" : Number(c.ngl) >= L ? "gpu" : "hybrid", ngl: c.ngl, threads: c.threads, cores: c.cores, ctk: meshTuneFor(m).ctk } }] : [];
  }

  /* ---------------------------------------------------------------- one run in Termux */
  function smeLine(s) { return s === "off" ? "export GGML_KLEIDIAI_SME=0\n" : /^[1-8]$/.test(s || "") ? "export GGML_KLEIDIAI_SME=" + s + "\n" : ""; }
  /* which llama-bench: the build's (with its libraries), the package's, or whatever the model starts with (llamaEnv) */
  function binLine(b) {
    if (b === "build") return 'LB=$HOME/.meridian/bin/llama-bench; export LD_LIBRARY_PATH="$HOME/.meridian/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\n';
    if (b === "package") return 'LB="${PREFIX:-/usr}/bin/llama-bench"; unset LD_LIBRARY_PATH\n';
    return 'LB=$(command -v llama-bench)\n';
  }
  function script(m, r, file) {
    var L = (file || "F=" + sq(meshPath(m.file)) + "\n") + '[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n' + (m ? llamaEnv(meshTuneFor(m)) : "set -f\n") + binLine(r.bin)
      + '[ -x "$LB" ] || { echo "NOBENCH"; exit 4; }\n' + 'taskset -cp 0-$(($(set +f; ls -d /sys/devices/system/cpu/cpu[0-9]* | wc -l)-1)) $$ >/dev/null 2>&1\n' /* a measurement may use every core; Core's commands start on the saving ones */ + (m ? killPort("all") : "") + "pkill -x llama-bench\n";
    Object.keys(r.env || {}).forEach(function (k) { if (/^[A-Z0-9_]+$/.test(k) && /^[\w.-]*$/.test(String(r.env[k]))) L += "export " + k + "=" + r.env[k] + "\n"; });
    var args = String(r.args);
    /* --load-mode replaced --no-mmap in llama.cpp; an older llama-bench knows only -mmp */
    if (/(^| )-lm none( |$)/.test(args)) { L += 'LM="-lm none"; "$LB" --help 2>&1 | grep -q -- "--load-mode" || LM="-mmp 0"\n'; args = args.replace("-lm none", "$LM"); }
    return L + smeLine(r.sme)
      + 'E=$HOME/.meridian/autotune.err; mkdir -p $HOME/.meridian; S=$(date +%s)\n'
      /* line by line: the live window shows each result as it comes */
      + "timeout " + Number(r.limit) + ' "$LB" -m "$F" ' + args + ' -o jsonl 2>"$E" | while IFS= read -r l; do case "$l" in "{"*) echo "$l";; esac; done\n'
      + 'echo "TIME|$(( $(date +%s) - S ))"\n'
      + 'grep -iE "error|fail|abort|unable|not supported|out of memory" "$E" | tail -n 2 | sed "s/^/ERR|/"\necho AT_END\n';
  }
  /* before a run: wait until Core reads the CPU at or under coolTo (at most COOL_MAX s) -> Promise<degrees or null> */
  function coolDown(coolTo, stopped) {
    var T = W.MeridianTelemetry, t0 = Date.now();
    if (!T || !coolTo) return Promise.resolve(null);
    T.want(true, "autotune");
    return new Promise(function (done) {
      var look = function () {
        var d = T.fresh(), c = d && d.cpu != null ? d.cpu : null;
        if (stopped() || c == null || c <= coolTo || Date.now() - t0 >= COOL_MAX * 1000) { if (live()) live().cooling(null); T.want(false, "autotune"); done(c); return; }
        if (live()) live().cooling(c, Math.round(coolTo));
        setTimeout(look, 5000);
      };
      look();
    });
  }
  /* the big cores' limit now (kHz), from Core's reading just after a run: Android lowers it when the phone is hot */
  function capNow(d) {
    var T = W.MeridianTelemetry, big = bigCpu(d); if (!T || !big) return Promise.resolve(0);
    return new Promise(function (done) { T.next(function () { var c = T.clocks().cpu.filter(function (x) { return (x.ids || []).indexOf(big.id) >= 0; })[0]; done(c ? (c.limit || 0) * 1000 : 0); }); });
  }
  function detect(m) { return MeridianEngines.script((typeof wakeWrite === "function" ? wakeWrite() : "") + (m ? llamaEnv(meshTuneFor(m)) : "") + DETECT + "\n", 60, { from: "models", run: "autotune", kind: "test" }).then(function (r) { return parseDetect(r.out); }); }

  /* ---------------------------------------------------------------- the one way to measure
     o: goal ("all" | "speed" | "threads" | "read"), m (the model), now (its settings), known, full, more, runs (results
     kept from before, filled here), file (shell line that sets F, for a model that is not in the list), title, det (what
     detect() read), on(answer) after every step, stopped() -> Core's last answer; { stopped } or { why } when it has none */
  function optimize(o) {
    var runs = o.runs || {}, stopped = o.stopped || function () { return false; }, last = "", m = o.m, name = o.name || (m && m.name) || "";
    var quit = function (x) { if (live()) live().done(x.why || (x.stopped ? "Stopped. Nothing was changed by this run." : "")); return x; };
    if (live()) live().open({ title: o.title || "Auto-tweak", model: name });
    return (o.det ? Promise.resolve(o.det) : detect(m)).then(function (d) {
      if (stopped()) return quit({ stopped: true });
      if (!d.bench) return quit({ why: "llama-bench is not installed with this llama.cpp. In Termux: pkg install llama-cpp (or build it in Tweaks › Build)." });
      var big = bigCpu(d), cap0 = big ? big.cap || big.max : 0, coolTo = Math.max(COOL_C, Math.round(d.tempC || 0) + 3), meta = (m && m.meta) || {};
      var q = { op: "next", goal: o.goal, full: !!o.full, more: !!o.more, phone: facts(d), chip: haystack(d), model: { file: base(m && m.file), layers: meta.layers || 0, experts: meta.experts || 0 }, now: o.now || {}, known: o.known || [], runs: runs };
      if (o.det0) o.det0(d);
      var next = function () {
        if (stopped()) return quit({ stopped: true });
        var a = engineAsk("engine.tune", q);
        if (!a || !a.do) return quit({ why: "Meridian Core is needed: it decides what to measure. Open Core once, then try again." });
        a.out = last; if (o.on) o.on(a);
        if (a.do === "done") return a;
        var r = a.run, temp = null, sc = (typeof wakeWrite === "function" ? wakeWrite() : "") + script(m, r, o.file);
        if (live()) live().test({ label: r.label, side: r.side, bin: r.binName, n: a.done + 1, tot: a.done + a.left, eta: time(a.secs), stage: "Step " + r.step + " of " + r.steps });
        return coolDown(coolTo, stopped).then(function (c) {
          temp = c; if (stopped()) return { stopped: true };
          return live() ? live().run(sc, { max: r.limit + 60, cmd: (r.binName ? r.binName + ": " : "") + "llama-bench -m " + (base(m && m.file) || name) + " " + r.args })
            : MeridianEngines.script(sc, r.limit + 60, { from: "models", run: "autotune", kind: "test" });
        }).then(function (res) {
          /* Stop ends the whole search, and the run it cut off is no result: it is measured again when the search goes on */
          if (!res || stopped() || (res.stopped && !res.crashed)) return quit({ stopped: true });
          /* neither is a Termux that did not answer; what was measured so far is kept */
          if (res.ok === false && !res.crashed) return quit({ why: "Termux did not finish the test: " + (String(res.out || "").replace(/\n?exit \d+\s*$/, "").trim().split("\n").pop().slice(0, 160) || "no answer") + ". Nothing was changed; start it again to go on from here." });
          return capNow(d).then(function (cap) {
            last = String(res.out || "");
            var g = engineAsk("engine.tune", { op: "read", out: last }) || { rows: [], err: "" }, err = res.crashed ? "Crashed: " + String(res.crashed).slice(0, 140) : g.err;
            runs[r.id] = { rows: g.rows, err: err, hot: !!(cap0 && cap && cap < cap0 * 0.97), temp: temp || 0 };
            if (live() && err) live().result({ label: r.label, side: r.side, bin: r.binName, pp: 0, tg: 0, err: err });
            else if (live()) shown(a, q, r);
            return next();
          });
        });
      };
      return next();
    });
  }
  /* the live window's line for a run that ended: the best of what it measured */
  function shown(a, q, r) {
    var was = a.table.length, b = engineAsk("engine.tune", q), c = b && b.table ? b.table.slice(was).filter(function (x) { return !x.err; }) : [];
    c.sort(function (x, y) { return (x.speed.turn || 1e9) - (y.speed.turn || 1e9) || y.speed.pp - x.speed.pp; });
    if (c[0]) live().result({ label: c[0].label, side: c[0].side, bin: r.binName, pp: c[0].speed.pp, tg: c[0].speed.tg, pp2: c[0].speed.pp2, tg2: c[0].speed.tg2, err: "" });
  }
  function time(s) { return s < 90 ? Math.round(s) + " s" : Math.round(s / 60) + " min"; }

  /* ---------------------------------------------------------------- Auto-tweak */
  function say(msg, repaint) { ST.msg = msg; if (!ST.run && live()) live().done(msg); if (repaint) repaint(); }
  function models() { return (typeof meshModels === "function" ? meshModels() : []).filter(function (m) { return m && m.file && !m.missing; }); }
  function picked(def) { var id = ST.modelId || store().pick, L = models(); return L.filter(function (m) { return m.id === id; })[0] || def || L[0] || null; }
  /* the search this model was in the middle of: the same question, asked not long ago */
  function resume(m, key) {
    var a = store(), o = a.open[m.id];
    if (!o || o.key !== key || !(Date.now() - o.at < KEEP_MS)) o = a.open[m.id] = { key: key, at: Date.now(), runs: {} };
    return o;
  }
  function start(m, full, repaint) {
    if (ST.run) return;
    if (typeof busy !== "undefined" && busy) { toast("Wait for the answer to finish"); return; }
    m = m || picked(); if (!m) { toast("Add a model in Models first"); return; }
    /* llama-bench tries the graphics chip with the whole file, which no phone's memory holds; the port's own search is for these */
    if (W.MeridianPreset && MeridianPreset.large(m)) { say("A large mixture is tuned on its own port: Core › Models › 8080, Find the fastest cores.", repaint); toast("Core › Models › 8080: Find the fastest cores"); return; }
    var a = store(), now = settings(m), more = !!a.more, open = resume(m, JSON.stringify([m.file, m.bytes || 0, now, !!full, more]));
    ST = fresh(); ST.run = true; ST.full = !!full; ST.modelId = m.id;
    if (typeof X.mesh === "object") X.mesh.loaded = ""; if (typeof rolesDown === "function") rolesDown(); saveX();
    say(Object.keys(open.runs).length ? "Going on where it stopped…" : "Reading this phone…", repaint);
    return optimize({ goal: "all", m: m, now: now, known: known(m), full: full, more: more, runs: open.runs, stopped: function () { return ST.stop; }, det0: function (d) { ST.det = d; },
      on: function (r) { ST.a = r; saveX(); if (r.do === "run") say("Step " + r.run.step + " of " + r.run.steps + ": " + r.run.label, repaint); }
    }).then(function (r) {
      ST.run = false;
      if (r.stopped) { say("Stopped. Nothing was changed. Auto-tweak goes on from here when you start it again.", repaint); return; }
      if (r.do !== "done") { say(r.why, repaint); return; }
      delete a.open[m.id]; end(m, r, repaint);
    });
  }
  /* what the owner reads when it is over, and the winner applied when he left that to us */
  function end(m, r, repaint) {
    var a = store(), n = r.now, b = r.best, line = function (c) { return c.speed.tg.toFixed(1) + " t/s writing, " + Math.round(c.speed.pp) + " t/s reading"; };
    r.table.filter(function (c) { return c.step === 3; }).forEach(function (c) { keepCard(m, c); });
    if (r.verdict === "none") { say("No setup ran on this phone, nothing changed. " + r.why, repaint); return; }
    a.cands = a.cands || {}; a.cands[m.id] = { at: Date.now(), now: n, list: r.choices, tests: r.table.length }; saveX();
    if (r.verdict !== "faster") { say("Kept your settings: " + (n ? line(n) + ". " : "") + r.why, repaint); return; }
    if (a.choose !== false) { say("Done, " + r.table.length + " setups measured. " + r.why + " Pick the one you want below; ★ is the fastest.", repaint); return; }
    use(m, b, repaint);
  }
  /* each confirmed setup becomes the Mind's build card (method "llama-bench": the kernels at fixed sizes, not comparable
     with a server's timings, so its own card; DUPLICATES.md C5) */
  function keepCard(m, c) {
    var K = W.MeridianBenchCard, s = c.set, ok = !c.err && c.speed.pp > 0 && c.speed.tg > 0; if (!K) return;
    K.put({ method: "llama-bench", port: MAIN_PORT, role: "chat", model: base(m.file || m.name), modelBytes: m.bytes || 0, build: c.bin || "current", ctx: "512", threads: String(s.threads), cores: s.cores || "",
      ngl: String(s.backend === "cpu" ? 0 : s.ngl), args: c.args, ok: ok, why: c.err || "", pp: c.speed.pp, tg: c.speed.tg, rssMb: 0 });
  }
  /* apply one setup to the model (the winner, or the one the owner picked), with the context the memory has room for */
  function use(m, c, repaint) {
    var a = store(), set = Object.assign({}, c.set), tn = meshTuneFor(m), n = ((a.cands || {})[m.id] || {}).now, TP = MeridianPage.need("build.tweakspro"), env = c.env || {}, ch = Object.keys(env).length;
    a.undo[m.id] = { tune: JSON.parse(JSON.stringify(m.tune || {})), env: JSON.parse(JSON.stringify((X.build && X.build.env) || {})), at: Date.now() };
    /* a model that is loaded now holds the memory it would be judged by: its context stays as it is */
    var T = W.MeridianTelemetry, now = T ? T.now() : null, room = !X.mesh.loaded && now && typeof fitRoom === "function" ? fitRoom(m, set, (now.memAvail || 0) * 1024) : null;
    if (room && room.ctk !== tn.ctk) set.ctk = room.ctk;
    if (room && room.ctx > tn.ctx) set.ctx = room.ctx; else room = room && set.ctk ? room : null;
    m.tune = Object.assign({}, m.tune || {}); Object.keys(set).forEach(function (k) { m.tune[k] = set[k] == null ? "" : String(set[k]); });
    if (ch && TP) { var b = TP.cfg(); Object.keys(env).forEach(function (k) { b.env[k] = env[k]; }); }
    var s = c.speed, gain = n && n.speed.turn && s.turn ? Math.round((n.speed.turn / s.turn - 1) * 100) : null;
    a.last[m.id] = { at: Date.now(), label: c.label, side: c.side, bin: c.bin || "", pp: s.pp, tg: s.tg, base: n ? { pp: n.speed.pp, tg: n.speed.tg } : null, hot: !!s.hot, ctx: set.ctx || 0, tests: ((a.cands || {})[m.id] || {}).tests || 0, full: ST.full };
    saveX(); ST.run = false; envOut(ch);
    say("Applied to " + m.name + ": " + c.label + (set.ctk ? " · KV cache " + set.ctk + " (memory is tight)" : "") + (set.ctx ? " · context " + set.ctx : "") + ". " + s.tg.toFixed(1) + " t/s writing, " + Math.round(s.pp) + " t/s reading"
      + (gain == null ? "" : ", a typical turn " + Math.abs(gain) + " % " + (gain >= 0 ? "faster" : "slower") + " than before") + ". Undo puts the earlier settings back. Load the model again to use it.", repaint);
  }
  function envOut(on) { var TP = MeridianPage.need("build.tweakspro"); if (on && TP) MeridianEngines.script(TP.envScript(TP.cfg()), 30, { from: "models" }); }
  function undo(m, repaint) {
    var a = store(), u = a.undo[m.id]; if (!u) return false;
    var env = X.build && JSON.stringify(X.build.env || {}) !== JSON.stringify(u.env);
    m.tune = u.tune; if (X.build) X.build.env = u.env; envOut(env);
    delete a.undo[m.id]; delete a.last[m.id]; saveX(); say("Undone: " + m.name + " has its earlier settings again.", repaint); return true;
  }
  function stop(repaint) {
    if (!ST.run) return;
    ST.stop = true; MeridianEngines.stop("autotune"); if (live()) live().stop();
    setTimeout(function () { MeridianEngines.script("pkill -x llama-bench; " + killPort("all") + "echo OK", 10, { from: "models" }); }, 600);
    say("Stopping…", repaint);
  }

  /* ---------------------------------------------------------------- the card on Tweaks › Auto */
  function two(a, b, digits) { return !a ? "–" : a.toFixed(digits) + (b ? "<br><small>" + b.toFixed(digits) + " @2K</small>" : ""); }
  function card(def) {
    var m = picked(def), L = models(), a = store(), last = m && a.last[m.id], d = ST.det, r = ST.a, mine = m && ST.modelId === m.id;
    var h = '<div class="x-card" id="atcard"><div class="x-cardh"><b>Auto-tweak</b><span>real tests on this phone · no rebuild</span></div>'
      + '<p class="x-muted">Measures how this model runs fastest here, and changes your settings only when another setup is surely faster.</p>';
    if (!L.length) return h + '<p class="pg-note">Add a model in Models first.</p></div>';
    h += '<label class="x-muted" style="display:block">Model<select id="atmodel"' + (ST.run ? " disabled" : "") + '>' + L.map(function (x) { return '<option value="' + e(x.id) + '"' + (m && x.id === m.id ? " selected" : "") + '>' + e(x.name || x.file) + '</option>'; }).join("") + '</select></label>';
    if (d && mine) {
      var by = {}; d.cpus.forEach(function (c) { if (c.max) by[c.max] = (by[c.max] || 0) + 1; });
      var cl = Object.keys(by).map(Number).sort(function (x, y) { return y - x; }).map(function (k) { return by[k] + "×" + (k / 1e6).toFixed(2) + " GHz"; }).join(" + "), big = bigCpu(d);
      h += '<p class="x-muted">This phone: ' + e([d.model, d.soc || d.hw, d.gpu].filter(Boolean).join(" · ")) + (cl ? "<br>Cores: " + e(cl) : "") + (d.sme ? " · SME2" : "") + (d.tempC ? " · " + Math.round(d.tempC) + " °C at start" : "")
        + (big && big.cap && big.cap < big.max * 0.97 ? '<br><b>Android holds the big cores at ' + (big.cap / 1e6).toFixed(2) + ' of ' + (big.max / 1e6).toFixed(2) + ' GHz</b> (performance profile or heat): results are for that cap.' : "")
        + (r && r.chip ? '<br>Published setup tried as one of them: ' + e(r.chip) : "") + '</p>';
    }
    if (ST.msg && mine) h += '<p class="x-muted" id="atmsg">' + e(ST.msg) + '</p>';
    if (ST.run && r && r.do === "run") {
      h += '<div style="height:6px;border-radius:3px;background:var(--x-line,#333);margin:6px 0"><div style="height:6px;border-radius:3px;background:var(--x-acc,#5b8);width:' + Math.round(100 * r.done / Math.max(1, r.done + r.left)) + '%"></div></div>'
        + '<p class="x-muted">Run ' + (r.done + 1) + ' of about ' + (r.done + r.left) + ' · about ' + time(r.secs) + ' left</p>'
        + '<p class="x-muted" id="atnow">Now: <b>' + e(r.run.label) + '</b><br><code style="font-size:11px;word-break:break-all">llama-bench ' + e(r.run.args) + (r.run.sme === "off" ? " (GGML_KLEIDIAI_SME=0)" : "") + '</code></p>';
    }
    var T = mine && r ? r.table.filter(function (c) { return c.err || c.speed.turn; }) : [];
    if (T.length) {
      var top = Math.max.apply(null, T.map(function (c) { return c.speed.tg || 0; }).concat([1])), bt = r.best ? r.best.label : "";
      h += '<table class="x-tbl" id="attbl"><tr><th>Setup</th><th>Read t/s</th><th>Write t/s</th><th>s/turn</th><th>°C</th></tr>' + T.map(function (c) {
        var s = c.speed, win = bt && c.step === 3 && c.label === bt;
        return '<tr' + (win ? ' style="font-weight:600"' : "") + '><td>' + (win ? "★ " : "") + e(c.label) + (s.hot ? " · throttled" : "") + (c.err ? '<br><small>' + e(c.err) + '</small>' : '<div style="height:3px;background:var(--x-acc,#5b8);width:' + Math.round(100 * s.tg / top) + '%"></div>') + '</td>'
          + '<td>' + two(s.pp, s.pp2, 0) + '</td><td>' + two(s.tg, s.tg2, 1) + '</td><td>' + (s.turn ? s.turn.toFixed(1) : "–") + '</td><td>' + (s.temp ? Math.round(s.temp) : "") + '</td></tr>';
      }).join("") + '</table><p class="pg-note">Read = prompt speed, Write = answer speed, @2K = with 2048 tokens already in the chat, s/turn = seconds for 800 read + 256 written. The last step measures the best ones three times.</p>';
    }
    var cs = m && a.cands && a.cands[m.id], list = cs && Array.isArray(cs.list) ? cs.list.filter(function (c) { return c && c.set && c.speed; }) : [];
    if (list.length && !ST.run) {
      h += '<div id="atpick"><p class="x-sec2" style="margin:10px 0 4px">Your choices for ' + e(m.name) + '</p>' + list.map(function (c, i) {
        var s = c.speed;
        return '<div class="at-c"><div><b>' + (i === 0 ? "★ " : "") + e(c.side) + '</b><small>' + e(c.label) + '</small><span>' + Math.round(s.pp) + ' read · ' + s.tg.toFixed(1) + ' write' + (s.pp2 ? ' · @2K ' + Math.round(s.pp2) + ' / ' + s.tg2.toFixed(1) : '') + ' · ' + s.turn.toFixed(1) + ' s/turn' + (s.hot ? ' · throttled' : '') + (s.reps > 1 ? ' · ' + s.reps + ' runs' : '') + '</span></div>'
          + '<button class="btn' + (i === 0 ? ' primary' : '') + '" data-atuse="' + i + '">Use this</button></div>';
      }).join("") + (cs.now && cs.now.speed ? '<p class="pg-note">Your settings then: ' + Math.round(cs.now.speed.pp) + ' read · ' + cs.now.speed.tg.toFixed(1) + ' write · ' + cs.now.speed.turn.toFixed(1) + ' s/turn.</p>' : '')
        + '<p class="pg-note">Fastest is not always yours: a CPU setup leaves the GPU free, a GPU one keeps the CPU cool.</p></div>';
    }
    if (last && !ST.run) h += '<p class="x-muted">Last applied: ' + e(last.label) + ' · ' + last.tg.toFixed(1) + ' t/s writing, ' + Math.round(last.pp) + ' reading' + (last.base ? ' (was ' + last.base.tg.toFixed(1) + ' / ' + Math.round(last.base.pp) + ')' : "") + (last.hot ? " · measured while throttled" : "") + '</p>';
    h += '<div class="x-row">' + (ST.run ? '<button class="btn" id="atstop">Stop</button>' : '<button class="btn primary" id="atgo">Auto-tweak</button><button class="btn" id="atsweep">All combinations</button>')
      + (m && a.undo[m.id] && !ST.run ? '<button class="btn" id="atundo">Undo</button>' : "") + '</div>'
      + (ST.run ? "" : '<div class="tw-opt"><div class="tw-l"><b>Let me choose</b><span>Otherwise the fastest setup is applied by itself.</span></div><label class="tw-tg"><input type="checkbox" id="atchoose"' + (a.choose !== false ? " checked" : "") + '><i></i></label></div>'
        + '<div class="tw-opt"><div class="tw-l"><b>More options</b><span>Batch, polling, priority, strict cores and GPU + CPU splits too.</span></div><label class="tw-tg"><input type="checkbox" id="atmore"' + (a.more ? " checked" : "") + '><i></i></label></div>'
        + '<p class="pg-note">Auto-tweak tries every place a model can run, then tunes the best two; All combinations tunes every one of them, slower and warmer.</p>') + '</div>';
    return h;
  }
  function wire(repaint, def) {
    var g = function (id) { return document.getElementById(id); };
    var m = function () { return picked(def); };
    if (g("atmodel")) g("atmodel").onchange = function () { ST.modelId = this.value; ST.a = null; ST.msg = ""; store().pick = this.value; saveX(); repaint(); };
    if (g("atgo")) g("atgo").onclick = function () { start(m(), false, repaint); };
    if (g("atsweep")) g("atsweep").onclick = function () { start(m(), true, repaint); };
    if (g("atstop")) g("atstop").onclick = function () { stop(repaint); };
    if (g("atundo")) g("atundo").onclick = function () { undo(m(), repaint); repaint(); };
    if (g("atchoose")) g("atchoose").onchange = function () { store().choose = this.checked; saveX(); };
    if (g("atmore")) g("atmore").onchange = function () { store().more = this.checked; saveX(); };
    Array.prototype.forEach.call(document.querySelectorAll("[data-atuse]"), function (b) { b.onclick = function () {
      var mm = m(), cs = mm && store().cands && store().cands[mm.id], c = cs && cs.list.filter(function (x) { return x && x.set && x.speed; })[Number(b.getAttribute("data-atuse"))]; if (!c) return;
      use(mm, c, repaint); repaint();
    }; });
  }

  if (!document.getElementById("at-css")) {   /* 3.0.32 the choices list */
    var st = document.createElement("style"); st.id = "at-css";
    st.textContent = ".at-c{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 10px;margin:6px 0;border-radius:12px;border:1px solid var(--x-line,rgba(255,255,255,.12));background:rgba(127,127,127,.06)}"
      + ".at-c>div{display:grid;gap:2px;min-width:0}.at-c small{opacity:.7;font-size:11px;overflow-wrap:anywhere}.at-c span{font-size:12px;font-variant-numeric:tabular-nums}.at-c .btn{flex:none}";
    (document.head || document.documentElement).appendChild(st);
  }
  W.MeridianAutoTune = { optimize: optimize, detect: detect, parseDetect: parseDetect, settings: settings, script: script, start: start, stop: stop, undo: undo, use: use, card: card, wire: wire, state: function () { return ST; } };
})(window);
