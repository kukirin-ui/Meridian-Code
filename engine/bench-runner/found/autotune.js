// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 124-139 (args)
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

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 140-140 (smeLine)
  function smeLine(s) { return s.sme === "off" ? "export GGML_KLEIDIAI_SME=0\n" : s.sme === "auto" ? "unset GGML_KLEIDIAI_SME\n" : /^[1-8]$/.test(String(s.sme || "")) ? "export GGML_KLEIDIAI_SME=" + s.sme + "\n" : ""; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 141-156 (script)
  /* one test = one job: cool down, run, report time, cap and errors */
  function script(m, d, t, reps, coolTo) {
    var L = 'F=' + sq(meshPath(m.file)) + '\n[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n' + llamaEnv(meshTuneFor(m))
      + 'command -v llama-bench >/dev/null 2>&1 || { echo "NOBENCH"; exit 4; }\npkill -x llama-server; pkill -x llama-bench\n';
    Object.keys(t.env || {}).forEach(function (k) { if (/^[A-Z0-9_]+$/.test(k) && /^[\w.-]*$/.test(String(t.env[k]))) L += "export " + k + "=" + t.env[k] + "\n"; });
    L += smeLine(t.s);
    if (coolTo) L += 'set +f; i=0; while [ $i -lt ' + (COOL_MAX / 5) + ' ]; do ' + TEMP + '; [ "$T" -le ' + Math.round(coolTo) + ' ] && break; echo "COOLING|$T|' + Math.round(coolTo) + '"; i=$((i+1)); sleep 5; done; echo "COOL|$T|$((i*5))"\n';
    L += 'E=$HOME/.meridian/autotune.err; mkdir -p $HOME/.meridian; S=$(date +%s)\n'
      + binLine(t.s)
      /* line by line (a pipe into grep would hold the lines back until the end): the live window shows each test as it finishes */
      + 'timeout 300 "$LB" -m "$F" ' + args(m, t.s) + " " + BENCH + " -r " + (reps || 1) + ' -o jsonl 2>"$E" | while IFS= read -r l; do case "$l" in "{"*) echo "$l";; esac; done\n'
      + 'echo "TIME|$(( $(date +%s) - S ))"\n'
      + 'echo "CAP|$(cat ${MSYS:-/sys}/devices/system/cpu/cpu' + bigCpu(d) + '/cpufreq/scaling_max_freq 2>/dev/null)"\n'
      + 'grep -iE "error|fail|abort|unable|not supported|out of memory" "$E" | tail -n 2 | sed "s/^/ERR|/"\necho AT_END\n';
    return L;
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 157-171 (parseOne)
  function parseOne(out) {
    var r = { pp: 0, tg: 0, pp2: 0, tg2: 0, secs: 0, cap: 0, cool: null, err: "" };
    String(out || "").split("\n").forEach(function (l) {
      if (l.charAt(0) === "{") { var o; try { o = JSON.parse(l); } catch (x) { return; } var deep = Number(o.n_depth) > 0, v = Number(o.avg_ts) || 0; if (o.n_prompt > 0 && !o.n_gen) { if (deep) r.pp2 = v; else r.pp = v; } else if (o.n_gen > 0) { if (deep) r.tg2 = v; else r.tg = v; } return; }
      var f = l.split("|");
      if (f[0] === "TIME") r.secs = Number(f[1]) || 0;
      else if (f[0] === "CAP") r.cap = Number(f[1]) || 0;
      else if (f[0] === "COOL") r.cool = { t: Number(f[1]) || 0, waited: Number(f[2]) || 0 };
      else if (f[0] === "ERR") r.err = (r.err ? r.err + " " : "") + f.slice(1).join("|").trim();
      else if (/^MISSING/.test(l)) r.err = "the model file was not found";
      else if (/^NOBENCH/.test(l)) r.err = "llama-bench is not installed";
    });
    if (!(r.pp > 0 && r.tg > 0) && !r.err) r.err = "no result (the setup did not run on this build)";
    return r;
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 172-173 (score)
  /* a typical turn with an empty chat and one with 2K tokens in it (when the build measured it): 800 read + 256 written each */
  function score(r) { if (!(r && r.pp > 0 && r.tg > 0)) return Infinity; var s0 = 800 / r.pp + 256 / r.tg; return r.pp2 > 0 && r.tg2 > 0 ? (s0 + 800 / r.pp2 + 256 / r.tg2) / 2 : s0; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 175-185 (groups)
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

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 186-186 (ubs)
  function ubs(d) { var u = [128, 256, 512]; if (/xclipse/i.test(d.gpu + " " + d.devs.join(" "))) u.unshift(64); return u; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 187-201 (placements)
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

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 202-208 (grid)
  function grid(m, d, p) {
    var J = [], fas = p.s.ctk && p.s.ctk !== "f16" ? ["on"] : ["off", "on"], smes = d.sme && p.s.backend !== "gpu" ? ["auto", "off"] : [""];
    fas.forEach(function (fa) { ubs(d).forEach(function (ub) { smes.forEach(function (sm) {
      J.push({ tag: p.tag + "-" + fa + ub + (sm ? "-sme" + sm : ""), label: p.label.replace(/^Your settings now$/, "Your placement") + " · FA " + fa + " · ub " + ub + (sm ? " · SME2 " + sm : ""), s: Object.assign({}, p.s, { fa: fa, ub: ub, sme: sm }), env: p.env });
    }); }); });
    return J;
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 209-235 (more)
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

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 247-251 (job)
  function job(sc, polls, live, cmd) {
    var w = (typeof wakeWrite === "function" ? wakeWrite() : "") + sc;
    /* 3.0.32 a test runs detached so the live window can read it while it runs; its command line shows in the window's terminal */
    return live && W.MeridianLive ? MeridianLive.run(w, { max: Math.round((polls || 1200) / 2), cmd: cmd }) : termuxRun(w, polls || 1200);
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 285-309 (runAll)
  /* run tests[i..] one by one, painting after each */
  function runAll(m, d, list, reps, repaint) {
    var i = 0;
    var next = function () {
      if (stopped(repaint)) return Promise.resolve(false);
      if (i >= list.length) return Promise.resolve(true);
      var t = list[i++]; ST.cur = ST.tests.indexOf(t); t.state = "run"; t.at = Date.now(); if (repaint) repaint();
      var stg = { A: "Step 1 of 3 · where to run", B: "Step 2 of 3 · fine tuning", C: "Step 3 of 3 · confirming" }[t.stage] || "";
      if (W.MeridianLive) MeridianLive.test({ label: t.label.replace(/^Confirm: /, ""), side: sideOf(t.s), bin: binName(t.s.bin), n: ST.tests.filter(function (x) { return x.r; }).length + 1, tot: ST.tests.length, eta: eta(), stage: stg });
      return job(script(m, d, t, reps, ST.coolTo), 1200, true, (t.s.bin ? binName(t.s.bin) + ": " : "") + "llama-bench -m " + String(m.file || "").split("/").pop() + " " + args(m, t.s) + " " + BENCH + " -r " + (reps || 1)).then(function (res) {
        if (ST.stop) return next();
        /* 3.0.33 Stop in the live window ends the whole run, not just this test */
        if (res.stopped && !res.crashed) { ST.stop = true; t.state = "skip"; return next(); }
        var r = parseOne(res.out); if (res.crashed) r.err = "Crashed: " + String(res.crashed).slice(0, 140); if (!res.ok && !r.err) r.err = String(res.out || "Termux did not answer").slice(0, 160);
        r.hot = !!(ST.cap0 && r.cap && r.cap < ST.cap0 * 0.97); r.reps = reps;
        t.r = r; t.state = r.err && !(r.pp > 0) ? "fail" : "done"; ST.cur = -1;
        if (!r.err || r.pp > 0) { ST.done.push(r.secs || 0); }
        markBest();
        if (W.MeridianLive) MeridianLive.result({ label: t.label.replace(/^Confirm: /, ""), side: sideOf(t.s), bin: binName(t.s.bin), pp: r.pp || 0, tg: r.tg || 0, pp2: r.pp2 || 0, tg2: r.tg2 || 0, err: r.err && !(r.pp > 0) ? r.err : "" });
        if (repaint) repaint();
        return next();
      });
    };
    return next();
  }
