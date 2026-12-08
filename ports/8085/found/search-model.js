// found: clean-meridian@26d29d4 apps/chat/web/search-model.js, whole file (lines 1-164)
/* Meridian Chat 3.0.32: Tweaks › Search model. Core's own small model (Qwen3-Embedding-0.6B in Termux, port 8085, with the
   vector-search proxy on 8086) is what finds things by meaning: Core's knowledge, the Fixer's retrieval. It runs on this
   phone's hardware like any model, so it has its own settings, its own Auto-tweak and an On/Off that Core honours.
   The settings live in Termux at ~/.meridian/search.conf (KEY=value lines; Core's starter reads them with sed, never runs
   them): off, threads, cores (taskset list; default 0-5, the small cores, so a chat model keeps the big ones), ctx, batch,
   ubatch, ngl (which llama.cpp is the port's own build). Apply writes the file and starts the model again with Core's own starter (the same text as
   knowledge/pack/scripts/search-up.sh, kept equal by tests/searchmodeltest.js). Off stops both servers; Core then leaves
   them off (it looks again every 30 minutes, and On here starts them at once).
   Auto-tweak: llama-bench -embd 1 -p 512 -n 0 on each core cluster (all its cores and half), on the GPU, then batch sizes on
   the best; every result is a choice with Use this, nothing is applied by itself. */
