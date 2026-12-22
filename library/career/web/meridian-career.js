/* MERIDIAN_CAREER: portable profession/competency package validation and optional Mind publication.
   No database, search index, network fetch, model routing, or trust promotion lives here. */
(function (W) {
  "use strict";
  if (W.MeridianCareer) return;
  var CLAIMS = ["verified", "corroborated", "provisional", "disputed", "inferred", "outdated", "unknown"];
  var LEVELS = ["L0", "L1", "L2", "L3", "L4", "L5"];
  function obj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function str(x, max) { return typeof x === "string" && x.trim().length > 0 && x.length <= max; }
  function id(x) { return typeof x === "string" && /^[A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)*$/.test(x) && x.length <= 120; }
  function readDate(x) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(x || ""))) return false;
    var d = new Date(x + "T00:00:00Z");
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x;
  }
  function sourceComplete(s) {
    return !!s && str(s.title, 240) && str(s.url, 2048) && url(s.url) &&
      readDate(s.read_date) && str(s.supporting_section, 500);
  }
  function url(x) { if (x == null || x === "") return true; try { var u = new URL(x); return u.protocol === "https:" || u.protocol === "http:"; } catch (_) { return false; } }
  function validate(pkg) {
    var errors = [], seen = Object.create(null), sources = Object.create(null), comps = Object.create(null), i, s, c;
    if (!obj(pkg)) return { ok: false, errors: ["package must be an object"] };
    if (!id(pkg.id)) errors.push("profession id is invalid");
    if (!str(pkg.title, 180)) errors.push("profession title is required");
    if (!str(pkg.version, 40)) errors.push("package version is required");
    if (!Array.isArray(pkg.sources)) errors.push("sources must be an array");
    else for (i = 0; i < pkg.sources.length; i++) {
      s = pkg.sources[i];
      if (!obj(s) || !str(s.id, 120) || !str(s.title, 240) || !url(s.url)) { errors.push("source " + i + " is malformed"); continue; }
      if (sources[s.id]) errors.push("duplicate source id: " + s.id);
      sources[s.id] = s;
    }
    if (!Array.isArray(pkg.competencies) || !pkg.competencies.length) errors.push("at least one competency is required");
    else for (i = 0; i < pkg.competencies.length; i++) {
      c = pkg.competencies[i];
      if (!obj(c) || !id(c.id) || !str(c.title, 180) || !str(c.description, 4000)) { errors.push("competency " + i + " is malformed"); continue; }
      if (comps[c.id]) errors.push("duplicate competency id: " + c.id);
      comps[c.id] = c;
      if (c.level && LEVELS.indexOf(c.level) < 0) errors.push(c.id + ": invalid level");
      if (c.status && CLAIMS.indexOf(c.status) < 0) errors.push(c.id + ": invalid claim status");
      if (c.prerequisites != null && !Array.isArray(c.prerequisites)) errors.push(c.id + ": prerequisites must be an array");
      if (c.source_ids != null && !Array.isArray(c.source_ids)) errors.push(c.id + ": source_ids must be an array");
    }
    Object.keys(comps).forEach(function (key) {
      c = comps[key];
      (Array.isArray(c.prerequisites) ? c.prerequisites : []).forEach(function (dep) { if (!comps[dep]) errors.push(key + ": missing prerequisite " + dep); });
      (Array.isArray(c.source_ids) ? c.source_ids : []).forEach(function (sid) { if (!sources[sid]) errors.push(key + ": missing source " + sid); });
      if (c.status === "verified" || c.status === "corroborated") {
        var linked = (c.source_ids || []).map(function (sid) { return sources[sid]; }).filter(Boolean);
        if (!linked.length) errors.push(key + ": SOURCE claim requires at least one source");
        linked.forEach(function (s) {
          if (!sourceComplete(s)) errors.push(key + ": SOURCE source requires a valid URL, read_date (YYYY-MM-DD), and supporting_section");
        });
      }
    });
    if (!errors.length) {
      var mark = Object.create(null);
      function visit(key) {
        if (mark[key] === 1) { errors.push("prerequisite cycle at " + key); return; }
        if (mark[key] === 2) return;
        mark[key] = 1;
        (comps[key].prerequisites || []).forEach(visit);
        mark[key] = 2;
      }
      Object.keys(comps).forEach(visit);
    }
    return { ok: errors.length === 0, errors: errors, profession: pkg.id || null, competency_count: Object.keys(comps).length, source_count: Object.keys(sources).length };
  }
  function recordOf(pkg, c) {
    var linkedSources = (c.source_ids || []).map(function (sid) { return pkg.sources.filter(function (x) { return x.id === sid; })[0]; }).filter(Boolean);
    var sourceRows = linkedSources.map(function (s) { return "- " + s.title + (s.url ? " — " + s.url : "") + (s.supporting_section ? " [" + s.supporting_section + "]" : "") + (s.read_date ? " (read " + s.read_date + ")" : ""); });
    var body = ["Source: Meridian Career Library", "Profession: " + pkg.title, "Competency: " + c.title, "", c.description,
      "", "Level: " + (c.level || "unspecified"), "Claim status: " + (c.status || "provisional"),
      "Prerequisites: " + ((c.prerequisites || []).join(", ") || "none"),
      "Evidence requirements: " + ((c.evidence || []).join("; ") || "not specified"),
      "", "Sources:", sourceRows.join("\n") || "- No sources supplied",
      "", "Package: " + pkg.id + "@" + pkg.version, "Competency ID: " + c.id].join("\n");
    var supported = (c.status === "verified" || c.status === "corroborated") && linkedSources.length > 0 && linkedSources.every(sourceComplete);
    var first = (c.source_ids || []).map(function (sid) { return pkg.sources.filter(function (x) { return x.id === sid; })[0]; }).filter(Boolean)[0];
    return { kind: "skill", title: pkg.title + " — " + c.title, body: body, url: first && first.url || "", trust: supported ? "SOURCE" : "UNVERIFIED" };
  }
  /* chars: how much room there is; a competency that does not fit is left out whole */
  function context(query, limit, chars) {
    if (!W.MeridianMind || typeof W.MeridianMind.query !== "function") return { ok: false, standalone: true, text: "", hits: [] };
    var r;
    try { r = W.MeridianMind.query(("Meridian Career Library " + String(query || "")).slice(0, 2000), { limit: Math.max(1, Math.min(8, Number(limit) || 4)), kinds: ["skill"] }); }
    catch (e) { return { ok: false, text: "", hits: [] }; }
    if (!r || r.ok !== true || !Array.isArray(r.hits)) return { ok: false, text: "", hits: [] };
    var hits = r.hits.filter(function (h) {
      var body = String(h.text || h.body || "");
      return body.indexOf("Competency ID:") >= 0 && body.indexOf("Package:") >= 0;
    });
    var out = [], fits = [], left = chars > 0 ? chars : Infinity;
    hits.forEach(function (h) {
      var t = "## " + String(h.title || "Career competency") + " [" + String(h.trust || "UNVERIFIED") + "]\n" + String(h.text || h.body || "").slice(0, 3200);
      if (t.length + 2 <= left) { left -= t.length + 2; out.push(t); fits.push(h); }
    });
    return { ok: true, hits: fits, text: out.join("\n\n") };
  }
  function exportPackage(pkg) {
    var check = validate(pkg);
    if (!check.ok) return { ok: false, errors: check.errors };
    return { ok: true, format: "mcl-profession-package", content: JSON.stringify(pkg, null, 2), validation: check };
  }
  function snapshot(packages) {
    if (!Array.isArray(packages) || !packages.length) return { ok: false, errors: ["at least one profession package is required"] };
    var errors = [], rows = [], competencyCount = 0;
    packages.forEach(function (pkg) {
      var check = validate(pkg);
      if (!check.ok) { errors = errors.concat(check.errors.map(function (e) { return String(pkg && pkg.id || "package") + ": " + e; })); return; }
      rows.push("# " + pkg.title + "\nProfession: " + pkg.id + "@" + pkg.version);
      pkg.competencies.forEach(function (c) {
        var record = recordOf(pkg, c);
        rows.push("\n## " + record.title + " [" + record.trust + "]\n" + record.body);
        competencyCount++;
      });
    });
    if (errors.length) return { ok: false, errors: errors };
    return { ok: true, content: rows.join("\n\n"), profession_count: packages.length, competency_count: competencyCount };
  }
  function publish(pkg) {
    var check = validate(pkg);
    if (!check.ok) return { ok: false, why: "package validation failed", errors: check.errors, published: 0 };
    if (!W.MeridianMind || typeof W.MeridianMind.put !== "function")
      return { ok: false, standalone: true, why: "Meridian Mind is unavailable; package validated and can be exported", validated: check };
    var results = [];
    for (var i = 0; i < pkg.competencies.length; i++) {
      var r;
      try { r = W.MeridianMind.put(recordOf(pkg, pkg.competencies[i])); }
      catch (e) { r = { ok: false, why: String(e && e.message || e) }; }
      results.push(r);
      if (!r || r.ok !== true) return { ok: false, why: "publication stopped; earlier records may already be stored", published: i, failed_competency: pkg.competencies[i].id, results: results };
    }
    return { ok: true, published: results.length, results: results, validation: check };
  }
  W.MeridianCareer = { validate: validate, recordOf: recordOf, context: context, exportPackage: exportPackage, snapshot: snapshot, publish: publish, claimStatuses: CLAIMS.slice(), levels: LEVELS.slice() };
})(typeof window !== "undefined" ? window : globalThis);
