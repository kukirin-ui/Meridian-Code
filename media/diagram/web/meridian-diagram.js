/* A diagram of facts already in hand. It does not paint: MeridianRender does, when the diagram fits.
   MeridianDiagram.check(ir) -> { ok, errors }
   MeridianDiagram.layout(ir) -> { nodes, edges, skipped } or null when check failed
   MeridianDiagram.scene(ir) -> { ok, scene, why, layout }
   MeridianDiagram.paint(ir) -> the painter's picture, or why there is none
   MeridianDiagram.fromSources(files) -> ir from text the caller holds (JavaScript and Python imports only)
   MeridianDiagram.fromMap(text) -> ir from the Coder's map
   MeridianDiagram.open(ir) -> the sheet on the page; open(null) when there is no map yet */
(function (W) {
  "use strict";
  if (W.MeridianDiagram) return;
  var TYPES = ["architecture", "workflow", "sequence", "timeline", "waterfall", "tree"];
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

  function layout(ir) {
    var c = check(ir);
    if (!c.ok) return null;
    if (ir.kind === "workflow") return workflow(ir);
    if (ir.kind === "sequence") return sequence(ir);
    if (ir.kind === "timeline") return bars(ir, false);
    if (ir.kind === "waterfall") return bars(ir, true);
    if (ir.kind === "tree") return tree(ir);
    return architecture(ir);
  }

  function scene(ir) {
    var lay = layout(ir);
    if (!lay) { var bad = check(ir); return { ok: false, why: bad.errors.map(function (e) { return e.message; }).join(" "), layout: null }; }
    if (!lay.nodes.length) return { ok: false, why: "Nothing had the times or the place a picture needs.", layout: lay };
    var x2 = 1, y2 = 1;
    lay.nodes.forEach(function (n) { x2 = Math.max(x2, n.x + n.w); y2 = Math.max(y2, n.y + n.h); });
    lay.edges.forEach(function (e) { x2 = Math.max(x2, e.x1, e.x2); y2 = Math.max(y2, e.y1, e.y2); });
    var s = Math.min(300 / x2, 300 / y2);
    function n(v) { return Math.round(v * s); }
    var ops = [];
    lay.edges.forEach(function (e) { ops.push({ op: "line", x: n(e.x1), y: n(e.y1), x2: n(e.x2), y2: n(e.y2), stroke: [79, 209, 255] }); });
    lay.nodes.forEach(function (nd) {
      ops.push({ op: "rect", x: n(nd.x), y: n(nd.y), w: Math.max(4, n(nd.w)), h: Math.max(4, n(nd.h)), fill: [16, 24, 32] });
      ops.push({ op: "text", x: n(nd.x) + 4, y: n(nd.y) + 8, text: String(nd.label).slice(0, 12), fill: [238, 241, 248] });
    });
    if (ops.length > 64) return { ok: false, why: "The painter stops at 64 marks (" + ops.length + " here). The page still shows the diagram.", layout: lay };
    return { ok: true, why: "", layout: lay, scene: { w: 320, h: 320, bg: [4, 6, 11], ops: ops } };
  }

  function paint(ir) {
    var s = scene(ir);
    if (!s.ok) return s;
    var R = W.MeridianRender;
    if (!R || typeof R.render !== "function") return { ok: false, why: "The media painter is not on this page.", scene: s.scene, layout: s.layout };
    var pic = R.render(s.scene);
    pic.layout = s.layout;
    if (pic.ok) pic.note = (pic.note || "") + " Letters are the painter's own capitals. Colours are the theme's fallbacks; the page uses the theme.";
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
    if (!ir) return '<p class="mdg-note">No map yet. Start the Coder once, then Diagram uses that map. Nothing was invented.</p>';
    var c = check(ir);
    if (!c.ok) return '<p class="mdg-note">' + esc(c.errors.map(function (e) { return e.message; }).join(" ")) + "</p>";
    var lay = layout(ir), pic = scene(ir);
    var note = (ir.limits || []).concat((ir.unknown || []).map(function (u) { return u.from + ":" + u.line + " imports " + u.spec + " (" + u.why + ")"; })).concat((ir.findings || []).map(function (f) { return f.text; })).concat(lay.skipped.map(function (s) { return s.id + ": " + s.why; }));
    if (!pic.ok) note.unshift(pic.why);
    var world = "";
    lay.edges.forEach(function (e) {
      var dx = e.x2 - e.x1, dy = e.y2 - e.y1, len = Math.max(1, Math.sqrt(dx * dx + dy * dy)), ang = Math.atan2(dy, dx) * 180 / Math.PI;
      world += '<i class="mdg-e" data-from="' + esc(e.from) + '" data-to="' + esc(e.to) + '" style="left:' + e.x1 + "px;top:" + e.y1 + "px;width:" + len + "px;transform:rotate(" + ang + 'deg)"></i>';
    });
    lay.nodes.forEach(function (n) {
      var ev = evidenceOf(ir, n.id).join("\n");
      world += '<button type="button" class="mdg-n' + (n.state ? " is-" + esc(n.state) : "") + '" style="left:' + n.x + "px;top:" + n.y + "px;width:" + n.w + "px;height:" + n.h + 'px" data-ev="' + esc(ev) + '">' + esc(n.label) + "</button>";
    });
    var w = 32, h = 32;
    lay.nodes.forEach(function (n) { w = Math.max(w, n.x + n.w + 16); h = Math.max(h, n.y + n.h + 16); });
    return (note.length ? '<p class="mdg-note">' + esc(note.join(" · ")) + "</p>" : "") + '<div class="mdg-view"><div class="mdg-world" style="width:' + w + "px;height:" + h + 'px">' + world + "</div></div>";
  }

  function open(ir) {
    if (typeof document === "undefined") return { ok: false, why: "no page" };
    var old = document.getElementById("mdg"); if (old) old.remove();
    if (!document.getElementById("mdg-css")) {
      var css = document.createElement("style"); css.id = "mdg-css";
      css.textContent = "#mdg{position:fixed;z-index:40;left:12px;right:12px;top:12px;bottom:12px;display:flex;flex-direction:column;gap:8px;padding:12px;background:var(--th-bg,var(--mf-bg,#04060b));color:var(--th-text,#eef1f8);border:1px solid var(--th-accent,#4fd1ff);overflow:auto}"
        + "#mdg .mdg-bar{display:flex;gap:8px;align-items:center}#mdg button{background:transparent;color:inherit;border:1px solid var(--th-accent,#4fd1ff);padding:4px 8px}"
        + "#mdg .mdg-note{margin:0;color:var(--th-muted,#7b88a1);font-size:13px}#mdg .mdg-view{position:relative;flex:1;overflow:hidden;touch-action:none}"
        + "#mdg .mdg-world{position:absolute;left:0;top:0;transform-origin:0 0}#mdg .mdg-n{position:absolute;overflow:hidden;text-align:left;font-size:12px}"
        + "#mdg .mdg-e{position:absolute;height:0;border-top:1px solid var(--th-accent,#4fd1ff);transform-origin:0 0}#mdg .mdg-ev{white-space:pre-wrap;font-size:13px}";
      document.head.appendChild(css);
    }
    var root = document.createElement("div"); root.id = "mdg";
    var title = ir && ir.title ? ir.title : "Diagram";
    root.innerHTML = '<div class="mdg-bar"><b>' + esc(title) + '</b><button type="button" data-z="1">+</button><button type="button" data-z="-1">−</button><button type="button" data-x="1">Close</button></div>' + html(ir) + '<p class="mdg-ev"></p>';
    document.body.appendChild(root);
    var world = root.querySelector(".mdg-world"), view = root.querySelector(".mdg-view"), z = 1, ox = 0, oy = 0;
    function place() { if (world) world.style.transform = "translate(" + ox + "px," + oy + "px) scale(" + z + ")"; }
    root.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!b) return;
      if (b.getAttribute("data-x")) { root.remove(); return; }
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

  W.MeridianDiagram = { check: check, layout: layout, scene: scene, paint: paint, fromSources: fromSources, fromMap: fromMap, importSpec: importSpec, html: html, open: open };
})(typeof window === "undefined" ? globalThis : window);
