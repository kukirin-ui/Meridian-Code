// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 280-280 (CONF)
  var CONF = { high: 0, medium: 1, low: 2 };

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 282-327 (analyse)
  function analyse(snap, cls, checks, extra) {
    var ctx = ctxFor(snap, cls, extra), by = {}; checks.forEach(function (c) { by[c.id] = c; });
    ctx.check = function (id) { return by[id] || { result: "unknown", out: "", note: "not run" }; };
    ctx.is = function (id, r) { return ctx.check(id).result === r; };
    var causes = [];
    [cls.primary].concat(cls.contributing).forEach(function (id) {
      var fam = BY_ID[id]; if (!fam || !fam.causes) return;
      (fam.causes(ctx) || []).forEach(function (c) { if (!c) return; c.family = id; c.stated = !!c.stated; c.confirmed = c.confidence === "high" && !c.stated; c.evidence = (c.evidence || []).filter(Boolean); causes.push(c); });
    });
    /* Evidence guard: methods may declare checks that must pass to support a HIGH cause,
       and checks whose PASS result disproves that cause. Unknown checks never count as proof. */
    causes = causes.filter(function (cause) {
      var requires = Array.isArray(cause.requiresChecks) ? cause.requiresChecks : [];
      var contradicts = Array.isArray(cause.contradictsChecks) ? cause.contradictsChecks : [];
      var missingSupport = requires.some(function (rule) { var id = typeof rule === "string" ? rule : rule.id, expected = typeof rule === "string" ? "pass" : rule.result; return !by[id] || by[id].result !== expected; });
      var contradiction = contradicts.some(function (id) { return by[id] && by[id].result === "pass"; });
      if (contradiction) return false;
      if (cause.confidence === "high" && missingSupport) { cause.confidence = "medium"; cause.confirmed = false; cause.evidence.push("Confidence reduced: one or more required checks did not pass."); }
      return true;
    });
    if (!causes.length) causes.push({ id: "unrecognised", family: cls.primary, confidence: "low", confirmed: false,
      text: cls.primary === "unknown" ? "No diagnostic method recognises this error yet. Nothing is claimed about its cause." : "The kind of failure is recognised, but the checks could not narrow down a cause.",
      evidence: [snap.keyLine ? "error line: " + snap.keyLine : "", snap.cascade ? snap.cascade + " further error lines followed the first one" : ""].filter(Boolean) });
    causes.sort(function (a, b) { return CONF[a.confidence] - CONF[b.confidence]; });
    var seen = {}; causes = causes.filter(function (c) { if (seen[c.id]) return false; seen[c.id] = 1; return true; }).slice(0, 3);
    var finding = { primary: cls.primary, contributing: cls.contributing, causes: causes };
    var fixes = [], fseen = {};
    function add(f) { if (!f || !f.title) return; var k = f.cmd || f.title; if (fseen[k]) return; fseen[k] = 1; if (LEVELS.indexOf(f.level) < 0) f.level = "inspect";
      f.id = snap.id + "-F" + (fixes.length + 1);
      /* an undo that is one plain command can be run from the ladder; anything else stays a written instruction */
      if (f.level === "inspect" && f.cmd && !readOnlyCommand(f.cmd)) { f.level = "repair"; f.changes = "This command is not on the read-only allowlist; review the command before running it."; if (!f.risk || f.risk === "none") f.risk = "low"; }
      if (f.undo && UNDO_CMD.test(f.undo) && !/[()]/.test(f.undo)) f.undoCmd = f.undo; if (f.verify == null) f.verify = f.level === "inspect" ? "" : (snap.cmd || ""); fixes.push(f); }
    causes.forEach(function (c) { var fam = BY_ID[c.family]; if (fam && fam.fixes) (fam.fixes(ctx, c) || []).forEach(add); });
    if (extra && extra.legacy) add(extra.legacy);                       /* the rule the Console already knew, as one rung */
    if (!fixes.length) add({ level: "inspect", title: "Show the state around the error", changes: "Nothing. It only prints.", why: "No method knows this error yet, so the next step is to look: whether the tool exists, broken packages, free space.", risk: "none", perms: "none",
      cmd: (toolOk(ctx.tool) ? "command -v " + ctx.tool + " || echo 'not on PATH'\n" : "") + "dpkg --audit | head -n 5\ndf -h \"$HOME\" | tail -n 1\nfree -h 2>/dev/null | head -n 3", undo: "" });
    function commandLines(cmd) { return String(cmd || "").split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
    function subset(a, b) { return a.length <= b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }
    for (var i = fixes.length - 1; i >= 0; i--) {
      var ai = commandLines(fixes[i].cmd), duplicate = -1;
      for (var j = 0; j < i; j++) { var aj = commandLines(fixes[j].cmd); if (ai.length && aj.length && (subset(ai, aj) || subset(aj, ai))) { duplicate = j; if (ai.length > aj.length) fixes[j].cmd = fixes[i].cmd; break; } }
      if (duplicate >= 0) fixes.splice(i, 1);
    }
    fixes.sort(function (a, b) { return LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level); });
    return { finding: finding, fixes: fixes };
  }
