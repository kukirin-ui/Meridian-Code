// found: clean-meridian@5cc46d7 apps/chat/web/port-windows.js lines 147-160 (extraStart)
  /* a port Chat has no seat for: the same start as 8080 (meshScript), on that port, its own log, stopping only that port */
  function extraStart(port, m) {
    var I = info(port), tu = portTune(meshTuneFor(m), m, port);
    if (I.role === "reranker") tu = Object.assign({}, tu, { extra: (String(tu.extra || "") + " --reranking --pooling rank").trim() });
    var sc = meshScript(m, { port: port, tu: tu, log: "~/.meridian/ports/" + port + "/server.log", kill: killPort(port), noLora: I.role === "reranker" });
    return startDetached(port, sc).then(function (r) {   /* 3.0.39 detached: the window reads the log live while it loads */
      var out = String(r.out || ""), up = pmap("portUp");
      if (/READY/.test(out)) { up[port] = m.id; saveX(); return { ok: true, note: (out.match(/NOTE ([^\n]*)/) || [])[1] || "" }; }
      delete up[port]; saveX();
      if (/MISSING/.test(out)) { m.missing = true; saveX(); return { ok: false, msg: m.name + ": the file is not on the phone (" + meshPath(m.file) + ")." }; }
      if (/ARCH_UNKNOWN/.test(out)) { var a = out.match(/ARCH_UNKNOWN (\S+)/) || []; return { ok: false, msg: m.name + ": this port's llama-server does not know its architecture, " + (a[1] || "?") + ". Build › GPU or CPU build › Build now." }; }
      return { ok: false, msg: m.name + " did not start on " + port + ".\n" + (out || r.out || "(no answer from Termux)").slice(-1200) };
    });
  }

// found: clean-meridian@5cc46d7 apps/chat/web/port-windows.js lines 161-180 (load)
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

// found: clean-meridian@5cc46d7 apps/chat/web/port-windows.js lines 181-195 (stop)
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