(function (W) {
  "use strict";
  var STARTER = "#!/data/data/com.termux/files/usr/bin/bash\n# Meridian 3.0.15: start search by meaning and wait until it really answers. Core runs this text itself (Health \u203a\n# Repair and keepSearch), so it does not depend on the scripts an older setup installed.\n#   8085  llama-server --embedding with Qwen3-Embedding-0.6B (ready = /v1/embeddings returns a vector, not only /health)\n#   8086  Meridian's vector-search proxy (vector-search-server.py)\n# Both start detached (setsid nohup, stdin from /dev/null): they do not belong to this job, so they keep running when it\n# ends. Android 12+ can still stop Termux's child processes (the \"phantom process\" limit and its CPU check); when the\n# server disappears with nothing in its log, this says so (KILLED) instead of guessing.\n# Lines for Core: \"STEP text\", \"WAIT seconds\", then \"READY ...\" (exit 0) or \"FAILED reason\" / \"KILLED reason\" (exit 1).\n# 3.0.32 the owner's settings for this model (Chat \u203a Tweaks \u203a Search model) are in ~/.meridian/search.conf, KEY=value lines\n# read with sed (never run): off=1 stops both servers and answers \"OFF\" (exit 0); threads, cores (taskset list, default\n# 0-5, the small cores, so a chat model keeps the big ones), ctx, batch, ubatch, ngl. Which llama.cpp: the port's build (below).\nset -u\nM=\"$HOME/.meridian\"; BIN=\"$M/bin\"; L=\"$M/logs\"; mkdir -p \"$L\"\nEP=8085; SP=8086\nWAIT=${MERIDIAN_SEARCH_WAIT:-150}; STABLE=${MERIDIAN_SEARCH_STABLE:-3}\nMODEL=\"$HOME/models/Qwen3-Embedding-0.6B-Q8_0.gguf\"\nLOG=\"$L/embedding-server.log\"; SLOG=\"$L/vector-search-server.log\"\nfail() { echo \"FAILED $*\"; exit 1; }\nhealth() { curl -fsS -m 3 \"http://127.0.0.1:$1/health\" >/dev/null 2>&1; }\nembeds() { curl -fsS -m 30 -H 'Content-Type: application/json' -d '{\"input\":\"meridian\"}' \"http://127.0.0.1:$EP/v1/embeddings\" 2>/dev/null | grep -q '\"embedding\"'; }\n# our embedding server: a llama-server whose command line names port 8085 (other llama-servers are never touched)\nours() {\n  for p in $(pgrep -x llama-server 2>/dev/null; pgrep -f 'llama-server .*--port 8085' 2>/dev/null); do\n    tr '\\0' ' ' < \"/proc/$p/cmdline\" 2>/dev/null | grep -Eq \"(^|[[:space:]])--port[= ]+${EP}([[:space:]]|$)\" && { echo \"$p\"; return 0; }\n  done; return 1\n}\ndetached() { if command -v setsid >/dev/null 2>&1; then setsid nohup \"$@\"; else nohup \"$@\"; fi; }\n# why a server that was starting is gone: its own last error line, or nothing (then Android stopped it)\ngone() {\n  local e; e=$(grep -aiE 'error|failed|out of memory|cannot|abort|segmentation' \"$1\" 2>/dev/null | tail -n 1 | cut -c1-200)\n  if [ -n \"$e\" ]; then echo \"FAILED the server stopped while starting: $e\"\n  else echo \"KILLED the server disappeared while starting and its log has no error: Android stopped it (child process restrictions or memory)\"; fi\n  exit 1\n}\n\nCONF=\"$M/search.conf\"\ncv() { sed -n \"s/^$1=\\([0-9a-z,-]*\\)\\$/\\1/p\" \"$CONF\" 2>/dev/null | head -n 1; }\nif [ \"$(cv off)\" = 1 ]; then\n  for p in $(ours); do kill \"$p\" 2>/dev/null; done\n  pkill -f \"vector-search-server.py --port $SP\" 2>/dev/null\n  echo \"OFF search by meaning is turned off by you (Chat \u203a Tweaks \u203a Search model)\"; exit 0\nfi\nnum() { case \"$1\" in ''|*[!0-9]*) echo \"$2\";; *) echo \"$1\";; esac; }\nST=$(num \"$(cv threads)\" 2); SCTX=$(num \"$(cv ctx)\" 2048); SB=$(num \"$(cv batch)\" 2048); SUB=$(num \"$(cv ubatch)\" 2048); SNGL=$(num \"$(cv ngl)\" 0)\nSCORES=$(cv cores); case \"$SCORES\" in ''|*[!0-9,-]*) SCORES=\"0-5\";; esac\nTS=(); command -v taskset >/dev/null 2>&1 && TS=(taskset -c \"$SCORES\")\n\necho \"STEP 1/4 checking what search needs\"\n# 3.0.37 a closed port: 8085 runs only what its own build preset says (Chat \u203a Tweaks \u203a llama.cpp \u203a 8085 \u203a Build). Its ensure.sh\n# brings the preset's build in (built once in the background when it is not there yet); until it is ready search waits\n# (Chat and Core search by words meanwhile). Before Chat has set the port up (no ensure.sh yet) the Termux package runs it.\nPD=\"$M/ports/$EP\"; ENS=\"\"; [ -f \"$PD/ensure.sh\" ] && ENS=\"$(sh \"$PD/ensure.sh\" 2>&1 | tail -n 1)\"\nif [ -z \"$ENS\" ]; then SERVER=\"$(command -v llama-server || true)\"; echo \"OK llama.cpp: the Termux package until Chat sets up port $EP's own build\"\nelse case \"$ENS\" in\n  *\"Termux package\"*) SERVER=\"$(command -v llama-server || true)\"; echo \"OK llama.cpp: the Termux package, port $EP's choice\";;\n  *) SERVER=\"$PD/bin/llama-server\"; [ -x \"$SERVER\" ] || fail \"NOBUILD port $EP runs only its own build and it is not ready yet (${ENS#* })\"; echo \"OK llama.cpp: port $EP's own build\";;\nesac; fi\n[ -f \"$PD/env\" ] && . \"$PD/env\"\n[ -x \"$SERVER\" ] || fail \"llama-server not found: its tools are not installed in Termux\"\n[ -f \"$MODEL\" ] || fail \"embedding model missing: $MODEL\"\n[ -f \"$BIN/vector-search-server.py\" ] || fail \"search is not installed (Meridian setup puts it there)\"\nREPO=\"$(cat \"$M/embedding-repo-path\" 2>/dev/null || echo \"$M/repo\")\"; export MERIDIAN_REPO=\"$REPO\"\n\necho \"STEP 2/4 the embedding model on port $EP\"\nif health $EP && embeds; then echo \"OK embedding already answers\"\nelse\n  PID=$(ours || true)\n  if [ -z \"$PID\" ] && health $EP; then fail \"port $EP is occupied by a program that is not Meridian's embedding server\"; fi\n  if [ -z \"$PID\" ]; then\n    AVAIL_KB=\"$(awk '/MemAvailable:/ {print $2}' /proc/meminfo 2>/dev/null)\"; [ -n \"$AVAIL_KB\" ] || AVAIL_KB=0\n    [ \"$AVAIL_KB\" -ge 1048576 ] || { echo \"LOW_RAM available_kb=$AVAIL_KB required_kb=1048576\"; fail \"too little free memory\"; }\n  fi\n  HELP=\"$(\"$SERVER\" --help 2>&1 || true)\"\n  for f in --embedding --pooling; do printf '%s' \"$HELP\" | grep -Fq -- \"$f\" || fail \"this llama-server has no $f\"; done\n  A=(--embedding --pooling last -c \"$SCTX\" -b \"$SB\" -t \"$ST\" -ngl \"$SNGL\" --host 127.0.0.1 --port \"$EP\" -np 1)\n  printf '%s' \"$HELP\" | grep -Fq -- '-ub' && A+=( -ub \"$SUB\" )\n  B=(--embedding --pooling last -c \"$SCTX\" -b \"$SB\" -t \"$ST\" -ngl \"$SNGL\" --host 127.0.0.1 --port \"$EP\" -np 1)\n  echo \"OK settings: $ST threads on cores $SCORES, context $SCTX, batch $SB/$SUB, $SNGL GPU layers\"\n  printf '%s' \"$HELP\" | grep -Fq -- '--no-warmup' && B+=( --no-warmup )\n  try=1; t0=$(date +%s)\n  [ -n \"$PID\" ] && echo \"OK already starting (pid $PID)\"\n  while :; do\n    if [ -z \"$PID\" ]; then\n      if [ $try = 1 ]; then detached \"${TS[@]}\" \"$SERVER\" -m \"$MODEL\" \"${A[@]}\" >\"$LOG\" 2>&1 </dev/null &\n      else detached \"${TS[@]}\" \"$SERVER\" -m \"$MODEL\" \"${B[@]}\" >\"$LOG\" 2>&1 </dev/null & fi\n      sleep 1; PID=$(ours || true)\n      [ -n \"$PID\" ] || { [ $try = 1 ] && { cp \"$LOG\" \"$LOG.first\" 2>/dev/null; try=2; continue; }; gone \"$LOG\"; }\n      echo \"OK started (pid $PID, try $try)\"\n    fi\n    for i in $(seq 1 \"$WAIT\"); do\n      if health $EP && embeds; then break 2; fi\n      if ! kill -0 \"$PID\" 2>/dev/null; then PID=\"\"; break; fi\n      [ $((i % 10)) = 0 ] && echo \"WAIT $(( $(date +%s) - t0 ))\"\n      sleep 1\n    done\n    if [ -n \"$PID\" ]; then echo \"UNRESOLVED still loading after $(( $(date +%s) - t0 )) s (pid $PID); it may answer a little later\"; exit 2; fi\n    [ $try = 1 ] && { cp \"$LOG\" \"$LOG.first\" 2>/dev/null; try=2; echo \"OK first try stopped; trying once more without -ub and warmup\"; continue; }\n    gone \"$LOG\"\n  done\n  echo \"OK embedding answers\"\nfi\n\necho \"STEP 3/4 the search service on port $SP\"\nif ! health $SP; then\n  PIDFILE=\"$M/vector-search-server.pid\"\n  detached python3 \"$BIN/vector-search-server.py\" --port \"$SP\" >\"$SLOG\" 2>&1 </dev/null &\n  sleep 1\n  SPID=$(pgrep -f \"vector-search-server.py --port $SP\" 2>/dev/null | head -n 1); [ -n \"$SPID\" ] && echo \"$SPID\" > \"$PIDFILE\"\n  ok=0; for i in $(seq 1 20); do health $SP && { ok=1; break; }; sleep 1; done\n  [ $ok = 1 ] || { [ -n \"$SPID\" ] && kill -0 \"$SPID\" 2>/dev/null && fail \"the search service runs but does not answer: $(tail -n 1 \"$SLOG\" 2>/dev/null | cut -c1-200)\"; gone \"$SLOG\"; }\nfi\necho \"OK search answers\"\n\necho \"STEP 4/4 still answering a moment later\"\nsleep \"$STABLE\"\nhealth $EP && health $SP && embeds || { echo \"KILLED it answered, then stopped within $STABLE s: Android stopped it (child process restrictions or memory)\"; exit 1; }\necho \"READY embed=$EP search=$SP\"\nexit 0\n";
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
  function run(sc, polls) { return typeof W.termuxRun === "function" ? W.termuxRun(sc, polls || 60) : Promise.resolve({ ok: false, out: "Termux is not linked" }); }
  /* the server on 8085, whoever started it: kill it so the new settings take effect */
  var STOP = 'for p in $(pgrep -f "llama-server .*--port 8085" 2>/dev/null); do kill "$p" 2>/dev/null; done; sleep 1';
  function apply(repaint, opt) {
    var c = clean(cfg()); opt = opt || {};
    ST.busy = c.off ? "Turning it off…" : "Starting it with these settings…"; ST.msg = ""; repaint();
    var sc = 'mkdir -p "$HOME/.meridian" && echo ' + b64(confText(c)) + ' | base64 -d > "$HOME/.meridian/search.conf"\n'
      + (c.off ? "" : STOP + "\n") + 'echo ' + b64(STARTER) + ' | base64 -d > "$HOME/.meridian/search-up.sh"\nbash "$HOME/.meridian/search-up.sh"';
    return run(sc, 400).then(function (r) {
      var o = String(r.out || ""); ST.busy = ""; ST.out = o.split("\n").filter(function (l) { return /^(STEP|OK|READY|FAILED|KILLED|OFF|UNRESOLVED|LOW_RAM)/.test(l); }).slice(-6).join("\n");
      ST.msg = /^OFF /m.test(o) ? "Off. Search by meaning stopped; Core leaves it off until you turn it on here."
        : /^READY /m.test(o) ? "Running with your settings: " + c.threads + " threads on cores " + c.cores + ", context " + c.ctx + (c.ngl ? ", " + c.ngl + " GPU layers" : ", CPU") + "."
        : /^UNRESOLVED/m.test(o) ? "Started, still loading. Check again in a minute."
        : "It did not start: " + ((o.match(/^(FAILED|KILLED) (.*)$/m) || [])[2] || o.split("\n").filter(Boolean).pop() || "no answer from Termux");
      if (W.MeridianWatch) MeridianWatch.say("Search model: " + ST.msg.split(".")[0], /^(Running|Off)/.test(ST.msg) ? "info" : "warn");
      repaint();
    });
  }
  function check(repaint) {
    ST.busy = "Looking…"; repaint();
    return run('h() { curl -fsS -m 3 "http://127.0.0.1:$1/health" >/dev/null 2>&1 && echo up || echo down; }\necho "E $(h 8085) S $(h 8086)"\n'
      + 'p=$(pgrep -f "llama-server .*--port 8085" 2>/dev/null | head -n 1); [ -n "$p" ] && { echo "CMD $(tr "\\0" " " < /proc/$p/cmdline | cut -c1-300)"; echo "CPUS $(taskset -cp $p 2>/dev/null | sed "s/.*: //")"; echo "RSS $(grep VmRSS /proc/$p/status | tr -dc 0-9)"; }\n'
      + 'cat "$HOME/.meridian/search.conf" 2>/dev/null | sed "s/^/CONF /"', 30).then(function (r) {
      var o = String(r.out || ""), m = /E (\w+) S (\w+)/.exec(o) || [], cmd = (o.match(/^CMD (.*)$/m) || [])[1] || "", cpus = (o.match(/^CPUS (.*)$/m) || [])[1] || "", rss = Number((o.match(/^RSS (\d+)/m) || [])[1]) || 0;
      ST.status = { emb: m[1] === "up", srch: m[2] === "up", cmd: cmd, cpus: cpus, mb: Math.round(rss / 1024), off: /^CONF off=1$/m.test(o) };
      ST.busy = ""; repaint();
    });
  }

  /* ---------------------------------------------------------------- Auto-tweak */
  function bench(s) { return "-embd 1 -p 512 -n 0 -r 2 -t " + s.threads + " -ngl " + s.ngl + " -b " + s.batch + " -ub " + s.ubatch + (s.mask ? " -C " + s.mask : ""); }
  function tune(repaint) {
    if (ST.busy) return;
    var AT = W.MeridianAutoTune; if (!AT) return;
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
      ST.tests = T; if (W.MeridianLive) MeridianLive.open({ title: "Auto-tweak · search model", model: "Qwen3-Embedding-0.6B" });
      var i = 0, step = function () {
        if (i >= ST.tests.length) {
          var best = rank()[0];
          if (best && !best.more) {   /* then batch sizes on the best */
            [512, 1024].forEach(function (u) { ST.tests.push({ label: best.label + " · ubatch " + u, more: true, s: Object.assign({}, best.s, { ubatch: u, batch: Math.max(u, 2048) }) }); });
            best.more = true; return step();
          }
          ST.busy = ""; ST.msg = ST.tests.some(function (t) { return t.pp; }) ? "Done. Pick one with Use this; ★ is the fastest." : "No test ran: " + (ST.tests[0] && ST.tests[0].err || "llama-bench did not answer");
          if (W.MeridianLive) MeridianLive.done(ST.msg); repaint(); return;
        }
        var t = ST.tests[i++]; ST.busy = "Test " + i + " of " + ST.tests.length + ": " + t.label; repaint();
        if (W.MeridianLive) MeridianLive.test({ label: t.label, n: i, tot: ST.tests.length, side: t.s.ngl ? "GPU" : "CPU", stage: "Search model" });
        var sc = 'F="' + MODEL + '"\n[ -f "$F" ] || { echo "MISSING"; exit 3; }\nLB=$(command -v llama-bench)\n[ -n "$LB" ] || { echo NOBENCH; exit 4; }\n'
          + 'timeout 240 "$LB" -m "$F" ' + bench(t.s) + ' -o jsonl 2>/tmp/sm.err | while IFS= read -r l; do case "$l" in "{"*) echo "$l";; esac; done\ngrep -iE "error|fail|unknown" /tmp/sm.err | tail -n 1 | sed "s/^/ERR|/"';
        var go = W.MeridianLive ? MeridianLive.run(sc, { max: 300, cmd: "llama-bench -m Qwen3-Embedding-0.6B " + bench(t.s) }) : run(sc, 600);
        go.then(function (r) {
          var o = String(r.out || ""), j = null; o.split("\n").forEach(function (l) { if (l.charAt(0) === "{") try { j = JSON.parse(l); } catch (x) { } });
          t.pp = j ? Number(j.avg_ts) || 0 : 0; t.err = t.pp ? "" : /MISSING/.test(o) ? "the 0.6B model is not in ~/models" : /NOBENCH/.test(o) ? "llama-bench is not installed" : ((o.match(/^ERR\|(.*)$/m) || [])[1] || "no result");
          if (W.MeridianLive && t.pp) MeridianLive.result({ label: t.label, tg: 0, pp: t.pp });
          repaint(); step();
        });
      };
      step();
    });
  }
  function rank() { return ST.tests.filter(function (t) { return t.pp > 0; }).sort(function (a, b) { return b.pp - a.pp; }); }
  function use(i, repaint) {
    var t = ST.tests[i]; if (!t) return; var c = cfg();
    c.threads = t.s.threads; c.cores = t.s.cores; c.ngl = t.s.ngl; c.batch = t.s.batch; c.ubatch = t.s.ubatch; c.off = false; saveX();
    apply(repaint);
  }

  /* ---------------------------------------------------------------- the card */
  /* 3.0.37 the embedding port's settings in the ports' look: only what an embedding model has; which llama.cpp is the port's
     own build (Tweaks › llama.cpp › 8085 › Build), so there is no package/build choice here any more */
  function field(k, lab, v, sentence) {
    return '<div class="tw-opt' + (sentence ? "" : " tight") + '" data-twk="sm.' + k + '"><div class="tw-l"><b>' + e(lab) + '<em class="tw-ok">✓ saved</em></b>' + (sentence ? '<span>' + e(sentence) + '</span>' : '') + '</div>'
      + '<input class="tw-in" data-smk="' + k + '" value="' + e(v) + '" inputmode="' + (k === "cores" ? "text" : "numeric") + '"' + (ST.busy ? " disabled" : "") + '></div>';
  }
  function card() {
    css(); var c = cfg(), s = ST.status, best = rank()[0];
    var h = '<div class="x-card" id="smcard"><div class="tw-t"><b>Embedding</b><span>port 8085 · search by meaning through 8086</span></div>'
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
  W.MeridianSearchModel = { card: card, wire: wire, apply: apply, check: check, tune: tune, conf: function () { return confText(cfg()); }, clean: clean, starter: function () { return STARTER; }, state: function () { return ST; } };
})(window);
