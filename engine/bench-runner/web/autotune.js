/* Meridian Chat 3.0.00: Auto-tweak. Measures, on this phone, every sensible way to run the model the owner picks, with the
   llama.cpp that is already installed (no rebuild; clocks are only read, never written), and shows each test as it runs.
   1. Detect: SoC, cores per cluster (cpuinfo_max_freq) and the cap Android puts on them now (scaling_max_freq), CPU
      features (SME2), RAM, the build's devices (llama-server --list-devices) and GPU name (vulkaninfo).
   2. Tests, one llama-bench job each (-p 512 -n 64, -o jsonl), so every result appears on the screen at once:
      A. placement: the owner's settings, the published setup for this SoC (soc-presets.js, as one more candidate, never
         applied untested), CPU on each core group (fastest cluster, fastest two, ... all, PocketPal's 80% rule), GPU with
         2 and 4 threads, CPU+GPU split.
      B. the grid on the best 2 placements (Smart) or on every placement (All combinations): flash attention off/on,
         ubatch 128/256/512 (64 too on Xclipse), SME2 auto/off when the CPU has SME2.
      C. confirm: the top 3 and the owner's settings again, 3 repetitions each; only a confirmed win (3% or more) is applied.
   3. Before each test it waits (up to 60 s) for the phone to cool to its starting temperature + 3 °C (never above 42 °C
      when it started cooler), and marks a test throttled when the big cores' cap dropped below the cap at the start.
   4. Score: seconds for a typical turn, 800 tokens read + 256 written (800/pp + 256/tg, docs/claude_handoff_v1.md), the mean
      of an empty chat and one with 2048 tokens in it (3.0.32: llama-bench -d 0,2048).
   5. The winner is written to that model's settings (Tweaks › llama.cpp) with Undo. The KV cache type is lowered to q8_0
      only when the Fit says the model is tight in free RAM at f16 (kvFor), with flash attention allowed and the owner's
      own type unset; context only grows, to the largest that fits free RAM.
   Method from llama.cpp's llama-bench (MIT; -o jsonl, -C masks), thread rules seen in Ollama (performance cores, PR
   #6264) and PocketPal (src/utils/deviceCapabilities.ts). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("bench.autotune", function () { return window.MeridianAutoTune; });
(function (W) {
  "use strict";
  var COOL_C = 42, COOL_MAX = 60;
  /* 3.0.32 every test also runs with 2048 tokens already in the chat (-d 0,2048): on the S26 flash attention looked fine with
     an empty chat and read ~8x slower at 2K (the owner's RESULTS.md, section 6), so a test without depth picked it for long chats */
  var P_TOK = 512, N_TOK = 64, DEPTH = 2048, BENCH = "-p " + P_TOK + " -n " + N_TOK + " -d 0," + DEPTH;
  var CTX_STEPS = [4096, 8192, 12288, 16384, 24576, 32768];
  var ST = fresh();
  function fresh() { return { run: false, stop: false, msg: "", tests: [], det: null, preset: null, stage: "", cur: -1, t0: 0, best: null, modelId: "", full: false, err: "" }; }
  function store() { if (!X.autotune || typeof X.autotune !== "object") X.autotune = {}; var a = X.autotune; a.undo = a.undo || {}; a.last = a.last || {}; return a; }
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------------------------------------------------------------- 1. detect */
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
  /* clusters by max clock, fastest first; each with its core ids */
  function clusters(d) {
    var by = {};
    (d.cpus || []).forEach(function (c) { if (c.max) (by[c.max] = by[c.max] || []).push(c.id); });
    return Object.keys(by).map(Number).sort(function (a, b) { return b - a; }).map(function (khz) { return { max: khz, ids: by[khz] }; });
  }
  function mask(ids) { var v = 0; ids.forEach(function (i) { v += Math.pow(2, i); }); return "0x" + v.toString(16).toUpperCase(); }
  function haystack(d) { return [d.soc, d.hw, d.plat, d.maker, "|", d.gpu].concat(d.devs || []).join(" ").toLowerCase(); }
  function match(d) { var L = (W.SOC_PRESETS && W.SOC_PRESETS.list) || [], h = haystack(d); for (var i = 0; i < L.length; i++) if (L[i].match.test(h)) return L[i]; return null; }
  /* the big cores' cap now (kHz) and their hardware max; Android's performance profile can hold the cap down all the time */
  function bigCpu(d) { var cl = clusters(d); return cl[0] ? cl[0].ids[cl[0].ids.length - 1] : 0; }
  function capOf(d) { var id = bigCpu(d), c = (d.cpus || []).filter(function (x) { return x.id === id; })[0]; return c ? { cap: c.cap, max: c.max } : { cap: 0, max: 0 }; }

  /* ---------------------------------------------------------------- the published setup as a candidate */
  function val(p) { return p ? p[0] : undefined; }
  function resolve(p, d) {
    var c = {}, why = [], gpuOk = d.hasGpu || !d.devs.length;
    if (!p) return { set: c, why: why, env: {} };
    var be = val(p.backend);
    if (be === "opencl") {
      if (d.hasOcl) { c.backend = "gpu"; why.push("OpenCL in this build"); }
      else { be = "cpu"; why.push("this build has no OpenCL, so the preset's CPU values apply"); }
    }
    if (be === "cpu") c.backend = "cpu";
    else if (be === "gpu" || be === "hybrid") {
      if (gpuOk) c.backend = be; else { c.backend = "cpu"; why.push("this build has no GPU backend: CPU"); }
    }
    var src = c.backend === "cpu" && p.cpu ? Object.assign({}, p, p.cpu) : p;
    if (c.backend !== "cpu" && val(p.ngl)) c.ngl = val(p.ngl);
    if (val(src.threads)) c.threads = val(src.threads);
    if (val(src.cpumask)) c.cores = maskCores(val(src.cpumask));   /* 3.0.37 one way to pin: Cores */
    if (val(p.ub) && (!p.ubUntil || (d.build && d.build < p.ubUntil))) c.ub = val(p.ub);
    if (val(p.fa) && !(c.backend === "cpu" && p.cpu)) c.fa = val(p.fa);
    if (val(p.ctk) === "f16") c.ctk = "f16";
    var env = {}; Object.keys(p.env || {}).forEach(function (k) { env[k] = val(p.env[k]); });
    return { set: c, env: env, why: why };
  }
  /* the Fit's need for a context and KV cache type against 85% of the RAM free now (d.memAvail, KiB); null when either is not known */
  function fitsFree(m, d, c, ctk) {
    if (typeof fitEstimate !== "function" || !d || !d.memAvail) return null;
    var need = fitEstimate(m, c, ctk || "f16").need;
    return isFinite(need) ? need <= d.memAvail * 1024 * 0.85 : null;
  }
  function fitCtx(m, d, tu) {
    if (typeof fitEstimate !== "function" || !d.memAvail) return 0;
    var cap = (m.meta && m.meta.trainCtx) || 32768, best = 0;
    CTX_STEPS.forEach(function (c) { if (c <= cap && fitsFree(m, d, c, tu.ctk) === true) best = c; });
    return best > (tu.ctx || 0) ? best : 0;
  }
  /* RAM tight: the model at its context does not fit free RAM with an f16 KV cache (the fitCtx check), so the cache is
     halved to q8_0. Only when the owner left the KV cache type unset, and never with flash attention off: llama.cpp
     quantizes the V cache only with flash attention (-ctv needs -fa; meshOpts turns -fa on for it). Not tight, not
     known, or flash attention off: null, the cache stays as it is (f16). */
  function kvFor(m, d, tu) {
    if (m && m.tune && m.tune.ctk) return null;
    if (!tu || tu.fa === "off") return null;
    return fitsFree(m, d, tu.ctx || 8192, "f16") === false ? "q8_0" : null;
  }

  /* ---------------------------------------------------------------- llama-bench */
  function layers(m) { return (m.meta && m.meta.layers) || 32; }
  function nglOf(m, s) { return s.backend === "cpu" ? 0 : s.backend === "gpu-ffn" || s.backend === "gpu-attn" ? 99 : s.backend === "hybrid" ? (Number(s.ngl) > 0 && Number(s.ngl) < layers(m) ? Number(s.ngl) : Math.max(1, Math.floor(layers(m) / 2))) : Number(s.ngl) > 0 ? Number(s.ngl) : 99; }
  /* Chat's taskset core list ("6-8", "4,5,6") as a -C mask, so "your settings now" is measured on the same cores */
  function coresMask(c) {
    var ids = []; String(c || "").split(",").forEach(function (p) { var r = p.trim().match(/^(\d+)(?:-(\d+))?$/); if (!r) return; for (var i = Number(r[1]); i <= Number(r[2] || r[1]); i++) ids.push(i); });
    return ids.length ? mask(ids) : "";
  }
  function args(m, s) {
    var a = ["-ngl " + nglOf(m, s), "-t " + (s.threads || 4)];
    if (/^0x[0-9a-f]+$/i.test(s.cpumask || "")) a.push("-C " + s.cpumask);
    if (/^\d+$/.test(String(s.ub || ""))) a.push("-ub " + s.ub);
    var q = s.ctk && s.ctk !== "f16";
    if (q) a.push("-fa 1 -ctk " + s.ctk + " -ctv " + s.ctk); else if (s.fa === "on") a.push("-fa 1"); else if (s.fa === "off") a.push("-fa 0");
    /* 3.0.32 More options: batch, polling, priority, strict placement, and the two GPU + CPU splits */
    if (/^\d+$/.test(String(s.b || ""))) a.push("-b " + s.b);
    if (/^\d{1,3}$/.test(String(s.poll == null ? "" : s.poll))) a.push("--poll " + s.poll);
    if (/^[0-3]$/.test(String(s.prio || ""))) a.push("--prio " + s.prio);
    if (s.strict) a.push("--cpu-strict 1");
    if (s.backend === "gpu-ffn") a.push('-ot "ffn_=CPU"'); else if (s.backend === "gpu-attn") a.push('-ot "attn_=CPU"');
    if (/^\d{1,3}$/.test(String(s.ncmoe == null ? "" : s.ncmoe))) a.push("--n-cpu-moe " + s.ncmoe);
    if (s.nommap) a.push("-mmp 0");
    return a.join(" ");
  }
  function smeLine(s) { return s.sme === "off" ? "export GGML_KLEIDIAI_SME=0\n" : s.sme === "auto" ? "unset GGML_KLEIDIAI_SME\n" : /^[1-8]$/.test(String(s.sme || "")) ? "export GGML_KLEIDIAI_SME=" + s.sme + "\n" : ""; }
  /* before a test: wait until Core reads the CPU at or under coolTo (at most COOL_MAX s) -> Promise<{ t, waited }> */
  function coolDown(coolTo, repaint) {
    var T = W.MeridianTelemetry, t0 = Date.now();
    if (!T || !coolTo) return Promise.resolve(null);
    T.want(true, "autotune");
    return new Promise(function (done) {
      var look = function () {
        var d = T.fresh(), c = d && d.cpu != null ? d.cpu : null, waited = Math.round((Date.now() - t0) / 1000);
        if (ST.stop || c == null || c <= coolTo || waited >= COOL_MAX) { if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").cooling(null); T.want(false, "autotune"); done(c == null ? null : { t: c, waited: waited }); return; }
        if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").cooling(c, Math.round(coolTo));
        setTimeout(look, 5000);
      };
      look();
    });
  }
  /* the big cores' cap now (kHz), from Core's reading just after a test */
  function capNow(d) {
    var T = W.MeridianTelemetry; if (!T) return Promise.resolve(0);
    return new Promise(function (done) { T.next(function () { var id = bigCpu(d), c = T.clocks().cpu.filter(function (x) { return (x.ids || []).indexOf(id) >= 0; })[0]; done(c ? (c.limit || 0) * 1000 : 0); }); });
  }
  /* one test = one job: run, report time and errors (cooling before and the cap after are Core's readings) */
  function script(m, d, t, reps) {
    var L = 'F=' + sq(meshPath(m.file)) + '\n[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n' + llamaEnv(meshTuneFor(m))
      + 'command -v llama-bench >/dev/null 2>&1 || { echo "NOBENCH"; exit 4; }\n' + killPort("all") + 'pkill -x llama-bench\n';
    Object.keys(t.env || {}).forEach(function (k) { if (/^[A-Z0-9_]+$/.test(k) && /^[\w.-]*$/.test(String(t.env[k]))) L += "export " + k + "=" + t.env[k] + "\n"; });
    L += smeLine(t.s);
    L += 'E=$HOME/.meridian/autotune.err; mkdir -p $HOME/.meridian; S=$(date +%s)\n'
      + binLine(t.s)
      /* line by line (a pipe into grep would hold the lines back until the end): the live window shows each test as it finishes */
      + 'timeout 300 "$LB" -m "$F" ' + args(m, t.s) + " " + BENCH + " -r " + (reps || 1) + ' -o jsonl 2>"$E" | while IFS= read -r l; do case "$l" in "{"*) echo "$l";; esac; done\n'
      + 'echo "TIME|$(( $(date +%s) - S ))"\n'
      + 'grep -iE "error|fail|abort|unable|not supported|out of memory" "$E" | tail -n 2 | sed "s/^/ERR|/"\necho AT_END\n';
    return L;
  }
  function parseOne(out) {
    var r = { pp: 0, tg: 0, pp2: 0, tg2: 0, secs: 0, cap: 0, cool: null, err: "" };
    String(out || "").split("\n").forEach(function (l) {
      if (l.charAt(0) === "{") { var o; try { o = JSON.parse(l); } catch (x) { return; } var deep = Number(o.n_depth) > 0, v = Number(o.avg_ts) || 0; if (o.n_prompt > 0 && !o.n_gen) { if (deep) r.pp2 = v; else r.pp = v; } else if (o.n_gen > 0) { if (deep) r.tg2 = v; else r.tg = v; } return; }
      var f = l.split("|");
      if (f[0] === "TIME") r.secs = Number(f[1]) || 0;
      else if (f[0] === "ERR") r.err = (r.err ? r.err + " " : "") + f.slice(1).join("|").trim();
      else if (/^MISSING/.test(l)) r.err = "the model file was not found";
      else if (/^NOBENCH/.test(l)) r.err = "llama-bench is not installed";
    });
    if (!(r.pp > 0 && r.tg > 0) && !r.err) r.err = "no result (the setup did not run on this build)";
    return r;
  }
  /* a typical turn with an empty chat and one with 2K tokens in it (when the build measured it): 800 read + 256 written each */
  function score(r) { if (!(r && r.pp > 0 && r.tg > 0)) return Infinity; var s0 = 800 / r.pp + 256 / r.tg; return r.pp2 > 0 && r.tg2 > 0 ? (s0 + 800 / r.pp2 + 256 / r.tg2) / 2 : s0; }

  /* ---------------------------------------------------------------- the tests */
  function groups(d) {
    var cl = clusters(d), G = [], seen = {}, n = (d.cpus || []).length || 8;
    var add = function (name, ids, threads, unmasked) { ids = ids.slice().sort(function (a, b) { return a - b; }); var k = unmasked ? "u" + threads : mask(ids); if (seen[k] || threads < 2) return; seen[k] = 1; G.push({ name: name, ids: ids, threads: threads, mask: unmasked ? "" : mask(ids) }); };
    var acc = [];
    cl.forEach(function (c, i) { acc = acc.concat(c.ids); if (i < cl.length - 1 || cl.length === 1) add(i === 0 ? "fastest cluster" : "fastest " + (i + 1) + " clusters", acc, acc.length); });
    cl.forEach(function (c, i) { if (i > 0 && i < cl.length - 1 && c.ids.length >= 2) add("cluster " + (i + 1) + " only", c.ids, c.ids.length); });
    if (n) add("all cores", (d.cpus || []).map(function (c) { return c.id; }), n, true);
    if (n > 4) add("80% of cores (PocketPal)", [], Math.floor(n * 0.8), true);
    return G;
  }
  function ubs(d) { var u = [128, 256, 512]; if (/xclipse/i.test(d.gpu + " " + d.devs.join(" "))) u.unshift(64); return u; }
  function placements(m, d, tu, base) {
    var P = [], G = groups(d), big = G[0];
    var keep = { ub: tu.ub, ctk: tu.ctk, fa: tu.fa };
    P.push({ tag: "now", label: "Your settings now", s: Object.assign({}, base) });
    var pr = ST.preset ? resolve(ST.preset, d) : null;
    if (pr && Object.keys(pr.set).length) P.push({ tag: "pub", label: "Published for " + ST.preset.name, s: Object.assign({}, base, pr.set), env: pr.env });
    G.forEach(function (g, i) { P.push({ tag: "cpu" + i, label: "CPU · " + g.name, s: Object.assign({ backend: "cpu", threads: g.threads, cpumask: g.mask }, keep) }); });
    if (d.hasGpu || !d.devs.length) {
      var gm = big ? big.mask : "", gt = big ? Math.min(4, big.threads) : 4;
      P.push({ tag: "gpu4", label: "GPU · all layers · " + gt + " threads", s: Object.assign({ backend: "gpu", threads: gt, cpumask: gm }, keep) });
      if (gt > 2) P.push({ tag: "gpu2", label: "GPU · all layers · 2 threads", s: Object.assign({ backend: "gpu", threads: 2, cpumask: gm }, keep) });
      if (big) P.push({ tag: "hyb", label: "CPU+GPU · half the layers on the GPU", s: Object.assign({ backend: "hybrid", threads: big.threads, cpumask: big.mask }, keep) });
    }
    return P;
  }
  function grid(m, d, p) {
    var J = [], fas = p.s.ctk && p.s.ctk !== "f16" ? ["on"] : ["off", "on"], smes = d.sme && p.s.backend !== "gpu" ? ["auto", "off"] : [""];
    fas.forEach(function (fa) { ubs(d).forEach(function (ub) { smes.forEach(function (sm) {
      J.push({ tag: p.tag + "-" + fa + ub + (sm ? "-sme" + sm : ""), label: p.label.replace(/^Your settings now$/, "Your placement") + " · FA " + fa + " · ub " + ub + (sm ? " · SME2 " + sm : ""), s: Object.assign({}, p.s, { fa: fa, ub: ub, sme: sm }), env: p.env });
    }); }); });
    return J;
  }
  /* 3.0.32 More options (the owner's switch): around the best setup so far, one change at a time: threads one fewer and one
     more, ubatch 32 and 1024, batch 1024 and 2048, polling 0 and 100, high priority, strict cores; on the GPU the two
     GPU + CPU splits; CPU+GPU a quarter, half and three quarters of the layers. Nothing here is applied without the owner. */
  function more(m, d, p) {
    var J = [], s0 = p.s, add = function (tag, lab, ch) { J.push({ tag: p.tag + "-m" + tag, label: lab, s: Object.assign({}, s0, ch), env: p.env }); };
    var cores = 0, mk = parseInt(s0.cpumask || "0", 16); while (mk) { cores += mk & 1; mk = Math.floor(mk / 2); }
    var maxT = cores || 8, t = Number(s0.threads) || 4;
    if (s0.backend !== "gpu" && s0.backend !== "gpu-ffn" && s0.backend !== "gpu-attn") {
      if (t > 1) add("t" + (t - 1), "threads " + (t - 1), { threads: t - 1 });
      if (t < maxT) add("t" + (t + 1), "threads " + (t + 1), { threads: t + 1 });
      add("strict", "strict cores", { strict: true });
    }
    [32, 1024].concat(ubs(d).indexOf(64) < 0 ? [64] : []).forEach(function (u) { if (String(u) !== String(s0.ub)) add("ub" + u, "ubatch " + u, { ub: u }); });
    [1024, 2048].forEach(function (b) { add("b" + b, "batch " + b, { b: b }); });
    [0, 100].forEach(function (v) { add("poll" + v, "polling " + v, { poll: v }); });
    add("prio2", "high priority", { prio: 2 });
    if (s0.backend === "gpu") { add("ffn", "GPU + CPU: feed-forward on the CPU", { backend: "gpu-ffn" }); add("attn", "GPU + CPU: attention on the CPU", { backend: "gpu-attn" }); }
    /* a MoE model: how many layers keep their experts on the CPU (all, three quarters, half), and the experts held in memory
       (RAM Plus may keep the cold ones) against read from the file */
    if ((m.meta && Number(m.meta.experts) > 1) && s0.backend !== "cpu") {
      var LM = layers(m); [LM, Math.round(LM * 0.75), Math.round(LM / 2)].filter(function (v, i, a) { return v > 0 && a.indexOf(v) === i; }).forEach(function (n) { add("moe" + n, "experts of " + n + " layers on the CPU", { ncmoe: n }); });
      add("moemem", "experts held in memory", { ncmoe: LM, nommap: true });
    }
    if (s0.backend === "hybrid") { var L = layers(m); [0.25, 0.5, 0.75].forEach(function (f) { var n = Math.max(1, Math.round(L * f)); add("ngl" + n, n + " of " + L + " layers on the GPU", { ngl: n }); }); }
    J.forEach(function (j) { j.label = "More · " + label(j.s); });
    return J;
  }
  /* which llama-bench: the build's (with its libraries), the package's, or whatever the model starts with (llamaEnv) */
  function binLine(s) {
    if (s.bin === "build") return 'LB=$HOME/.meridian/bin/llama-bench; export LD_LIBRARY_PATH="$HOME/.meridian/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\n';
    if (s.bin === "package") return 'LB="${PREFIX:-/usr}/bin/llama-bench"; unset LD_LIBRARY_PATH\n';
    return 'LB=$(command -v llama-bench)\n';
  }
  function binName(b) { return b === "build" ? "your build" : b === "package" ? "Termux's package" : ""; }
  function key(m, t) { return args(m, t.s) + "|" + (t.s.sme || "") + "|" + (t.s.bin || "") + "|" + JSON.stringify(t.env || {}); }

  /* ---------------------------------------------------------------- run */
  function say(msg, repaint) { ST.msg = msg; if (!ST.run && ST.live && MeridianPage.need("chat.live")) { ST.live = false; MeridianPage.need("chat.live").done(msg); } if (repaint) repaint(); }
  function job(sc, polls, live, cmd) {
    var w = (typeof wakeWrite === "function" ? wakeWrite() : "") + sc;
    /* 3.0.32 a test runs detached so the live window can read it while it runs; its command line shows in the window's terminal */
    return live && MeridianPage.need("chat.live") ? MeridianPage.need("chat.live").run(w, { max: Math.round((polls || 1200) / 2), cmd: cmd }) : MeridianEngines.script(w, (polls || 1200) / 2, { from: "models", run: "autotune", kind: "test" });
  }
  function sideOf(s) { return s.backend === "cpu" ? "CPU" : s.backend === "hybrid" ? "CPU+GPU" : "GPU"; }
  function stopped(repaint) { if (!ST.stop) return false; ST.run = false; ST.cur = -1; say("Stopped. Nothing was changed by this run.", repaint); return true; }
  function cur(m) {
    var t = meshTuneFor(m), ngl = typeof meshNgl === "function" ? Number(meshNgl(m, t)) : (t.backend === "cpu" ? 0 : 99);
    var be = ngl === 0 ? "cpu" : ngl >= layers(m) ? "gpu" : "hybrid";
    return { backend: be, ngl: ngl, threads: t.threads, cpumask: coresMask(t.cores), ub: t.ub, fa: t.fa, ctk: t.ctk, sme: t.sme && t.sme !== "auto" ? t.sme : "" };
  }
  function keepUndo(m) { var a = store(); a.undo[m.id] = { tune: JSON.parse(JSON.stringify(m.tune || {})), env: JSON.parse(JSON.stringify((X.build && X.build.env) || {})), at: Date.now() }; }
  function write(m, set, env) {
    m.tune = Object.assign({}, m.tune || {}); Object.keys(set).forEach(function (k) { m.tune[k] = set[k] === undefined || set[k] === null ? "" : String(set[k]); });
    var ch = Object.keys(env || {}).length;
    if (ch && MeridianPage.need("build.tweakspro")) { var b = MeridianPage.need("build.tweakspro").cfg(); Object.keys(env).forEach(function (k) { b.env[k] = env[k]; }); }
    saveX();
    if (ch && MeridianPage.need("build.tweakspro")) MeridianEngines.script(MeridianPage.need("build.tweakspro").envScript(MeridianPage.need("build.tweakspro").cfg()), 30, { from: "models" });
  }
  function undo(m, repaint) {
    var a = store(), u = a.undo[m.id]; if (!u) return false;
    m.tune = u.tune; if (X.build) { X.build.env = u.env; if (MeridianPage.need("build.tweakspro")) MeridianEngines.script(MeridianPage.need("build.tweakspro").envScript(MeridianPage.need("build.tweakspro").cfg()), 30, { from: "models" }); }
    delete a.undo[m.id]; delete a.last[m.id]; saveX(); say("Undone: " + m.name + " has its earlier settings again.", repaint); return true;
  }
  function stop(repaint) {
    if (!ST.run) return;
    ST.stop = true; MeridianEngines.stop("autotune"); if (ST.live && MeridianPage.need("chat.live")) MeridianPage.need("chat.live").stop();
    setTimeout(function () { MeridianEngines.script("pkill -x llama-bench; " + killPort("all") + "echo OK", 10, { from: "models" }); }, 600);
    say("Stopping…", repaint);
  }
  function label(s) { return (s.backend === "cpu" ? "CPU" : s.backend === "hybrid" ? "CPU+GPU" + (s.ngl ? " · " + s.ngl + " layers on the GPU" : "") : s.backend === "gpu-ffn" ? "GPU + CPU (feed-forward on the CPU)" : s.backend === "gpu-attn" ? "GPU + CPU (attention on the CPU)" : "GPU all layers")
      + (s.ncmoe != null && s.ncmoe !== "" ? " · experts of " + s.ncmoe + " layers on the CPU" : "") + (s.nommap ? " · held in memory" : "") + (s.b ? " · batch " + s.b : "") + (s.poll != null && s.poll !== "" ? " · poll " + s.poll : "") + (s.prio ? " · priority " + s.prio : "") + (s.strict ? " · strict cores" : "") + (s.bin ? " · " + binName(s.bin) : "") + " · " + s.threads + " threads" + (s.cpumask ? " · cores " + s.cpumask : "") + (s.ub ? " · ub " + s.ub : "") + (s.fa && s.fa !== "auto" ? " · FA " + s.fa : "") + (s.sme === "off" ? " · SME2 off" : ""); }
  function models() { return (typeof meshModels === "function" ? meshModels() : []).filter(function (m) { return m && m.file && !m.missing; }); }
  function picked(def) { var id = ST.modelId || store().pick, L = models(); return L.filter(function (m) { return m.id === id; })[0] || def || L[0] || null; }
  function rank(list) { return list.filter(function (t) { return t.state === "done" && t.r && score(t.r) < Infinity; }).sort(function (a, b) { return (a.r.hot - b.r.hot) || (score(a.r) - score(b.r)); }); }
  function markBest() { var r = rank(ST.tests.filter(function (t) { return t.stage !== "C"; })); ST.best = r[0] || null; }

  /* a measurement is done only when the run itself succeeded and both speeds came back. A prompt number from a failed run is not a result. */
  function measureState(res, r) {
    r = r || {};
    var failed = !res || res.ok === false || res.bad || res.crashed;
    if (failed && !r.err) r.err = String((res && res.out) || "the run did not finish").slice(0, 160);
    if (failed || !(r.pp > 0 && r.tg > 0) || r.err) return "fail";
    return "done";
  }
  /* run tests[i..] one by one, painting after each */
  function runAll(m, d, list, reps, repaint) {
    var i = 0;
    var next = function () {
      if (stopped(repaint)) return Promise.resolve(false);
      if (i >= list.length) return Promise.resolve(true);
      var t = list[i++]; ST.cur = ST.tests.indexOf(t); t.state = "run"; t.at = Date.now(); if (repaint) repaint();
      var stg = { A: "Step 1 of 3 · where to run", B: "Step 2 of 3 · fine tuning", C: "Step 3 of 3 · confirming" }[t.stage] || "";
      if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").test({ label: t.label.replace(/^Confirm: /, ""), side: sideOf(t.s), bin: binName(t.s.bin), n: ST.tests.filter(function (x) { return x.r; }).length + 1, tot: ST.tests.length, eta: eta(), stage: stg });
      var cooled = null;
      return coolDown(ST.coolTo, repaint).then(function (c) { cooled = c; return job(script(m, d, t, reps), 1200, true, (t.s.bin ? binName(t.s.bin) + ": " : "") + "llama-bench -m " + String(m.file || "").split("/").pop() + " " + args(m, t.s) + " " + BENCH + " -r " + (reps || 1)); }).then(function (res) {
        return capNow(d).then(function (cap) { res.cap = cap; return res; });
      }).then(function (res) {
        if (ST.stop) return next();
        /* 3.0.33 Stop in the live window ends the whole run, not just this test */
        if (res.stopped && !res.crashed) { ST.stop = true; t.state = "skip"; return next(); }
        var r = parseOne(res.out); r.cap = res.cap || 0; r.cool = cooled; if (res.crashed) r.err = "Crashed: " + String(res.crashed).slice(0, 140);
        r.hot = !!(ST.cap0 && r.cap && r.cap < ST.cap0 * 0.97); r.reps = reps;
        t.r = r; t.state = measureState(res, r); ST.cur = -1;
        if (t.state === "done") ST.done.push(r.secs || 0);
        markBest();
        if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").result({ label: t.label.replace(/^Confirm: /, ""), side: sideOf(t.s), bin: binName(t.s.bin), pp: r.pp || 0, tg: r.tg || 0, pp2: r.pp2 || 0, tg2: r.tg2 || 0, err: t.state === "fail" ? (r.err || "did not finish") : "" });
        if (repaint) repaint();
        return next();
      });
    };
    return next();
  }
  function start(m, full, repaint) {
    if (ST.run) return;
    if (typeof busy !== "undefined" && busy) { toast("Wait for the answer to finish"); return; }
    m = m || picked(); if (!m) { toast("Add a model in Models first"); return; }
    ST = fresh(); ST.run = true; ST.full = !!full; ST.modelId = m.id; ST.done = [];
    if (typeof X.mesh === "object") X.mesh.loaded = ""; if (typeof rolesDown === "function") rolesDown(); saveX();
    if (MeridianPage.need("chat.live")) { MeridianPage.need("chat.live").open({ title: "Auto-tweak", model: m.name }); ST.live = true; }
    say("Reading this phone…", repaint);
    job(llamaEnv(meshTuneFor(m)) + DETECT + "\n", 120).then(function (r) {
      if (stopped(repaint)) return;
      var d = ST.det = parseDetect(r.out);
      if (!d.bench) { ST.run = false; say("llama-bench is not installed with this llama.cpp. In Termux: pkg install llama-cpp (or build it in Tweaks › Build).", repaint); return; }
      var c = capOf(d); ST.cap0 = c.cap || c.max; ST.coolTo = Math.max(COOL_C, Math.round(d.tempC || 0) + 3);
      ST.preset = match(d);
      var tu = meshTuneFor(m), base = cur(m), A = placements(m, d, tu, base), seen = {};
      A = A.filter(function (t) { var k = key(m, t); if (seen[k]) return false; seen[k] = 1; return true; });
      A.forEach(function (t) { t.stage = "A"; });
      ST.tests = A.slice(); ST.seen = seen;
      ST.stage = "A"; say("Step 1 of 3: where to run it (" + A.length + " tests)…", repaint);
      return runAll(m, d, A, 1, repaint).then(function (go) {
        if (!go) return;
        var okA = rank(A); if (!okA.length) { ST.run = false; say("No setup ran on this phone, nothing changed." + firstErr(A), repaint); return; }
        var on = full ? okA : okA.slice(0, 2), B = [];
        on.forEach(function (p) { grid(m, d, p).forEach(function (t) { var k = key(m, t); if (seen[k]) return; seen[k] = 1; t.stage = "B"; B.push(t); }); });
        ST.tests = ST.tests.concat(B); ST.stage = "B";
        say("Step 2 of 3: flash attention, batch size" + (d.sme ? ", SME2" : "") + " on " + (full ? "every working placement" : "the best " + on.length) + " (" + B.length + " tests)…", repaint);
        return runAll(m, d, B, 1, repaint).then(function (go2) {
          if (!go2) return;
          if (!store().more) return true;
          var best = rank(A.concat(B))[0], Mo = [];
          if (best) more(m, d, best).forEach(function (t) { var k = key(m, t); if (seen[k]) return; seen[k] = 1; t.stage = "B"; Mo.push(t); });
          B = B.concat(Mo); ST.tests = ST.tests.concat(Mo);
          say("More options: " + Mo.length + " tests around the best so far (threads, batch, polling, priority, splits)…", repaint);
          return runAll(m, d, Mo, 1, repaint);
        }).then(function (go2) {
          if (!go2) return;
          var both = d.bins.indexOf("build") >= 0 && d.bins.indexOf("package") >= 0;
          var top = rank(A.concat(B)).filter(function (t) { return t.tag !== "now"; }).slice(0, both ? 2 : 3);
          var nowA = A[0], C = [];
          /* 3.0.32 a model may run faster on the owner's build or on Termux's package, and not the same on the CPU and the GPU:
             with both installed, each of the top setups is confirmed on both */
          top.forEach(function (t, i) {
            (both ? ["build", "package"] : [""]).forEach(function (b) {
              var s2 = Object.assign({}, t.s); if (b) s2.bin = b;
              C.push({ tag: "c" + i + b, label: "Confirm: " + label(s2), s: s2, env: t.env, stage: "C", from: t });
            });
          });
          C.push({ tag: "cnow", label: "Confirm: your settings now", s: nowA.s, env: nowA.env, stage: "C", from: nowA });
          ST.tests = ST.tests.concat(C); ST.stage = "C";
          say("Step 3 of 3: confirming the top " + top.length + (both ? " on your build and on Termux's package" : "") + " and your settings, 3 runs each…", repaint);
          return runAll(m, d, C, 3, repaint).then(function (go3) {
            if (!go3) return;
            decide(m, d, C, repaint);
          });
        });
      });
    });
  }
  function firstErr(L) { var t = L.filter(function (x) { return x.r && x.r.err; })[0]; return t ? " First error: " + t.r.err : ""; }
  /* each confirmed setup becomes the Mind's build card (BuildCard, method "llama-bench": the kernels at fixed sizes, not
     comparable with a server's timings, so its own card; DUPLICATES.md C5). Context: llama-bench's own (-p 512). */
  function keepCards(m, C) {
    var K = W.MeridianBenchCard; if (!K) return;
    C.forEach(function (t) {
      if (!t.r) return;
      K.put({ method: "llama-bench", port: MAIN_PORT, role: "chat", model: String(m.file || m.name || "").replace(/^.*\//, ""), modelBytes: m.bytes || 0,
        build: t.s.bin || "current", ctx: "512", threads: String(t.s.threads || 4), cores: t.s.cpumask ? maskCores(t.s.cpumask) : "",
        ngl: String(nglOf(m, t.s)), args: args(m, t.s), ok: !t.r.err && t.r.pp > 0 && t.r.tg > 0, why: t.r.err || "", pp: t.r.pp, tg: t.r.tg, rssMb: 0 });
    });
  }
  function decide(m, d, C, repaint) {
    ST.cur = -1;
    keepCards(m, C);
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
  /* confirmed setups first (3 runs, on each binary), then the rest that ran, one row per setup */
  function choices(m) {
    var noBin = function (t) { var s2 = Object.assign({}, t.s); delete s2.bin; return args(m, s2) + "|" + (s2.sme || "") + "|" + JSON.stringify(t.env || {}); };
    var C = rank(ST.tests.filter(function (t) { return t.stage === "C" && t.tag !== "cnow"; })), seen = {};
    C.forEach(function (t) { seen[noBin(t)] = 1; });
    var rest = rank(ST.tests.filter(function (t) { return t.stage !== "C" && t.tag !== "now"; })).filter(function (t) { var k = noBin(t); if (seen[k]) return false; seen[k] = 1; return true; });
    return C.concat(rest).slice(0, 12).map(pack);
  }
  function pack(t) { return { label: label(t.s), s: t.s, env: t.env || {}, r: { pp: t.r.pp, tg: t.r.tg, pp2: t.r.pp2 || 0, tg2: t.r.tg2 || 0, hot: !!t.r.hot, reps: t.r.reps || 1 } }; }
  /* apply one setup to the model (the winner, or the one the owner picked) */
  function use(m, c, nb, d, repaint) {
    var s = c.s, set = { backend: s.backend, threads: s.threads, cores: s.cpumask ? maskCores(s.cpumask) : "", ub: s.ub || "", fa: s.fa || "auto", bin: s.bin || "", b: s.b || "", poll: s.poll != null ? s.poll : "", prio: s.prio || "", cpustrict: s.strict ? "on" : "", ncmoe: s.ncmoe != null ? s.ncmoe : "", mmap: s.nommap ? "off" : "" };
    /* the More options fields are written only when the setup has them: applying a setup never clears the owner's own */
    ["b", "poll", "prio", "cpustrict", "ncmoe", "mmap"].forEach(function (k) { if (set[k] === "" || set[k] == null) delete set[k]; });
    if (s.backend === "hybrid") set.ngl = nglOf(m, s); else if (s.backend === "gpu" || s.backend === "gpu-ffn" || s.backend === "gpu-attn") set.ngl = 99;
    if (s.sme) set.sme = s.sme;
    var tn = meshTuneFor(m), kv = d ? kvFor(m, d, { ctx: tn.ctx, fa: set.fa }) : null; if (kv) set.ctk = kv;
    var cx = d ? fitCtx(m, d, { ctx: tn.ctx, ctk: kv || tn.ctk }) : 0; if (cx) set.ctx = cx;
    keepUndo(m); write(m, set, c.env);
    var gain = nb ? Math.round((score(nb) / score(c.r) - 1) * 100) : 0;
    store().last[m.id] = { at: Date.now(), label: label(s), side: s.backend === "cpu" ? "CPU" : s.backend === "hybrid" ? "CPU+GPU" : "GPU", bin: s.bin || "", pp: c.r.pp, tg: c.r.tg, base: nb ? { pp: nb.pp, tg: nb.tg } : null, hot: !!c.r.hot, ctx: cx || 0, tests: ST.tests.length, full: ST.full };
    saveX(); ST.run = false;
    say("Applied to " + m.name + ": " + label(s) + (kv ? " · KV cache " + kv + " (RAM is tight)" : "") + (cx ? " · context " + cx : "") + ". " + c.r.tg.toFixed(1) + " t/s writing, " + Math.round(c.r.pp) + " t/s reading"
      + (nb ? " (was " + nb.tg.toFixed(1) + " / " + Math.round(nb.pp) + ", a typical turn " + gain + "% " + (gain >= 0 ? "faster" : "slower") + ")" : "") + ". Undo puts the earlier settings back. Load the model again to use it.", repaint);
  }

  /* ---------------------------------------------------------------- the card on Tweaks › Build */
  function eta() {
    var left = ST.tests.filter(function (t) { return !t.r; }), avg = ST.done && ST.done.length ? ST.done.reduce(function (a, b) { return a + b; }, 0) / ST.done.length : 25;
    var s = left.reduce(function (a, t) { return a + avg * (t.stage === "C" ? 3 : 1); }, 0);
    return s < 90 ? Math.round(s) + " s" : Math.round(s / 60) + " min";
  }
  function ghz(k) { return (k / 1e6).toFixed(2); }
  function card(def) {
    var m = picked(def), L = models();
    var h = '<div class="x-card" id="atcard"><div class="x-cardh"><b>Auto-tweak</b><span>real tests on this phone · no rebuild</span></div>'
      + '<p class="x-muted">Runs llama-bench on this phone with every sensible setup and keeps the winner only when it is really faster.</p>';
    if (!L.length) return h + '<p class="pg-note">Add a model in Models first.</p></div>';
    h += '<label class="x-muted" style="display:block">Model<select id="atmodel"' + (ST.run ? " disabled" : "") + '>' + L.map(function (x) { return '<option value="' + e(x.id) + '"' + (m && x.id === m.id ? " selected" : "") + '>' + e(x.name || x.file) + '</option>'; }).join("") + '</select></label>';
    var a = store(), last = m && a.last[m.id], d = ST.det;
    if (d && ST.modelId === (m && m.id)) {
      var cl = clusters(d).map(function (c) { return c.ids.length + "×" + ghz(c.max) + " GHz"; }).join(" + "), cp = capOf(d);
      h += '<p class="x-muted">This phone: ' + e([d.model, d.soc || d.hw, d.gpu].filter(Boolean).join(" · ")) + (cl ? "<br>Cores: " + e(cl) : "") + (d.sme ? " · SME2" : "") + (d.tempC ? " · " + Math.round(d.tempC) + " °C at start" : "")
        + (cp.cap && cp.max && cp.cap < cp.max * 0.97 ? '<br><b>Android holds the big cores at ' + ghz(cp.cap) + ' of ' + ghz(cp.max) + ' GHz</b> (performance profile or heat): results are for that cap.' : "")
        + (ST.preset ? '<br>Published setup tested as one candidate: ' + e(ST.preset.name) : "") + '</p>';
    }
    if (ST.msg) h += '<p class="x-muted" id="atmsg">' + e(ST.msg) + '</p>';
    if (ST.run && ST.tests.length) {
      var n = ST.tests.filter(function (t) { return t.r; }).length, tot = ST.tests.length, rt = ST.tests[ST.cur];
      h += '<div style="height:6px;border-radius:3px;background:var(--x-line,#333);margin:6px 0"><div style="height:6px;border-radius:3px;background:var(--x-acc,#5b8);width:' + Math.round(100 * n / tot) + '%"></div></div>'
        + '<p class="x-muted">Test ' + Math.min(n + 1, tot) + ' of ' + tot + ' so far · about ' + eta() + ' left</p>';
      if (rt) h += '<p class="x-muted" id="atnow">Now: <b>' + e(rt.label) + '</b><br><code style="font-size:11px;word-break:break-all">llama-bench ' + e(args(m, rt.s) + " " + BENCH + " -r " + (rt.stage === "C" ? 3 : 1)) + (rt.s.sme === "off" ? " (GGML_KLEIDIAI_SME=0)" : "") + '</code></p>';
    }
    if (ST.tests.some(function (t) { return t.r; })) {
      var bt = ST.best, maxTg = Math.max.apply(null, ST.tests.map(function (t) { return t.r && t.r.tg || 0; }).concat([1]));
      h += '<table class="x-tbl" id="attbl"><tr><th>Setup</th><th>Read t/s</th><th>Write t/s</th><th>s/turn</th><th>°C</th></tr>'
        + ST.tests.filter(function (t) { return t.r; }).map(function (t) {
          var r = t.r, ok = score(r) < Infinity;
          return '<tr' + (t === bt ? ' style="font-weight:600"' : "") + '><td>' + (t === bt ? "★ " : "") + e(t.label) + (r.hot ? " · throttled" : "") + (ok ? '<div style="height:3px;background:var(--x-acc,#5b8);width:' + Math.round(100 * r.tg / maxTg) + '%"></div>' : '<br><small>' + e(r.err) + '</small>') + '</td>'
            + '<td>' + (ok ? Math.round(r.pp) + (r.pp2 > 0 ? '<br><small>' + Math.round(r.pp2) + ' @2K</small>' : '') : "–") + '</td><td>' + (ok ? r.tg.toFixed(1) + (r.tg2 > 0 ? '<br><small>' + r.tg2.toFixed(1) + ' @2K</small>' : '') : "–") + '</td><td>' + (ok ? score(r).toFixed(1) : "–") + '</td><td>' + (r.cool ? r.cool.t + (r.cool.waited ? " (+" + r.cool.waited + "s)" : "") : "") + '</td></tr>';
        }).join("") + '</table><p class="pg-note">Read = prompt speed (' + P_TOK + ' tokens), Write = answer speed (' + N_TOK + ' tokens), s/turn = seconds for 800 read + 256 written. Confirm rows are 3 runs each.</p>';
    }
    var cs = m && a.cands && a.cands[m.id];
    if (cs && cs.list && cs.list.length && !ST.run) {
      var fast = cs.list[0];
      h += '<div id="atpick"><p class="x-sec2" style="margin:10px 0 4px">Your choices for ' + e(m.name) + '</p>'
        + cs.list.map(function (c, i) {
          var r = c.r, side = c.s.backend === "cpu" ? "CPU" : c.s.backend === "hybrid" ? "CPU+GPU" : "GPU";
          return '<div class="at-c"><div><b>' + (i === 0 ? "★ " : "") + side + (c.s.bin ? ' · ' + e(binName(c.s.bin)) : '') + '</b><small>' + e(c.label) + '</small>'
            + '<span>' + Math.round(r.pp) + ' read · ' + r.tg.toFixed(1) + ' write' + (r.pp2 ? ' · @2K ' + Math.round(r.pp2) + ' / ' + r.tg2.toFixed(1) : '') + ' · ' + score(r).toFixed(1) + ' s/turn' + (r.hot ? ' · throttled' : '') + (r.reps > 1 ? ' · 3 runs' : '') + '</span></div>'
            + '<button class="btn' + (i === 0 ? ' primary' : '') + '" data-atuse="' + i + '">Use this</button></div>';
        }).join("")
        + (cs.now ? '<p class="pg-note">Your settings now: ' + Math.round(cs.now.r.pp) + ' read · ' + cs.now.r.tg.toFixed(1) + ' write · ' + score(cs.now.r).toFixed(1) + ' s/turn.</p>' : '')
        + '<p class="pg-note">Read and write in tokens a second, with an empty chat and with 2K tokens in it; s/turn is a typical turn (800 read, 256 written). Fastest is not always yours: a CPU setup leaves the GPU free, a GPU one keeps the CPU cool.</p></div>';
    }
    if (last && !ST.run) h += '<p class="x-muted">Last result for this model: ' + e(last.label) + ' · ' + last.tg.toFixed(1) + ' t/s writing, ' + Math.round(last.pp) + ' reading' + (last.base ? ' (was ' + last.base.tg.toFixed(1) + ' / ' + Math.round(last.base.pp) + ')' : "") + (last.tests ? " · " + last.tests + " tests" : "") + (last.hot ? " · measured while throttled" : "") + '</p>';
    h += '<div class="x-row">' + (ST.run ? '<button class="btn" id="atstop">Stop</button>' : '<button class="btn primary" id="atgo">Auto-tweak</button><button class="btn" id="atsweep">All combinations</button>')
      + (m && a.undo[m.id] && !ST.run ? '<button class="btn" id="atundo">Undo</button>' : "") + '</div>'
      + (ST.run ? "" : '<div class="tw-opt"><div class="tw-l"><b>Let me choose</b><span>Otherwise the fastest setup is applied by itself.</span></div><label class="tw-tg"><input type="checkbox" id="atchoose"' + (a.choose !== false ? " checked" : "") + '><i></i></label></div>'
        + '<div class="tw-opt"><div class="tw-l"><b>More options</b><span>About 15 more tests: threads, batch sizes, polling, priority, GPU + CPU splits.</span></div><label class="tw-tg"><input type="checkbox" id="atmore"' + (a.more ? " checked" : "") + '><i></i></label></div>'
        + '<p class="pg-note">Auto-tweak tests every placement, then the best two in full; All combinations tests every placement in full, slower and warmer.</p>') + '</div>';
    return h;
  }
  function wire(repaint, def) {
    var g = function (id) { return document.getElementById(id); };
    var m = function () { return picked(def); };
    if (g("atmodel")) g("atmodel").onchange = function () { ST.modelId = this.value; store().pick = this.value; saveX(); repaint(); };
    if (g("atgo")) g("atgo").onclick = function () { start(m(), false, repaint); };
    if (g("atsweep")) g("atsweep").onclick = function () { start(m(), true, repaint); };
    if (g("atstop")) g("atstop").onclick = function () { stop(repaint); };
    if (g("atundo")) g("atundo").onclick = function () { undo(m(), repaint); repaint(); };
    if (g("atchoose")) g("atchoose").onchange = function () { store().choose = this.checked; saveX(); };
    if (g("atmore")) g("atmore").onchange = function () { store().more = this.checked; saveX(); };
    Array.prototype.forEach.call(document.querySelectorAll("[data-atuse]"), function (b) { b.onclick = function () {
      var mm = m(), cs = mm && store().cands && store().cands[mm.id], c = cs && cs.list[Number(b.getAttribute("data-atuse"))]; if (!c) return;
      use(mm, c, cs.now ? cs.now.r : null, ST.det, repaint); repaint();
    }; });
  }

  if (!document.getElementById("at-css")) {   /* 3.0.32 the choices list */
    var st = document.createElement("style"); st.id = "at-css";
    st.textContent = ".at-c{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 10px;margin:6px 0;border-radius:12px;border:1px solid var(--x-line,rgba(255,255,255,.12));background:rgba(127,127,127,.06)}"
      + ".at-c>div{display:grid;gap:2px;min-width:0}.at-c small{opacity:.7;font-size:11px;overflow-wrap:anywhere}.at-c span{font-size:12px;font-variant-numeric:tabular-nums}.at-c .btn{flex:none}";
    (document.head || document.documentElement).appendChild(st);
  }
  W.MeridianAutoTune = { DETECT: DETECT, parseDetect: parseDetect, clusters: clusters, groups: groups, mask: mask, match: match, resolve: resolve, fitCtx: fitCtx, kvFor: kvFor, args: args, script: script,
    parseOne: parseOne, measureState: measureState, rank: rank, score: score, placements: placements, grid: grid, more: more, start: start, stop: stop, undo: undo, card: card, wire: wire, use: use, label: label, binLine: binLine, state: function () { return ST; } };
})(window);
