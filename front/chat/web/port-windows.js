/* Meridian Chat 3.0.34: the ports, each in its own window.
   Tweaks › Ports shows one card per model port (8080, 8081, 8082, the search model, and every port the owner adds): its
   model, its state, its build, Load and Stop. A tap on a port opens its window: a panel that floats over everything, moves
   with a finger (its bar), resizes (its corner), shrinks to a chip at the bottom and closes. Several can be open, each live.
   Inside a window, one port only:
     home    the terminal: that port's llama-server log as Termux has it (read every few seconds while the window is open)
             and a shell in that port's folder (~/.meridian/ports/<port>); cd and export stay from one command to the next
     Model   the model on this port, any other model loaded here, its main llama.cpp settings
     Build   this port's own llama.cpp build (preset, Build now, Rebuild, driver) and the build's log live
     Test    a short answer from the running server (its own timings), health and props, llama-bench, Fit check
     State   what /proc says about this port's server, the phone's free RAM and temperatures; Remove for an added port
   A sub-page has a back arrow and stays in the same window. Nothing here is estimated: a number that was not read says so.
   Termux takes one job at a time: the live reads are short jobs that run only when Termux is free, and a job that meets one
   waits for it (chat.js jobReading). The windows live outside Chat's page (#pw-layer), so a repaint never closes them. */
