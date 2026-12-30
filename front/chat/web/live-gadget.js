/* Meridian Chat 3.0.32: the live window for every benchmark (Auto-tweak, Speed test, Model Lab, Meridian Index).
   Laid out after the owner's "Phone Performance" dashboard: CPU clusters with their clocks, the GPU clock, temperature with
   the heat guard, memory, and the numbers of the test that is running, as they come. Every number is read, none is made up:
   a reading the phone does not give (the GPU clock without root on many phones) says so.
   How the readings arrive: the phone's readings (clocks, GPU, temperature, memory) are Core's (MeridianTelemetry: Core reads
   while the window is open). A Termux job only answers when it ends, so a benchmark runs detached (like Tweaks › Build) and a
   short job reads its output every POLL ms (llama-bench's jsonl, one line per finished test). MeridianLive.run(script, opt)
   does that and resolves like termuxRun: { ok, out }.
     MeridianLive.open({ title, model, mode: "bench"|"tokens" })   show the window
     MeridianLive.test({ label, side, bin, n, tot, eta, stage })     the test that runs now
     MeridianLive.result({ label, side, bin, pp, tg, pp2, tg2, err }) a finished test
     MeridianLive.tokens({ phase, k, n, cat, tokens, tps, ttft, pass }) Model Lab / Index while they answer
     MeridianLive.done(msg)                                           the run ended (the window stays until closed)
     MeridianLive.run(script, { onOut(lines), max })                  a detached job with live readings
     MeridianLive.sensors(on)                                         Core's readings in the window (on by itself while it is open)
     MeridianLive.cooling(now, to)                                    waiting for a cool phone (now °C, starts at to °C); cooling(null) ends it
     MeridianLive.polling()                                           a read job is in flight (termuxRun waits for it) */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("chat.live", function () { return window.MeridianLive; });
