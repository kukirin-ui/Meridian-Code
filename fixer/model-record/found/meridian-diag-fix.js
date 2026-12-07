// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 359-372 (modelProfile)
  /* x: { mode, regions, ok, role, goal, history, lessons, debug } (all optional) */
  function modelProfile(name) {
    var n = (name || "").toLowerCase();
    var isReason = /deepcoder|r1|reason|think|o1|qwq/.test(n);
    var isCoder = /coder|code/.test(n) && !isReason;
    var size = 0;
    var m = n.match(/([0-9.]+)b/);
    if (m) size = parseFloat(m[1]);
    var preset = "default";
    if (isReason && size && size <= 2) preset = "reason-small";
    else if (isReason) preset = "reason";
    else if (isCoder) preset = "coder";
    return { isReason: isReason, isCoder: isCoder, size: size, preset: preset };
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 377-380 (metricRead)
  function metricRead() {
    try { var x = JSON.parse(localStorage.getItem(MODEL_METRICS_KEY) || "{}"); return x && typeof x === "object" ? x : {}; }
    catch (e) { return {}; }
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 381-381 (metricWrite)
  function metricWrite(x) { try { localStorage.setItem(MODEL_METRICS_KEY, JSON.stringify(x)); return true; } catch (e) { return false; } }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 382-387 (modelName)
  function modelName(role, name) {
    var n = String(name || "unknown").trim();
    /* The ladder reports chat:<name>, helper:<name>, and judge:<name>; settings store only <name>. */
    n = n.replace(/^(?:chat|fixer|helper|judge):/i, "");
    return n.toLowerCase().replace(/[^a-z0-9._:+-]/g, "_").slice(0, 100) || "unknown";
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 388-388 (modelKey)
  function modelKey(role, name) { return String(role || "fixer") + "|" + modelName(role, name); }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 389-404 (recordModelOutcome)
  function recordModelOutcome(info) {
    info = info || {}; var role = /^(fixer|helper|judge)$/.test(String(info.role || "")) ? String(info.role) : "fixer";
    var name = String(info.model || "unknown").slice(0, 120), key = modelKey(role, name), all = metricRead();
    var m = all[key] || { role: role, model: modelName(role, name), attempts: 0, passed: 0, failed: 0, changed: 0, lastAt: 0 };
    m.attempts = Math.max(0, Number(m.attempts) || 0) + 1;
    if (info.passed === true) m.passed = (Number(m.passed) || 0) + 1; else m.failed = (Number(m.failed) || 0) + 1;
    if (info.changed === true) m.changed = (Number(m.changed) || 0) + 1;
    m.lastAt = Date.now(); m.lastOutcome = info.passed === true ? "sandbox-pass" : "sandbox-fail";
    m.lastTries = Math.max(1, Math.min(100, Math.round(Number(info.tries) || 1)));
    all[key] = m;
    /* Keep calibration bounded on long-running phones; evict oldest model-role rows, never Core cards. */
    var keys = Object.keys(all);
    if (keys.length > 64) keys.sort(function (a, b) { return (Number(all[a].lastAt) || 0) - (Number(all[b].lastAt) || 0); }).slice(0, keys.length - 64).forEach(function (k) { delete all[k]; });
    metricWrite(all);
    return calibrationRow(m);
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 405-409 (calibrationRow)
  function calibrationRow(m) {
    var n = Number(m.attempts) || 0, p = Number(m.passed) || 0;
    return { role: m.role, model: m.model, attempts: n, passed: p, failed: Number(m.failed) || 0,
      changed: Number(m.changed) || 0, reliability: (p + 1) / (n + 2), evidence: n >= 5 ? "measured" : "provisional", lastAt: m.lastAt || 0 };
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 410-410 (calibration)
  function calibration() { var all = metricRead(); return Object.keys(all).map(function (k) { return calibrationRow(all[k]); }).sort(function (a, b) { return b.reliability - a.reliability || b.attempts - a.attempts; }); }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 411-417 (taskComplexity)
  function taskComplexity(task) {
    task = task || {}; var files = Array.isArray(task.files) ? task.files : [], lines = 0;
    files.forEach(function (f) { lines += String(f.broken == null ? f.text || "" : f.broken).split("\n").length; });
    var error = String(task.error && task.error.text || task.error || "");
    var score = (files.length > 1 ? 2 : 0) + (lines > 300 ? 2 : lines > 100 ? 1 : 0) + (error.length > 1200 ? 1 : 0) + (task.run && task.run.build ? 1 : 0);
    return { score: score, level: score >= 4 ? "high" : score >= 2 ? "medium" : "low", files: files.length, lines: lines, errorChars: error.length };
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 418-429 (recommendModels)
  function recommendModels(task) {
    var available = roles(), complexity = taskComplexity(task), rows = calibration(), out = [];
    ["fixer", "helper", "judge"].forEach(function (role) {
      if (!available[role]) return;
      var e = roleEngine(role), name = e && e.name || (role === "fixer" && onlineReady() ? "online" : "custom"), profile = modelProfile(name);
      var row = rows.filter(function (x) { return x.role === role && modelKey(role, x.model) === modelKey(role, name); })[0];
      out.push({ role: role, model: name, preset: profile.preset, context: Number(e && e.ctx) || null,
        measuredReliability: row && row.evidence === "measured" ? row.reliability : null,
        calibration: row ? row.evidence : "unmeasured", recommended: role === "fixer" || (complexity.level !== "low" && role === "helper") || (complexity.level === "high" && role === "judge") });
    });
    return { complexity: complexity, models: out, policy: "Role responsibilities and the fixer→helper→judge validation ladder are fixed; calibration is advisory only." };
  }
