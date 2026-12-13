/* A diagram of facts already in hand. MeridianRender paints it. Past the painter's budget the page still shows the diagram, and the note names the cut.
   MeridianDiagram.check(ir) -> { ok, errors }
   MeridianDiagram.layout(ir) -> { nodes, edges, skipped } or null when check failed
   MeridianDiagram.scene(ir) -> { ok, scene, why, layout }
   MeridianDiagram.paint(ir) -> the painter's picture, or why there is none
   MeridianDiagram.fromSources(files) -> ir from text the caller holds (JavaScript and Python imports only)
   MeridianDiagram.fromMap(text) -> ir from the Coder's map
   MeridianDiagram.fromClasses(files) / classesFromMap(text) -> class lines already in that text
   MeridianDiagram.fromRun(run, now) -> one work-steps run; no end is invented
   MeridianDiagram.fromWork(log) -> lines already written, in the order they were written
   MeridianDiagram.open(ir) -> the sheet on the page; open(null) when there is nothing to draw */
(function (W) {
  "use strict";
  if (W.MeridianDiagram) return;
  var TYPES = ["architecture", "workflow", "sequence", "timeline", "waterfall", "tree", "dataflow", "lifecycle", "erd", "class"];
  var NW = 112, NH = 36;

  function check(ir) {
    var errors = [], ids = {};
    if (!ir || typeof ir !== "object") return { ok: false, errors: [{ code: "ir/schema", message: "There is no diagram." }] };
    if (ir.schemaVersion !== 1) errors.push({ code: "ir/schema", message: "schemaVersion must be 1." });
    if (TYPES.indexOf(ir.kind) < 0) errors.push({ code: "ir/schema", message: "Unknown diagram kind." });
    (ir.entities || []).forEach(function (e, i) {
      if (!e || !e.id) { errors.push({ code: "ir/schema", message: "An entity has no id." }); return; }
      if (ids[e.id]) errors.push({ code: "ir/schema", message: "The id " + e.id + " is used twice." });
      ids[e.id] = 1;
      (e.evidence || []).forEach(function (ev) {
        if (!ev || (ev.how !== "source" && ev.how !== "authored")) errors.push({ code: "evidence", message: e.id + ": evidence is neither source nor authored." });
        else if (ev.how === "source" && (!ev.path || typeof ev.line !== "number")) errors.push({ code: "evidence", message: e.id + ": source evidence needs a file and a line." });
      });
    });
    (ir.relations || []).forEach(function (r, i) {
      var name = (r && r.id) || ("#" + i);
      if (!r || !r.from || !r.to) { errors.push({ code: "ir/schema", message: "A relation has no ends." }); return; }
      if (!ids[r.from]) errors.push({ code: "ir/semantic", message: name + " starts at " + r.from + ", which is not here." });
      if (!ids[r.to]) errors.push({ code: "ir/semantic", message: name + " ends at " + r.to + ", which is not here." });
    });
    return { ok: !errors.length, errors: errors };
  }

  function byId(list) { return list.slice().sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }); }

  function rankOf(entities, relations) {
    var ids = entities.map(function (e) { return e.id; }).sort(), inc = {}, rank = {}, left = ids.slice(), guard = 0;
    ids.forEach(function (id) { inc[id] = []; });
    (relations || []).forEach(function (r) { if (inc[r.to] && inc[r.from]) inc[r.to].push(r.from); });
    while (left.length && guard++ < ids.length + 2) {
      var free = left.filter(function (id) { return inc[id].every(function (s) { return rank[s] != null; }); });
      if (!free.length) free = [left.slice().sort()[0]];
      free.forEach(function (id) {
        var r = 0;
        inc[id].forEach(function (s) { if (rank[s] != null && rank[s] + 1 > r) r = rank[s] + 1; });
        rank[id] = r;
      });
      left = left.filter(function (id) { return rank[id] == null; });
    }
    return rank;
  }

  function boxes(entities, xOf, yOf) {
    return byId(entities).map(function (e) {
      return { id: e.id, label: String(e.label || e.id), x: xOf(e), y: yOf(e), w: NW, h: NH, state: e.state || "" };
    });
  }

  function edgeGeom(nodes, relations) {
    var at = {};
    nodes.forEach(function (n) { at[n.id] = n; });
    var out = [];
    (relations || []).forEach(function (r) {
      var a = at[r.from], b = at[r.to];
      if (!a || !b) return;
      out.push({ id: r.id || (r.from + ">" + r.to), from: r.from, to: r.to, x1: a.x + a.w / 2, y1: a.y + a.h, x2: b.x + b.w / 2, y2: b.y });
    });
    return out;
  }

  function architecture(ir) {
    var rank = rankOf(ir.entities, ir.relations), cols = {};
    byId(ir.entities).forEach(function (e) {
      var r = rank[e.id] || 0;
      cols[r] = cols[r] || 0;
      e._col = cols[r]++;
    });
    var nodes = boxes(ir.entities, function (e) { return 16 + e._col * (NW + 24); }, function (e) { return 16 + (rank[e.id] || 0) * (NH + 28); });
    return { nodes: nodes, edges: edgeGeom(nodes, ir.relations), skipped: [] };
  }

  function workflow(ir) {
    var rank = rankOf(ir.entities, ir.relations);
    var nodes = boxes(ir.entities, function (e) {
      var n = typeof e.order === "number" ? e.order : (rank[e.id] || 0);
      return 16 + n * (NW + 28);
    }, function () { return 24; });
    return { nodes: nodes, edges: edgeGeom(nodes, ir.relations), skipped: [] };
  }

  function sequence(ir) {
    var people = byId(ir.entities), col = {}, skipped = [];
    people.forEach(function (e, i) { col[e.id] = typeof e.col === "number" ? e.col : i; });
    var nodes = boxes(ir.entities, function (e) { return 16 + col[e.id] * (NW + 32); }, function () { return 16; });
    var at = {};
    nodes.forEach(function (n) { at[n.id] = n; });
    var msgs = (ir.relations || []).filter(function (r) { return typeof r.order === "number"; });
    (ir.relations || []).forEach(function (r) { if (typeof r.order !== "number") skipped.push({ id: r.id || (r.from + ">" + r.to), why: "no order, so it is not placed" }); });
    msgs.sort(function (a, b) { return a.order - b.order; });
    var edges = msgs.map(function (r, i) {
      var a = at[r.from], b = at[r.to];
      if (!a || !b) return null;
      var y = 70 + i * 28;
      return { id: r.id || (r.from + ">" + r.to), from: r.from, to: r.to, x1: a.x + a.w / 2, y1: y, x2: b.x + b.w / 2, y2: y };
    }).filter(Boolean);
    return { nodes: nodes, edges: edges, skipped: skipped };
  }

  function bars(ir, waterfall) {
    var skipped = [], placed = [], t0s = [];
    if (waterfall) {
      var seq = (ir.entities || []).filter(function (e) { return typeof e.t0 !== "number" && typeof e.order === "number" && typeof e.dur === "number"; }).slice().sort(function (a, b) { return a.order - b.order; });
      var cursor = 0;
      seq.forEach(function (e) { e._t0 = cursor; e._t1 = cursor + e.dur; cursor += e.dur; });
    }
    (ir.entities || []).forEach(function (e) {
      var a = typeof e.t0 === "number" ? e.t0 : e._t0, b = typeof e.t1 === "number" ? e.t1 : e._t1;
      if (typeof a !== "number" || typeof b !== "number" || b < a) { skipped.push({ id: e.id, why: "no times, so it is not drawn" }); return; }
      placed.push({ e: e, t0: a, t1: b });
      t0s.push(a, b);
    });
    if (!placed.length) return { nodes: [], edges: [], skipped: skipped };
    var lo = Math.min.apply(null, t0s), hi = Math.max.apply(null, t0s), span = hi - lo || 1;
    placed.sort(function (a, b) { return a.e.id < b.e.id ? -1 : 1; });
    var nodes = placed.map(function (p, i) {
      var x = 16 + ((p.t0 - lo) / span) * 280, w = Math.max(8, ((p.t1 - p.t0) / span) * 280);
      return { id: p.e.id, label: String(p.e.label || p.e.id) + (p.e.state ? " " + p.e.state : ""), x: Math.round(x), y: 16 + i * (NH + 12), w: Math.round(w), h: NH, state: p.e.state || "" };
    });
    return { nodes: nodes, edges: [], skipped: skipped };
  }

  function tree(ir) {
    var kids = {}, parent = {}, many = {}, skipped = [];
    (ir.entities || []).forEach(function (e) { kids[e.id] = []; });
    (ir.relations || []).forEach(function (r) {
      if (r.kind !== "parent") return;
      if (!kids[r.from] || !kids[r.to]) return;
      if (parent[r.to] && parent[r.to] !== r.from) { many[r.to] = 1; return; }
      parent[r.to] = r.from;
    });
    Object.keys(many).forEach(function (id) {
      skipped.push({ id: id, why: "more than one parent, so it is not placed in the tree" });
      if (parent[id] && kids[parent[id]]) kids[parent[id]] = kids[parent[id]].filter(function (c) { return c !== id; });
      delete parent[id];
    });
    (ir.entities || []).forEach(function (e) { if (parent[e.id] && !many[e.id]) kids[parent[e.id]].push(e.id); });
    Object.keys(kids).forEach(function (id) { kids[id].sort(); });
    var roots = (ir.entities || []).map(function (e) { return e.id; }).filter(function (id) { return !parent[id] && !many[id]; }).sort();
    var pos = {}, x0 = 0;
    function width(id, seen) {
      if (seen[id]) return 1;
      seen[id] = 1;
      var cs = kids[id] || [];
      if (!cs.length) return 1;
      return cs.reduce(function (n, c) { return n + width(c, seen); }, 0);
    }
    function go(id, depth, left, seen) {
      if (seen[id]) return;
      seen[id] = 1;
      var cs = kids[id] || [], w = width(id, {}), x = left;
      cs.forEach(function (c) { var cw = width(c, {}); go(c, depth + 1, x, seen); x += cw; });
      pos[id] = { x: left + (w - 1) / 2, y: depth };
    }
    roots.forEach(function (id) { go(id, 0, x0, {}); x0 += width(id, {}) + 0.4; });
    var draw = (ir.relations || []).filter(function (r) { return r.kind === "parent" && !many[r.to] && pos[r.from] && pos[r.to]; });
    var nodes = boxes(ir.entities.filter(function (e) { return pos[e.id]; }), function (e) { return 16 + Math.round(pos[e.id].x * (NW + 16)); }, function (e) { return 16 + pos[e.id].y * (NH + 28); });
    return { nodes: nodes, edges: edgeGeom(nodes, draw), skipped: skipped };
  }

  /* edges whose kind is not one of kinds are not used and not given a kind */
  function onlyKinds(ir, kinds) {
    var skipped = [], keep = [];
    (ir.relations || []).forEach(function (r) {
      var id = (r && r.id) || ((r && r.from) + ">" + (r && r.to));
      if (!r || kinds.indexOf(r.kind) < 0) skipped.push({ id: id, why: "not a " + kinds.join(" or ") + " line, so it is not drawn" });
      else keep.push(r);
    });
    var lay = architecture({ entities: ir.entities, relations: keep });
    lay.skipped = skipped.concat(lay.skipped || []);
    return lay;
  }

  function lifecycle(ir) {
    var skipped = [], placed = [], have = {};
    (ir.entities || []).forEach(function (e) {
      if (typeof e.order !== "number") { skipped.push({ id: e.id, why: "no order, so it is not placed" }); return; }
      placed.push(e); have[e.id] = 1;
    });
    placed.sort(function (a, b) { return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    var nodes = placed.map(function (e, i) {
      return { id: e.id, label: String(e.label || e.id), x: 16 + i * (NW + 28), y: 24, w: NW, h: NH, state: e.state || "" };
    });
    (ir.relations || []).forEach(function (r) {
      if (!have[r.from] || !have[r.to]) skipped.push({ id: r.id || (r.from + ">" + r.to), why: "an end has no order, so it is not drawn" });
    });
    var draw = (ir.relations || []).filter(function (r) { return have[r.from] && have[r.to]; });
    return { nodes: nodes, edges: edgeGeom(nodes, draw), skipped: skipped };
  }

  function erd(ir) {
    var list = byId(ir.entities), skipped = [], keep = [], prepared = [];
    (ir.relations || []).forEach(function (r) {
      if (!r.kind) skipped.push({ id: r.id || (r.from + ">" + r.to), why: "no relation kind, so it is not drawn" });
      else keep.push(r);
    });
    list.forEach(function (e) {
      var fields = [];
      (e.fields || []).forEach(function (f) {
        var name = typeof f === "string" ? f : (f && f.name);
        if (name) fields.push(String(name));
      });
      prepared.push({ e: e, fields: fields });
    });
    var rowH = [];
    prepared.forEach(function (p, i) {
      var row = (i / 3) | 0;
      rowH[row] = Math.max(rowH[row] || 0, NH + p.fields.length * 14);
    });
    var rowY = [], y0 = 16;
    rowH.forEach(function (h, i) { rowY[i] = y0; y0 += h + 28; });
    var nodes = prepared.map(function (p, i) {
      var col = i % 3, row = (i / 3) | 0, h = NH + p.fields.length * 14;
      return { id: p.e.id, label: String(p.e.label || p.e.id), fields: p.fields, x: 16 + col * (NW + 24), y: rowY[row], w: NW, h: h, state: p.e.state || "" };
    });
    return { nodes: nodes, edges: edgeGeom(nodes, keep), skipped: skipped };
  }

  function layout(ir) {
    var c = check(ir);
    if (!c.ok) return null;
    if (ir.kind === "workflow") return workflow(ir);
    if (ir.kind === "sequence") return sequence(ir);
    if (ir.kind === "timeline") return bars(ir, false);
    if (ir.kind === "waterfall") return bars(ir, true);
    if (ir.kind === "tree") return tree(ir);
    if (ir.kind === "dataflow") return onlyKinds(ir, ["flows"]);
    if (ir.kind === "lifecycle") return lifecycle(ir);
    if (ir.kind === "erd") return erd(ir);
    if (ir.kind === "class") return onlyKinds(ir, ["extends", "implements"]);
    return architecture(ir);
  }

  function scene(ir) {
    var lay = layout(ir);
    if (!lay) { var bad = check(ir); return { ok: false, why: bad.errors.map(function (e) { return e.message; }).join(" "), layout: null }; }
    if (!lay.nodes.length) return { ok: false, why: "Nothing had the times or the place a picture needs.", layout: lay };
    var x2 = 1, y2 = 1;
    lay.nodes.forEach(function (n) { x2 = Math.max(x2, n.x + n.w); y2 = Math.max(y2, n.y + n.h); });
    lay.edges.forEach(function (e) { x2 = Math.max(x2, e.x1, e.x2); y2 = Math.max(y2, e.y1, e.y2); });
    /* the picture is the layout's own size (a margin of 10 around it), shrunk only past the painter's 2048 a side;
       one frame of 2048 x 2048 is 16 MB, inside the painter's memory budget */
    var M = 10, edge = (W.MeridianRender && W.MeridianRender.maxEdge) || 2048;
    var s = Math.min(1, (edge - 2 * M) / x2, (edge - 2 * M) / y2);
    function n(v) { return Math.round(v * s); }
    var ops = [];
    lay.edges.forEach(function (e) { ops.push({ op: "line", x: M + n(e.x1), y: M + n(e.y1), x2: M + n(e.x2), y2: M + n(e.y2), stroke: [79, 209, 255] }); });
    lay.nodes.forEach(function (nd) {
      ops.push({ op: "rect", x: M + n(nd.x), y: M + n(nd.y), w: Math.max(4, n(nd.w)), h: Math.max(4, n(nd.h)), fill: [16, 24, 32] });
      ops.push({ op: "text", x: M + n(nd.x) + 4, y: M + n(nd.y) + 8, text: String(nd.label), fill: [238, 241, 248] });
    });
    var cap = (W.MeridianRender && W.MeridianRender.maxOps) || 1024, why = "";
    if (ops.length > cap) {
      var names = [];
      ops.slice(cap).forEach(function (o) { var nm = String((o && o.op) || "unnamed"); if (names.indexOf(nm) < 0) names.push(nm); });
      why = "Cut to " + cap + " marks. Not drawn: " + names.join(", ") + ".";
    }
    return { ok: true, why: why, layout: lay, scene: { w: Math.ceil(x2 * s) + 2 * M, h: Math.ceil(y2 * s) + 2 * M, scale: s, bg: [4, 6, 11], ops: ops } };
  }

  function paint(ir) {
    var s = scene(ir);
    if (!s.ok) return s;
    var R = W.MeridianRender;
    if (!R || typeof R.render !== "function") return { ok: false, why: "The media painter is not on this page.", scene: s.scene, layout: s.layout };
    var pic = R.render(s.scene);
    pic.layout = s.layout;
    if (pic.ok) pic.note = (pic.note || "") + " Colours are the theme's fallbacks; the page uses the theme.";
    return pic;
  }

  /* the four shapes the Coder's map records too. A line that is none of these is not an import. */
  function importSpec(line) {
    var s = String(line || "").trim(), m;
    m = s.match(/^import\s+.*?from\s+['"]([^'"]+)['"]/);
    if (m) return m[1];
    m = s.match(/^(?:const|let|var)\s+\w+\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/);
    if (m) return m[1];
    m = s.match(/^from\s+(\S+)\s+import\b/);
    if (m) return m[1];
    m = s.match(/^import\s+([A-Za-z_][\w.]*(?:\s*,\s*[A-Za-z_][\w.]*)*)\s*(?:#.*)?$/);
    if (m) return m[1];
    return null;
  }

  function specList(spec) {
    if (/^[A-Za-z_][\w.]*(?:\s*,\s*[A-Za-z_][\w.]*)+$/.test(spec)) return spec.split(",").map(function (s) { return s.trim(); });
    return [spec];
  }

  function joinPath(dir, spec) {
    var bits = [];
    (dir ? dir + "/" + spec : spec).split("/").forEach(function (p) {
      if (p === "..") bits.pop();
      else if (p && p !== ".") bits.push(p);
    });
    return bits.join("/");
  }

  function resolve(from, spec, have) {
    var dir = from.split("/").slice(0, -1).join("/");
    var rel = spec.charAt(0) === "." ? joinPath(dir, spec) : spec;
    var names = [rel, rel + ".js", rel + ".mjs", rel + ".py", rel + "/index.js"];
    for (var i = 0; i < names.length; i++) if (have[names[i]]) return names[i];
    return null;
  }

  function cycles(ids, edges) {
    var out = {}, colour = {}, stack = [], found = [];
    ids.forEach(function (id) { out[id] = []; });
    edges.forEach(function (e) { if (out[e.from]) out[e.from].push(e.to); });
    function walk(id) {
      colour[id] = 1; stack.push(id);
      (out[id] || []).forEach(function (n) {
        if (colour[n] === 1) found.push(stack.slice(stack.indexOf(n)).concat([n]));
        else if (!colour[n]) walk(n);
      });
      stack.pop(); colour[id] = 2;
    }
    ids.forEach(function (id) { if (!colour[id]) walk(id); });
    return found;
  }

  function build(paths, links, unknown, limits, title) {
    var entities = paths.map(function (f) {
      var ev = f.line ? [{ path: f.path, line: f.line, how: "source" }] : [];
      return { id: f.path, label: f.path.split("/").pop(), evidence: ev };
    });
    var have = {};
    paths.forEach(function (f) { have[f.path] = 1; });
    var relations = [], seen = {};
    links.forEach(function (L) {
      specList(L.spec).forEach(function (spec) {
        var to = resolve(L.from, spec, have);
        if (!to || to === L.from) {
          if (!to) unknown.push({ from: L.from, spec: spec, line: L.line, why: "not a file in this map" });
          return;
        }
        var id = L.from + ">" + to + ":" + L.line;
        if (seen[id]) return;
        seen[id] = 1;
        relations.push({ id: id, from: L.from, to: to, kind: "imports", evidence: [{ path: L.from, line: L.line, how: "source" }] });
      });
    });
    var inc = {};
    relations.forEach(function (r) { inc[r.to] = inc[r.to] || {}; inc[r.to][r.from] = 1; });
    var findings = [];
    cycles(paths.map(function (f) { return f.path; }), relations).forEach(function (cyc) {
      findings.push({ code: "cycle", how: "source", text: "From the source, these import each other: " + cyc.join(" → "), ids: cyc });
    });
    Object.keys(inc).sort().forEach(function (id) {
      var n = Object.keys(inc[id]).length;
      if (n >= 3) findings.push({ code: "hub", how: "source", text: "From the source, " + n + " files import " + id + ".", ids: [id] });
    });
    return { schemaVersion: 1, kind: "architecture", title: title, producer: "coder", entities: entities, relations: relations, findings: findings, unknown: unknown, limits: limits };
  }

  function fromSources(files) {
    var paths = [], links = [];
    (files || []).forEach(function (f) {
      if (!f || !f.path) return;
      var text = String(f.text || ""), first = 0;
      paths.push({ path: f.path, line: 1 });
      text.split(/\n/).forEach(function (line, i) {
        var spec = importSpec(line);
        if (!spec) return;
        if (!first) first = i + 1;
        links.push({ from: f.path, line: i + 1, spec: spec });
      });
      if (first) paths[paths.length - 1].line = first;
    });
    var limits = [];
    if (!links.length) limits.push("No JavaScript or Python import was in these files, so no arrow is drawn.");
    return build(paths, links, [], limits, "Files");
  }

  function fromMap(text) {
    var paths = [], links = [], cur = null, sawImport = false;
    String(text || "").split(/\n/).forEach(function (line) {
      var f = line.match(/^(\S+) \((\d+) lines\)$/);
      if (f) { cur = { path: f[1], line: 1 }; paths.push(cur); return; }
      if (!cur) return;
      var im = line.match(/^  import (\d+): (.*)$/);
      if (im) { sawImport = true; links.push({ from: cur.path, line: Number(im[1]), spec: im[2].trim() }); cur.line = Number(im[1]); return; }
      var df = line.match(/^  (\d+): /);
      if (df && cur.line === 1) cur.line = Number(df[1]);
    });
    var limits = [];
    if (!sawImport) limits.push("This map lists files and definitions. It has no import line, so no arrow is drawn.");
    return build(paths, links, [], limits, "Project map");
  }

  /* a class line, or null. Python bases stay as they were written, including two. A comment is not a class. */
  function classLine(line) {
    var s = String(line || "").trim(), py, js, impl, bases, ext, other;
    py = s.match(/^class\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:/);
    if (py) {
      bases = (py[2] || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
      ext = bases.filter(function (x) { return /^[A-Za-z_]\w*$/.test(x); });
      other = bases.filter(function (x) { return !/^[A-Za-z_]\w*$/.test(x); });
      return { name: py[1], ext: ext, impl: [], other: other };
    }
    js = s.match(/^(?:export\s+)?(?:(?:public|private|protected|abstract|final|open)\s+)*class\s+([A-Za-z_]\w*)\b(?:\s+extends\s+([A-Za-z_][\w.]*))?(?:\s+implements\s+([A-Za-z_][\w.]*(?:\s*,\s*[A-Za-z_][\w.]*)*))?/);
    if (!js) return null;
    impl = js[3] ? js[3].split(",").map(function (x) { return x.trim(); }).filter(Boolean) : [];
    return { name: js[1], ext: js[2] ? [js[2]] : [], impl: impl, other: [] };
  }

  function fromClasses(files) {
    var found = [], byName = {};
    (files || []).forEach(function (f) {
      if (!f || !f.path) return;
      String(f.text || "").split(/\n/).forEach(function (line, i) {
        var c = classLine(line);
        if (!c) return;
        var id = f.path + ":" + c.name;
        found.push({ id: id, name: c.name, path: f.path, line: i + 1, ext: c.ext, impl: c.impl, other: c.other || [] });
        (byName[c.name] = byName[c.name] || []).push(id);
      });
    });
    var entities = found.map(function (c) {
      return { id: c.id, label: c.name, evidence: [{ path: c.path, line: c.line, how: "source" }] };
    });
    var relations = [], unknown = [], seen = {};
    function link(c, spec, kind) {
      var ids = byName[spec] || [];
      if (ids.length !== 1) { unknown.push({ from: c.path, spec: spec, line: c.line, why: ids.length ? "more than one class has this name" : "not a class in these files", verb: "names" }); return; }
      if (ids[0] === c.id) return;
      var id = c.id + ">" + ids[0] + ":" + kind;
      if (seen[id]) return;
      seen[id] = 1;
      relations.push({ id: id, from: c.id, to: ids[0], kind: kind, evidence: [{ path: c.path, line: c.line, how: "source" }] });
    }
    found.forEach(function (c) {
      (c.other || []).forEach(function (b) { unknown.push({ from: c.path, spec: b, line: c.line, why: "not a single class name, so it is not linked", verb: "names" }); });
      c.ext.forEach(function (b) { link(c, b, "extends"); });
      c.impl.forEach(function (b) { link(c, b, "implements"); });
    });
    var limits = [];
    if (!found.length) limits.push("No class line was in these files, so nothing is drawn.");
    return { schemaVersion: 1, kind: "class", title: "Classes", producer: "coder", entities: entities, relations: relations, unknown: unknown, limits: limits, findings: [] };
  }

  function classesFromMap(text) {
    var files = [], cur = null;
    String(text || "").split(/\n/).forEach(function (line) {
      var f = line.match(/^(\S+) \((\d+) lines\)$/);
      if (f) { cur = { path: f[1], rows: [] }; files.push(cur); return; }
      if (!cur) return;
      var df = line.match(/^  (\d+): (.*)$/);
      if (!df || !classLine(df[2])) return;
      cur.rows.push({ n: Number(df[1]), text: df[2] });
    });
    return fromClasses(files.map(function (f) {
      var lines = [], i;
      f.rows.forEach(function (row) { while (lines.length < row.n - 1) lines.push(""); lines[row.n - 1] = row.text; });
      return { path: f.path, text: lines.join("\n") };
    }));
  }

  /* a steps-sheet run. A step with no end is running only when the caller says what time it is now. */
  function fromRun(run, now) {
    var entities = [], notes = [], steps = (run && run.steps) || [];
    steps.forEach(function (s, i) {
      var id = (s && s.id) || ("s" + i);
      if (!s || typeof s.t0 !== "number") { notes.push(id + ": no start time, so it is not drawn"); return; }
      var label = s.title || s.kind || id;
      if (typeof s.end === "number" && s.end > 0 && s.end >= s.t0) {
        entities.push({ id: id, label: label, t0: s.t0, t1: s.end, state: s.cut ? "waiting" : s.ok === false ? "failed" : s.ok === true ? "done" : "" });
      } else if (typeof now === "number" && now >= s.t0) {
        entities.push({ id: id, label: label, t0: s.t0, t1: now, state: "running" });
      } else notes.push(id + ": still running, no end was given");
    });
    if (!entities.length && !notes.length) notes.push("No step with a start time, so nothing is drawn.");
    var title = run && run.engine ? run.engine + (run.title ? ": " + run.title : "") : "Work";
    return { schemaVersion: 1, kind: "timeline", title: title, producer: (run && run.engine) || "steps", entities: entities, relations: [], unknown: [], findings: [], limits: notes };
  }

  /* lines a station already wrote, in the order it wrote them. No times are added. */
  function fromWork(log) {
    var entities = [];
    (log || []).forEach(function (row, i) {
      if (!row) return;
      var label = row.line || row.label;
      if (!label) return;
      entities.push({ id: "w" + i, label: String(label).slice(0, 80), order: typeof row.order === "number" ? row.order : i, state: row.state || "" });
    });
    var limits = entities.length ? [] : ["No work line was written, so nothing is drawn."];
    return { schemaVersion: 1, kind: "workflow", title: "Work", producer: "media", entities: entities, relations: [], unknown: [], findings: [], limits: limits };
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function evidenceOf(ir, id) {
    var e = (ir.entities || []).filter(function (x) { return x.id === id; })[0];
    var lines = (e && e.evidence || []).map(function (ev) { return (ev.how === "authored" ? "Written, not read: " : "From the source: ") + (ev.path || "") + (typeof ev.line === "number" ? ":" + ev.line : ""); });
    (ir.relations || []).forEach(function (r) {
      if (r.from !== id && r.to !== id) return;
      (r.evidence || []).forEach(function (ev) { lines.push((ev.how === "authored" ? "Written, not read: " : "From the source: ") + r.from + " → " + r.to + " " + (ev.path || "") + ":" + ev.line); });
    });
    return lines;
  }

  function html(ir) {
    if (!ir) return '<p class="mdg-note">Nothing to draw yet. Nothing was invented.</p>';
    var c = check(ir);
    if (!c.ok) return '<p class="mdg-note">' + esc(c.errors.map(function (e) { return e.message; }).join(" ")) + "</p>";
    var lay = layout(ir), pic = scene(ir);
    var note = (ir.limits || []).concat((ir.unknown || []).map(function (u) { return u.from + ":" + u.line + " " + (u.verb || "imports") + " " + u.spec + " (" + u.why + ")"; })).concat((ir.findings || []).map(function (f) { return f.text; })).concat(lay.skipped.map(function (s) { return s.id + ": " + s.why; }));
    if (pic.why) note.unshift(pic.why);
    var world = "";
    lay.edges.forEach(function (e) {
      var dx = e.x2 - e.x1, dy = e.y2 - e.y1, len = Math.max(1, Math.sqrt(dx * dx + dy * dy)), ang = Math.atan2(dy, dx) * 180 / Math.PI;
      world += '<i class="mdg-e" data-from="' + esc(e.from) + '" data-to="' + esc(e.to) + '" style="left:' + e.x1 + "px;top:" + e.y1 + "px;width:" + len + "px;transform:rotate(" + ang + 'deg)"></i>';
    });
    lay.nodes.forEach(function (n) {
      var ev = evidenceOf(ir, n.id).join("\n");
      world += '<button type="button" class="mdg-n' + (n.state ? " is-" + esc(n.state) : "") + '" style="left:' + n.x + "px;top:" + n.y + "px;width:" + n.w + "px;height:" + n.h + 'px" data-ev="' + esc(ev) + '">' + esc(n.label) + (n.fields && n.fields.length ? "<small>" + esc(n.fields.join(", ")) + "</small>" : "") + "</button>";
    });
    var w = 32, h = 32;
    lay.nodes.forEach(function (n) { w = Math.max(w, n.x + n.w + 16); h = Math.max(h, n.y + n.h + 16); });
    return (note.length ? '<p class="mdg-note">' + esc(note.join(" · ")) + "</p>" : "") + '<div class="mdg-view"><div class="mdg-world" style="width:' + w + "px;height:" + h + 'px">' + world + "</div></div>";
  }

  /* the diagram's picture through Android's share sheet (front/shell ShareOut): drawn by the painter, as a PNG */
  function share(ir) {
    if (!W.MeridianShareOut || typeof W.MeridianShareOut.file !== "function") return "Sharing works in the app, through Android's share sheet.";
    var pic = paint(ir);
    if (!pic || !pic.ok || !pic.png) return (pic && pic.why) || "The picture could not be drawn.";
    var name = String((ir && ir.title) || "diagram").slice(0, 60) + ".png";   /* ShareOut makes it a plain file name */
    return String(W.MeridianShareOut.file(name, "image/png", String(pic.png).replace(/^data:[^,]*,/, "")));
  }

  function open(ir) {
    if (typeof document === "undefined") return { ok: false, why: "no page" };
    var old = document.getElementById("mdg"); if (old) old.remove();
    if (!document.getElementById("mdg-css")) {
      var css = document.createElement("style"); css.id = "mdg-css";
      css.textContent = "#mdg{position:fixed;z-index:2147483100;left:12px;right:12px;top:12px;bottom:12px;display:flex;flex-direction:column;gap:8px;padding:12px;background:var(--th-bg,var(--mf-bg,#04060b));color:var(--th-text,#eef1f8);border:1px solid var(--th-accent,#4fd1ff);overflow:auto}"
        + "#mdg .mdg-bar{display:flex;gap:8px;align-items:center}#mdg button{background:transparent;color:inherit;border:1px solid var(--th-accent,#4fd1ff);padding:4px 8px}"
        + "#mdg .mdg-note{margin:0;color:var(--th-muted,#7b88a1);font-size:13px}#mdg .mdg-view{position:relative;flex:1;overflow:hidden;touch-action:none}"
        + "#mdg .mdg-world{position:absolute;left:0;top:0;transform-origin:0 0}#mdg .mdg-n{position:absolute;overflow:hidden;text-align:left;font-size:12px}"
        + "#mdg .mdg-e{position:absolute;height:0;border-top:1px solid var(--th-accent,#4fd1ff);transform-origin:0 0}#mdg .mdg-ev{white-space:pre-wrap;font-size:13px}";
      document.head.appendChild(css);
    }
    var root = document.createElement("div"); root.id = "mdg";
    var title = ir && ir.title ? ir.title : "Diagram";
    root.innerHTML = '<div class="mdg-bar"><b>' + esc(title) + '</b><button type="button" data-z="1">+</button><button type="button" data-z="-1">−</button><button type="button" data-share="1">Share</button><button type="button" data-x="1">Close</button></div>' + html(ir) + '<p class="mdg-ev"></p>';
    document.body.appendChild(root);
    var world = root.querySelector(".mdg-world"), view = root.querySelector(".mdg-view"), z = 1, ox = 0, oy = 0;
    function place() { if (world) world.style.transform = "translate(" + ox + "px," + oy + "px) scale(" + z + ")"; }
    root.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!b) return;
      if (b.getAttribute("data-x")) { root.remove(); return; }
      if (b.getAttribute("data-share")) { var sb = root.querySelector(".mdg-ev"); var said = share(ir); if (sb) sb.textContent = said === "ok" ? "" : said; return; }
      if (b.getAttribute("data-z")) { z = Math.max(0.4, Math.min(2.5, z + Number(b.getAttribute("data-z")) * 0.2)); place(); return; }
      var box = root.querySelector(".mdg-ev"); if (box) box.textContent = b.getAttribute("data-ev") || "";
    });
    if (view) {
      var drag = null;
      view.addEventListener("pointerdown", function (ev) { if (ev.target && ev.target.closest && ev.target.closest(".mdg-n")) return; drag = { x: ev.clientX, y: ev.clientY, ox: ox, oy: oy }; });
      view.addEventListener("pointermove", function (ev) { if (!drag) return; ox = drag.ox + ev.clientX - drag.x; oy = drag.oy + ev.clientY - drag.y; place(); });
      view.addEventListener("pointerup", function () { drag = null; });
    }
    return { ok: true };
  }

  W.MeridianDiagram = { check: check, layout: layout, scene: scene, paint: paint, fromSources: fromSources, fromMap: fromMap, fromClasses: fromClasses, classesFromMap: classesFromMap, fromRun: fromRun, fromWork: fromWork, importSpec: importSpec, html: html, open: open, share: share };
})(typeof window === "undefined" ? globalThis : window);