(function (W) {
  "use strict";
  var D = document, POLL = 1500, LIVE = "$HOME/.meridian/live";
  var S = blank(), el = null, raf = 0, inflight = false, tick = 0, sens = null;
  function blank() { return { open: false, min: false, title: "", model: "", mode: "bench", t0: 0, end: 0, msg: "", now: null, cur: null, res: [], cpu: [], max: [], gpu: [], gpuBusy: null, temp: [], mem: null, cool: null, tok: null, term: [] }; }
  /* 3.0.32 the small terminal: the command of each test and what it printed, in words a person reads */
  function termPush(l) { l = String(l == null ? "" : l).trimEnd(); if (!l) return; S.term.push(l.slice(0, 180)); if (S.term.length > 40) S.term.shift(); }
  function termLine(l) {
    if (l.charAt(0) === "{") { try { var j = JSON.parse(l), d = Number(j.n_depth) || 0, pp = Number(j.n_prompt) > 0; return (pp ? "pp" + j.n_prompt : "tg" + j.n_gen) + (d ? " @d" + d : "") + "  " + (Number(j.avg_ts) || 0).toFixed(pp ? 0 : 1) + " t/s" + (j.stddev_ts ? " ± " + Number(j.stddev_ts).toFixed(1) : ""); } catch (x) { return l; } }
    var f = l.split("|");
    if (f[0] === "TIME") return "took " + f[1] + " s";
    if (f[0] === "ERR") return "error: " + f.slice(1).join("|");
    if (l === "AT_END") return "";
    return l;
  }
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function push(a, v, n) { a.push(v); if (a.length > (n || 60)) a.shift(); }
  function mmss(ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }

  /* ---------------------------------------------------------------- the phone's readings, from Core */
  /* one Core reading: per-core clocks (kHz) from each cluster, the GPU clock (MHz) and busy share, the CPU temperature, memory */
  function feed(d) {
    var T = W.MeridianTelemetry; if (!d || !T) return;
    var ck = T.clocks(), cur = [], max = [];
    ck.cpu.forEach(function (c) { (c.ids || []).forEach(function (i) { cur[i] = (c.now || 0) * 1000; max[i] = (c.hw || 0) * 1000; }); });
    if (max.length) { S.max = Array.prototype.map.call(max, function (v) { return v || 0; }); push(S.cpu, Array.prototype.map.call(cur, function (v) { return v || 0; }), 40); }
    if (ck.gpu && ck.gpu.now) push(S.gpu, ck.gpu.now, 40);
    S.gpuBusy = d.gpuBusy != null ? d.gpuBusy : null;
    if (d.cpu != null) push(S.temp, d.cpu, 40);
    if (d.memTotal) S.mem = { avail: d.memAvail || 0, total: d.memTotal };
    paint();
  }
  var hooked = false;
  function sensors(on) {
    var T = W.MeridianTelemetry; if (!T) return;
    if (on && !hooked) { hooked = true; T.on(function (d) { if (S.open && sens) feed(d); }); }
    sens = on ? true : null; T.want(!!on, "live");
  }
  /* the test's own output while it runs: a finished llama-bench test (jsonl) or the wait for a cool phone */
  function outLines(lines) {
    lines.forEach(function (l) {
      termPush(termLine(l));
      if (l.charAt(0) === "{") { try { var j = JSON.parse(l), d = Number(j.n_depth) || 0, v = Number(j.avg_ts) || 0; S.cur = S.cur || {};
        if (Number(j.n_prompt) > 0) S.cur[d ? "pp2" : "pp"] = v; else if (Number(j.n_gen) > 0) S.cur[d ? "tg2" : "tg"] = v; S.cool = null; } catch (x) { } }
      else if (l.charAt(0) === "|") {   /* llama-bench's table (Speed test): "| … | pp128 | 600.12 ± 3.1 |" */
        var c = l.split("|").map(function (x) { return x.trim(); }), k = -1;
        c.forEach(function (x, i) { if (/^(pp|tg)\d+( @ d\d+)?$/.test(x)) k = i; });
        if (k > 0 && /^[\d.]+/.test(c[k + 1] || "")) { var v2 = parseFloat(c[k + 1]), dd = / @ d/.test(c[k]); S.cur = S.cur || {}; S.cur[(c[k].charAt(0) === "p" ? "pp" : "tg") + (dd ? "2" : "")] = v2; }
      }
    });
    paint();
  }

  /* ---------------------------------------------------------------- the detached job */
  function quick(sc) { inflight = true; if (W.MeridianWatch) MeridianWatch.quiet(); return W.termuxRun(sc, 40).then(function (r) { inflight = false; return r; }, function () { inflight = false; return { ok: false, out: "" }; }); }
  /* 3.0.33 a test can always be stopped, and a crash ends it at once: Stop (in the window while it runs) ends go.sh, its
     children and llama-bench; a crash line in the output (segfault, abort, Vulkan device lost, out of memory,
     a model that did not load) does the same and says the line. Before, a hung llama-bench held the window and Termux's
     job slot until the 7.5-minute limit. */
  var KILL = 'cd ' + LIVE + ' 2>/dev/null; P=$(cat pid 2>/dev/null); [ -n "$P" ] && { pkill -P "$P" 2>/dev/null; kill "$P" 2>/dev/null; }; pkill -x llama-bench 2>/dev/null; touch end; echo "EXIT stopped" > state; rm -f pid; echo OK';
  var CRASH = /(Segmentation fault|Aborted|device lost|VK_ERROR_DEVICE_LOST|failed to load model|error loading model|unknown model architecture|out of memory|std::bad_alloc|terminate called|Killed)/i;
  var RUN = null, lastStopped = false;
  function stop(why) { if (!RUN) return Promise.resolve(); RUN.stop = why || "Stopped by you"; return quick(KILL); }
  function run(script, opt) {
    opt = opt || {}; lastStopped = false;
    var go = 'cd ' + LIVE + '\necho $$ > pid\necho RUNNING > state\nsh run.sh > out 2>&1; c=$?\ntouch end\necho "EXIT $c" > state\nrm -f pid\n';
    var start = 'mkdir -p ' + LIVE + ' && cd ' + LIVE + '\nif [ -s pid ] && kill -0 "$(cat pid)" 2>/dev/null; then echo BUSY; exit 0; fi\nrm -f end out state\n'
      + 'echo ' + b64(script) + ' | base64 -d > run.sh\necho ' + b64(go) + ' | base64 -d > go.sh\n'
      + 'setsid nohup sh go.sh > /dev/null 2>&1 < /dev/null &\necho STARTED';
    if (opt.cmd) termPush("$ " + opt.cmd);
    /* with Core the job that starts the test stays until it ends, as a "test" for the Governor: the phone is the test's own,
       and no model, download or indexing starts beside it. Without Core only one command runs at a time, so it cannot stay */
    var hold = null, held = null;
    if (W.MeridianJobs && MeridianJobs.available()) {
      hold = MeridianEngines.script(start + '\nsleep 1; while [ -s pid ] && kill -0 "$(cat pid)" 2>/dev/null; do sleep 1; done', (opt.max || 330) + 60, { from: "models", quiet: true, kind: "test" }).then(function (r) { held = r; return r; });
    }
    return (hold ? Promise.race([hold, new Promise(function (ok) { setTimeout(function () { ok({ out: "STARTED" }); }, 1500); })]) : W.termuxRun(start, 40)).then(function (r) {
      if (!r || !/STARTED/.test(r.out || "")) return { ok: false, out: r && /BUSY/.test(r.out || "") ? "Another benchmark is still running in Termux." : String((r && r.out) || "Termux did not start the test") };
      var no = 0, out = [], t0 = Date.now(), max = (opt.max || 330) * 1000, me = RUN = { stop: "" };
      return new Promise(function (resolve) {
        /* the Governor's share is free before the caller goes on (it starts the model again) */
        var finish = function (r) { if (RUN === me) RUN = null; paint(); if (!hold || held) { resolve(r); return; } Promise.race([hold, new Promise(function (ok) { setTimeout(ok, 4000); })]).then(function () { resolve(r); }); };
        var step = function () {
          if (held && !/STARTED/.test(held.out || "")) { finish({ ok: false, out: String(held.out || held.why || "Termux did not start the test") }); return; }
          if (me.stop) { lastStopped = true; quick(KILL).then(function () { finish({ ok: false, stopped: true, out: out.join("\n") + "\n" + me.stop }); }); return; }
          if (Date.now() - t0 > max) { quick(KILL).then(function () { finish({ ok: false, out: out.join("\n") + "\nTimed out" }); }); return; }
          quick("cd " + LIVE + " 2>/dev/null || { echo NONE; exit 0; }\ncat state 2>/dev/null || echo NONE\necho ---OUT\nsed -n '" + (no + 1) + ",$p' out 2>/dev/null\necho ---END").then(function (r) {
            if (!r) { finish({ ok: false, out: out.join("\n") + "\nTermux did not answer" }); return; }
            var t = String(r.out || ""), b = t.indexOf("---OUT\n"), c = t.lastIndexOf("---END");
            if (b < 0 || c < 0) { setTimeout(step, POLL); return; }
            var st = t.slice(0, b).trim(), ot = t.slice(b + 7, c).split("\n");
            if (ot[ot.length - 1] === "") ot.pop();
            no += ot.length; out = out.concat(ot);
            if (ot.length) { outLines(ot); if (opt.onOut) opt.onOut(ot); }
            var bad = ot.filter(function (l) { return CRASH.test(l); })[0];
            if (bad) { lastStopped = true; termPush("error: " + bad); quick(KILL).then(function () { finish({ ok: false, crashed: bad, out: out.join("\n") + "\nCrashed: " + bad }); }); return; }
            if (/^EXIT stopped/.test(st)) { lastStopped = true; finish({ ok: false, stopped: true, out: out.join("\n") + "\nStopped" }); return; }
            var em = /^EXIT ([0-9]+)$/.exec(st);
            if (em) { finish({ ok: Number(em[1]) === 0, out: out.join("\n") + "\n" + st.toLowerCase() }); return; }
            if (/^EXIT\b/.test(st)) { finish({ ok: false, bad: true, out: out.join("\n") + "\nBad exit line" }); return; }
            if (/NONE/.test(st) && Date.now() - t0 > 10000) { finish({ ok: false, out: out.join("\n") + "\nThe test stopped without a result" }); return; }
            setTimeout(step, POLL);
          });
        };
        setTimeout(step, Math.min(POLL, 600));
      });
    });
  }
  /* ---------------------------------------------------------------- drawing */
  function spark(a, w, h, top, cls) {
    if (!a || a.length < 2) return '<svg class="lg-sp" viewBox="0 0 ' + w + ' ' + h + '"></svg>';
    var mx = top || Math.max.apply(null, a) || 1, st = w / (a.length - 1);
    var pts = a.map(function (v, i) { return (i * st).toFixed(1) + "," + (h - 2 - Math.min(1, v / mx) * (h - 4)).toFixed(1); });
    return '<svg class="lg-sp ' + (cls || "") + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><path class="a" d="M0,' + h + ' L' + pts.join(" L") + ' L' + w + ',' + h + ' Z"/><polyline points="' + pts.join(" ") + '"/></svg>';
  }
  function ring(pct, big, small, hot) {
    var r = 30, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
    return '<svg class="lg-ring' + (hot ? " hot" : "") + '" viewBox="0 0 80 80"><circle cx="40" cy="40" r="' + r + '" class="bg"/><circle cx="40" cy="40" r="' + r + '" class="fg" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 40 40)"/>'
      + '<text x="40" y="40" class="b">' + e(big) + '</text><text x="40" y="54" class="s">' + e(small) + '</text></svg>';
  }
  function clusters() {
    var mx = S.max, last = S.cpu[S.cpu.length - 1] || [], by = {};
    mx.forEach(function (m, i) { (by[m] = by[m] || []).push(i); });
    /* named by speed (the fastest Prime, then Performance; the slowest is Primary, as the owner calls the big group), listed
       the way the phone numbers its cores: from core 0 up (S26: Primary 0-5, Performance 6-8, Prime 9) */
    var top = Object.keys(by).map(Number).sort(function (a, b) { return b - a; }), name = {};
    top.forEach(function (k, j) { name[k] = j === top.length - 1 && top.length > 1 ? "Primary" : (["Prime", "Performance", "Mid"][j] || "Cluster " + (j + 1)); });
    if (top.length === 2) name[top[0]] = "Performance";
    var keys = top.slice().sort(function (a, b) { return Math.min.apply(null, by[a]) - Math.min.apply(null, by[b]); });
    return keys.map(function (k) {
      var ids = by[k], hist = S.cpu.map(function (row) { return Math.max.apply(null, ids.map(function (i) { return row[i] || 0; })); });
      var now = hist[hist.length - 1] || 0;
      return { name: name[k], n: ids.length, ids: ids, span: ids.length > 1 && ids[ids.length - 1] - ids[0] === ids.length - 1 ? ids[0] + "–" + ids[ids.length - 1] : ids.join(","), ghz: now / 1e6, max: k / 1e6, pct: k ? Math.round(100 * now / k) : 0, hist: hist };
    }).filter(function (c) { return c.n && last.length; });
  }
  function chip(t, cls) { return t ? '<span class="lg-chip ' + (cls || "") + '">' + e(t) + '</span>' : ""; }
  function html() {
    if (!S.open) return "";
    var running = !S.end, el2 = (S.end || Date.now()) - S.t0, cur = S.cur || {}, now = S.now || {}, last = S.res[S.res.length - 1] || {};
    var temp = S.temp[S.temp.length - 1], tg = cur.tg || (S.tok && S.tok.tps) || 0;
    if (S.min) return '<button class="lg-pill" id="lgmax"><i class="' + (running ? "on" : "") + '"></i>' + e(S.title) + ' · ' + (tg ? tg.toFixed(1) + " t/s" : running ? "running" : "done") + (now.tot ? " · " + now.n + "/" + now.tot : "") + (temp ? " · " + Math.round(temp) + "°" : "") + '</button>';
    var h = '<div class="lg-h" id="lgdrag"><div><b>' + e(S.title) + '</b><small>' + e(S.model) + '</small></div><span class="lg-live' + (running ? "" : " off") + '">' + (running ? "Live" : "Done") + '</span><span class="lg-clock">' + mmss(el2) + (running && now.eta ? " · ~" + e(now.eta) + " left" : "") + '</span>'
      + (running && RUN ? '<button id="lgstop" aria-label="Stop the test"' + (RUN.stop ? " disabled>Stopping…" : ">Stop") + '</button>' : "") + '<button id="lgmin" aria-label="Minimize">–</button>' + (running ? "" : '<button id="lgx" aria-label="Close">×</button>') + '</div>';
    if (S.msg) h += '<p class="lg-msg">' + e(S.msg) + '</p>';
    /* the test that runs now, or the answer being written */
    if (S.mode === "bench" && (now.label || S.res.length)) {
      h += '<div class="lg-p lg-now"><div class="lg-pt">' + (running ? "Now" : "Last") + (now.stage && !/ of 1$/.test(now.stage) ? ' · ' + e(now.stage) : "") + (now.tot > 1 ? '<span>' + now.n + ' / ' + now.tot + '</span>' : "") + '</div>'
        + '<div class="lg-lab">' + chip(now.side, "s") + chip(now.bin, "b") + '<small>' + e(now.label || last.label || "") + '</small></div>'
        + (now.tot > 1 ? '<div class="lg-bar"><i style="width:' + Math.round(100 * Math.max(0, now.n - (running ? 1 : 0)) / now.tot) + '%"></i></div>' : "")
        + (S.cool ? '<p class="lg-cool">Waiting for a cool phone: ' + Math.round(S.cool.now) + ' °C, starts at ' + S.cool.to + ' °C</p>' : "")
        + '<div class="lg-nums"><div><span>Read</span><b>' + (cur.pp ? Math.round(cur.pp) : "–") + '</b><small>t/s' + (cur.pp2 ? ' · ' + Math.round(cur.pp2) + ' @2K' : "") + '</small></div>'
        + '<div><span>Write</span><b class="o">' + (cur.tg ? cur.tg.toFixed(1) : "–") + '</b><small>t/s' + (cur.tg2 ? ' · ' + cur.tg2.toFixed(1) + ' @2K' : "") + '</small></div></div></div>';
    }
    if (S.mode === "tokens" && S.tok) {
      var k = S.tok;
      h += '<div class="lg-p lg-now"><div class="lg-pt">' + e(k.phase || "Answering") + (k.n ? '<span>' + k.k + ' / ' + k.n + '</span>' : "") + '</div>'
        + (k.n ? '<div class="lg-bar"><i style="width:' + Math.round(100 * k.k / k.n) + '%"></i></div>' : "")
        + '<div class="lg-nums"><div><span>Writing</span><b class="o">' + (k.tps ? k.tps.toFixed(1) : "–") + '</b><small>t/s</small></div><div><span>Reading</span><b>' + (k.pps ? Math.round(k.pps) : "–") + '</b><small>t/s</small></div>'
        + '<div><span>First token</span><b>' + (k.ttft ? (k.ttft / 1000).toFixed(1) : "–") + '</b><small>s</small></div></div>'
        + (k.hist && k.hist.length > 1 ? spark(k.hist, 300, 34, 0, "w") : "")
        + (k.pass ? '<p class="lg-cool">' + e(k.pass) + '</p>' : "") + '</div>';
    }
    /* the small terminal: what runs and what it printed (the last lines) */
    if (S.term.length) h += '<pre class="lg-term" aria-label="Termux">' + S.term.slice(-8).map(function (l) { return '<span' + (l.charAt(0) === "$" ? ' class="c"' : /^error/.test(l) ? ' class="x"' : "") + '>' + e(l) + '</span>'; }).join("\n") + '</pre>';
    /* finished tests: write speed as bars, the best marked */
    if (S.res.length) {
      var ok = S.res.filter(function (r) { return r.tg > 0; }), top = Math.max.apply(null, ok.map(function (r) { return r.tg; }).concat([1]));
      h += '<div class="lg-p"><div class="lg-pt">Finished tests<span>' + S.res.length + '</span></div><div class="lg-res">'
        + S.res.slice(-8).reverse().map(function (r) {
          return '<div class="lg-r' + (r.tg === top ? " best" : "") + '"><div>' + chip(r.side, "s") + chip(r.bin, "b") + '<small>' + e(r.label) + '</small></div>'
            + (r.tg > 0 ? '<div class="lg-rb"><i style="width:' + Math.round(100 * r.tg / top) + '%"></i><span>' + r.tg.toFixed(1) + ' write · ' + Math.round(r.pp) + ' read</span></div>' : '<div class="lg-err">' + e(r.err || "failed") + '</div>') + '</div>';
        }).join("") + '</div></div>';
    }
    /* the phone: CPU clusters, GPU, heat, memory */
    var cl = clusters();
    h += '<div class="lg-grid"><div class="lg-p"><div class="lg-pt">CPU clusters</div>' + (cl.length ? cl.map(function (c) {
      return '<div class="lg-cl"><div><b>' + e(c.name) + '</b><small>' + (c.n === 1 ? "core " : "cores ") + c.span + '</small></div><span class="g">' + c.ghz.toFixed(2) + ' GHz</span>' + spark(c.hist, 120, 22, c.max * 1e6) + '<span class="pc">' + c.pct + '%</span></div>';
    }).join("") : '<p class="lg-na">' + (running ? "Reading…" : "No readings") + '</p>') + '</div>';
    var g = S.gpu[S.gpu.length - 1];
    h += '<div class="lg-p"><div class="lg-pt">GPU</div>' + (g ? '<div class="lg-gpu"><b class="o">' + Math.round(g) + '</b><small> MHz</small>' + (S.gpuBusy != null ? '<span>Load ' + S.gpuBusy + '%</span>' : "") + '</div>' + spark(S.gpu, 160, 40, 0, "g")
      : '<p class="lg-na">' + (S.cpu.length ? "This phone does not let apps read the GPU clock (it needs root)." : running ? "Reading…" : "No readings") + '</p>') + '</div>';
    var hot = temp >= 70, warm = temp >= 55;
    h += '<div class="lg-p lg-heat"><div class="lg-pt">Temperature & heat guard</div>' + (temp ? ring(temp / 100, Math.round(temp) + "°", "CPU", hot)
      + '<div><small>' + (S.cool ? "Cooling before the next test" : hot ? "Hot: results may be throttled" : warm ? "Warm" : "Cool") + '</small>' + spark(S.temp, 110, 26, 100, "t") + '</div>' : '<p class="lg-na">' + (running ? "Reading…" : "No readings") + '</p>') + '</div>';
    var mm = S.mem;
    h += '<div class="lg-p lg-heat"><div class="lg-pt">Memory</div>' + (mm ? ring(1 - mm.avail / mm.total, Math.round(100 * (1 - mm.avail / mm.total)) + "%", "in use") + '<div><b>' + (mm.avail / 1048576).toFixed(1) + ' GB</b><small> free of ' + (mm.total / 1048576).toFixed(1) + ' GB</small></div>' : '<p class="lg-na">' + (running ? "Reading…" : "No readings") + '</p>') + '</div></div>';
    return h;
  }
  function paint() {
    if (raf) return;
    raf = (W.requestAnimationFrame || setTimeout)(function () {
      raf = 0; if (!S.open) { if (el) el.hidden = true; return; }
      if (!el) mount();
      el.hidden = false; el.className = "lg" + (S.min ? " min" : ""); put(html()); wire();
    });
  }
  /* only what changed is written: the whole window was built anew every second, so it blinked (the owner, 30 December) */
  var drawn = null;
  function put(h) {
    if (h === drawn) return; drawn = h;
    var t = D.createElement("template"); t.innerHTML = h;
    if (!t.content || !t.content.childNodes || !el.childNodes) { el.innerHTML = h; return; }
    same(el, t.content);
  }
  function same(a, b) {
    var i = 0, x, y, next = Array.prototype.slice.call(b.childNodes);
    for (; i < next.length; i++) {
      x = a.childNodes[i]; y = next[i];
      if (!x) { a.appendChild(y); continue; }
      if (x.nodeName !== y.nodeName || (x.id || "") !== (y.id || "")) { a.replaceChild(y, x); continue; }
      if (x.nodeType !== 1) { if (x.data !== y.data) x.data = y.data; continue; }
      Array.prototype.slice.call(x.attributes).forEach(function (k) { if (!y.hasAttribute(k.name)) x.removeAttribute(k.name); });
      Array.prototype.slice.call(y.attributes).forEach(function (k) { if (x.getAttribute(k.name) !== k.value) x.setAttribute(k.name, k.value); });
      same(x, y);
    }
    while (a.childNodes.length > next.length) a.removeChild(a.lastChild);
  }
  function mount() {
    css(); el = D.createElement("div"); el.id = "lglive"; el.setAttribute("role", "status"); D.body.appendChild(el);
    try { var p = JSON.parse(localStorage.getItem("m-live-pos") || "null"); if (p) { el.style.top = p.y + "px"; el.style.bottom = "auto"; } } catch (x) { }
  }
  function wire() {
    var g = function (id) { return D.getElementById(id); };
    if (g("lgmin")) g("lgmin").onclick = function () { S.min = true; paint(); };
    if (g("lgmax")) g("lgmax").onclick = function () { S.min = false; paint(); };
    if (g("lgx")) g("lgx").onclick = function () { close(); };
    if (g("lgstop")) g("lgstop").onclick = function () { stop(); paint(); };
    var h = g("lgdrag"); if (!h) return;
    h.onpointerdown = function (ev) {
      if (ev.target.closest("button")) return;
      var y0 = ev.clientY, r = el.getBoundingClientRect(), top0 = r.top;
      var mv = function (m) { var y = Math.max(8, Math.min(innerHeight - 60, top0 + m.clientY - y0)); el.style.top = y + "px"; el.style.bottom = "auto"; };
      var up = function () { D.removeEventListener("pointermove", mv); D.removeEventListener("pointerup", up); try { localStorage.setItem("m-live-pos", JSON.stringify({ y: parseInt(el.style.top, 10) || 0 })); } catch (x) { } };
      D.addEventListener("pointermove", mv); D.addEventListener("pointerup", up);
    };
  }
  function css() {
    if (D.getElementById("lg-css")) return;
    var s = D.createElement("style"); s.id = "lg-css";
    /* 3.0.35 the port windows' look (port-windows.js, chat.css .pw-win): sharp edges, an accent line on top, titles in an
       outline, a short glowing line at the start of every panel, the family's violet and cyan instead of orange */
    s.textContent = [
      "#lglive{--a:var(--x-a,#8b7bff);--b:var(--x-b,#4fd1ff);position:fixed;left:50%;transform:translateX(-50%);bottom:calc(10px + env(safe-area-inset-bottom));width:min(440px,calc(100vw - 16px));max-height:64vh;overflow:auto;z-index:2147482550;",
      "background:linear-gradient(180deg,#0d111b,#080a10);color:#eef1f8;border:1px solid color-mix(in srgb,var(--a) 45%,#2a2f3a);border-radius:6px;box-shadow:0 28px 70px rgba(0,0,0,.66),inset 0 1px 0 rgba(255,255,255,.07);padding:10px;font:13px/1.35 Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums}",
      "#lglive:not(.min)::before{content:'';position:sticky;display:block;top:-10px;margin:-10px -10px 8px;height:2px;background:linear-gradient(90deg,var(--b),var(--a) 40%,transparent 85%)}",
      "#lglive.min{width:auto;max-height:none;padding:0;background:none;border:0;box-shadow:none;overflow:visible}",
      "#lglive .lg-pill{display:flex;gap:8px;align-items:center;border:1px solid color-mix(in srgb,var(--b) 45%,#2a2f3a);background:#0d111b;color:#eef1f8;border-radius:3px;padding:8px 12px;font:600 12.5px Inter,system-ui;box-shadow:0 8px 22px rgba(0,0,0,.5)}",
      "#lglive .lg-pill i,#lglive .lg-live:before{content:'';width:7px;height:7px;transform:rotate(45deg);background:#5c6478;display:inline-block}#lglive .lg-pill i.on,#lglive .lg-live:before{background:#7be3a1;box-shadow:0 0 8px #7be3a1}#lglive .lg-live.off:before{background:#5c6478;box-shadow:none}",
      ".lg-h{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;padding:0 0 8px;margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,.08);touch-action:none;cursor:grab}.lg-h>div{flex:1;min-width:0;display:grid}.lg-h::after{content:'';order:2;flex-basis:100%}.lg-live,.lg-clock{order:3}.lg-h b{font-size:14.5px}.lg-h small{color:#8d95a8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".lg-live{display:flex;gap:6px;align-items:center;font-size:11px;color:#7be3a1}.lg-live.off{color:#8d95a8}.lg-clock{font:11px ui-monospace,Menlo,monospace;color:#8d95a8}",
      "#lglive .lg-h button{all:unset;box-sizing:border-box;cursor:pointer;width:30px;height:30px;display:grid;place-items:center;border-radius:3px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:#eef1f8;font-size:16px;line-height:1}",
      "#lglive #lgstop{width:auto;padding:0 12px;font-size:12.5px;font-weight:600;color:#ffb0bc;border-color:rgba(255,107,129,.45)}",
      ".lg-msg{margin:0 2px 8px;font-size:12px;color:#8d95a8;border-left:2px solid var(--b);padding-left:8px}",
      ".lg-p{position:relative;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.08);border-radius:3px;padding:8px 10px 9px 12px;margin-bottom:7px;min-width:0}",
      ".lg-p::before{content:'';position:absolute;left:0;top:8px;width:2px;height:70%;border-radius:2px;background:linear-gradient(180deg,var(--b),color-mix(in srgb,var(--a) 70%,transparent) 70%,transparent);box-shadow:0 0 8px color-mix(in srgb,var(--b) 70%,transparent)}",
      ".lg-pt{display:flex;justify-content:space-between;align-items:center;margin-bottom:7px}.lg-pt>:first-child,.lg-pt{font-size:10px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:#eef1f8}",
      ".lg-pt{width:fit-content;max-width:100%;gap:10px;padding:3px 9px 3px 8px;border:1px solid color-mix(in srgb,var(--a) 55%,rgba(255,255,255,.1));clip-path:polygon(0 0,calc(100% - 7px) 0,100% 7px,100% 100%,0 100%);background:color-mix(in srgb,var(--a) 10%,transparent)}.lg-pt span{color:#8d95a8;letter-spacing:0;text-transform:none;font:600 11px ui-monospace,Menlo,monospace}",
      ".lg-lab{display:flex;gap:5px;align-items:center;flex-wrap:wrap}.lg-lab small{color:#8d95a8;font-size:11px}",
      ".lg-chip{font:700 10.5px ui-monospace,Menlo,monospace;padding:2px 6px;border-radius:2px;background:color-mix(in srgb,var(--b) 14%,transparent);color:var(--b);border:1px solid color-mix(in srgb,var(--b) 40%,transparent)}.lg-chip.b{background:rgba(255,255,255,.05);color:#c7cedd;border-color:rgba(255,255,255,.12)}",
      ".lg-bar{height:4px;border-radius:2px;background:rgba(255,255,255,.08);margin:7px 0}.lg-bar i{display:block;height:4px;border-radius:2px;background:linear-gradient(90deg,var(--a),var(--b))}",
      ".lg-cool{margin:4px 0;font-size:11.5px;color:#ffcf6b}",
      ".lg-term{margin:6px 0;padding:6px 8px;background:#05070b;border:1px solid rgba(255,255,255,.08);border-radius:3px;color:#c7cedd;font:10.5px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap!important;word-break:break-all;max-height:11.5em;overflow:hidden}.lg-term .c{color:var(--b)}.lg-term .x{color:#ff8ea0}",
      ".lg-nums{display:flex;gap:6px}.lg-nums>div{flex:1;display:grid;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.06);border-radius:3px;padding:6px 8px}.lg-nums span{font-size:10.5px;color:#8d95a8}.lg-nums b{font:700 22px/1.15 ui-monospace,Menlo,monospace}.lg-nums small{font-size:10.5px;color:#8d95a8}",
      "#lglive .o{color:var(--b)}",
      ".lg-res{display:grid;gap:6px}.lg-r>div:first-child{display:flex;gap:4px;align-items:center;flex-wrap:wrap}.lg-r small{font-size:10.5px;color:#8d95a8}.lg-r.best small{color:#eef1f8}",
      ".lg-rb{position:relative;height:16px;margin-top:3px;border-radius:2px;background:rgba(255,255,255,.05)}.lg-rb i{position:absolute;left:0;top:0;bottom:0;border-radius:2px;background:color-mix(in srgb,var(--a) 40%,transparent)}.lg-r.best .lg-rb i{background:linear-gradient(90deg,var(--a),var(--b))}",
      ".lg-rb span{position:relative;font:10.5px ui-monospace,Menlo,monospace;padding-left:6px;line-height:16px}.lg-err{font-size:10.5px;color:#ff8ea0}",
      ".lg-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 7px}.lg-grid>.lg-p:first-child{grid-column:1/-1}",
      ".lg-cl{display:grid;grid-template-columns:minmax(80px,1fr) auto 90px 38px;gap:6px;align-items:center;margin:3px 0}.lg-cl>div{display:grid}.lg-cl small{font-size:10px;color:#8d95a8}.lg-cl .g{color:var(--b);font:700 12px ui-monospace,Menlo,monospace}",
      ".lg-cl .pc{font:10.5px ui-monospace,Menlo,monospace;text-align:center;background:rgba(255,255,255,.06);border-radius:2px;padding:1px 0}",
      "#lglive svg{stroke:none;stroke-width:0}.lg-sp{display:block;width:100%;height:auto;overflow:visible}.lg-sp polyline{fill:none;stroke:var(--b);stroke-width:1.5;vector-effect:non-scaling-stroke}.lg-sp .a{fill:color-mix(in srgb,var(--b) 14%,transparent);stroke:none}",
      ".lg-gpu b{font:700 22px ui-monospace,Menlo,monospace}.lg-gpu span{float:right;font-size:11px;color:#8d95a8}.lg-na{margin:2px 0;font-size:11px;color:#8d95a8}",
      ".lg-heat{display:grid;grid-template-columns:auto 1fr;gap:4px 8px;align-items:center}.lg-heat .lg-pt{grid-column:1/-1;margin:0}.lg-heat>div:last-child{display:grid;min-width:0}.lg-heat small{font-size:10.5px;color:#8d95a8}",
      ".lg-ring{width:60px;height:60px}.lg-ring .bg{fill:none;stroke:rgba(255,255,255,.08);stroke-width:7}.lg-ring .fg{fill:none;stroke:var(--b);stroke-width:7;stroke-linecap:butt}.lg-ring.hot .fg{stroke:#ff6b81}",
      ".lg-ring text{fill:#eef1f8;stroke:none;text-anchor:middle;paint-order:normal}.lg-ring .b{font:700 15px ui-monospace,Menlo,monospace}.lg-ring .s{font:9px Inter,system-ui;fill:#8d95a8}"
    ].join("");
    (D.head || D.documentElement).appendChild(s);
  }

  /* ---------------------------------------------------------------- the API */
  function stopTick() { if (tick && tick.stop) tick.stop(); tick = 0; }
  function open(o) {
    o = o || {}; var keepPos = S.min && S.open;
    S = blank(); S.open = true; S.min = !!keepPos; S.title = o.title || "Benchmark"; S.model = o.model || ""; S.mode = o.mode || "bench"; S.t0 = Date.now();
    stopTick(); tick = W.MeridianClock.every(1, function () { if (!S.open || S.end) { stopTick(); return; } if (!S.min) paint(); }, { name: "chat.live" });
    sensors(true); feed(W.MeridianTelemetry && W.MeridianTelemetry.fresh());
    paint();
  }
  function close() { sensors(false); S.open = false; stopTick(); paint(); }
  W.MeridianLive = {
    open: open, close: close, stop: stop, stopped: function () { return lastStopped; },
    test: function (t) { S.now = Object.assign({}, t); S.cur = null; S.cool = null; paint(); },
    result: function (r) { S.res.push(Object.assign({}, r)); if (S.cur && !(r.tg > 0)) S.cur = null; else S.cur = { pp: r.pp, tg: r.tg, pp2: r.pp2, tg2: r.tg2 }; paint(); },
    tokens: function (k) { S.tok = Object.assign(S.tok || {}, k); paint(); },
    done: function (msg) { S.end = Date.now(); S.msg = msg || ""; S.cool = null; sensors(false); paint(); },
    run: run, sensors: sensors,
    cooling: function (now, to) { S.cool = now == null ? null : { now: now, to: to }; paint(); },
    polling: function () { return inflight; },
    state: function () { return S; },
    html: html,
    set POLL(v) { POLL = v; }, get POLL() { return POLL; }
  };
})(window);
