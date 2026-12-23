/* Meridian Chat 3.0.32: Tweaks › Search model. Core's own small model (Qwen3-Embedding-0.6B in Termux, the embedding port, with the
   search index) is what finds things by meaning: Core's knowledge, the Fixer's retrieval. It runs on this
   phone's hardware like any model, so it has its own settings, its own Auto-tweak and an On/Off that Core honours.
   The embedding model is a port like the others: its settings are that port's preset, and the one starter of ports starts it.
   Apply writes them to ~/.meridian/search.conf (KEY=value lines, read with sed, never run), from where the search starter moves
   them into the preset; off stays there. The settings: off, threads, cores (taskset list; default 0-5, the small cores, so a chat model keeps the big ones), ctx, batch,
   ubatch, ngl (which llama.cpp is the port's own build). Apply fetches search-up.sh (the one script, care/maintenance's termux/search-up.sh, shipped in the app) and starts the model with it. Off stops both servers; Core then leaves
   them off (it looks again every 30 minutes, and On here starts them at once).
   Auto-tweak: llama-bench -embd 1 -p 512 -n 0 on each core cluster (all its cores and half), on the GPU, then batch sizes on
   the best; every result is a choice with Use this, nothing is applied by itself. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("search.model", function () { return window.MeridianSearchModel; });
(function (W) {
  "use strict";
  var MODEL = "$HOME/models/Qwen3-Embedding-0.6B-Q8_0.gguf";
  var DEF = { off: false, threads: 2, cores: "0-5", ctx: 2048, batch: 2048, ubatch: 2048, ngl: 0 };
  var ST = { busy: "", msg: "", out: "", tests: [], status: null };
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function cfg() { if (!X.search || typeof X.search !== "object") X.search = {}; var c = X.search; Object.keys(DEF).forEach(function (k) { if (c[k] === undefined) c[k] = DEF[k]; }); return c; }
  function int(v, lo, hi, d) { v = Number(v); return isFinite(v) && v >= lo && v <= hi ? Math.round(v) : d; }
  function clean(c) {
    return { off: !!c.off, threads: int(c.threads, 1, 16, 2), cores: /^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(String(c.cores || "")) ? String(c.cores) : "0-5",
      ctx: int(c.ctx, 256, 32768, 2048), batch: int(c.batch, 32, 8192, 2048), ubatch: int(c.ubatch, 32, 8192, 2048), ngl: int(c.ngl, 0, 99, 0) };
  }
  function confText(c) {
    c = clean(c);
    return ["off=" + (c.off ? 1 : 0), "threads=" + c.threads, "cores=" + c.cores, "ctx=" + c.ctx, "batch=" + c.batch, "ubatch=" + c.ubatch, "ngl=" + c.ngl].join("\n") + "\n";
  }
  function run(sc, polls) { return MeridianEngines.has("run", "script") ? MeridianEngines.script(sc, (polls || 60) / 2, { from: "knowledge" }) : Promise.resolve({ ok: false, out: "Termux is not linked" }); }
  function ports() {
    var B = W.MeridianBus;
    var e = B && B.model ? B.model("embedding") : 0, s = B && B.model ? B.model("search") : 0;
    if (!(e > 0 && s > 0)) throw new Error("the port table has no embedding server or no search index");
    return { e: e, s: s };
  }
  var STARTER_URL = "search-up.sh";
  function starterText() {
    if (starterText.have) return Promise.resolve(starterText.have);
    return fetch(STARTER_URL).then(function (r) {
      if (!r.ok) throw new Error("search-up.sh is not in the app (" + r.status + ")");
      return r.text();
    }).then(function (t) {
      if (t.slice(0, 2) !== "#!") throw new Error("search-up.sh is not the starter script");
      starterText.have = t; return t;
    });
  }
  function apply(repaint, opt) {
    var c = clean(cfg()); opt = opt || {};
    ST.busy = c.off ? "Turning it off…" : "Starting it with these settings…"; ST.msg = ""; repaint();
    return starterText().then(function (starter) {
      var P = ports();
      var sc = 'mkdir -p "$HOME/.meridian" && echo ' + b64(confText(c)) + ' | base64 -d > "$HOME/.meridian/search.conf"\n'
        + 'echo ' + b64(starter) + ' | base64 -d > "$HOME/.meridian/search-up.sh"\nbash "$HOME/.meridian/search-up.sh" ' + P.e + " " + P.s;
      return run(sc, 400);
    }).then(function (r) {
      var o = String(r.out || ""); ST.busy = ""; ST.out = o.split("\n").filter(function (l) { return /^(STEP|OK|READY|FAILED|KILLED|OFF|UNRESOLVED|LOW_RAM)/.test(l); }).slice(-6).join("\n");
      ST.msg = /^OFF /m.test(o) ? "Off. Search by meaning stopped; Core leaves it off until you turn it on here."
        : /^READY /m.test(o) ? "Running with your settings: " + c.threads + " threads on cores " + c.cores + ", context " + c.ctx + (c.ngl ? ", " + c.ngl + " GPU layers" : ", CPU") + "."
        : /^UNRESOLVED/m.test(o) ? "Started, still loading. Check again in a minute."
        : "It did not start: " + ((o.match(/^(FAILED|KILLED) (.*)$/m) || [])[2] || o.split("\n").filter(Boolean).pop() || "no answer from Termux");
      if (MeridianPage.need("shell.watch")) MeridianPage.need("shell.watch").say("Search model: " + ST.msg.split(".")[0], /^(Running|Off)/.test(ST.msg) ? "info" : "warn");
      repaint();
    }).catch(function (err) {
      ST.busy = ""; ST.msg = "The starter script could not be read: " + (err && err.message ? err.message : err);
      if (MeridianPage.need("shell.watch")) MeridianPage.need("shell.watch").say("Search model: " + ST.msg, "warn");
      repaint();
    });
  }
  function check(repaint) {
    ST.busy = "Looking…"; repaint();
    var P = ports();
    return MeridianEngines.ask("models", "state", {}, { from: "search" }).then(function (m) { return m.output ? m.output.ports : []; }).then(function (seen) {
    var core = function (port) { return seen.filter(function (x) { return x.port === port; })[0] || null; }, ce = core(P.e), cs = core(P.s);
    return run('h() { curl -fsS -m 3 "http://127.0.0.1:$1/health" >/dev/null 2>&1 && echo up || echo down; }\necho "E $(h ' + P.e + ') S $(h ' + P.s + ')"\n'
      + 'p=$(pgrep -f "llama-server .*--port ' + P.e + '" 2>/dev/null | head -n 1); [ -n "$p" ] && { echo "CMD $(tr "\\0" " " < /proc/$p/cmdline | cut -c1-300)"; echo "CPUS $(taskset -cp $p 2>/dev/null | sed "s/.*: //")"; echo "RSS $(grep VmRSS /proc/$p/status | tr -dc 0-9)"; }\n'
      + 'cat "$HOME/.meridian/search.conf" 2>/dev/null | sed "s/^/CONF /"', 30).then(function (r) {
      var o = String(r.out || ""), m = /E (\w+) S (\w+)/.exec(o) || [], cmd = (o.match(/^CMD (.*)$/m) || [])[1] || "", cpus = (o.match(/^CPUS (.*)$/m) || [])[1] || "", rss = Number((o.match(/^RSS (\d+)/m) || [])[1]) || 0;
      /* Core sees the ports itself, and says why one is not up; its answer counts, Termux's when there is no Core */
      ST.msg = (ce && ce.why) || (cs && cs.why) || (ce && ce.state === "starting" ? "The model is still loading. Check again in a minute." : "");
      ST.status = { emb: ce ? ce.state === "loaded" : m[1] === "up", srch: cs ? cs.state === "loaded" : m[2] === "up", cmd: cmd, cpus: cpus, mb: Math.round(rss / 1024), off: /^CONF off=1$/m.test(o) };
      ST.busy = ""; repaint();
    });
    });
  }

  /* ---------------------------------------------------------------- Auto-tweak */
  function bench(s) { return "-embd 1 -p 512 -n 0 -r 2 -t " + s.threads + " -ngl " + s.ngl + " -b " + s.batch + " -ub " + s.ubatch + (s.mask ? " -C " + s.mask : ""); }
  function tune(repaint) {
    if (ST.busy) return;
    var AT = MeridianPage.need("bench.autotune"); if (!AT) return;
    ST.busy = "Reading this phone…"; ST.tests = []; ST.msg = ""; repaint();
    run(AT.DETECT + "\n", 60).then(function (r) {
      var d = AT.parseDetect(r.out), cl = AT.clusters(d).slice().sort(function (a, b) { return Math.min.apply(null, a.ids) - Math.min.apply(null, b.ids); }), T = [];
      cl.forEach(function (c) {
        var ids = c.ids.slice().sort(function (a, b) { return a - b; }), span = ids[0] + "-" + ids[ids.length - 1], mk = AT.mask(ids);
        [ids.length, Math.max(1, Math.floor(ids.length / 2))].filter(function (t, i, a) { return a.indexOf(t) === i; }).forEach(function (t) {
          T.push({ label: "CPU · cores " + span + " · " + t + " threads", s: { threads: t, cores: span, mask: mk, ngl: 0, batch: 2048, ubatch: 2048 } });
        });
      });
      if (d.hasGpu || !d.devs.length) T.push({ label: "GPU · all layers · 2 threads", s: { threads: 2, cores: "0-5", mask: "", ngl: 99, batch: 2048, ubatch: 2048 } });
      ST.tests = T; if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").open({ title: "Auto-tweak · search model", model: "Qwen3-Embedding-0.6B" });
      var i = 0, step = function () {
        if (i >= ST.tests.length) {
          var best = rank()[0];
          if (best && !best.more) {   /* then batch sizes on the best */
            [512, 1024].forEach(function (u) { ST.tests.push({ label: best.label + " · ubatch " + u, more: true, s: Object.assign({}, best.s, { ubatch: u, batch: Math.max(u, 2048) }) }); });
            best.more = true; return step();
          }
          ST.busy = ""; ST.msg = ST.tests.some(function (t) { return t.pp; }) ? "Done. Pick one with Use this; ★ is the fastest." : "No test ran: " + (ST.tests[0] && ST.tests[0].err || "llama-bench did not answer");
          if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").done(ST.msg); repaint(); return;
        }
        var t = ST.tests[i++]; ST.busy = "Test " + i + " of " + ST.tests.length + ": " + t.label; repaint();
        if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").test({ label: t.label, n: i, tot: ST.tests.length, side: t.s.ngl ? "GPU" : "CPU", stage: "Search model" });
        var sc = 'F=$(sed -n "s/^MODEL=\x27\\([^\x27]*\\)\x27.*/\\1/p" "$HOME/.meridian/ports/' + ports().e + '/preset.env" 2>/dev/null | head -n 1); [ -n "$F" ] || F="' + MODEL + '"\n[ -f "$F" ] || { echo "MISSING"; exit 3; }\nERRF="${TMPDIR:-$HOME}/meridian-sm.err"\nLB=$(command -v llama-bench)\n[ -n "$LB" ] || { echo NOBENCH; exit 4; }\n'
          + 'timeout 240 "$LB" -m "$F" ' + bench(t.s) + ' -o jsonl 2>"$ERRF" | while IFS= read -r l; do case "$l" in "{"*) echo "$l";; esac; done\ngrep -iE "error|fail|unknown" "$ERRF" | tail -n 1 | sed "s/^/ERR|/"';
        var go = MeridianPage.need("chat.live") ? MeridianPage.need("chat.live").run(sc, { max: 300, cmd: "llama-bench -m Qwen3-Embedding-0.6B " + bench(t.s) }) : run(sc, 600);
        go.then(function (r) {
          var g = readBench(r);
          t.pp = g.pp; t.err = g.err;
          if (MeridianPage.need("chat.live") && t.pp && !t.err) MeridianPage.need("chat.live").result({ label: t.label, tg: 0, pp: t.pp });
          repaint(); step();
        });
      };
      step();
    });
  }
  function rank() { return ST.tests.filter(function (t) { return t.pp > 0 && !t.err; }).sort(function (a, b) { return b.pp - a.pp; }); }
  /* an embedding bench has only a read speed. That number counts only when the run itself succeeded. */
  function readBench(r) {
    var o = String(r && r.out || ""), j = null;
    o.split("\n").forEach(function (l) { if (l.charAt(0) === "{") try { j = JSON.parse(l); } catch (x) { } });
    var failed = !r || r.ok === false || r.bad;
    var pp = !failed && j ? Number(j.avg_ts) || 0 : 0;
    var err = pp ? "" : failed ? ((o.match(/^ERR\|(.*)$/m) || [])[1] || "the run did not finish") : /MISSING/.test(o) ? "the 0.6B model is not in ~/models" : /NOBENCH/.test(o) ? "llama-bench is not installed" : ((o.match(/^ERR\|(.*)$/m) || [])[1] || "no result");
    return { pp: pp, err: err };
  }
  function use(i, repaint) {
    var t = ST.tests[i]; if (!t) return; var c = cfg();
    c.threads = t.s.threads; c.cores = t.s.cores; c.ngl = t.s.ngl; c.batch = t.s.batch; c.ubatch = t.s.ubatch; c.off = false; saveX();
    apply(repaint);
  }

  /* ---------------------------------------------------------------- the card */
  /* the embedding port's settings in the ports' look: only what an embedding model has; which llama.cpp is the port's
     own build (Tweaks › llama.cpp › the embedding port › Build), so there is no package/build choice here any more */
  function field(k, lab, v, sentence) {
    return '<div class="tw-opt' + (sentence ? "" : " tight") + '" data-twk="sm.' + k + '"><div class="tw-l"><b>' + e(lab) + '<em class="tw-ok">✓ saved</em></b>' + (sentence ? '<span>' + e(sentence) + '</span>' : '') + '</div>'
      + '<input class="tw-in" data-smk="' + k + '" value="' + e(v) + '" inputmode="' + (k === "cores" ? "text" : "numeric") + '"' + (ST.busy ? " disabled" : "") + '></div>';
  }
  function card() {
    css(); var c = cfg(), s = ST.status, best = rank()[0];
    var where = (function () { try { var P = ports(); return "port " + P.e + " · search by meaning through " + P.s; } catch (e) { return "the embedding model and the search index"; } })();
    var h = '<div class="x-card" id="smcard"><div class="tw-t"><b>Embedding</b><span>' + e(where) + '</span></div>'
      + '<div class="tw-seg two" role="radiogroup" aria-label="Embedding on or off"><button type="button" data-smon="1" class="' + (c.off ? "" : "on") + '"' + (ST.busy ? " disabled" : "") + '>On</button><button type="button" data-smon="0" class="' + (c.off ? "on" : "") + '"' + (ST.busy ? " disabled" : "") + '>Off</button></div>'
      + (c.off ? '<p class="tw-note bad">Off: cards are found by words only, in Chat, Core and the Fixer.</p>' : "")
      + (s ? '<div class="tw-stat' + (s.emb && s.srch ? "" : s.off ? " off" : " bad") + '">' + (s.emb && s.srch ? "Running" : s.off ? "Off" : "Not answering") + (s.mb ? " · " + s.mb + " MB" : "") + (s.cpus ? " · cores " + e(s.cpus) : "") + '</div>' : "")
      + field("cores", "Cores", c.cores, "Small cores, like 0-5, leave the big ones to the chat models.")
      + '<div class="tw-g2">' + field("threads", "Threads", c.threads) + field("ngl", "GPU layers", c.ngl) + field("ctx", "Context", c.ctx) + field("batch", "Batch", c.batch) + field("ubatch", "Micro batch", c.ubatch) + '</div>'
      + '<div class="tw-acts"><button type="button" class="tw-b pri" data-sm="apply"' + (ST.busy ? " disabled" : "") + '>Apply</button><button type="button" class="tw-b" data-sm="tune"' + (ST.busy ? " disabled" : "") + '>Auto-tweak</button><button type="button" class="tw-b" data-sm="check"' + (ST.busy ? " disabled" : "") + '>Check</button></div>';
    if (ST.busy) h += '<p class="tw-note">' + e(ST.busy) + '</p>';
    if (ST.msg) h += '<p class="tw-note">' + e(ST.msg) + '</p>';
    if (ST.out) h += '<pre class="tw-pre">' + e(ST.out) + '</pre>';
    if (ST.tests.some(function (t) { return t.pp || t.err; })) {
      h += '<div class="tw-list">' + ST.tests.map(function (t, i) {
        return '<div class="tw-pr"><div><b>' + (t === best ? "★ " : "") + e(t.label) + '</b><span>' + (t.pp ? Math.round(t.pp) + " t/s reading" : t.err ? e(t.err) : "…") + '</span></div>'
          + (t.pp ? '<button type="button" class="tw-b" data-smuse="' + i + '"' + (ST.busy ? " disabled" : "") + '>Use this</button>' : "") + '</div>';
      }).join("") + '</div>';
    }
    return h + '</div>';
  }
  function wire(repaint) {
    var root = document.getElementById("smcard"); if (!root || root.__w) return; root.__w = 1;
    root.addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("button"); if (!b || b.disabled) return;
      var c = cfg();
      if (b.hasAttribute("data-smon")) { c.off = b.getAttribute("data-smon") === "0"; saveX(); apply(repaint); }
      else if (b.getAttribute("data-sm") === "apply") apply(repaint);
      else if (b.getAttribute("data-sm") === "tune") tune(repaint);
      else if (b.getAttribute("data-sm") === "check") check(repaint);
      else if (b.hasAttribute("data-smuse")) use(Number(b.getAttribute("data-smuse")), repaint);
    });
    root.addEventListener("change", function (ev) {
      var k = ev.target.getAttribute && ev.target.getAttribute("data-smk"); if (!k) return;
      var c = cfg(); c[k] = ev.target.value; var cl = clean(c); c[k] = cl[k]; saveX();
      var row = ev.target.closest(".tw-opt"); if (row) { row.classList.remove("saved"); void row.offsetWidth; row.classList.add("saved"); }
    });
  }
  function css() {
    if (document.getElementById("sm-css")) return;
    var s = document.createElement("style"); s.id = "sm-css";
    s.textContent = ".sm-seg{display:flex;gap:6px;margin:8px 0}.sm-seg button{flex:1;min-height:42px;border-radius:12px;border:1px solid var(--x-line,#333);background:transparent;color:inherit;font-weight:600}.sm-seg button.on{background:var(--x-acc,#48d8ff);color:#04121c;border-color:transparent}"
      + ".sm-warn{margin:6px 0;padding:8px 10px;border-radius:10px;border:1px solid #ffb020;font-size:12.5px}"
      + ".sm-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:8px 0}.sm-f{display:flex;flex-direction:column;gap:3px;font-size:12px}.sm-f input,.sm-f select{min-height:42px;border-radius:10px;border:1px solid var(--x-line,#333);background:transparent;color:inherit;padding:0 8px;font-size:14px}.sm-f small{opacity:.7;font-size:10.5px}"
      + ".sm-row{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.sm-row .btn{min-height:42px}"
      + ".sm-st{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}.sm-st i{width:8px;height:8px;border-radius:50%;background:#ff5a5a}.sm-st i.ok{background:#3ddc84}.sm-st i.off{background:#888}.sm-st code{flex-basis:100%;font-size:10.5px;word-break:break-all;opacity:.8}"
      + ".sm-term{background:#000;color:#cfd8cf;border-radius:10px;padding:8px;font:11px/1.4 ui-monospace,Menlo,monospace;white-space:pre-wrap!important;word-break:break-all}"
      + ".sm-res{display:grid;gap:6px;margin-top:8px}.sm-r{display:grid;grid-template-columns:1fr auto;gap:4px 8px;align-items:center;padding:8px;border-radius:10px;border:1px solid var(--x-line,#333)}.sm-r.best{border-color:var(--x-acc,#48d8ff)}.sm-r span{font-size:12.5px}.sm-r .btn,.sm-r small{grid-column:1/-1}.sm-r .btn{min-height:42px}";
    (document.head || document.documentElement).appendChild(s);
  }
  W.MeridianSearchModel = { card: card, wire: wire, apply: apply, check: check, tune: tune, readBench: readBench, conf: function () { return confText(cfg()); }, clean: clean, starter: function () { return starterText(); }, state: function () { return ST; } };
})(window);