(function (W) {
  "use strict";
  var D = document, POLL = 2500;
  var S = { wins: [], z: 30, inflight: false, tick: 0, busy: {}, cmd: 0, sheet: null, out: {}, test: {}, cores: {} };

  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function MP() { return W.MeridianPorts || null; }
  function list() { return MP() ? MP().syncExtra().slice() : []; }
  function info(port) { port = Number(port); return list().find(function (x) { return x.port === port; }) || { port: port, t: "Port " + port, role: "chat", extra: true }; }
  function pdir(port) { return "$HOME/.meridian/ports/" + Number(port); }
  /* which of Chat's seats a port is: 8080 the fixer, the helper's and the judge's ports; "" for the others */
  function seatOf(port) { port = Number(port); if (port === MAIN_PORT) return "fixer"; return ROLE_KEYS.find(function (r) { return ROLES[r].port === port; }) || ""; }
  function isSearch(port) { return info(port).role === "embed"; }
  function isExtra(port) { return !!info(port).extra; }
  /* 3.0.37 search by meaning (ADR-0017): 8085 the embedding (Core starts it with the search), 8089 the reranker (8086
     wakes it). A closed port: its own build, its own file and only a reranker's settings; no chat template, no thinking. */
  function isSem(port) { return info(port).role === "rerank"; }
  var SEM_DEF = { rerank: { threads: 2, ctx: 4096, b: 4096, ub: 4096, ngl: 0, cores: "0-5", idle: 10 } };
  function semCfg(port) {
    var all = pmap("semPorts");
    if (!all[port] || typeof all[port] !== "object") all[port] = Object.assign({ file: "" }, SEM_DEF.rerank);
    return all[port];
  }
  function semModel(port) {
    var c = semCfg(port); if (!c.file) return null;
    return { id: "sem:" + port, sem: true, file: c.file, name: String(c.file).replace(/^.*\//, "").replace(/\.gguf$/i, ""), missing: !!c.missing };
  }
  function semFound(port) { return ((X.mesh && X.mesh.semantic) || []).filter(function (f) { return /rerank/i.test(f.path); }); }
  /* a closed port: it runs only what its build preset says. A build preset runs the port's own build and nothing else (not
     ready yet: it says so and does not start); "Termux package" runs Termux's. The same script is the one 8086 wakes. */
  function semScript(port) {
    var c = semCfg(port), P = pdir(port), n = function (v, d) { v = parseInt(v, 10); return v > 0 || v === 0 ? v : d; };
    var tu = { backend: n(c.ngl, 0) > 0 ? "gpu" : "cpu", cores: c.cores, threads: n(c.threads, 2) }, pkg = MP() && MP().profile(port) === "package";
    return 'F=' + sh(c.file) + '\n[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n'
      + 'termux-wake-lock 2>/dev/null; ' + killPort(port) + 'sleep 1; mkdir -p ' + P + '; L=' + P + '/server.log\n'
      + llamaEnv(tu, port) + meshTs(tu)
      + (pkg ? 'S=$PREFIX/bin/llama-server\n' : 'S=' + P + '/bin/llama-server; [ -x "$S" ] || { echo "NOBUILD port ' + port + ' runs only its own build and it is not ready yet (Build)"; exit 5; }\n')
      + 'setsid nohup $TS "$S" -m "$F" --reranking -c ' + n(c.ctx, 4096) + ' -b ' + n(c.b, 4096) + ' -ub ' + n(c.ub, 4096) + ' -t ' + n(c.threads, 2) + ' -ngl ' + n(c.ngl, 0)
      + ' --host 127.0.0.1 --port ' + port + ' > $L 2>&1 < /dev/null & PID=$!\n'
      + 'i=0; while [ $i -lt 120 ]; do curl -s -m 2 http://127.0.0.1:' + port + '/health 2>/dev/null | grep -q ok && { echo READY; exit 0; }; kill -0 $PID 2>/dev/null || break; sleep 1; i=$((i+1)); done\n'
      + 'echo FAIL; tail -12 $L; exit 1\n';
  }
  /* what 8086 needs to wake and sleep it: the start script and the idle minutes, written a moment after the last change */
  function semWriteSoon(port) {
    clearTimeout(S.semT); S.semT = setTimeout(function () {
      var c = semCfg(port), P = pdir(port);
      if (!c.file || typeof termuxFree === "function" && !termuxFree()) { if (c.file) semWriteSoon(port); return; }
      quiet(); termuxRun('mkdir -p ' + P + '; echo ' + btoa(unescape(encodeURIComponent(semScript(port)))) + ' | base64 -d > ' + P + '/start.sh; echo ' + (parseInt(c.idle, 10) >= 0 ? parseInt(c.idle, 10) : 10) + ' > ' + P + '/idle; echo OK', 20);
    }, 1500);
  }
  function semStart(port) {
    var c = semCfg(port), m = semModel(port);
    return termuxRun(semScript(port), 300).then(function (r) {
      var out = String(r.out || ""), up = pmap("portUp");
      if (/READY/.test(out)) { up[port] = m.id; c.missing = false; saveX(); return { ok: true }; }
      delete up[port];
      if (/MISSING/.test(out)) { c.missing = true; saveX(); return { ok: false, msg: m.name + ": the file is not on the phone (" + c.file + ")." }; }
      if (/NOBUILD/.test(out)) { saveX(); return { ok: false, msg: "Port " + port + " runs only its own build, and it is not ready yet: llama.cpp › " + port + " › Build › Build now." }; }
      saveX(); return { ok: false, msg: m.name + " did not start on " + port + ".\n" + (out || "(no answer from Termux)").slice(-1200) };
    });
  }
  /* the reranker's settings, the same rows in the port window and in Tweaks › llama.cpp */
  function semRows(port) {
    var c = semCfg(port), found = semFound(port), d = SEM_DEF.rerank;
    var row = function (k, name, sentence, ctrl) { return '<div class="tw-opt' + (sentence ? "" : " tight") + '" data-twk="sem.' + k + '"><div class="tw-l"><b>' + e(name) + '<em class="tw-ok">✓ saved</em></b>' + (sentence ? '<span>' + e(sentence) + '</span>' : '') + '</div>' + ctrl + '</div>'; };
    var inp = function (k, ph, wide) { return '<input class="tw-in' + (wide ? " wide" : "") + '" data-pwsem="' + port + '|' + k + '" value="' + e(c[k] == null ? "" : c[k]) + '" placeholder="' + e(ph) + '" autocapitalize="off" autocomplete="off" spellcheck="false" inputmode="' + (k === "file" || k === "cores" ? "text" : "numeric") + '">'; };
    var h = row("file", "Model file", "A reranker GGUF, like Qwen3-Reranker-0.6B.", inp("file", "~/models/…gguf", true));
    if (found.length) h += '<div class="tw-chips">' + found.slice(0, 4).map(function (f) { var on = f.path === c.file; return '<button type="button" class="' + (on ? "on" : "") + '" data-pwsemuse="' + port + '|' + e(f.path) + '">' + e(f.path.replace(/^.*\//, "").replace(/\.gguf$/i, "")) + '</button>'; }).join("") + '</div>';
    else h += '<p class="tw-note">Ports › Find models lists the rerankers on this phone here.</p>';
    h += row("cores", "Cores", "Small cores, like 0-5, leave the big ones to the chat models.", inp("cores", "all"))
      + row("idle", "Sleeps after", "Minutes without a search before 8086 stops it; 0 keeps it awake.", inp("idle", String(d.idle)))
      + '<div class="tw-g2">' + row("threads", "Threads", "", inp("threads", String(d.threads))) + row("ngl", "GPU layers", "", inp("ngl", String(d.ngl)))
      + row("ctx", "Context", "", inp("ctx", String(d.ctx))) + row("ub", "Micro batch", "", inp("ub", String(d.ub))) + '</div>'
      + '<p class="tw-note">A question and one card must fit the micro batch. 8086 wakes it on the first search.</p>';
    return h;
  }

  function short(x) { return String(x.t || "").replace(/^Seat \d+ · /, "").replace(/ and backup$/, ""); }
  function pmap(k) { if (!X[k] || typeof X[k] !== "object") X[k] = {}; return X[k]; }

  /* ---------------------------------------------------------------- the model on a port and its state */
  function modelOf(port) {
    port = Number(port); if (isSem(port)) return semModel(port);
    var s = seatOf(port), p = pipeState();
    if (s === "fixer") return fixerModel();
    if (s) return pipeModel(p[s]);
    return pipeModel(pmap("portModel")[port]);
  }
  function upOf(port) {
    port = Number(port); var m = modelOf(port), s = seatOf(port), p = pipeState(); if (!m) return false;
    if (isSem(port)) return pmap("portUp")[port] === m.id;
    if (s === "fixer") return X.mesh.loaded === m.id;
    if (s) return p.up[s] === m.id;
    return pmap("portUp")[port] === m.id;
  }
  function stOf(port) { var st = MP() ? MP().st() : {}; return st[port] || null; }
  function state(port) {
    var b = S.busy[port], m = modelOf(port), s = stOf(port);
    if (b) return { k: "busy", t: b };
    if (isSearch(port)) return s && s.pid ? { k: "up", t: "running · pid " + s.pid } : { k: "off", t: "Core starts it" };
    if (!m) return { k: "none", t: "no model" };
    if (m.missing) return { k: "bad", t: "file not found" };
    if (upOf(port)) return { k: "up", t: "running" + (s && s.pid ? " · pid " + s.pid : "") };
    if (s && s.pid) return { k: "up", t: "a server runs here · pid " + s.pid };
    return { k: "off", t: "off" };
  }
  function qOf(m) { return ((String(m && m.file || "").match(/(I?Q\d_[A-Z0-9_]+|Q\d_\d|F16|BF16|F32)/i) || [])[1] || "").toUpperCase(); }
  function speed(port) {
    var m = modelOf(port), q = pmap("portSpeed")[port];
    if (m && q && q.id === m.id) return benchFmt(q.tg) + " t/s (test here)";
    var b = m && typeof benchLast === "function" ? benchLast(m) : null;
    return b && b.tg ? benchFmt(b.tg) + " t/s (speed test)" : "speed not measured";
  }
  function presetOf(port) { return MP() && !isSearch(port) ? MP().profile(port) : ""; }
  function presetShort(v) { return { gpu: "GPU build", cpu: "CPU build", mine: "my build", package: "Termux package" }[v] || v; }
  function presetSeg(v) { return { gpu: "GPU", cpu: "CPU", mine: "Mine", package: "Package" }[v] || v; }

  /* ---------------------------------------------------------------- what a port does */
  function say(port, line) { var a = S.out[port] = S.out[port] || []; String(line).split("\n").forEach(function (l) { a.push(l); }); while (a.length > 300) a.shift(); paintTerm(port); }
  function waitPoll() { return new Promise(function (res) { var n = 0, t = setInterval(function () { if (!S.inflight || ++n > 40) { clearInterval(t); res(); } }, 150); }); }
  function assign(port, m) {
    port = Number(port); var s = seatOf(port), p = pipeState();
    if (s === "fixer") { p.fixer = m.id; setChoice("local"); X.mesh.lock = m.id; }
    else if (s) p[s] = m.id;
    else pmap("portModel")[port] = m.id;
    p.note = ""; saveX(); if (s && s !== "fixer") pipeSync();
  }
  function clear(port) {
    port = Number(port); var s = seatOf(port), p = pipeState();
    if (s === "fixer") { p.fixer = ""; X.mesh.lock = ""; } else if (s) p[s] = ""; else delete pmap("portModel")[port];
    saveX(); if (s && s !== "fixer") pipeSync();
  }
  /* a port Chat has no seat for: the same start as 8080 (meshScript), on that port, its own log, stopping only that port */
  function extraStart(port, m) {
    var I = info(port), tu = portTune(meshTuneFor(m), m, port);
    if (I.role === "reranker") tu = Object.assign({}, tu, { extra: (String(tu.extra || "") + " --reranking --pooling rank").trim() });
    var sc = meshScript(m, { port: port, tu: tu, log: "~/.meridian/ports/" + port + "/server.log", kill: killPort(port), noLora: I.role !== "chat" });
    return startDetached(port, sc).then(function (r) {   /* 3.0.39 detached: the window reads the log live while it loads */
      var out = String(r.out || ""), up = pmap("portUp");
      if (/READY/.test(out)) { up[port] = m.id; saveX(); return { ok: true, note: (out.match(/NOTE ([^\n]*)/) || [])[1] || "" }; }
      delete up[port]; saveX();
      if (/MISSING/.test(out)) { m.missing = true; saveX(); return { ok: false, msg: m.name + ": the file is not on the phone (" + meshPath(m.file) + ")." }; }
      if (/ARCH_UNKNOWN/.test(out)) { var a = out.match(/ARCH_UNKNOWN (\S+)/) || []; return { ok: false, msg: m.name + ": this port's llama-server does not know its architecture, " + (a[1] || "?") + ". Build › GPU or CPU build › Build now." }; }
      return { ok: false, msg: m.name + " did not start on " + port + ".\n" + (out || r.out || "(no answer from Termux)").slice(-1200) };
    });
  }
  function load(port) {
    port = Number(port); var m = modelOf(port), s = seatOf(port);
    if (isSearch(port)) { X.tweaksSec = "llama"; X.llamaSeg = "run"; X.llamaPort = port; saveX(); xsheet = "phone"; paint(); return; }
    if (!m) { open(port, "model"); toast("Pick a model for port " + port); return; }
    if (m.missing) { toast(m.name + ": the file is not on the phone"); return; }
    if (S.busy[port]) return;
    if (!termuxFree()) { toast("Termux is busy. Try again when it is free."); return; }
    if (s && s !== "fixer" && !isSem(port) && !roleModel(s)) { toast(m.name + " already runs on " + MAIN_PORT + ". Give " + port + " another model."); return; }
    S.busy[port] = "loading " + m.name + "…"; say(port, "▶ load " + m.name + " on " + port); redrawAll(); paintCards();
    waitPoll().then(function () {
      if (isSem(port)) return semStart(port);
      if (s === "fixer") { X.mesh.loaded = ""; return meshLoad(m); }
      return s ? roleStart(s) : extraStart(port, m);
    }).then(function (r) {
      r = r || {}; S.busy[port] = "";
      say(port, r.ok ? "✓ " + m.name + " runs on " + port + (r.note ? "\n  note: " + r.note : "") : "✗ " + String(r.msg || "did not start"));
      if (!r.ok) toast(String(r.msg || "").split("\n")[0]);
      refreshStatus(); paint(); redrawAll();
    });
  }
  function stop(port) {
    port = Number(port); var s = seatOf(port), p = pipeState();
    if (S.busy[port]) return;
    if (!termuxFree()) { toast("Termux is busy. Try again when it is free."); return; }
    S.busy[port] = "stopping…"; say(port, "■ stop " + port); redrawAll(); paintCards();
    waitPoll().then(function () { return termuxRun(killPort(port) + "sleep 1; echo STOPPED", 40); }).then(function (r) {
      S.busy[port] = "";
      if (s === "fixer") X.mesh.loaded = "";
      else if (s) { p.up[s] = ""; p.nctx[s] = 0; if (typeof brainSync === "function") brainSync(); }
      else delete pmap("portUp")[port];
      saveX();
      say(port, /STOPPED/.test(String(r.out || "")) ? "✓ nothing runs on " + port + " now" : "✗ " + String(r.out || "Termux did not answer"));
      refreshStatus(); paint(); redrawAll();
    });
  }
  function refreshStatus(cb) {
    if (!MP() || !termuxFree()) { if (cb) cb(); return; }
    waitPoll().then(function () { quiet(); return termuxRun(MP().statusScript(), 20); }).then(function (r) { MP().take(r && r.out); paintCards(); redrawAll(true); if (cb) cb(); });
  }

  /* ---------------------------------------------------------------- Tweaks › Ports: the cards */
  var ICON = {
    open: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    term: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8l4 4-4 4M12 17h7"/></svg>',
    model: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>',
    build: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/></svg>',
    test: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/></svg>',
    state: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    run: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
  };
  function card(x) {
    var st = state(x.port), m = modelOf(x.port), v = presetOf(x.port), search = isSearch(x.port);
    var meta = [m ? qOf(m) : "", v ? presetShort(v) : "", m && upOf(x.port) ? speed(x.port) : ""].filter(Boolean);
    var here = typeof workPort === "function" && workPort() === x.port;
    return '<div class="pw-card s-' + st.k + (here ? " pt-here" : "") + '" data-pwopen="' + x.port + '" data-ptport="' + x.port + '" role="button" tabindex="0" aria-label="Open port ' + x.port + '">'
      + '<div class="pw-ch"><b class="pw-num">' + x.port + '</b><span class="pw-role">' + e(short(x)) + '</span><span class="pw-st"><i></i>' + e(st.t) + '</span></div>'
      + '<div class="pw-model">' + (search ? "Qwen3-Embedding · Core starts it with the search" : m ? e(m.name) : '<em>no model · Load picks one</em>') + '</div>'
      + (meta.length ? '<div class="pw-meta">' + meta.map(function (t) { return '<span>' + e(t) + '</span>'; }).join("") + '</div>' : '')
      + '<div class="pw-cb"><button type="button" class="pw-b pri" data-pwload="' + x.port + '"' + (st.k === "busy" ? " disabled" : "") + '>' + (search ? "Settings" : upOf(x.port) ? "Reload" : "Load") + '</button>'
      + (!search ? '<button type="button" class="pw-b" data-pwstop="' + x.port + '"' + (st.k === "busy" ? " disabled" : "") + '>Stop</button>' : '')
      + '<span class="pw-sp"></span><button type="button" class="pw-b ic" data-pwopen="' + x.port + '" aria-label="Open port ' + x.port + '">' + ICON.open + '<span>Open</span></button></div></div>';
  }
  function cards(o) {
    if (!S.read) { S.read = true; setTimeout(function () { refreshStatus(); }, 300); }
    S.mini = !!(o && o.mini);
    return '<div class="pw-cards' + (S.mini ? " mini" : "") + '" id="pwcards">' + list().map(S.mini ? tile : card).join("") + '<button type="button" class="pw-new" data-pwnew="1"><span>＋</span> New port</button></div>';
  }
  /* 3.0.35 the small form for Tweaks › Ports: two in a row, the whole port at a glance, its window one tap away */
  function tile(x) {
    var st = state(x.port), m = modelOf(x.port), search = isSearch(x.port), v = presetOf(x.port), here = typeof workPort === "function" && workPort() === x.port;
    return '<div class="pw-card mini s-' + st.k + (here ? " pt-here" : "") + '" data-pwopen="' + x.port + '" data-ptport="' + x.port + '" role="button" tabindex="0" aria-label="Open port ' + x.port + '">'
      + '<div class="pw-ch"><b class="pw-num">' + x.port + '</b><span class="pw-role">' + e(short(x)) + '</span></div>'
      + '<div class="pw-model">' + (search ? "Qwen3-Embedding" : m ? e(m.name) : '<em>no model</em>') + '</div>'
      + '<div class="pw-st"><i></i>' + e(st.t.replace(/ · pid \d+/, "")) + (v && !search ? ' · ' + e(presetShort(v).replace(" build", "")) : '') + '</div>'
      + '<div class="pw-cb"><button type="button" class="pw-b pri sm" data-pwload="' + x.port + '"' + (st.k === "busy" ? " disabled" : "") + '>' + (search ? "Settings" : upOf(x.port) ? "Reload" : "Load") + '</button>'
      + (!search ? '<button type="button" class="pw-b sm" data-pwstop="' + x.port + '"' + (st.k === "busy" ? " disabled" : "") + '>Stop</button>' : '') + '</div></div>';
  }
  function paintCards() { var el = D.getElementById("pwcards"); if (el) el.outerHTML = cards({ mini: S.mini }); }
  function tweaksOpen() { return typeof xsheet !== "undefined" && xsheet === "phone"; }
  /* the port buttons on a model row: tap a port to put this model there (again to take it off) */
  function numButtons(m, i) {
    return list().filter(function (x) { return !isSearch(x.port) && !isSem(x.port); }).map(function (x) {
      var on = (modelOf(x.port) || {}).id === m.id;
      return '<button type="button" class="pg-num pw-pn' + (on ? " on" : "") + '" data-pwput="' + x.port + '|' + e(m.id) + '" aria-pressed="' + on + '" aria-label="' + e(m.name) + ' on port ' + x.port + '"' + (m.missing ? " disabled" : "") + '>' + x.port + '</button>';
    }).join("");
  }
  function put(port, id) {
    var m = pipeModel(id); if (!m) return;
    /* Chat's three seats keep their own rules (a tap on 8080 while a message waits for a model sends it) */
    var n = port === MAIN_PORT ? 1 : seatOf(port) ? ROLES[seatOf(port)].n : 0;
    if (n && W.PhonePage && PhonePage.setSlot) { PhonePage.setSlot(m, n); redrawAll(); return; }
    var cur = modelOf(port);
    if (cur && cur.id === m.id) { clear(port); toast(m.name + " is off port " + port); }
    else { assign(port, m); toast(m.name + " is on port " + port + ". Load starts it."); }
    paint(); redrawAll();
  }
  function extraModels() { return list().filter(function (x) { return x.extra; }).map(function (x) { return [String(x.port), modelOf(x.port)]; }).filter(function (x) { return x[1]; }); }

  /* ---------------------------------------------------------------- the windows */
  function layer() {
    var l = D.getElementById("pw-layer");
    if (!l) { l = D.createElement("div"); l.id = "pw-layer"; l.innerHTML = '<div class="pw-tray" id="pw-tray"></div>'; D.body.appendChild(l); }
    return l;
  }
  function win(port) { return S.wins.find(function (w) { return w.port === Number(port); }); }
  function geo() { var vw = W.innerWidth || 380, vh = W.innerHeight || 760; return { vw: vw, vh: vh }; }
  function open(port, page) {
    port = Number(port); var w = win(port), g = geo();
    if (!w) {
      var saved = pmap("pwGeo")[port], k = S.wins.length;
      w = { port: port, page: page || "home", min: false, cwd: "", hist: [],
        w: Math.min(g.vw - 16, saved && saved.w || 400), h: Math.min(g.vh - 90, saved && saved.h || Math.round(g.vh * 0.62)) };
      w.x = saved ? saved.x : Math.max(8, Math.min(g.vw - w.w - 8, 8 + k * 18)); w.y = saved ? saved.y : 64 + k * 26;
      S.wins.push(w);
      if (!S.out[port]) say(port, "port " + port + " · " + (modelOf(port) ? modelOf(port).name : "no model") + " · log: " + logPath(port).replace("$HOME", "~"));
    }
    if (page) w.page = page; w.min = false; w.z = ++S.z; clampWin(w);
    draw(w); tray(); kick();
  }
  function closeWin(port) { var w = win(port); if (!w) return; S.wins = S.wins.filter(function (x) { return x !== w; }); var el = D.querySelector('.pw-win[data-pw="' + w.port + '"]'); if (el) el.remove(); tray(); }
  function minWin(port) { var w = win(port); if (!w) return; w.min = true; var el = D.querySelector('.pw-win[data-pw="' + w.port + '"]'); if (el) el.remove(); tray(); }
  function clampWin(w) { var g = geo(); w.w = Math.max(250, Math.min(g.vw - 8, w.w)); w.h = Math.max(210, Math.min(g.vh - 40, w.h)); w.x = Math.max(4 - w.w + 90, Math.min(g.vw - 90, w.x)); w.y = Math.max(4, Math.min(g.vh - 52, w.y)); }
  function keepGeo(w) { pmap("pwGeo")[w.port] = { x: Math.round(w.x), y: Math.round(w.y), w: Math.round(w.w), h: Math.round(w.h) }; saveX(); }
  function logPath(port) { var s = seatOf(port); return s === "fixer" ? "$HOME/.meridian/llama-server.log" : s ? ROLES[s].log.replace(/^~/, "$HOME") : pdir(port) + "/server.log"; }

  function draw(w) {
    var l = layer(), el = l.querySelector('.pw-win[data-pw="' + w.port + '"]');
    var inp = el && el.querySelector("[data-pwin]"), keep = inp ? inp.value : "", had = inp && D.activeElement === inp;
    var termEl = el && el.querySelector("[data-pwterm]"), atEnd = !termEl || termEl.scrollTop + termEl.clientHeight >= termEl.scrollHeight - 30, top = termEl ? termEl.scrollTop : 0;
    if (!el) { el = D.createElement("section"); el.className = "pw-win"; el.setAttribute("data-pw", w.port); el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Port " + w.port); l.appendChild(el); }
    var x = info(w.port), st = state(w.port);
    el.className = "pw-win s-" + st.k;
    el.style.cssText = "left:" + w.x + "px;top:" + w.y + "px;width:" + w.w + "px;height:" + w.h + "px;z-index:" + w.z;
    el.innerHTML = '<header class="pw-bar" data-pwdrag="' + w.port + '"><span class="pw-grip" aria-hidden="true"></span><i class="pw-led"></i><b>' + w.port + '</b><span class="pw-bt">' + e(short(x)) + '</span><span class="pw-sp"></span>'
      + '<button type="button" class="pw-wb" data-pwmin="' + w.port + '" aria-label="Shrink port ' + w.port + '">–</button><button type="button" class="pw-wb" data-pwx="' + w.port + '" aria-label="Close port ' + w.port + '">×</button></header>'
      + '<div class="pw-in">' + page(w) + '</div><span class="pw-rs" data-pwrs="' + w.port + '" aria-hidden="true"></span>';
    var ni = el.querySelector("[data-pwin]"); if (ni) { ni.value = keep; if (had) { try { ni.focus(); } catch (x2) { } } }
    var nt = el.querySelector("[data-pwterm]"); if (nt) nt.scrollTop = atEnd ? nt.scrollHeight : top;
  }
  function redrawAll(soft) {
    S.wins.forEach(function (w) {
      if (w.min) return;
      var el = D.querySelector('.pw-win[data-pw="' + w.port + '"]'), a = D.activeElement;
      /* a field being typed in keeps its window: only the terminal text changes then */
      if (soft && el && a && el.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) { paintTerm(w.port); return; }
      draw(w);
    });
    tray();
  }
  function tray() {
    var t = D.getElementById("pw-tray") || (layer(), D.getElementById("pw-tray")); if (!t) return;
    var mins = S.wins.filter(function (w) { return w.min; });
    t.innerHTML = mins.map(function (w) { var st = state(w.port); return '<button type="button" class="pw-chip s-' + st.k + '" data-pwopen="' + w.port + '"><i></i><b>' + w.port + '</b><small>' + e(st.t) + '</small></button>'; }).join("");
    var comp = D.querySelector(".x-composer"), r = comp && comp.getBoundingClientRect && comp.getBoundingClientRect();
    t.style.bottom = (r && r.height && r.top > 0 ? Math.max(10, (W.innerHeight || 0) - r.top + 8) : 12) + "px";
  }

  /* ---------------------------------------------------------------- the pages of a window */
  function sub(w, title, body) {
    return '<div class="pw-head"><button type="button" class="pw-back" data-pwpage="' + w.port + '|home" aria-label="Back to port ' + w.port + '">' + ICON.back + '</button><b>' + title + '</b><small>port ' + w.port + '</small></div><div class="pw-scroll">' + body + '</div>';
  }
  function page(w) {
    switch (w.page) {
      case "model": return sub(w, "Model", modelPage(w));
      case "build": return sub(w, "Build", buildPage(w));
      case "test": return sub(w, "Test", testPage(w));
      case "state": return sub(w, "State", statePage(w));
      default: return homePage(w);
    }
  }
  function termText(port) {
    var log = S.log && S.log[port], sh = S.out[port] || [];
    return (log ? "── llama-server · " + logPath(port).replace("$HOME", "~") + " ──\n" + (log.trim() ? log.replace(/\s+$/, "") : "(the log is empty)") + "\n" : "── reading the log… (Termux reads it when it is free) ──\n")
      + "── this port's shell ──\n" + sh.join("\n");
  }
  function paintTerm(port) {
    var el = D.querySelector('.pw-win[data-pw="' + port + '"] [data-pwterm]'); if (!el) return;
    var atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 30; el.textContent = termText(port); if (atEnd) el.scrollTop = el.scrollHeight;
  }
  function homePage(w) {
    var m = modelOf(w.port), st = state(w.port), s = stOf(w.port), v = presetOf(w.port), search = isSearch(w.port);
    var line = [search ? "search model" : m ? m.name : "no model", st.t, v ? presetShort(v) + (s && s.bin && s.bin !== "package" ? " " + s.bin.replace(/^version: /, "") : "") : ""].filter(Boolean).join(" · ");
    return '<div class="pw-sub">' + e(line) + '</div>'
      + '<pre class="pw-term" data-pwterm="' + w.port + '">' + e(termText(w.port)) + '</pre>'
      + '<form class="pw-cmd" data-pwform="' + w.port + '"><span class="pw-ps">' + w.port + ' $</span><input data-pwin="' + w.port + '" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="send" placeholder="' + (S.cmd ? "a command is running…" : "command in this port's folder") + '"><button type="submit" class="pw-go" aria-label="Run">' + ICON.run + '</button></form>'
      + (w.hist.length ? '<div class="pw-hist">' + w.hist.slice(-3).reverse().map(function (c) { return '<button type="button" data-pwhist="' + w.port + '" data-c="' + e(c) + '">' + e(c) + '</button>'; }).join("") + '</div>' : '')
      + '<div class="pw-acts">' + (search ? '<button type="button" class="pw-b pri" data-pwload="' + w.port + '">Its settings</button>'
        : '<button type="button" class="pw-b pri" data-pwload="' + w.port + '"' + (S.busy[w.port] ? " disabled" : "") + '>' + (upOf(w.port) ? "Reload" : "Load") + '</button><button type="button" class="pw-b" data-pwstop="' + w.port + '"' + (S.busy[w.port] ? " disabled" : "") + '>Stop</button>')
      + '<span class="pw-sp"></span><button type="button" class="pw-b" data-pwclear="' + w.port + '">Clear</button></div>'
      + '<div class="pw-nav">' + [["model", "Model"], ["build", "Build"], ["test", "Test"], ["state", "State"]].map(function (p) {
        return '<button type="button" data-pwpage="' + w.port + '|' + p[0] + '">' + ICON[p[0]] + '<span>' + p[1] + '</span></button>'; }).join("") + '</div>';
  }
  function row(k, v) { return '<div class="pw-kv"><span>' + e(k) + '</span><b>' + e(v) + '</b></div>'; }
  function modelPage(w) {
    var port = w.port, m = modelOf(port);
    if (isSem(port)) return '<div class="tw-sem">' + semRows(port) + '</div><div class="pw-acts"><button type="button" class="pw-b pri" data-pwload="' + port + '"' + (S.busy[port] || !m ? " disabled" : "") + '>' + (upOf(port) ? "Reload" : "Load") + '</button></div>';
    if (isSearch(port)) return '<p class="pw-note">The embedding model of search by meaning. Its settings are in Tweaks › llama.cpp › 8085; Core starts it with 8086.</p><div class="pw-acts"><button type="button" class="pw-b pri" data-pwload="' + port + '">Its settings</button></div>';
    var h = '<div class="pw-lbl">On this port</div>';
    h += m ? '<div class="pw-mrow on"><div><b>' + e(m.name) + '</b><small>' + e([qOf(m), m.bytes ? (m.bytes / 1073741824).toFixed(1) + " GB" : "", state(port).t].filter(Boolean).join(" · ")) + '</small></div>'
      + '<button type="button" class="pw-b pri" data-pwload="' + port + '"' + (S.busy[port] ? " disabled" : "") + '>' + (upOf(port) ? "Reload" : "Load") + '</button></div>' : '<p class="pw-note">No model yet. Pick one below.</p>';
    var others = meshModels().filter(function (x) { return !m || x.id !== m.id; });
    if (others.length) h += '<div class="pw-lbl">Put here</div>' + others.map(function (x) {
      var where = list().filter(function (p) { return p.port !== port && (modelOf(p.port) || {}).id === x.id; }).map(function (p) { return p.port; });
      return '<div class="pw-mrow"><div><b>' + e(x.name) + '</b><small>' + e([qOf(x), x.bytes ? (x.bytes / 1073741824).toFixed(1) + " GB" : "", where.length ? "also on " + where.join(", ") : "", x.missing ? "file not found" : ""].filter(Boolean).join(" · ")) + '</small></div>'
        + '<button type="button" class="pw-b" data-pwhere="' + port + '|' + e(x.id) + '"' + (x.missing ? " disabled" : "") + '>Load here</button></div>';
    }).join("");
    if (m) {
      var tu = meshTuneFor(m), raw = m.tune || {}, f = function (k, lab, ph, note) { return '<label class="pw-f"><span>' + lab + (note ? '<small>' + note + '</small>' : '') + '</span><input data-pwtu="' + port + '|' + k + '" inputmode="' + (k === "cores" || k === "extra" ? "text" : "numeric") + '" autocapitalize="off" value="' + e(raw[k] == null ? "" : String(raw[k])) + '" placeholder="' + e(ph) + '"></label>'; };
      h += '<div class="pw-lbl">' + e(m.name) + ' · its own settings</div>'
        + f("cores", "Cores", tu.cores || "all", "e.g. 6-9") + f("threads", "Threads", String(tu.threads || "")) + f("ctx", "Context", String(tu.ctx || "")) + f("ngl", "GPU layers (-ngl)", tu.ngl === "" || tu.ngl == null ? "auto" : String(tu.ngl)) + f("extra", "Extra flags", "none", "added to llama-server as typed")
        + '<p class="pw-note">These settings go with the model to whatever port runs it. Empty: the default (shown grey). Reload starts it with them.</p>'
        + '<div class="pw-acts"><button type="button" class="pw-b" data-pwall="' + port + '">All llama.cpp settings</button><button type="button" class="pw-b" data-pwoff="' + port + '">Take it off this port</button></div>';
    }
    return h;
  }
  function buildPage(w) {
    var port = w.port, M = MP(); if (!M) return '<p class="pw-note">Ports are not loaded.</p>';
    var v = M.profile(port), s = stOf(port) || {}, bl = M.buildLog(port), out = (S.blog || {})[port];
    var h = '<div class="pw-seg" role="radiogroup" aria-label="Build of port ' + port + '">' + M.PROFILES.map(function (p) {
      return '<button type="button" role="radio" aria-checked="' + (p[0] === v) + '" class="' + (p[0] === v ? "on" : "") + '" data-pwpre="' + port + '|' + p[0] + '">' + e(presetSeg(p[0])) + '</button>'; }).join("") + '</div>'
      + '<p class="pw-note">' + e(M.label(v)) + ' — only port ' + port + ' uses it: ' + M.dir(port).replace("$HOME", "~") + '/bin. The other ports keep their own.' + (v === "mine" ? ' The settings are Tweaks › Build.' : '') + '</p>'
      + '<p class="pw-line">' + e(M.bline(port, s)) + '</p>'
      + '<div class="pw-acts">' + (v !== "package" ? '<button type="button" class="pw-b pri" data-pwbld="' + port + '|now"' + (s.bstate === "building" ? " disabled" : "") + '>Build now</button><button type="button" class="pw-b" data-pwbld="' + port + '|re"' + (s.bstate === "building" ? " disabled" : "") + '>Rebuild</button>' : '')
      + (v === "mine" ? '<button type="button" class="pw-b" data-pwtab="build|' + port + '">The Mine switches</button>' : '') + '</div>'
      + '<div class="pw-kv"><span>Driver</span><b>' + (s.driver === "radv" ? "RADV (this port only)" : "Android's") + '</b><button type="button" class="pw-b sm" data-pwbld="' + port + '|' + (s.driver === "radv" ? "system" : "radv") + '">' + (s.driver === "radv" ? "Use Android's" : "Use RADV") + '</button></div>'
      + (S.bmsg && S.bmsg[port] ? '<pre class="pw-small">' + e(S.bmsg[port]) + '</pre>' : '')
      + (bl ? '<div class="pw-lbl">Build log <code>' + e(bl.log.replace("$HOME", "~")) + '</code></div><pre class="pw-term short" data-pwblog="' + port + '">' + e(out || "(read when Termux is free)") + '</pre>'
        : '<p class="pw-note">The Termux package: no build of its own, nothing to build.</p>')
      + '<p class="pw-note">After a build: a program that is not static, or does not start (--version), is not taken. The next start of this port uses the new build.</p>';
    return h;
  }
  function testPage(w) {
    var port = w.port, t = S.test[port] || "", up = upOf(port) || (stOf(port) || {}).pid;
    if (isSearch(port)) return '<div class="pw-tl"><button type="button" class="pw-b pri" data-pwtest="' + port + '|embed">Make one vector</button><span>Reads how many numbers one text becomes, from the running embedding server.</span></div>'
      + '<div class="pw-tl"><button type="button" class="pw-b" data-pwtest="' + port + '|props">Health</button><span>/health and /props of 8085</span></div><pre class="pw-term short" data-pwtestout="' + port + '">' + e(t || "(no test yet)") + '</pre>';
    if (isSem(port)) { var rer = true;
      return '<div class="pw-tl"><button type="button" class="pw-b pri" data-pwtest="' + port + '|' + (rer ? "rerank" : "embed") + '"' + (up ? "" : " disabled") + '>' + (rer ? "Score a known pair" : "Make one vector") + '</button><span>' + (rer ? "The right card must score higher than the wrong one; some GGUF conversions score everything near 0." : "Reads how many numbers one text becomes, from the running server.") + '</span></div>'
        + '<div class="pw-tl"><button type="button" class="pw-b" data-pwtest="' + port + '|props"' + (up ? "" : " disabled") + '>Health</button><span>/health and /props of this port</span></div>'
        + (up ? "" : '<p class="pw-note">Nothing runs on ' + port + ': Load first.</p>') + '<pre class="pw-term short" data-pwtestout="' + port + '">' + e(t || "(no test yet)") + '</pre>'; }
    return '<div class="pw-tl"><button type="button" class="pw-b pri" data-pwtest="' + port + '|ask"' + (up ? "" : " disabled") + '>Quick answer</button><span>48 tokens from the running server; speed from its own timings</span></div>'
      + '<div class="pw-tl"><button type="button" class="pw-b" data-pwtest="' + port + '|props"' + (up ? "" : " disabled") + '>Health</button><span>/health and /props: context, model file, build</span></div>'
      + (isSearch(port) ? '' : '<div class="pw-tl"><button type="button" class="pw-b" data-pwtest="' + port + '|bench"' + (modelOf(port) ? "" : " disabled") + '>Speed test</button><span>llama-bench with this model\'s settings. It stops every running model first.</span></div>'
      + '<div class="pw-tl"><button type="button" class="pw-b" data-pwtest="' + port + '|fit">Fit check</button><span>will a model and context fit in this phone\'s RAM</span></div>')
      + (up ? "" : '<p class="pw-note">Nothing runs on ' + port + ': Load first for Quick answer and Health.</p>')
      + '<pre class="pw-term short" data-pwtestout="' + port + '">' + e(t || "(no test yet)") + '</pre>';
  }
  function statePage(w) {
    var port = w.port, s = stOf(port), M = MP(), r = typeof readPhone === "function" ? readPhone() : {}, t = W.PhonePage && PhonePage.temps ? PhonePage.temps() : {};
    var h = '<div class="pw-lbl">This port</div>';
    if (!s) h += '<p class="pw-note">Not read yet.</p>';
    else if (!s.pid) h += row("Server", "not running") + row("llama.cpp", s.bin === "package" ? "the Termux package" : s.bin);
    else h += row("Server", "pid " + s.pid) + row("In RAM (KV and buffers)", M.mb(s.anon)) + row("Mapped from the file", M.mb(s.file)) + row("In swap", M.mb(s.swap))
      + row("Page reads from storage", s.rate == null ? "needs a second read" : s.rate + " /s") + row("Cores it may use", S.cores[port] || "not read") + row("llama.cpp", s.bin === "package" ? "the Termux package" : s.bin);
    if (s) h += row("Driver", s.driver === "radv" ? "RADV" : "Android's");
    h += '<div class="pw-lbl">This phone</div>' + (r.memTotal ? row("Free RAM", (r.memAvail / 1048576).toFixed(1) + " of " + (r.memTotal / 1048576).toFixed(1) + " GB") : row("Free RAM", "not readable here"))
      + (r.swapTotal ? row("Swap used", ((r.swapTotal - r.swapFree) / 1048576).toFixed(1) + " of " + (r.swapTotal / 1048576).toFixed(1) + " GB") : "")
      + [["CPU", t.cpu], ["GPU", t.gpu], ["Battery", t.batt]].filter(function (x) { return x[1] != null; }).map(function (x) { return row(x[0], Math.round(x[1]) + " °C"); }).join("")
      + '<div class="pw-acts"><button type="button" class="pw-b pri" data-pwstate="' + port + '">Read now</button>'
      + (isExtra(port) ? '<span class="pw-sp"></span><button type="button" class="pw-b bad" data-pwrm="' + port + '">Remove port</button>' : '') + '</div>'
      + '<p class="pw-note">Read from /proc of this port\'s llama-server. Page reads per second need two reads of the same server.</p>';
    return h;
  }

  /* ---------------------------------------------------------------- the shell and the tests */
  /* the port window's own reads and shell commands are shown in the window itself, not in the family's Termux window too */
  function quiet() { try { if (W.MeridianWatch) MeridianWatch.quiet(); } catch (x) { } }
  function sh(v) { return typeof sq === "function" ? sq(v) : "'" + String(v).replace(/'/g, "'\\''") + "'"; }
  /* the command runs in this shell (not a pipe), so cd and export stay; they are kept for the next command */
  function shellScript(port, cwd, cmd) {
    var P = pdir(port), E = P + "/.shell.env", O = P + "/.shell.out";
    return 'mkdir -p ' + P + '; cd ' + (cwd ? sh(cwd) : P) + ' 2>/dev/null || cd ' + P + '\n[ -f ' + E + ' ] && . ' + E + ' 2>/dev/null\n'
      + 'PD=' + P + '; [ -x $PD/bin/llama-server ] && export PATH="$PD/bin:$PATH"\n'
      + '{\n' + cmd + '\n} > ' + O + ' 2>&1 < /dev/null; RC=$?\ntail -n 300 ' + O + '\necho "@@RC $RC"; echo "@@CWD $(pwd)"\n'
      + 'export -p 2>/dev/null | grep -vE "^export (PATH|PWD|OLDPWD|SHLVL|_)=" > ' + E + '\n';
  }
  function shellRun(port, cmd) {
    var w = win(port); cmd = String(cmd || "").trim(); if (!cmd || !w) return;
    if (S.cmd) { toast("A command is still running"); return; }
    if (!termuxFree()) { toast("Termux is busy. Try again when it is free."); return; }
    w.hist = w.hist.filter(function (c) { return c !== cmd; }).concat([cmd]).slice(-12);
    var sc = shellScript(port, w.cwd, cmd);
    S.cmd = 1; say(port, port + " $ " + cmd); redrawAll(true);
    waitPoll().then(function () { quiet(); return termuxRun(sc, 240); }).then(function (r) {
      S.cmd = 0; var out = String(r.out || ""), rc = (out.match(/@@RC (\d+)/) || [])[1], cwd = (out.match(/@@CWD (.*)/) || [])[1];
      if (cwd) w.cwd = cwd.trim();
      var body = out.replace(/\n?@@RC \d+\n@@CWD .*\n?$/, "").replace(/\s+$/, "");
      if (!r.ok && !body) body = "(no answer in 2 minutes; the job was stopped. Long jobs: end the command with &)";
      if (body) say(port, body); if (rc && rc !== "0") say(port, "[exit " + rc + "]");
      redrawAll(true);
    });
  }
  function test(port, kind) {
    var m = modelOf(port), out = function (t) { S.test[port] = t; var el = D.querySelector('[data-pwtestout="' + port + '"]'); if (el) el.textContent = t; };
    if (kind === "fit") { xsheet = "fit"; paint(); minWin(port); return; }
    if (kind === "bench") {
      if (!m) return;
      var go = function () { out("Speed test of " + m.name + " (llama-bench)…"); minWin(port); benchRun(m).then(function () { var b = benchLast(m); out(b && b.tg ? "llama-bench: " + benchFmt(b.tg) + " t/s writing, " + Math.round(b.pp || 0) + " t/s reading" : "The speed test did not give a number. Its window has the reason."); paint(); redrawAll(); }); };
      if (W.mfConfirm) mfConfirm("The speed test stops every running model first (llama-bench needs the RAM). Go on?", { ok: "Run it" }).then(function (y) { if (y) go(); }); else go();
      return;
    }
    if (!termuxFree()) { toast("Termux is busy. Try again when it is free."); return; }
    var U = "http://127.0.0.1:" + port;
    if (kind === "rerank" || kind === "embed") {
      out(kind === "rerank" ? "Scoring a known pair on " + port + "…" : "Making one vector on " + port + "…");
      waitPoll().then(function () { return termuxRun(kind === "rerank" ? rerankScript(U) : embedScript(U), 120); }).then(function (r) { out(kind === "rerank" ? rerankVerdict(r.out) : embedVerdict(r.out)); });
      return;
    }
    out(kind === "ask" ? "Asking port " + port + " for 48 tokens…" : "Reading /health and /props of " + port + "…");
    waitPoll().then(function () { return termuxRun(kind === "ask" ? askScript(U) : propsScript(U), kind === "ask" ? 400 : 40); }).then(function (r) {
      var o = String(r.out || "");
      if (kind !== "ask") { out(o.trim() || "No answer from " + port + "."); return; }
      var tg = Number((o.match(/^TG ([0-9.]+)/m) || [])[1]), pp = Number((o.match(/^PP ([0-9.]+)/m) || [])[1]), tx = (o.match(/^TEXT (.*)$/m) || [])[1] || "";
      if (tg) { pmap("portSpeed")[port] = { id: m ? m.id : "", tg: tg, pp: pp || 0, at: Date.now() }; saveX(); paintCards(); }
      out(tg ? "Answer: " + tx.slice(0, 300) + "\n\nWriting " + benchFmt(tg) + " t/s · reading " + (pp ? Math.round(pp) + " t/s" : "not given") + " (the server's own timings)" : "No timings in the answer:\n" + o.slice(-600));
    });
  }
  /* the answer and the server's own timings (llama-server /completion: timings.predicted_per_second, prompt_per_second) */
  function askScript(U) {
    return "R=$(curl -s -m 180 -H 'Content-Type: application/json' -d '{\"prompt\":\"Write one short sentence about the sea.\",\"n_predict\":48,\"cache_prompt\":false}' " + U + "/completion)\n"
      + String.raw`[ -n "$R" ] || { echo "No answer from the server."; exit 0; }
echo "$R" | tr ',' '\n' | grep -oE '"(predicted_per_second|prompt_per_second)":[0-9.]+' | sed -E 's/"predicted_per_second":/TG /; s/"prompt_per_second":/PP /'
printf 'TEXT %s\n' "$(echo "$R" | sed -n 's/^.*"content":"\(\([^"\\]\|\\.\)*\)".*$/\1/p' | head -c 400)"
`;
  }
  /* a reranker must rank the card that answers above the one that does not (index 0 is the right one) */
  function rerankScript(U) {
    return "R=$(curl -s -m 60 -H 'Content-Type: application/json' -d '{\"query\":\"What is the capital of France?\",\"documents\":[\"Paris is the capital of France.\",\"Bananas are yellow fruit.\"]}' " + U + "/v1/rerank)\n"
      + String.raw`[ -n "$R" ] || { echo "No answer from the server."; exit 0; }
echo "$R" | tr '{}' '

' | grep -oE '"index":[0-9]+,"relevance_score":-?[0-9.eE+-]+' | sed -E 's/"index":([0-9]+),"relevance_score":/SCORE \1 /'
`;
  }
  function rerankVerdict(o) {
    var sc = {}; String(o || "").replace(/^SCORE (\d+) (\S+)/gm, function (_, i, v) { sc[i] = Number(v); return ""; });
    if (sc[0] == null || sc[1] == null) return "No scores in the answer:\n" + String(o || "").slice(-500);
    var f = function (x) { return Math.abs(x) < 0.001 && x !== 0 ? x.toExponential(1) : x.toFixed(3); };
    return (sc[0] > sc[1] && sc[0] > 0.01 ? "Right: the card that answers scores higher, " : sc[0] > sc[1] ? "The order is right, but both scores are near 0: this GGUF may be a broken conversion; try another file. " : "Wrong order: this file does not rerank; try another GGUF. ") + f(sc[0]) + " against " + f(sc[1]) + ".";
  }
  function embedScript(U) {
    return "R=$(curl -s -m 60 -H 'Content-Type: application/json' -d '{\"input\":\"Meridian finds cards by meaning.\"}' " + U + "/v1/embeddings)\n"
      + String.raw`[ -n "$R" ] || { echo "No answer from the server."; exit 0; }
echo "DIMS $(echo "$R" | grep -o '"embedding":\[[^]]*\]' | head -n 1 | tr ',' '
' | grep -c .)"
`;
  }
  function embedVerdict(o) { var n = Number((String(o || "").match(/DIMS (\d+)/) || [])[1]); return n > 1 ? "One text became " + n + " numbers: the server makes vectors." : "No vector in the answer:\n" + String(o || "").slice(-500); }
  function propsScript(U) {
    return 'echo "health: $(curl -s -m 5 ' + U + '/health)"\n' + "curl -s -m 5 " + U + "/props | tr ',' '\\n' | grep -E '\"(n_ctx|model_path|build_info|total_slots)\"' | head -n 8\n";
  }
  function readCores(port) {
    if (!termuxFree()) return Promise.resolve();
    quiet(); return termuxRun('for p in $(pgrep -x llama-server); do tr "\\0" " " < /proc/$p/cmdline | grep -q -- "--port ' + port + ' " && grep Cpus_allowed_list /proc/$p/status | awk \'{print "CPUS " $2}\'; done; echo END', 30).then(function (r) {
      var c = (String(r.out || "").match(/CPUS (\S+)/) || [])[1]; S.cores[port] = c || "no server";
    });
  }

  /* ---------------------------------------------------------------- live reads */
  function pollScript() {
    var parts = [], wantSt = false;
    S.wins.forEach(function (w) {
      if (w.min) return;
      if (w.page === "home") parts.push('echo "@@LOG ' + w.port + '"; tail -n 80 ' + logPath(w.port) + ' 2>/dev/null | cut -c1-240');
      if (w.page === "build" && MP()) { var bl = MP().buildLog(w.port); if (bl) parts.push('echo "@@BLD ' + w.port + '"; head -n 1 ' + bl.state + ' 2>/dev/null; tail -n 40 ' + bl.log + ' 2>/dev/null | cut -c1-240'); }
      if (w.page === "state" || w.page === "build" || w.page === "home") wantSt = true;
    });
    if (wantSt && MP() && S.tick % 4 === 0) parts.push('echo "@@ST"', MP().statusScript());
    return parts.length ? parts.join("\n") + '\necho "@@END"' : "";
  }
  function take(out) {
    var cur = null, buf = {}, st = [];
    String(out || "").split("\n").forEach(function (l) {
      var m = l.match(/^@@(LOG|BLD) (\d+)$/); if (m) { cur = m[1] + m[2]; buf[cur] = []; return; }
      if (l === "@@ST" || l === "@@END") { cur = l === "@@ST" ? "ST" : null; return; }
      if (cur === "ST") st.push(l); else if (cur) buf[cur].push(l);
    });
    S.log = S.log || {}; S.blog = S.blog || {};
    Object.keys(buf).forEach(function (k) { var port = k.slice(3); if (k.indexOf("LOG") === 0) S.log[port] = buf[k].join("\n"); else S.blog[port] = buf[k].join("\n").replace(/^RUNNING (\d+)( waiting)?/, function (_, t, wt) { return "building" + (wt ? ", waiting for another build" : "") + " · started " + new Date(Number(t) * 1000).toLocaleTimeString(); }).replace(/^EXIT 0 (\d+)/, "done").replace(/^EXIT (\d+) \d+/, "failed (exit $1)"); });
    if (st.length && MP()) MP().take(st.join("\n"));
    S.wins.forEach(function (w) {
      if (w.min) return;
      if (w.page === "home") paintTerm(w.port);
      else if (w.page === "build") { var el = D.querySelector('[data-pwblog="' + w.port + '"]'); if (el) { var end = el.scrollTop + el.clientHeight >= el.scrollHeight - 30; el.textContent = S.blog[w.port] || "(nothing yet)"; if (end) el.scrollTop = el.scrollHeight; } }
    });
    if (st.length) { paintCards(); redrawAll(true); }
  }
  function poll() {
    S.tick++;
    if (S.inflight || D.hidden || S.cmd || !S.wins.some(function (w) { return !w.min; })) return;
    if (typeof termuxFree === "function" && !termuxFree()) return;
    if (Object.keys(S.busy).some(function (k) { return S.busy[k]; })) return;
    if (W.MeridianLive && MeridianLive.polling()) return;
    if (typeof startReads === "number" && startReads > 0) return;   /* 3.0.39 fix: a model is starting: its own reads show the log */
    var sc = pollScript(); if (!sc) return;
    quiet(); var j = jobStart(sc, true);
    if (!j.id) return;
    S.inflight = true; var n = 0;
    var t = setInterval(function () {
      n++; var st = jobStatusOf(j.id);
      if ((!st || !st.done) && n < 30) return;
      clearInterval(t); S.inflight = false;
      if (!st || !st.done) { jobCancel(j.id); return; }   /* 3.0.39 fix: only its own read, never another caller's job */
      if (!st.lost) take(String(st.out || ""));
    }, 300);
  }
  var timer = 0;
  function kick() { if (!timer) timer = setInterval(poll, POLL); setTimeout(poll, 60); }

  /* ---------------------------------------------------------------- New port */
  function newSheet() {
    var M = MP(); if (!M) return;
    S.sheet = { port: M.nextFree(), role: "chat", preset: "cpu", name: "" };
    drawSheet();
  }
  function drawSheet() {
    var l = layer(), el = D.getElementById("pw-sheet"), s = S.sheet, M = MP();
    if (!s) { if (el) el.remove(); return; }
    if (!el) { el = D.createElement("div"); el.id = "pw-sheet"; l.appendChild(el); }
    var seg = function (k, opts) { return '<div class="pw-seg">' + opts.map(function (o) { return '<button type="button" class="' + (s[k] === o[0] ? "on" : "") + '" data-pwns="' + k + '|' + o[0] + '">' + e(o[1]) + '</button>'; }).join("") + '</div>'; };
    el.innerHTML = '<div class="pw-dim" data-pwnsx="1"></div><div class="pw-sheetin" role="dialog" aria-label="New port"><span class="pw-hand"></span><b class="pw-st2">New port</b>'
      + '<label class="pw-f"><span>Port number</span><input id="pwnport" inputmode="numeric" value="' + s.port + '"></label>'
      + '<label class="pw-f"><span>Name<small>shown on its card</small></span><input id="pwnname" autocapitalize="off" maxlength="40" value="' + e(s.name) + '" placeholder="' + e(M.ROLE_T[s.role]) + '"></label>'
      + '<div class="pw-lbl">Role</div>' + seg("role", [["chat", "Chat model"], ["reranker", "Reranker"], ["empty", "Empty seat"]])
      + '<div class="pw-lbl">Build</div>' + seg("preset", M.PROFILES.map(function (p) { return [p[0], presetSeg(p[0])]; }))
      + '<p class="pw-note">Makes ~/.meridian/ports/<span id="pwnp">' + s.port + '</span> with its own build and settings. Nothing that runs now changes. A reranker starts with --reranking.</p>'
      + (s.err ? '<p class="pw-note bad">' + e(s.err) + '</p>' : '')
      + '<div class="pw-acts"><button type="button" class="pw-b" data-pwnsx="1">Cancel</button><button type="button" class="pw-b pri wide" data-pwnsok="1">Create port</button></div></div>';
  }
  function createPort() {
    var s = S.sheet, M = MP(); if (!s || !M) return;
    var n = Number((D.getElementById("pwnport") || {}).value), name = ((D.getElementById("pwnname") || {}).value || "").trim();
    var err = M.addPort(n, s.role, name, s.preset); if (err) { s.err = err; s.name = name; drawSheet(); return; }
    S.sheet = null; drawSheet(); toast("Port " + n + " is there. Put a model on it and Load.");
    termuxRun(M.writeEnsure(n) + "echo OK", 20); paint(); open(n, "model");
  }
  function removePort(port) {
    var go = function () {
      var after = function () { MP().removePort(port); delete pmap("portModel")[port]; delete pmap("portUp")[port]; delete pmap("pwGeo")[port]; saveX(); closeWin(port); paint(); toast("Port " + port + " removed. Its folder stays: ~/.meridian/ports/" + port); };
      if (termuxFree()) termuxRun(killPort(port) + "echo OK", 30).then(after); else after();
    };
    if (W.mfConfirm) mfConfirm("Remove port " + port + "? Its server stops; its folder stays on the phone.", { ok: "Remove", danger: true }).then(function (y) { if (y) go(); }); else go();
  }

  /* ---------------------------------------------------------------- touch: one listener for all of it */
  function attr(t, a) { var el = t && t.closest && t.closest("[" + a + "]"); return el ? el.getAttribute(a) : null; }
  D.addEventListener("click", function (ev) {
    var t = ev.target, v;
    if ((v = attr(t, "data-pwload"))) { ev.stopPropagation(); load(v); return; }
    if ((v = attr(t, "data-pwstop"))) { ev.stopPropagation(); stop(v); return; }
    if ((v = attr(t, "data-pwput"))) { var a = v.split("|"); put(Number(a[0]), a.slice(1).join("|")); return; }
    if (attr(t, "data-pwnew")) { newSheet(); return; }
    if ((v = attr(t, "data-pwmin"))) { minWin(v); return; }
    if ((v = attr(t, "data-pwx"))) { closeWin(v); return; }
    if ((v = attr(t, "data-pwpage"))) { var b = v.split("|"), w = win(b[0]); if (w) { w.page = b[1]; draw(w); kick(); if (b[1] === "state") { refreshStatus(); readCores(w.port).then(function () { draw(w); }); } } return; }
    if ((v = attr(t, "data-pwhere"))) { var h = v.split("|"), m = pipeModel(h.slice(1).join("|")); if (m) { assign(Number(h[0]), m); load(Number(h[0])); } return; }
    if ((v = attr(t, "data-pwoff"))) { clear(v); paint(); redrawAll(); return; }
    if ((v = attr(t, "data-pwall"))) { var mm = modelOf(v); if (mm && W.PhonePage) PhonePage.llamaFor(mm.id); X.tweaksSec = "llama"; X.llamaSeg = "run"; X.llamaPort = Number(v); saveX(); xsheet = "phone"; paint(); minWin(v); return; }
    if ((v = attr(t, "data-pwtab"))) { var tb = v.split("|"); X.tweaksSec = "llama"; X.llamaSeg = tb[0]; if (tb[1]) X.llamaPort = Number(tb[1]); saveX(); xsheet = "phone"; paint(); return; }
    if ((v = attr(t, "data-pwpre"))) { var p = v.split("|"); MP().setProfile(Number(p[0]), p[1]); S.bmsg = S.bmsg || {}; S.bmsg[p[0]] = "Port " + p[0] + ": " + MP().label(p[1]) + ". Its next start uses it (built once in the background when it is not there yet)."; termuxRun(MP().writeEnsure(Number(p[0])) + "echo OK", 20).then(function () { refreshStatus(function () { if (tweaksOpen()) paint(); }); }); paintCards(); redrawAll(); if (tweaksOpen()) paint(); return; }
    if ((v = attr(t, "data-pwbld"))) {
      var q = v.split("|"); if (!termuxFree()) { toast("Termux is busy. Try again when it is free."); return; }
      S.bmsg = S.bmsg || {}; S.bmsg[q[0]] = "Port " + q[0] + "…"; redrawAll();
      waitPoll().then(function () { return MP().act(Number(q[0]), q[1]); }).then(function (msg) { S.bmsg[q[0]] = msg; toast(String(msg).split("\n")[0]); refreshStatus(function () { if (tweaksOpen()) paint(); }); redrawAll(); });
      return;
    }
    if ((v = attr(t, "data-pwtest"))) { var k = v.split("|"); test(Number(k[0]), k[1]); return; }
    if ((v = attr(t, "data-pwstate"))) { refreshStatus(); readCores(Number(v)).then(function () { redrawAll(); }); return; }
    if ((v = attr(t, "data-pwrm"))) { removePort(Number(v)); return; }
    if ((v = attr(t, "data-pwclear"))) { S.out[v] = []; paintTerm(v); return; }
    if ((v = attr(t, "data-pwhist"))) { var inp = D.querySelector('[data-pwin="' + v + '"]'), c = t.closest("[data-c]"); if (inp && c) { inp.value = c.getAttribute("data-c"); try { inp.focus(); } catch (x) { } } return; }
    if ((v = attr(t, "data-pwns"))) { var n2 = v.split("|"); S.sheet[n2[0]] = n2[1]; var pi = D.getElementById("pwnport"), ni = D.getElementById("pwnname"); if (pi) S.sheet.port = pi.value; if (ni) S.sheet.name = ni.value; drawSheet(); return; }
    if (attr(t, "data-pwnsx")) { S.sheet = null; drawSheet(); return; }
    if (attr(t, "data-pwnsok")) { createPort(); return; }
    if ((v = attr(t, "data-pwopen"))) { open(v); return; }
  }, true);
  D.addEventListener("submit", function (ev) {
    var f = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-pwform"); if (!f) return;
    ev.preventDefault(); var inp = ev.target.querySelector("input"); var c = inp ? inp.value : ""; if (inp) inp.value = ""; shellRun(Number(f), c);
  }, true);
  D.addEventListener("change", function (ev) {
    var v = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-pwtu"); if (!v) return;
    var a = v.split("|"), m = modelOf(a[0]); if (!m) return;
    var val = String(ev.target.value || "").trim(), tu = m.tune = Object.assign({}, m.tune || {});
    if (a[1] !== "cores" && a[1] !== "extra" && val !== "" && !/^-?\d+$/.test(val)) { toast("A whole number, or empty for the default"); ev.target.value = tu[a[1]] == null ? "" : tu[a[1]]; return; }
    if (val === "") delete tu[a[1]]; else tu[a[1]] = a[1] === "cores" || a[1] === "extra" ? val : Number(val);
    if (X.mesh.loaded === m.id) m.dirty = true;
    saveX(); toast(m.name + ": saved. Reload uses it.");
  }, true);
  D.addEventListener("change", function (ev) {
    var v = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-pwsem"); if (!v) return;
    var a = v.split("|"), port = Number(a[0]), k = a[1], c = semCfg(port), val = String(ev.target.value || "").trim();
    if (/^(threads|ctx|b|ub|ngl|idle)$/.test(k) && val !== "" && !/^\d+$/.test(val)) { toast("A whole number, or empty for the default"); ev.target.value = c[k] == null ? "" : c[k]; return; }
    if (k === "cores" && val && !/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(val)) { toast("Write cores like 0-5 or 4,5"); ev.target.value = c.cores || ""; return; }
    if (val === "") { c[k] = k === "file" || k === "cores" ? "" : SEM_DEF.rerank[k]; } else c[k] = /^(threads|ctx|b|ub|ngl|idle)$/.test(k) ? Number(val) : val.replace(/^~(?=\/)/, TERMUX_HOME);
    if (k === "ub") c.b = c.ub;
    if (k === "file") c.missing = false;
    saveX(); semWriteSoon(port); var row = ev.target.closest(".tw-opt"); if (row) { row.classList.remove("saved"); void row.offsetWidth; row.classList.add("saved"); }
    paintCards();
  }, true);
  D.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("[data-pwsemuse]"); if (!b) return;
    var a = b.getAttribute("data-pwsemuse").split("|"), c = semCfg(Number(a[0])); c.file = a.slice(1).join("|"); c.missing = false; saveX(); semWriteSoon(Number(a[0]));
    toast(c.file.replace(/^.*\//, "") + " is on port " + a[0] + ". Load starts it."); redrawAll(); paintCards(); if (tweaksOpen()) paint();
  }, true);
  D.addEventListener("keydown", function (ev) { var a = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-pwopen"); if (a && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); open(a); } }, true);

  /* drag by the bar, resize by the corner; a touch on a window brings it to the front */
  var drag = null;
  D.addEventListener("pointerdown", function (ev) {
    var winEl = ev.target.closest && ev.target.closest(".pw-win"); if (!winEl) return;
    var w = win(winEl.getAttribute("data-pw")); if (!w) return;
    if (w.z !== S.z) { w.z = ++S.z; winEl.style.zIndex = w.z; }
    var rs = ev.target.closest("[data-pwrs]"), bar = ev.target.closest("[data-pwdrag]");
    if (!rs && (!bar || ev.target.closest("button"))) return;
    ev.preventDefault();
    drag = { w: w, el: winEl, rs: !!rs, sx: ev.clientX, sy: ev.clientY, x: w.x, y: w.y, ww: w.w, hh: w.h, id: ev.pointerId };
    try { winEl.setPointerCapture(ev.pointerId); } catch (x) { }
    winEl.classList.add("moving");
  }, true);
  D.addEventListener("pointermove", function (ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    var dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy, w = drag.w;
    if (drag.rs) { w.w = drag.ww + dx; w.h = drag.hh + dy; } else { w.x = drag.x + dx; w.y = drag.y + dy; }
    /* the window may have been drawn again meanwhile (a live read): move the one on screen */
    var el = D.querySelector('.pw-win[data-pw="' + w.port + '"]') || drag.el; drag.el = el; el.classList.add("moving");
    clampWin(w); el.style.left = w.x + "px"; el.style.top = w.y + "px"; el.style.width = w.w + "px"; el.style.height = w.h + "px";
  }, true);
  var endDrag = function (ev) { if (!drag || (ev && ev.pointerId !== drag.id)) return; var el = D.querySelector('.pw-win[data-pw="' + drag.w.port + '"]'); if (el) el.classList.remove("moving"); keepGeo(drag.w); drag = null; };
  D.addEventListener("pointerup", endDrag, true); D.addEventListener("pointercancel", endDrag, true);
  W.addEventListener("resize", function () { S.wins.forEach(clampWin); redrawAll(true); });

  W.MeridianPortWin = { say: say, cards: cards, tile: tile, isSem: isSem, semRows: semRows, semScript: semScript, semCfg: semCfg, rerankScript: rerankScript, rerankVerdict: rerankVerdict, embedScript: embedScript, embedVerdict: embedVerdict, numButtons: numButtons, extraModels: extraModels, open: open, close: closeWin, load: load, stop: stop, modelOf: modelOf, state: state, seatOf: seatOf,
    polling: function () { return S.inflight; }, wins: function () { return S.wins.map(function (w) { return { port: w.port, page: w.page, min: w.min, x: w.x, y: w.y, w: w.w, h: w.h }; }); },
    shellScript: shellScript, pollScript: pollScript, take: take, askScript: askScript, propsScript: propsScript, logPath: logPath, newPort: newSheet };
})(window);
