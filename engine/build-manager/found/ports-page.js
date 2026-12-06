// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 208-209 (buildLog)
  /* 3.0.34 where a port's build writes (the port window shows it live): null for the Termux package */
  function buildLog(port) { var bc = buildCfg(profile(port)); if (!bc) return null; var S = "$HOME/.meridian/builds/" + key(bc); return { dir: S, log: S + "/log", state: S + "/state", key: key(bc) }; }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 199-207 (bline)
  /* the build line: what runs now and where the preset's build stands */
  function bline(port, s) {
    var v = profile(port), now = s.bin && s.bin !== "package" ? "own build " + s.bin + (s.build && s.build.commit ? " · commit " + s.build.commit : "") : "the Termux package";
    if (v === "package") return "llama.cpp: the Termux package";
    var want = s.bstate === "ready" ? (s.build && s.build.preset === v ? "ready" : "ready, copied in at the next start")
      : s.bstate === "building" ? (s.waiting ? "waiting for another build" : "building" + (s.bstep ? ", step " + s.bstep : ""))
      : s.bstate === "failed" ? "the last build failed (Build now tries again)" : "not built yet: the next start builds it";
    return "llama.cpp now: " + now + " · " + label(v) + ": " + want;
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 210-218 (act)
  /* the build and driver actions of a port, one Termux job each (Tweaks › Ports and the port window use the same) */
  function act(port, a) {
    var bld = a === "now" || a === "re";
    var sc = bld ? writeEnsure(port) + (a === "re" ? "REBUILD=1 " : "") + "FORCE=1 sh " + dir(port) + "/ensure.sh" : useDriver(port, a);
    return termuxRun(sc, a === "radv" ? 120 : 30).then(function (r) {
      var o = String(r.out || "").trim();
      return /NODRIVER|NOLOADER/.test(o) ? o.replace(/^(NODRIVER|NOLOADER) /m, "") : bld ? o.replace(/^(OK|BUILDING|NOTE) /m, "") : ("Port " + port + ": " + (o.replace(/\nDONE$/, "") || "done") + "\nIt takes effect at this port's next start.");
    });
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 219-219 (take)
  function take(out) { if (/(^|\n)PORT\|/.test(String(out || ""))) { var n = parse(out); Object.keys(n).forEach(function (k) { ui.st[k] = n[k]; }); } return ui.st; }
