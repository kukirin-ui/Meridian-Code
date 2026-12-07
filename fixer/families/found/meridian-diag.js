// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 176-177 (register)
  /* ---------- classification ---------- */
  function register(fam) { if (BY_ID[fam.id]) { FAMILIES[FAMILIES.indexOf(BY_ID[fam.id])] = fam; } else FAMILIES.push(fam); BY_ID[fam.id] = fam; return fam; }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 178-198 (classify)
  /* every family that shows signs is kept, with its matches; the primary is the kind of failure the user saw (a build that
     failed, a crash, a refused push), the contributing families are what lies under it (a missing header, no space) */
  function classify(snap) {
    var body = bodyOf(snap.out), hits = [];
    FAMILIES.forEach(function (fam) {
      var score = 0, found = [];
      (fam.signs || []).forEach(function (s) {
        var m = body.match(s.re); if (!m) return;
        if (s.when && !s.when(snap, m)) return;
        score += s.w || 1; found.push({ kind: s.kind || "", m: m, line: (m[0] || "").split("\n")[0].trim().slice(0, 200) });
      });
      if (fam.also) { var extra = fam.also(snap, body); if (extra) { score += extra.w || 1; found.push({ kind: extra.kind || "", m: extra.m || [], line: extra.line || "" }); } }
      if (score > 0) hits.push({ id: fam.id, layer: fam.layer || "root", score: score, found: found });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    /* the surface family leads (it is what the user was doing), unless it is known only from the command line (the "context"
       hint, for example "the command runs llama.cpp") while a root family matched the error text itself */
    var said = function (h) { return h.found.some(function (f) { return f.kind !== "context"; }); }, rootHit = hits.some(function (h) { return h.layer !== "surface"; });
    var surface = hits.filter(function (h) { return h.layer === "surface" && (said(h) || !rootHit); })[0], primary = surface || hits[0] || null;
    return { primary: primary ? primary.id : "unknown", contributing: hits.filter(function (h) { return h !== primary; }).map(function (h) { return h.id; }).slice(0, 3), hits: hits };
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 199-205 (ctxFor)
  function ctxFor(snap, cls, extra) {
    var c = { snap: snap, cmd: snap.cmd, body: bodyOf(snap.out), tool: first(snap.cmd), facts: snap.facts, cls: cls, found: {}, maps: (extra && extra.maps) || {} };
    cls.hits.forEach(function (h) { c.found[h.id] = h.found; });
    c.kind = function (fam, kind) { var a = c.found[fam] || []; for (var i = 0; i < a.length; i++) if (a[i].kind === kind) return a[i]; return null; };
    c.cap = function (fam, kind) { var k = c.kind(fam, kind); if (!k) return ""; for (var i = 1; i < k.m.length; i++) if (k.m[i]) return String(k.m[i]); return ""; };
    return c;
  }
