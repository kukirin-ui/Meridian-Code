/* A diagram of facts already in hand. MeridianRender paints it. Past the painter's budget the page still shows the diagram, and the note names the cut.
   MeridianDiagram.check(ir) -> { ok, errors }
   MeridianDiagram.layout(ir) -> { nodes, edges, skipped } or null when check failed
   MeridianDiagram.scene(ir) -> { ok, scene, why, layout }
   MeridianDiagram.paint(ir) -> the painter's picture, or why there is none
   MeridianDiagram.fromSources(files) -> ir from text the caller holds (JavaScript and Python imports only)
   MeridianDiagram.fromMap(text) -> ir from the Coder's map
   MeridianDiagram.fromClasses(files) / classesFromMap(text) -> class lines already in that text
   MeridianDiagram.fromRun(run, now) -> one work-steps run; no end is invented
   MeridianDiagram.fromLadder(run, now, { open, engine }) -> the same run as its branches: what was tried, in which stage,
     what each try ended with and why, the engine a step went to, and the one that passed; only from what the run recorded
   MeridianDiagram.fromText(text, { title, path }) -> a text's own headings as an outline, with what stands under each
   MeridianDiagram.fromWork(log) -> lines already written, in the order they were written
   MeridianDiagram.open(ir, o) -> the sheet on the page; open(null) when there is nothing to draw. It pans, pinches, zooms
     on a double tap and goes back with Reset. o: { views: [{ id, label, make(open) -> ir }], onCard(id) -> { title, body },
     onAct(id), onClose }. It answers { ok, update(ir?), close(), root }: update draws only what changed, and nothing
     while the page is hidden
   MeridianDiagram.back() -> Android's Back: closes what is open on top (the panel, then the sheet); true when it did
   MeridianDiagram.text(ir) / mermaid(ir) / picture(ir) -> the diagram as words, as Mermaid text, as { png, svg } */
(function (W) {
  "use strict";
  if (W.MeridianDiagram) return;
  var TYPES = ["architecture", "workflow", "sequence", "timeline", "waterfall", "tree", "dataflow", "lifecycle", "erd", "class", "ladder", "engines"];
  var NW = 112, NH = 36, MAXW = 200, LH = 15, F = 12;

  /* the width a text needs at a size: one table, no page measured, so the same facts land in the same places everywhere */
  function textW(t, size) {
    var n = 0, i, c;
    t = String(t || "");
    for (i = 0; i < t.length; i++) { c = t.charCodeAt(i); n += c > 0x2e80 ? 1 : 0.6; }
    return n * (size || F);
  }
  /* a text in lines of at most px pixels: broken at spaces, a longer word inside; past max lines the last one ends in "…"
     (the panel has the whole text) */
  function wrap(t, px, size, max) {
    var out = [], line = "";
    function push(x) { out.push(x); }
    String(t == null ? "" : t).replace(/\s+/g, " ").trim().split(" ").forEach(function (w) {
      while (textW(w, size) > px) {
        var room = line ? px - textW(line + " ", size) : px, k = 0;
        if (line && room < px / 2) { push(line); line = ""; continue; }
        while (k < w.length && textW(w.slice(0, k + 1), size) <= room) k++;
        k = Math.max(1, k); push(line ? line + " " + w.slice(0, k) : w.slice(0, k)); line = ""; w = w.slice(k);
      }
      if (!w) return;
      if (line && textW(line + " " + w, size) > px) { push(line); line = w; } else line = line ? line + " " + w : w;
    });
    if (line || !out.length) push(line);
    if (max && out.length > max) { out = out.slice(0, max); while (textW(out[max - 1] + "…", size) > px) out[max - 1] = out[max - 1].slice(0, -1); out[max - 1] += "…"; }
    return out;
  }
  function fieldsOf(e) { return (e.fields || []).map(function (f) { return typeof f === "string" ? f : f && f.name; }).filter(Boolean).map(String); }
  function sizeOf(e) {
    var lines = wrap(e.label || e.id, MAXW - 16, F, 5), w = NW;
    fieldsOf(e).forEach(function (f) { w = Math.max(w, Math.ceil(textW(f, F)) + 16); });
    lines.forEach(function (l) { w = Math.max(w, Math.ceil(textW(l, F)) + 16); });
    var fs = fieldsOf(e);
    return { lines: lines, w: Math.min(fs.length ? 240 : MAXW, w), h: Math.max(NH, lines.length * LH + 12) + fs.length * 14 };
  }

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

  function node(e, x, y, z) {
    z = z || sizeOf(e);
    var n = { id: e.id, label: String(e.label || e.id), x: Math.round(x), y: Math.round(y), w: z.w, h: z.h, state: e.state || "", lines: z.lines.map(function (l) { return { s: l, size: F }; }) };
    if (e.shape) n.shape = e.shape;
    var fs = fieldsOf(e);
    if (fs.length) { n.fields = fs; n.lines = n.lines.map(function (l) { return { s: l.s, size: F, bold: true }; }).concat(fs.map(function (f) { return { s: wrap(f, z.w - 16, F, 1)[0], size: F, tone: "muted", lh: 14 }; })); }
    return n;
  }

  /* an arrow leaves and enters by the sides that face each other; one that goes back up is moved aside, so two arrows
     between the same boxes do not lie on each other; one to itself is a loop at the side */
  function ends(a, b) {
    if (a === b) return [[a.x + a.w, a.y + 8], [a.x + a.w + 14, a.y + 8], [a.x + a.w + 14, a.y + a.h - 8], [a.x + a.w, a.y + a.h - 8]];
    if (b.y >= a.y + a.h) return [[a.x + a.w / 2, a.y + a.h], [b.x + b.w / 2, b.y]];
    if (b.y + b.h <= a.y) return [[a.x + a.w / 2 + 14, a.y], [b.x + b.w / 2 + 14, b.y + b.h]];
    if (b.x >= a.x) return [[a.x + a.w, a.y + a.h / 2], [b.x, b.y + b.h / 2]];
    return [[a.x, a.y + a.h / 2 + 7], [b.x + b.w, b.y + b.h / 2 + 7]];
  }
  function edge(r, pts) {
    var a = pts[0], b = pts[pts.length - 1], e = { id: r.id || (r.from + ">" + r.to), from: r.from, to: r.to, x1: a[0], y1: a[1], x2: b[0], y2: b[1], pts: pts };
    if (r.label) e.label = String(r.label);
    if (r.dash) e.dash = true;
    if (r.state) e.state = r.state;
    if (r.plain) e.plain = true;
    if (r.both) e.both = true;
    return e;
  }
  function edgeGeom(nodes, relations) {
    var at = {}, out = [];
    nodes.forEach(function (n) { at[n.id] = n; });
    (relations || []).forEach(function (r) { if (at[r.from] && at[r.to]) out.push(edge(r, ends(at[r.from], at[r.to]))); });
    return out;
  }

  /* ranks from top to bottom (dir "LR": from left to right). In a rank a box stands near the ones that lead to it; a rank
     of more than four is broken into rows, so a phone shows it without a mile to pan */
  /* cluster-aware layout for Mermaid subgraphs (including nested ones):
     each group is laid out as a self-contained framed block, so no non-member box
     can ever fall inside a group's frame and child frames sit strictly inside parents. */
  function groupedArchitecture(ir) {
    var flow = (ir.relations || []).map(function (r) { return r.kind === "extends" || r.kind === "implements" || r.up ? { from: r.to, to: r.from } : r; });
    var lr = ir.dir === "LR" || ir.dir === "RL", PER = 4;
    var gap = 28 + (ir.relations || []).reduce(function (n, r) { return Math.max(n, r.label ? wrap(r.label, 130, F, 3).length * LH : 0); }, 0);
    var TITLE_H = 26, PAD_X = 14, PAD_TOP = TITLE_H + 10, PAD_BOT = 14;
    var gById = {}, gList = (ir.groups || []).slice();
    gList.forEach(function (g) { gById[g.id] = g; });
    /* innermost group owning each entity (highest depth) */
    var owner = {};
    byId(ir.entities).forEach(function (e) { owner[e.id] = null; });
    gList.slice().sort(function (a, b) { return (a.depth || 0) - (b.depth || 0); }).forEach(function (g) {
      (g.members || []).forEach(function (eid) { if (Object.prototype.hasOwnProperty.call(owner, eid)) owner[eid] = g.id; });
    });
    var directEnts = { "": [] }, directGroups = { "": [] };
    gList.forEach(function (g) { directEnts[g.id] = []; directGroups[g.id] = []; });
    byId(ir.entities).forEach(function (e) { var p = owner[e.id] && gById[owner[e.id]] ? owner[e.id] : ""; directEnts[p].push(e); });
    gList.forEach(function (g) { var p = g.parent && gById[g.parent] ? g.parent : ""; directGroups[p].push(g); });

    /* climb from an entity id to the direct child item of container cid (or null if outside) */
    function climb(eid, cid) {
      var cur = owner[eid] && gById[owner[eid]] ? owner[eid] : "";
      if (cur === cid) return eid;
      while (cur && cur !== cid) {
        var pg = gById[cur].parent && gById[gById[cur].parent] ? gById[cur].parent : "";
        if (pg === cid) return cur;
        cur = pg;
      }
      return null;
    }

    function placeContainer(cid) {
      var items = [];
      (directEnts[cid] || []).forEach(function (e) { items.push({ kind: "node", id: e.id, e: e, z: sizeOf(e) }); });
      (directGroups[cid] || []).forEach(function (g) {
        var sub = placeContainer(g.id);
        if (!sub.nodes.length) return;
        items.push({ kind: "group", id: g.id, g: g, sub: sub, z: { w: sub.w, h: sub.h } });
      });
      if (!items.length) return { w: 0, h: 0, nodes: [], groups: [] };
      var induced = [], seen = {};
      flow.forEach(function (r) {
        var a = climb(r.from, cid), b = climb(r.to, cid);
        if (!a || !b || a === b) return;
        var k = a + "->" + b;
        if (!seen[k]) { seen[k] = 1; induced.push({ from: a, to: b }); }
      });
      var rank = rankOf(items, induced), by = [], pos = {}, inc = {}, rows = [];
      induced.forEach(function (r) { (inc[r.to] = inc[r.to] || []).push(r.from); });
      items.sort(function (a, b) { return a.id < b.id ? -1 : 1; }).forEach(function (it) { var r = rank[it.id] || 0; (by[r] = by[r] || []).push(it); });
      by.forEach(function (list) {
        if (!list) return;
        var mean = {};
        list.forEach(function (it, i) { var ps = (inc[it.id] || []).filter(function (p) { return pos[p] != null; }); mean[it.id] = ps.length ? ps.reduce(function (n, p) { return n + pos[p]; }, 0) / ps.length : i; });
        list.sort(function (a, b) { return mean[a.id] - mean[b.id] || (a.id < b.id ? -1 : 1); });
        list.forEach(function (it, i) { pos[it.id] = i; });
        for (var i = 0; i < list.length; i += PER) rows.push(list.slice(i, i + PER));
      });
      function across(row) { return row.reduce(function (n, it) { return n + (lr ? it.z.h + 20 : it.z.w + 24); }, lr ? -20 : -24); }
      var widest = rows.reduce(function (m, row) { return Math.max(m, across(row)); }, 0);
      var at = 0, outNodes = [], outGroups = [];
      rows.forEach(function (row) {
        var c = Math.round((widest - across(row)) / 2), deep = 0;
        row.forEach(function (it) {
          var ix = lr ? at : c, iy = lr ? c : at;
          if (it.kind === "node") {
            outNodes.push(node(it.e, ix, iy, it.z));
          } else {
            it.sub.nodes.forEach(function (nd) { nd.x += ix + PAD_X; nd.y += iy + PAD_TOP; outNodes.push(nd); });
            it.sub.groups.forEach(function (fg) { fg.x += ix + PAD_X; fg.y += iy + PAD_TOP; outGroups.push(fg); });
            outGroups.push({ id: it.g.id, key: it.g.key, title: it.g.title, depth: it.g.depth || 0, x: ix, y: iy, w: it.sub.w, h: it.sub.h, titleH: TITLE_H, members: (it.g.members || []).slice() });
          }
          c += lr ? it.z.h + 20 : it.z.w + 24;
          deep = Math.max(deep, lr ? it.z.w : it.z.h);
        });
        at += deep + (lr ? gap + 12 : gap);
      });
      var maxX = 0, maxY = 0;
      outNodes.forEach(function (nd) { maxX = Math.max(maxX, nd.x + nd.w); maxY = Math.max(maxY, nd.y + nd.h); });
      outGroups.forEach(function (fg) { maxX = Math.max(maxX, fg.x + fg.w); maxY = Math.max(maxY, fg.y + fg.h); });
      if (cid === "") return { w: maxX, h: maxY, at: at, nodes: outNodes, groups: outGroups };
      var gw = Math.max(maxX + 2 * PAD_X, Math.ceil(textW(gById[cid].title || "", F) + 2 * PAD_X + 16));
      var gh = PAD_TOP + maxY + PAD_BOT;
      return { w: gw, h: gh, at: at, nodes: outNodes, groups: outGroups };
    }

    var root = placeContainer("");
    if (lr && root.w + 32 > 620 && !ir.wide) return groupedArchitecture(Object.assign({}, ir, { dir: ir.dir === "RL" ? "BT" : "TB" }));
    root.nodes.forEach(function (nd) { nd.x += 16; nd.y += 16; });
    root.groups.forEach(function (fg) { fg.x += 16; fg.y += 16; });
    if (ir.dir === "RL" || ir.dir === "BT") {
      var end = (lr ? root.w : root.h) + 32;
      root.nodes.forEach(function (n) { if (lr) n.x = end - n.x - n.w; else n.y = end - n.y - n.h; });
      root.groups.forEach(function (fg) { if (lr) fg.x = end - fg.x - fg.w; else fg.y = end - fg.y - fg.h; });
    }
    root.nodes.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    root.groups.sort(function (a, b) { return a.depth - b.depth || (a.id < b.id ? -1 : 1); });
    return { nodes: root.nodes, edges: edgeGeom(root.nodes, ir.relations), groups: root.groups, skipped: [] };
  }

  function architecture(ir) {
    if (ir.groups && ir.groups.length) return groupedArchitecture(ir);
    /* what is extended stands over what extends it */
    var flow = (ir.relations || []).map(function (r) { return r.kind === "extends" || r.kind === "implements" || r.up ? { from: r.to, to: r.from } : r; });
    var rank = rankOf(ir.entities, flow), by = [], pos = {}, inc = {}, lr = ir.dir === "LR" || ir.dir === "RL", PER = 4, rows = [], nodes = [];
    var gap = 28 + (ir.relations || []).reduce(function (n, r) { return Math.max(n, r.label ? wrap(r.label, 130, F, 3).length * LH : 0); }, 0);
    flow.forEach(function (r) { (inc[r.to] = inc[r.to] || []).push(r.from); });
    byId(ir.entities).forEach(function (e) { var r = rank[e.id] || 0; (by[r] = by[r] || []).push(e); });
    by.forEach(function (list) {
      if (!list) return;
      var mean = {};
      list.forEach(function (e, i) { var ps = (inc[e.id] || []).filter(function (p) { return pos[p] != null; }); mean[e.id] = ps.length ? ps.reduce(function (n, p) { return n + pos[p]; }, 0) / ps.length : i; });
      list.sort(function (a, b) { return mean[a.id] - mean[b.id] || (a.id < b.id ? -1 : 1); });
      list.forEach(function (e, i) { pos[e.id] = i; });
      for (var i = 0; i < list.length; i += PER) rows.push(list.slice(i, i + PER).map(function (e) { return { e: e, z: sizeOf(e) }; }));
    });
    function across(row) { return row.reduce(function (n, c) { return n + (lr ? c.z.h + 20 : c.z.w + 24); }, lr ? -20 : -24); }
    var widest = rows.reduce(function (m, row) { return Math.max(m, across(row)); }, 0), at = 16;
    rows.forEach(function (row) {
      var c = 16 + Math.round((widest - across(row)) / 2), deep = 0;
      row.forEach(function (b) {
        nodes.push(lr ? node(b.e, at, c, b.z) : node(b.e, c, at, b.z));
        c += lr ? b.z.h + 20 : b.z.w + 24; deep = Math.max(deep, lr ? b.z.w : b.z.h);
      });
      at += deep + (lr ? gap + 12 : gap);
    });
    /* a row from left to right that is wider than a phone and a half is drawn from top to bottom instead: the same arrows */
    if (lr && at > 620 && !ir.wide) return architecture(Object.assign({}, ir, { dir: ir.dir === "RL" ? "BT" : "TB" }));
    if (ir.dir === "RL" || ir.dir === "BT") { var end = at - (lr ? gap + 12 : gap) + 16; nodes.forEach(function (n) { if (lr) n.x = end - n.x - n.w; else n.y = end - n.y - n.h; }); }
    nodes.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    return { nodes: nodes, edges: edgeGeom(nodes, ir.relations), skipped: [] };
  }

  /* boxes one after the other, from left to right */
  function inRow(list, relations, skipped) {
    var x = 16, nodes = [], last = null;
    list.forEach(function (p) {
      if (last && last.n === p.n) { last.y += last.h + 12; } else last = { n: p.n, x: last ? last.right + 28 : x, y: 24, right: 0, h: 0 };
      var z = sizeOf(p.e), nd = node(p.e, last.x, last.y, z);
      last.h = z.h; last.right = Math.max(last.right, last.x + z.w); nodes.push(nd);
    });
    return { nodes: nodes, edges: edgeGeom(nodes, relations), skipped: skipped || [] };
  }

  function workflow(ir) {
    var rank = rankOf(ir.entities, ir.relations);
    return inRow(byId(ir.entities).map(function (e) { return { e: e, n: typeof e.order === "number" ? e.order : (rank[e.id] || 0) }; }).sort(function (a, b) { return a.n - b.n; }), ir.relations);
  }

  function sequence(ir) {
    var people = byId(ir.entities), col = {}, skipped = [], z = {}, xs = {}, x = 16, head = NH;
    people.forEach(function (e, i) { col[e.id] = typeof e.col === "number" ? e.col : i; z[e.id] = sizeOf(e); head = Math.max(head, z[e.id].h); });
    people.sort(function (a, b) { return col[a.id] - col[b.id]; }).forEach(function (e) { xs[e.id] = x; x += Math.max(z[e.id].w, NW) + 48; });
    var nodes = byId(ir.entities).map(function (e) { return node(e, xs[e.id], 16, z[e.id]); }), at = {};
    nodes.forEach(function (n) { at[n.id] = n; n.h = head; });
    var msgs = (ir.relations || []).filter(function (r) { return typeof r.order === "number"; });
    (ir.relations || []).forEach(function (r) { if (typeof r.order !== "number") skipped.push({ id: r.id || (r.from + ">" + r.to), why: "no order, so it is not placed" }); });
    msgs.sort(function (a, b) { return a.order - b.order; });
    var y = 16 + head + 18, words = [], edges = [], frames = [], notes = [];
    msgs.forEach(function (r) {
      var a = at[r.from], b = at[r.to];
      if (!a || !b) return;
      /* a block's name (loop, alt …) across the whole width, a note over the ones it is about: words, not arrows */
      if (r.frame) { frames.push({ y: y }); wrap(r.label, x - 60, F, 2).forEach(function (l) { words.push({ s: l, x: 20, y: y + 5, size: F, tone: "accent" }); y += LH; }); y += 12; return; }
      if (r.note) {
        var x1 = Math.min(a.x, b.x), x2 = Math.max(a.x + a.w, b.x + b.w), nl = wrap(r.label, Math.max(NW, x2 - x1) - 12, F, 5);
        notes.push({ x: x1, y: y, w: x2 - x1, h: nl.length * LH + 8 }); nl.forEach(function (l) { words.push({ s: l, x: x1 + 6, y: y + 4, size: F, tone: "text", on: true }); y += LH; }); y += 18; return;
      }
      var ax = a.x + a.w / 2, bx = b.x + b.w / 2, self = a === b, span = self ? MAXW : Math.max(NW, Math.abs(bx - ax) - 16), ls = r.label ? wrap(r.label, span, F, 4) : [];
      ls.forEach(function (l) { words.push({ s: l, x: self ? ax + 8 : Math.round((ax + bx) / 2 - textW(l, F) / 2), y: y, size: F, tone: "text" }); y += LH; });
      y += 4;
      var one = Object.assign({}, r); delete one.label; delete one.plain;
      edges.push(edge(one, self ? [[ax, y], [ax + 26, y], [ax + 26, y + 12], [ax, y + 12]] : [[ax, y], [bx, y]]));
      y += self ? 30 : 20;
    });
    /* each one's lifeline, under the messages */
    var lines = nodes.map(function (n) { return { x: n.x + n.w / 2, y1: n.y + n.h, y2: y }; });
    return { nodes: nodes, edges: edges, skipped: skipped, words: words, notes: notes, frames: frames.map(function (f) { return { x: 12, y: f.y, w: x - 48 }; }), lifelines: msgs.length ? lines : [] };
  }

  /* a length of time in words. days: whole days (a plan), else milliseconds */
  function span_(d, ir) { var n = Math.round(d / 864e5 * 10) / 10; return ir && ir.unit === "day" && n >= 1 ? n + (n === 1 ? " day" : " days") : took(d); }
  function took(ms) { ms = Math.max(0, Math.round(ms)); if (ms >= 36e5) return Math.floor(ms / 36e5) + " h" + (ms % 36e5 >= 6e4 ? " " + Math.round((ms % 36e5) / 6e4) + " min" : ""); return ms < 1000 ? ms + " ms" : ms < 60000 ? (Math.round(ms / 100) / 10) + " s" : Math.floor(ms / 60000) + " min " + Math.round((ms % 60000) / 1000) + " s"; }
  function toneOf(state) { return { done: "ok", passed: "ok", failed: "bad", running: "accent", waiting: "warn", tried: "muted" }[state] || ""; }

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
    placed.sort(function (a, b) { return a.t0 - b.t0 || a.t1 - b.t1 || (a.e.id < b.e.id ? -1 : 1); });
    /* a name and how long it took, over its bar: a short bar's name is read as well as a long one's */
    var y = 16;
    var nodes = placed.map(function (p) {
      var x = 16 + ((p.t0 - lo) / span) * 332, w = Math.max(8, ((p.t1 - p.t0) / span) * 332), took = waterfall && !ir.ms ? "" : span_(p.t1 - p.t0, ir);
      var ls = wrap(String(p.e.label || p.e.id), 332, F, 2), sub = [p.e.says != null ? p.e.says : p.e.state || "", p.e.instant ? "" : !waterfall && ir.unit !== "day" && p.t1 - p.t0 < 20 ? "at " + span_(p.t0 - lo, ir) : took].filter(Boolean).join(" · "), n;
      n = { id: p.e.id, label: String(p.e.label || p.e.id) + (p.e.state ? " " + p.e.state : ""), x: Math.round(Math.min(x, 340)), y: y + ls.length * LH + (sub ? LH : 0) + 2, w: Math.round(w), h: 12, state: p.e.state || "",
        lines: [], bar: true, cap: { x: 16, y: y, w: 332, lines: ls.map(function (l) { return { s: l, size: F }; }).concat(sub ? [{ s: sub, size: F, tone: toneOf(p.e.state) || "muted" }] : []) } };
      y = n.y + n.h + 14;
      return n;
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
    /* a tree wider than two screens is drawn as an outline: the same parents and children, from top to bottom */
    var live = ir.entities.filter(function (e) { return pos[e.id]; }), z = {}, cw = NW, rh = NH;
    if (x0 > 5 || ir.outline) {
      var out = [];
      (function down(ids, depth, up) { ids.forEach(function (id) { var e = live.filter(function (x) { return x.id === id; })[0]; if (e) { out.push(Object.assign({}, e, { depth: depth, parent: up })); down(kids[id] || [], depth + 1, id); } }); })(roots, 0, "");
      var o = ladder({ entities: out, relations: [] }); o.skipped = skipped; return o;
    }
    live.forEach(function (e) { z[e.id] = sizeOf(e); cw = Math.max(cw, z[e.id].w); rh = Math.max(rh, z[e.id].h); });
    var nodes = byId(live).map(function (e) { return node(e, 16 + pos[e.id].x * (cw + 16) + (cw - z[e.id].w) / 2, 16 + pos[e.id].y * (rh + 28), z[e.id]); });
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
    (ir.relations || []).forEach(function (r) {
      if (!have[r.from] || !have[r.to]) skipped.push({ id: r.id || (r.from + ">" + r.to), why: "an end has no order, so it is not drawn" });
    });
    var draw = (ir.relations || []).filter(function (r) { return have[r.from] && have[r.to]; });
    return inRow(placed.map(function (e, i) { return { e: e, n: i }; }), draw, skipped);
  }

  function erd(ir) {
    var list = byId(ir.entities), skipped = [], keep = [], prepared = [];
    (ir.relations || []).forEach(function (r) {
      if (!r.kind) skipped.push({ id: r.id || (r.from + ">" + r.to), why: "no relation kind, so it is not drawn" });
      else keep.push(r);
    });
    /* with words on the lines the boxes stand in ranks, so there is room for the words */
    if (keep.some(function (r) { return r.label; })) { var ranked = architecture({ entities: ir.entities, relations: keep }); ranked.skipped = skipped; return ranked; }
    list.forEach(function (e) {
      var fields = [];
      (e.fields || []).forEach(function (f) {
        var name = typeof f === "string" ? f : (f && f.name);
        if (name) fields.push(String(name));
      });
      prepared.push({ e: e, fields: fields });
    });
    /* two or three to a row, each as wide as its longest field; one line per field */
    var PER = 3, colW = [], rowH = [], z = prepared.map(function (p) { return sizeOf(p.e); });
    prepared.forEach(function (p, i) { colW[i % PER] = Math.max(colW[i % PER] || 0, z[i].w); rowH[(i / PER) | 0] = Math.max(rowH[(i / PER) | 0] || 0, z[i].h); });
    var rowY = [], y0 = 16, colX = [], x0 = 16;
    rowH.forEach(function (h, i) { rowY[i] = y0; y0 += h + 28; });
    colW.forEach(function (w, i) { colX[i] = x0; x0 += w + 24; });
    var nodes = prepared.map(function (p, i) {
      var n = node(p.e, colX[i % PER], rowY[(i / PER) | 0], z[i]);
      n.fields = p.fields;
      return n;
    });
    return { nodes: nodes, edges: edgeGeom(nodes, keep), skipped: skipped };
  }

  /* what follows what, from top to bottom, with what hangs on each one moved in: a phone's width, never wider. An entity
     has depth (0: the spine) and parent; sub: small lines { s, tone }; tag: a short word at its right (another engine). */
  function ladder(ir) {
    var X = 12, W0 = 348, IN = 26, y = 12, at = {}, nodes = [], edges = [], prev = null;
    (ir.entities || []).forEach(function (e) {
      var d = Math.min(6, e.depth || 0), x = X + d * IN, w = Math.max(160, W0 - d * IN), tw = e.tag ? Math.ceil(textW(e.tag, F)) + 14 : 0;
      var lines = wrap(e.label || e.id, w - 24 - tw, 13, d ? 2 : 3).map(function (l) { return { s: l, size: 13, bold: !d, lh: 17 }; });
      (e.sub || []).forEach(function (q) { if (q && q.s) wrap(q.s, w - 24, F, q.max || 2).forEach(function (l) { lines.push({ s: l, size: F, tone: q.tone || "muted", lh: 15 }); }); });
      var h = 14 + lines.reduce(function (n, l) { return n + l.lh; }, 0) + (typeof e.meter === "number" ? 9 : 0);
      if (nodes.length) y += d ? 8 : 16;
      var n = { id: e.id, label: String(e.label || e.id), x: x, y: y, w: w, h: h, state: e.state || "", lines: lines, band: true, depth: d };
      if (tw) n.tag = { s: String(e.tag), x: x + w - tw - 4, y: y + 6, w: tw, h: 19 };
      if (e.more) n.more = e.more;
      if (typeof e.meter === "number") n.meter = { x: 12, y: h - 11, w: w - 22, part: Math.max(0, Math.min(1, e.meter)) };
      if (e.win) n.win = true;
      y += h; at[e.id] = n; nodes.push(n);
      if (d) {
        var p = at[e.parent];
        if (p) edges.push(edge({ id: p.id + ">" + n.id, from: p.id, to: n.id, state: e.win ? "win" : e.state === "running" ? "running" : "", plain: true }, [[p.x + 13, p.y + p.h], [p.x + 13, n.y + 16], [n.x, n.y + 16]]));
      } else {
        if (prev) edges.push(edge({ id: prev.id + ">" + n.id, from: prev.id, to: n.id, state: e.via || (e.state === "running" ? "running" : "") }, [[x + 13, prev.y + prev.h], [x + 13, n.y]]));
        prev = n;
      }
    });
    return { nodes: nodes, edges: edges, skipped: [], width: X * 2 + W0 };
  }

  /* the engines: two in a row with a street between them where every path runs, so a path never crosses a box. The street
     has as many lanes as there are engines that ask, each one's lines in its own lane. */
  function grid(ir) {
    var CW = 164, X = 8, list = ir.entities || [], from = {}, lanes = 0, top = [], cells = [], nodes = [], at = {}, y = 10;
    (ir.relations || []).forEach(function (r) { if (from[r.from] == null) from[r.from] = lanes++; });
    var LANE = lanes > 6 ? 5 : 7, street = Math.max(28, 14 + lanes * LANE);
    list.forEach(function (e) { (e.wide ? top : cells).push(e); });
    function put(e, x, w) {
      var lines = wrap(e.label, w - 22, 13, 2).map(function (l) { return { s: l, size: 13, bold: true, lh: 17 }; });
      (e.sub || []).forEach(function (q) { wrap(q.s, w - 22, F, q.max || 2).forEach(function (l) { lines.push({ s: l, size: F, tone: q.tone || "muted", lh: 15 }); }); });
      var n = { id: e.id, label: String(e.label), x: x, y: y, w: w, h: 14 + lines.reduce(function (m, l) { return m + l.lh; }, 0), state: e.state || "", lines: lines, band: true };
      if (e.off) n.off = true;
      at[e.id] = n; nodes.push(n); return n;
    }
    top.forEach(function (e) { y += put(e, X, CW * 2 + street).h + 14; });
    for (var i = 0; i < cells.length; i += 2) {
      var a = put(cells[i], X, CW), b = cells[i + 1] ? put(cells[i + 1], X + CW + street, CW) : null, h = Math.max(a.h, b ? b.h : 0);
      a.h = h; if (b) b.h = h; y += h + 12;
    }
    var used = {}, edges = [];
    (ir.relations || []).forEach(function (r) {
      var p = at[r.from], q = at[r.to]; if (!p || !q || p === q) return;
      var lane = X + CW + 7 + from[r.from] * LANE + LANE / 2;
      function door(n, k) { used[n.id] = used[n.id] || 0; var o = 12 + (used[n.id]++ % 6) * 8; return [n.x > lane ? n.x : n.x + n.w, Math.min(n.y + n.h - 6, n.y + o)]; }
      var s1 = door(p), s2 = door(q);
      edges.push(edge(r, [s1, [lane, s1[1]], [lane, s2[1]], s2]));
    });
    return { nodes: nodes, edges: edges, skipped: [], width: X * 2 + CW * 2 + street };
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
    if (ir.kind === "ladder") return ladder(ir);
    if (ir.kind === "engines") return grid(ir);
    if (ir.kind === "class") return onlyKinds(ir, ["extends", "implements"]);
    return architecture(ir);
  }

  /* ---------------------------------------------------------------- the theme's colours, as the painter needs them */
  var TONES = { text: [238, 241, 248], muted: [123, 136, 161], accent: [79, 209, 255], ok: [94, 230, 168], bad: [255, 107, 107], warn: [242, 201, 76], bg: [4, 6, 11], panel: [16, 24, 32], line: [52, 66, 88], okt: [94, 230, 168], badt: [255, 107, 107], warnt: [242, 201, 76], accentt: [79, 209, 255] };
  function rgbOf(t) {
    var m = String(t || "").match(/-?\d*\.?\d+(?:e-?\d+)?%?/g); if (!m || m.length < 3) return null;
    var k = /^color\(/.test(t) ? 255 : 1;
    var c = m.slice(0, 3).map(function (x) { return Math.max(0, Math.min(255, Math.round(parseFloat(x) * k))); });
    c.push(m[3] == null ? 1 : parseFloat(m[3])); return c;
  }
  /* read off the page once per picture; without a page (a test) the family's own */
  function inks() {
    var out = {}, el, D = W.document;
    Object.keys(TONES).forEach(function (k) { out[k] = TONES[k]; });
    try {
      if (!D || !D.documentElement || !D.createElement || typeof W.getComputedStyle !== "function") return out;
      el = D.createElement("span"); if (!el.style) return out;
      style(); el.className = "mdg-ink"; el.setAttribute("aria-hidden", "true"); D.documentElement.appendChild(el);
      var bg = null;
      ["bg"].concat(Object.keys(TONES)).forEach(function (k) {
        el.style.color = "var(--dg-" + k + ")";
        var c = rgbOf(W.getComputedStyle(el).color); if (!c) return;
        if (k === "bg") bg = c;
        if (c[3] < 1 && bg) c = c.slice(0, 3).map(function (v, i) { return Math.round(v * c[3] + bg[i] * (1 - c[3])); });
        out[k] = c.slice(0, 3);
      });
      out.page = true;
    } catch (e) { /* the family's own colours stay */ }
    if (el && el.remove) el.remove();
    return out;
  }
  function edgeTone(e) { return e.state === "win" || e.state === "done" ? "ok" : e.state === "failed" ? "bad" : e.state === "running" ? "accent" : e.state === "idle" || e.plain ? "line" : "accent"; }

  /* the picture is the layout's own size (a margin of 10 around it), shrunk only past the painter's 2048 a side;
     one frame of 2048 x 2048 is 16 MB, inside the painter's memory budget. scale: drawn larger for a file (sharp letters)
     as far as the painter's size allows. What only makes it prettier (a border, a head, dashes) is left out first when
     the marks run out. */
  function scene(ir, o) {
    var lay = layout(ir);
    if (!lay) { var bad = check(ir); return { ok: false, why: bad.errors.map(function (e) { return e.message; }).join(" "), layout: null }; }
    if (!lay.nodes.length) return { ok: false, why: "Nothing had the times or the place a picture needs.", layout: lay };
    var b = bounds(lay), C = inks(), M = 10, edge = (W.MeridianRender && W.MeridianRender.maxEdge) || 2048;
    var s = Math.min(Math.max(1, Number(o && o.scale) || 1), (edge - 2 * M) / b.w, (edge - 2 * M) / b.h);
    var cap = (W.MeridianRender && W.MeridianRender.maxOps) || 1024;
    function n(v) { return Math.round(v * s); }
    function draw(nice) {
      var ops = [];
      function rect(x, y, w, h, c) { ops.push({ op: "rect", x: M + n(x), y: M + n(y), w: Math.max(1, n(w)), h: Math.max(1, n(h)), fill: C[c] }); }
      function words(x, y, t, size, tone) { ops.push({ op: "text", x: M + n(x), y: M + n(y), text: String(t), size: Math.max(8, Math.round(size * s)), fill: C[tone + "t"] || C[tone || "text"] || C.text }); }
      function seg(p, q, tone, dash, thick) {
        var c = C[tone], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.sqrt(dx * dx + dy * dy), i, k;
        if (dash && nice && len > 12) { k = Math.min(40, Math.floor(len / 9)); for (i = 0; i < k; i++) seg([p[0] + dx * i / k, p[1] + dy * i / k], [p[0] + dx * (i + 0.6) / k, p[1] + dy * (i + 0.6) / k], tone, false, thick); return; }
        var t = Math.max(1, Math.round((thick || 1) * s));
        if (t > 1 && (Math.abs(dx) < 1 || Math.abs(dy) < 1)) ops.push({ op: "rect", x: M + n(Math.min(p[0], q[0])) - (Math.abs(dx) < 1 ? t >> 1 : 0), y: M + n(Math.min(p[1], q[1])) - (Math.abs(dy) < 1 ? t >> 1 : 0), w: Math.max(t, n(Math.abs(dx))), h: Math.max(t, n(Math.abs(dy))), fill: c });
        else if (t > 1 && len) { var ux = -dy / len * t / 2, uy = dx / len * t / 2, a = [M + p[0] * s, M + p[1] * s], z = [M + q[0] * s, M + q[1] * s]; ops.push({ op: "poly", pts: [[a[0] + ux, a[1] + uy], [z[0] + ux, z[1] + uy], [z[0] - ux, z[1] - uy], [a[0] - ux, a[1] - uy]], fill: c }); }
        else ops.push({ op: "line", x: M + n(p[0]), y: M + n(p[1]), x2: M + n(q[0]), y2: M + n(q[1]), stroke: c });
      }
      (lay.groups || []).forEach(function (g) {
        var gc = g.depth > 0 ? "accent" : "line";
        rect(g.x, g.y, g.w, 1, gc); rect(g.x, g.y + g.h - 1, g.w, 1, gc);
        rect(g.x, g.y, 1, g.h, gc); rect(g.x + g.w - 1, g.y, 1, g.h, gc);
        if (nice) rect(g.x + 1, g.y + 1, g.w - 2, (g.titleH || 26) - 2, "panel");
        words(g.x + 10, g.y + 6, g.title, F, "text");
      });
      (lay.frames || []).forEach(function (f) { seg([f.x, f.y], [f.x + f.w, f.y], "line", true); });
      (lay.lifelines || []).forEach(function (l) { if (nice) seg([l.x, l.y1], [l.x, l.y2], "line", true); });
      lay.edges.forEach(function (e) {
        var tone = edgeTone(e), i;
        for (i = 1; i < e.pts.length; i++) seg(e.pts[i - 1], e.pts[i], tone, e.dash, e.state === "win" || e.state === "running" ? 2 : 1);
        if (nice && !e.plain) (e.both ? [e.pts, e.pts.slice().reverse()] : [e.pts]).forEach(function (q) { ops.push({ op: "poly", pts: head(q).map(function (p) { return [M + p[0] * s, M + p[1] * s]; }), fill: C[tone] }); });
      });
      (lay.notes || []).forEach(function (t) { if (nice) rect(t.x, t.y, t.w, t.h, "line"); rect(t.x + 1, t.y + 1, t.w - 2, t.h - 2, "panel"); });
      lay.nodes.forEach(function (nd) {
        var tone = toneOf(nd.state);
        if (nd.bar) {
          rect(nd.x, nd.y, nd.w, nd.h, tone || "accent");
          var cy = nd.cap.y; nd.cap.lines.forEach(function (l) { words(nd.cap.x, cy, l.s, l.size, l.tone); cy += LH; });
          return;
        }
        if (nd.shape === "dot") { ops.push({ op: "disc", x: M + n(nd.x + nd.w / 2), y: M + n(nd.y + nd.h / 2), r: n(nd.h / 2), fill: C.accent }); return; }
        if (nice) { var bc = nd.off ? "line" : tone && nd.band ? tone : nd.band ? "line" : "accent"; rect(nd.x, nd.y, nd.w, nd.h, bc); rect(nd.x + 1, nd.y + 1, nd.w - 2, nd.h - 2, "panel"); }
        else rect(nd.x, nd.y, nd.w, nd.h, "panel");
        if (nice && nd.band && tone) rect(nd.x, nd.y, 4, nd.h, tone);
        if (nd.meter) { rect(nd.x + nd.meter.x, nd.y + nd.meter.y, nd.meter.w, 4, "line"); if (nd.meter.part > 0) rect(nd.x + nd.meter.x, nd.y + nd.meter.y, nd.meter.w * nd.meter.part, 4, tone || "accent"); }
        if (nice && nd.tag) rect(nd.tag.x, nd.tag.y, nd.tag.w, nd.tag.h, "line");
        if (nd.tag) words(nd.tag.x + 7, nd.tag.y + 3, nd.tag.s, F, "text");
        var ls = nd.lines, tall = ls.reduce(function (m, l) { return m + (l.lh || LH); }, 0), y = nd.y + (nd.band ? 7 : Math.max(4, (nd.h - tall) / 2)) + 1;
        ls.forEach(function (l) { words(nd.x + (nd.band ? 12 : 8), y, l.s, l.size || F, l.tone); y += l.lh || LH; });
      });
      (lay.words || []).forEach(function (t) { words(t.x, t.y, t.s, t.size, t.tone); });
      lay.edges.forEach(function (e) { if (e.label) labelAt(e, lay.groups).forEach(function (l) { if (nice) rect(l.x - 3, l.y - 1, l.w + 6, LH, "bg"); words(l.x, l.y, l.s, F, "muted"); }); });
      return ops;
    }
    var ops = draw(true), why = "";
    if (ops.length > cap) ops = draw(false);
    if (ops.length > cap) {
      var names = [];
      ops.slice(cap).forEach(function (q) { var nm = String((q && q.op) || "unnamed"); if (names.indexOf(nm) < 0) names.push(nm); });
      why = "Cut to " + cap + " marks. Not drawn: " + names.join(", ") + ".";
    }
    return { ok: true, why: why, layout: lay, themed: !!C.page, scene: { w: Math.ceil(b.w * s) + 2 * M, h: Math.ceil(b.h * s) + 2 * M, scale: s, bg: C.bg, ops: ops } };
  }
  /* the size of everything a layout draws */
  function bounds(lay) {
    var x = 1, y = 1;
    (lay.groups || []).forEach(function (g) { x = Math.max(x, g.x + g.w); y = Math.max(y, g.y + g.h); });
    lay.nodes.forEach(function (n) { x = Math.max(x, n.x + n.w); y = Math.max(y, n.y + n.h); if (n.cap) n.cap.lines.forEach(function (l) { x = Math.max(x, n.cap.x + textW(l.s, l.size)); }); });
    lay.edges.forEach(function (e) { e.pts.forEach(function (p) { x = Math.max(x, p[0]); y = Math.max(y, p[1]); }); if (e.label) labelAt(e, lay.groups).forEach(function (l) { x = Math.max(x, l.x + l.w); y = Math.max(y, l.y + LH); }); });
    (lay.words || []).forEach(function (t) { x = Math.max(x, t.x + textW(t.s, t.size)); y = Math.max(y, t.y + LH); });
    (lay.lifelines || []).forEach(function (l) { y = Math.max(y, l.y2); });
    return { w: x, h: y };
  }
  /* an arrow's words, in the middle of its longest piece; shifted off any group title strip */
  function labelAt(e, groups) {
    var best = 0, at = [e.pts[0], e.pts[1]], i, d, ls = wrap(e.label, 130, F, 3), y;
    for (i = 1; i < e.pts.length; i++) { d = Math.abs(e.pts[i][0] - e.pts[i - 1][0]) + Math.abs(e.pts[i][1] - e.pts[i - 1][1]); if (d > best) { best = d; at = [e.pts[i - 1], e.pts[i]]; } }
    y = (at[0][1] + at[1][1]) / 2 - ls.length * LH / 2;
    var out = ls.map(function (l, k) { var w = Math.ceil(textW(l, F)); return { s: l, x: Math.max(2, Math.round((at[0][0] + at[1][0]) / 2 - w / 2)), y: Math.round(y + k * LH), w: w }; });
    if (groups && groups.length && out.length) {
      var lx1 = Math.min.apply(null, out.map(function (l) { return l.x; }));
      var lx2 = Math.max.apply(null, out.map(function (l) { return l.x + l.w; }));
      var lh = out.length * LH;
      for (var pass = 0; pass < 4; pass++) {
        var moved = false;
        var ly1 = out[0].y, ly2 = ly1 + lh;
        for (i = 0; i < groups.length; i++) {
          var g = groups[i], ty1 = g.y, ty2 = g.y + (g.titleH || 26);
          if (lx2 > g.x - 2 && lx1 < g.x + g.w + 2 && ly2 > ty1 - 2 && ly1 < ty2 + 2) {
            var dy = (ly1 + lh / 2 <= ty1 + (ty2 - ty1) / 2 && ty1 - lh - 4 >= 2) ? (ty1 - lh - 4 - ly1) : (ty2 + 4 - ly1);
            out.forEach(function (l) { l.y = Math.round(l.y + dy); });
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }
    }
    return out;
  }

  /* clean horizontal page cuts for tall diagrams (> edge px), never slicing a box in half */
  function pageCuts(lay, b, edge, M, sw) {
    var totalH = Math.ceil(b.h * sw) + 2 * M;
    if (totalH <= edge) return [{ y0: 0, y1: b.h }];
    var footH = 26, maxH = Math.max(80, Math.floor((edge - 2 * M - footH) / sw));
    var boxes = lay.nodes.map(function (nd) {
      var top = nd.cap ? Math.min(nd.y, nd.cap.y) : nd.y;
      var bot = nd.y + nd.h;
      return { y1: top, y2: bot };
    });
    var cuts = [], y0 = 0;
    while (y0 < b.h) {
      var lim = y0 + maxH;
      if (lim >= b.h) { cuts.push({ y0: y0, y1: b.h }); break; }
      var cut = lim;
      for (var i = 0; i < boxes.length; i++) {
        if (boxes[i].y1 < cut && boxes[i].y2 > cut) {
          var above = Math.floor(boxes[i].y1) - 4;
          if (above > y0 + 20) cut = Math.min(cut, above);
        }
      }
      if (cut <= y0) cut = lim;
      cuts.push({ y0: y0, y1: cut });
      y0 = cut;
    }
    return cuts;
  }

  /* build one page scene for a slice [y0, y1] of a tall diagram; when total === 1 returns scene(ir, o) */
  function pageScene(lay, b, C, edge, M, sw, slice, idx, total) {
    var cap = (W.MeridianRender && W.MeridianRender.maxOps) || 1024;
    var y0 = slice.y0, y1 = slice.y1, footH = total > 1 ? 26 : 0;
    var s = sw;
    function n(v) { return Math.round(v * s); }
    function draw(nice) {
      var ops = [];
      function rect(x, y, w, h, c) {
        var ry1 = Math.max(y0, y), ry2 = Math.min(y1, y + h);
        if (ry2 <= ry1) return;
        ops.push({ op: "rect", x: M + n(x), y: M + n(ry1 - y0), w: Math.max(1, n(w)), h: Math.max(1, n(ry2 - ry1)), fill: C[c] });
      }
      function words(x, y, t, size, tone) {
        if (y + LH < y0 || y > y1) return;
        ops.push({ op: "text", x: M + n(x), y: M + n(y - y0), text: String(t), size: Math.max(8, Math.round(size * s)), fill: C[tone + "t"] || C[tone || "text"] || C.text });
      }
      function clipSeg(p, q) {
        var x1 = p[0], yy1 = p[1], x2 = q[0], yy2 = q[1];
        if ((yy1 < y0 && yy2 < y0) || (yy1 > y1 && yy2 > y1)) return null;
        if (yy1 < y0) { x1 = x1 + (x2 - x1) * (y0 - yy1) / (yy2 - yy1); yy1 = y0; }
        else if (yy1 > y1) { x1 = x1 + (x2 - x1) * (y1 - yy1) / (yy2 - yy1); yy1 = y1; }
        if (yy2 < y0) { x2 = x1 + (x2 - x1) * (y0 - yy1) / (yy2 - yy1); yy2 = y0; }
        else if (yy2 > y1) { x2 = x1 + (x2 - x1) * (y1 - yy1) / (yy2 - yy1); yy2 = y1; }
        return [[x1, yy1 - y0], [x2, yy2 - y0]];
      }
      function seg(p, q, tone, dash, thick) {
        var cl = clipSeg(p, q); if (!cl) return;
        var a0 = cl[0], b0 = cl[1], c = C[tone], dx = b0[0] - a0[0], dy = b0[1] - a0[1], len = Math.sqrt(dx * dx + dy * dy), i, k;
        if (dash && nice && len > 12) { k = Math.min(40, Math.floor(len / 9)); for (i = 0; i < k; i++) seg([p[0] + (q[0] - p[0]) * i / k, p[1] + (q[1] - p[1]) * i / k], [p[0] + (q[0] - p[0]) * (i + 0.6) / k, p[1] + (q[1] - p[1]) * (i + 0.6) / k], tone, false, thick); return; }
        var t = Math.max(1, Math.round((thick || 1) * s));
        if (t > 1 && (Math.abs(dx) < 1 || Math.abs(dy) < 1)) ops.push({ op: "rect", x: M + n(Math.min(a0[0], b0[0])) - (Math.abs(dx) < 1 ? t >> 1 : 0), y: M + n(Math.min(a0[1], b0[1])) - (Math.abs(dy) < 1 ? t >> 1 : 0), w: Math.max(t, n(Math.abs(dx))), h: Math.max(t, n(Math.abs(dy))), fill: c });
        else if (t > 1 && len) { var ux = -dy / len * t / 2, uy = dx / len * t / 2, a = [M + a0[0] * s, M + a0[1] * s], z = [M + b0[0] * s, M + b0[1] * s]; ops.push({ op: "poly", pts: [[a[0] + ux, a[1] + uy], [z[0] + ux, z[1] + uy], [z[0] - ux, z[1] - uy], [a[0] - ux, a[1] - uy]], fill: c }); }
        else ops.push({ op: "line", x: M + n(a0[0]), y: M + n(a0[1]), x2: M + n(b0[0]), y2: M + n(b0[1]), stroke: c });
      }
      (lay.groups || []).forEach(function (g) {
        if (g.y + g.h < y0 || g.y > y1) return;
        var gc = g.depth > 0 ? "accent" : "line";
        if (g.y >= y0 && g.y <= y1) rect(g.x, g.y, g.w, 1, gc);
        if (g.y + g.h - 1 >= y0 && g.y + g.h - 1 <= y1) rect(g.x, g.y + g.h - 1, g.w, 1, gc);
        rect(g.x, g.y, 1, g.h, gc); rect(g.x + g.w - 1, g.y, 1, g.h, gc);
        if (g.y >= y0 && g.y <= y1) {
          if (nice) rect(g.x + 1, g.y + 1, g.w - 2, (g.titleH || 26) - 2, "panel");
          words(g.x + 10, g.y + 6, g.title, F, "text");
        }
      });
      (lay.frames || []).forEach(function (f) { seg([f.x, f.y], [f.x + f.w, f.y], "line", true); });
      (lay.lifelines || []).forEach(function (l) { if (nice) seg([l.x, l.y1], [l.x, l.y2], "line", true); });
      lay.edges.forEach(function (e) {
        var tone = edgeTone(e), i;
        for (i = 1; i < e.pts.length; i++) seg(e.pts[i - 1], e.pts[i], tone, e.dash, e.state === "win" || e.state === "running" ? 2 : 1);
        if (nice && !e.plain) (e.both ? [e.pts, e.pts.slice().reverse()] : [e.pts]).forEach(function (q) {
          var tip = q[q.length - 1];
          if (tip[1] < y0 || tip[1] > y1) return;
          ops.push({ op: "poly", pts: head(q).map(function (p) { return [M + p[0] * s, M + (p[1] - y0) * s]; }), fill: C[tone] });
        });
      });
      (lay.notes || []).forEach(function (t) { if (t.y + t.h < y0 || t.y > y1) return; if (nice) rect(t.x, t.y, t.w, t.h, "line"); rect(t.x + 1, t.y + 1, t.w - 2, t.h - 2, "panel"); });
      lay.nodes.forEach(function (nd) {
        if (nd.y + nd.h < y0 || nd.y > y1) return;
        var tone = toneOf(nd.state);
        if (nd.bar) {
          rect(nd.x, nd.y, nd.w, nd.h, tone || "accent");
          var cy = nd.cap.y; nd.cap.lines.forEach(function (l) { words(nd.cap.x, cy, l.s, l.size, l.tone); cy += LH; });
          return;
        }
        if (nd.shape === "dot") { ops.push({ op: "disc", x: M + n(nd.x + nd.w / 2), y: M + n(nd.y + nd.h / 2 - y0), r: n(nd.h / 2), fill: C.accent }); return; }
        if (nice) { var bc = nd.off ? "line" : tone && nd.band ? tone : nd.band ? "line" : "accent"; rect(nd.x, nd.y, nd.w, nd.h, bc); rect(nd.x + 1, nd.y + 1, nd.w - 2, nd.h - 2, "panel"); }
        else rect(nd.x, nd.y, nd.w, nd.h, "panel");
        if (nice && nd.band && tone) rect(nd.x, nd.y, 4, nd.h, tone);
        if (nd.meter) { rect(nd.x + nd.meter.x, nd.y + nd.meter.y, nd.meter.w, 4, "line"); if (nd.meter.part > 0) rect(nd.x + nd.meter.x, nd.y + nd.meter.y, nd.meter.w * nd.meter.part, 4, tone || "accent"); }
        if (nice && nd.tag) rect(nd.tag.x, nd.tag.y, nd.tag.w, nd.tag.h, "line");
        if (nd.tag) words(nd.tag.x + 7, nd.tag.y + 3, nd.tag.s, F, "text");
        var ls = nd.lines, tall = ls.reduce(function (m, l) { return m + (l.lh || LH); }, 0), y = nd.y + (nd.band ? 7 : Math.max(4, (nd.h - tall) / 2)) + 1;
        ls.forEach(function (l) { words(nd.x + (nd.band ? 12 : 8), y, l.s, l.size || F, l.tone); y += l.lh || LH; });
      });
      (lay.words || []).forEach(function (t) { words(t.x, t.y, t.s, t.size, t.tone); });
      lay.edges.forEach(function (e) { if (e.label) labelAt(e, lay.groups).forEach(function (l) { if (l.y + LH < y0 || l.y > y1) return; if (nice) rect(l.x - 3, l.y - 1, l.w + 6, LH, "bg"); words(l.x, l.y, l.s, F, "muted"); }); });
      if (total > 1) {
        var pw = Math.min(edge, Math.ceil(b.w * s) + 2 * M);
        var ph = Math.min(edge, Math.ceil((y1 - y0) * s) + 2 * M + footH);
        var label = (idx + 1) + " of " + total;
        ops.push({ op: "text", x: Math.max(M, pw - M - Math.ceil(textW(label, F) * Math.max(1, s))), y: ph - footH + 6, text: label, size: Math.max(11, Math.round(F * Math.min(1.5, s))), fill: C.muted });
      }
      return ops;
    }
    var ops = draw(true), why = "";
    if (ops.length > cap) ops = draw(false);
    if (ops.length > cap) {
      var names = [];
      ops.slice(cap).forEach(function (q) { var nm = String((q && q.op) || "unnamed"); if (names.indexOf(nm) < 0) names.push(nm); });
      why = "Cut to " + cap + " marks. Not drawn: " + names.join(", ") + ".";
    }
    var wPx = Math.min(edge, Math.ceil(b.w * s) + 2 * M);
    var hPx = Math.min(edge, Math.ceil((y1 - y0) * s) + 2 * M + footH);
    return { page: idx + 1, total: total, y0: y0, y1: y1, why: why, scene: { w: wPx, h: hPx, scale: s, bg: C.bg, ops: ops } };
  }

  /* multi-page scenes for tall diagrams (> 2048 px): 1 page when it fits, clean cuts between boxes when tall */
  function scenes(ir, o) {
    var lay = layout(ir);
    if (!lay) { var bad = check(ir); return { ok: false, why: bad.errors.map(function (e) { return e.message; }).join(" "), layout: null, pages: [] }; }
    if (!lay.nodes.length) return { ok: false, why: "Nothing had the times or the place a picture needs.", layout: lay, pages: [] };
    var b = bounds(lay), C = inks(), M = 10, edge = (W.MeridianRender && W.MeridianRender.maxEdge) || 2048;
    var sw = Math.min(Math.max(1, Number(o && o.scale) || 1), (edge - 2 * M) / b.w);
    var cuts = pageCuts(lay, b, edge, M, sw);
    if (cuts.length === 1) {
      var one = scene(ir, o);
      return { ok: true, layout: lay, themed: !!C.page, cuts: cuts, pages: [{ page: 1, total: 1, y0: 0, y1: b.h, why: one.why, scene: one.scene }] };
    }
    var pages = cuts.map(function (sl, i) { return pageScene(lay, b, C, edge, M, sw, sl, i, cuts.length); });
    return { ok: true, layout: lay, themed: !!C.page, cuts: cuts, pages: pages };
  }

  /* paint one page at a time so peak memory stays inside MeridianRender's 96 MB budget */
  function paintPages(ir, o, onPage) {
    var R = W.MeridianRender;
    if (!R || typeof R.render !== "function") return { ok: false, why: "The media painter is not on this page." };
    var lay = layout(ir);
    if (!lay) { var bad = check(ir); return { ok: false, why: bad.errors.map(function (e) { return e.message; }).join(" "), layout: null }; }
    if (!lay.nodes.length) return { ok: false, why: "Nothing had the times or the place a picture needs.", layout: lay };
    var b = bounds(lay), C = inks(), M = 10, edge = (R && R.maxEdge) || 2048;
    var sw = Math.min(Math.max(1, Number(o && o.scale) || 1), (edge - 2 * M) / b.w);
    var cuts = pageCuts(lay, b, edge, M, sw);
    var out = [], i;
    for (i = 0; i < cuts.length; i++) {
      var pg = cuts.length === 1 ? { page: 1, total: 1, y0: 0, y1: b.h, scene: scene(ir, o).scene } : pageScene(lay, b, C, edge, M, sw, cuts[i], i, cuts.length);
      var pic = R.render(pg.scene);
      if (!pic || !pic.ok) return { ok: false, why: (pic && pic.why) || "The picture could not be drawn.", page: i + 1, total: cuts.length, layout: lay };
      pic.page = pg.page; pic.total = pg.total; pic.y0 = pg.y0; pic.y1 = pg.y1;
      pic.note = (pic.note || "") + (C.page ? " Colours are the theme's." : " Colours are the theme's fallbacks; the page uses the theme.");
      if (pic.svg) pic.svg = pic.svg.replace("<svg ", '<svg font-family="JetBrains Mono, Roboto Mono, ui-monospace, monospace" ');
      if (typeof onPage === "function") {
        var keep = onPage(pic, i, cuts.length);
        if (keep === false) break;
      } else {
        out.push(pic);
      }
    }
    return { ok: true, total: cuts.length, cuts: cuts, layout: lay, pages: out };
  }
  /* the arrow's head at the end of its last piece */
  function head(pts) {
    var q = pts[pts.length - 1], p = pts[pts.length - 2], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= l; dy /= l;
    return [[q[0], q[1]], [q[0] - dx * 7 - dy * 4, q[1] - dy * 7 + dx * 4], [q[0] - dx * 7 + dy * 4, q[1] - dy * 7 - dx * 4]];
  }

  function paint(ir, o) {
    var s = scene(ir, o);
    if (!s.ok) return s;
    var R = W.MeridianRender;
    if (!R || typeof R.render !== "function") return { ok: false, why: "The media painter is not on this page.", scene: s.scene, layout: s.layout };
    var pic = R.render(s.scene);
    pic.layout = s.layout;
    if (pic.ok) pic.note = (pic.note || "") + (s.themed ? " Colours are the theme's." : " Colours are the theme's fallbacks; the page uses the theme.");
    if (pic.ok && pic.svg) pic.svg = pic.svg.replace("<svg ", '<svg font-family="JetBrains Mono, Roboto Mono, ui-monospace, monospace" ');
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

  /* a text's own headings (Markdown's #, as NullCloud's reader writes a page's h1 to h4), each with what stands under it.
     A text with no heading has no outline, and that is said. */
  function fromText(text, o) {
    o = o || {}; var rows = String(text || "").split("\n"), list = [], up = [], cur = null, fence = false;
    var root = { id: "t", label: o.title || "Text", depth: 0, sub: [{ s: String(text || "").length + " characters" }], state: "", detail: { words: o.path || "" }, evidence: [] };
    rows.forEach(function (l, i) {
      if (/^\s*```/.test(l)) fence = !fence;
      var m = fence ? null : /^(#{1,6})\s+(.+?)\s*#*$/.exec(l);
      if (!m) { if (cur && l.trim()) cur.has.push(l.trim()); return; }
      while (up.length && up[up.length - 1].level >= m[1].length) up.pop();
      cur = { id: "h" + i, label: m[2].replace(/\*\*|`|\[([^\]]*)\]\([^)]*\)/g, "$1"), level: m[1].length, depth: up.length ? 1 + up.length : 1, parent: up.length ? up[up.length - 1].id : "t", has: [], state: "", evidence: [{ how: "source", path: o.path || o.title || "the text", line: i + 1 }] };
      up.push(cur); list.push(cur);
    });
    var ents = list.map(function (h) { var n = h.has.join(" ").length; return { id: h.id, label: h.label, depth: h.depth, parent: h.parent, state: "", evidence: h.evidence, sub: [{ s: n ? h.has.length + (h.has.length === 1 ? " paragraph" : " paragraphs") + ", " + n + " characters" : "nothing directly under it" }], detail: { words: h.has.join("\n\n").slice(0, 3000) } }; });
    return { schemaVersion: 1, kind: "ladder", title: "Outline", producer: "text", entities: list.length ? [root].concat(ents) : [], relations: [], unknown: [], findings: [], limits: list.length ? [] : ["This text has no headings, so it has no outline to draw."] };
  }

  /* ---------------------------------------------------------------- a run as its branches
     What the run recorded, nothing else. A step may say more about itself (front/steps, the last argument of step, note
     and done): lane (the stage it belongs to), engine (who did it), judged (what a check said: true, false), undone (it was
     put back), diff, out, cards. Where a step does not say it, its own title does: the fixing engine and Core's job
     service write their titles one way, and those are read here; a title that is none of them stays under its kind. */
  var LANE = { run: "Run as it is", repair: "Templates", part: "Templates", debugger: "Debugger", reasoner: "Reasoner", fixer: "Model seat 1", helper: "Model seat 2", judge: "Model seat 3", line: "Model seats", coder: "Coder", wait: "Waiting", keep: "Kept", library: "Kept" };
  var KINDS = { model: "Model", tool: "Tools", check: "Checks", file: "Files", search: "Search", core: "Core", note: "Notes" };
  var OWNER = { "Fixer": "repair", "Auto feed": "repair", "Coder": "build", "Code on request": "build", "Media": "media", "Lab": "models", "Models": "models", "Setup": "assurance" };
  function laneOf(run, s, cur) {
    var t = String(s.title || ""), m;
    if (s.lane) return { key: "l:" + s.lane, label: String(s.lane), named: true };
    function named(id) { return { key: "l:" + LANE[id], label: LANE[id], named: true }; }
    if (/^Template: /.test(t) || t === "Fix by template") return named("repair");
    if ((m = /^Fix by (fixer|helper|judge|coder)$/.exec(t))) return named(m[1]);
    if (run.engine === "Auto feed" || run.engine === "Fixer") {
      if ((m = /^line: (?:.*model seat )?([123])\b/i.exec(t))) return named({ 1: "fixer", 2: "helper", 3: "judge" }[m[1]]);
      if ((m = /^([a-z]+): /.exec(t)) && LANE[m[1]]) return named(m[1]);
      if ((m = /^Error at ([a-z]+)/.exec(t))) return LANE[m[1]] ? named(m[1]) : cur || { key: "e", label: "Errors" };
      if (/^Candidate \d+ at temperature/.test(t)) return s.within && cur ? cur : { key: "l:c", label: "The model's patches", named: true };
      if (cur && cur.named) return cur;   /* a model call or a job of the stage that is on */
    }
    if (s.within && cur) return cur;
    return { key: "k:" + s.kind, label: KINDS[s.kind] || "Steps" };
  }
  function engineOf(s) {
    if (s.engine) return String(s.engine);
    var t = String(s.title || "");
    if (/^Model: Core's job /.test(t)) return "models";
    if (/^Termux job$/.test(t)) return "run";
    if (/^Tool: the Knowledge engine/.test(t)) return "knowledge";
    return "";
  }
  function firstLine(t, bad) {
    var ls = String(t || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    if (bad) { var hit = ls.filter(function (l) { return /error|exception|expected|failed|differs|refused|not /i.test(l); })[0]; if (hit) return hit; }
    return ls[0] || "";
  }
  function cap1(t) { t = String(t || ""); return t.charAt(0).toUpperCase() + t.slice(1); }
  function fromLadder(run, now, o) {
    o = o || {};
    var steps = (run && run.steps) || [], lanes = [], cur = null, notes = [], open = o.open || {}, own = run && (o.engine || OWNER[run.engine]) || "";
    var over = !!(run && run.end), patches = [];
    steps.forEach(function (s, i) {
      if (!s) return;
      var id = s.id || "s" + i;
      if (typeof s.t0 !== "number") { notes.push(id + ": no start time, so it is not drawn"); return; }
      var L = laneOf(run, s, cur && cur.lane), x = { s: s, id: id, i: i };
      if (!cur || cur.lane.key !== L.key) lanes.push(cur = { lane: L, id: "lane-" + lanes.length, steps: [] });
      cur.steps.push(x);
      if (/^Fix by /.test(s.title || "") && s.ok !== false) patches.push(x);
    });
    /* the ladder stops at the first patch the check passes: with a run that ended well the last patch is that one, and a
       patch another one came after did not pass. While it runs, the last one is still being judged */
    var last = patches[patches.length - 1];
    function stateOf(x) {
      var s = x.s, ended = typeof s.end === "number" && s.end > 0;
      if (!ended) return !over && typeof now === "number" ? ["running", "working now"] : ["", "no end was given"];
      if (s.undone) return ["failed", "put back"];
      if (s.cut) return ["waiting", "did not finish"];
      if (s.judged === true) return ["done", "passed"];
      if (s.judged === false) return ["failed", "did not pass"];
      if (/^Fix by /.test(s.title || "")) {
        if (s.ok === false) return ["failed", "no change"];
        if (over && run.ok && x === last) return ["done", "passed"];
        /* a model asked again, or another seat, after it: the check did not take it */
        if (x !== last || over || steps.slice(x.i + 1).some(function (q) { return q && /^(Model: Core's job |line: |fixer: |helper: |judge: |coder: |debugger: )/.test(q.title || ""); })) return ["failed", "did not pass"];
        return ["running", "being checked"];
      }
      if (/^Candidate \d+ at temperature/.test(s.title || "")) return s.ok === false ? ["failed", "no change"] : ["tried", "a change, for the check to judge"];
      if (/^(Put back|Reverted)\b/.test(s.title || "")) return ["failed", "put back"];
      if (/^Template: /.test(s.title || "")) return s.ok === false ? ["failed", "did not pass"] : ["done", "passed"];
      if (s.ok !== false && said(s)) return ["", ""];
      return s.ok === false ? ["failed", "failed"] : ["done", ""];
    }
    /* a line that was only said (it began and ended at once) took no time that is known: its moment in the run is shown */
    function said(s) { return s.kind === "note" && s.end > 0 && s.end - s.t0 < 20; }
    function winner(x) { var s = x.s; return over && run.ok && (s.judged === true || (x === last && s.judged !== false) || (!last && /^Template: /.test(s.title || "") && s.ok === true)); }
    function name(x, lane) {
      var t = String(x.s.title || KINDS[x.s.kind] || x.id), m;
      if (/^Fix by /.test(t)) return "Patch" + (x.s.by ? " by " + x.s.by : "");
      if ((m = /^Template: ([\s\S]*)$/.exec(t))) return m[1];
      if (lane.named && (m = /^[a-z]+: ([\s\S]*)$/.exec(t))) return m[1];
      return t;
    }
    var entities = [{ id: "ask", label: run && (run.title || run.engine) || "Work", depth: 0, state: "", sub: [{ s: run && run.engine || "" }], detail: { words: run && run.title || "" } }];
    if (!run) return { schemaVersion: 1, kind: "ladder", title: "Work", producer: "steps", entities: [], relations: [], limits: ["Nothing has run on this page yet."], unknown: [], findings: [] };
    function step(x, lane, up, only) {
      var s = x.s, st = stateOf(x), e = engineOf(s), ended = s.end > 0, t = said(s) || (ended && s.end - s.t0 < 20) ? "at " + took(s.t0 - run.t0) : ended ? took(s.end - s.t0) : typeof now === "number" && !over ? took(Math.max(0, now - s.t0)) + "…" : "";
      var why = firstLine(s.detail || s.out, st[0] === "failed"), title = name(x, lane), sub = [];
      if (only) { if (lane.named && title !== lane.label) sub.push({ s: title, tone: "text", max: 2 }); title = lane.named ? lane.label : title; }
      sub.push({ s: [st[1], t, s.live && !ended ? s.live : ""].filter(Boolean).join(" · "), tone: toneOf(st[0]) || "muted" });
      if (why && why !== title && !sub.some(function (q) { return q.s === why; })) sub.push({ s: why, tone: st[0] === "failed" ? "text" : "muted", max: st[0] === "failed" ? 3 : 2 });
      var ent = { id: x.id, label: title, depth: only ? 0 : 1, parent: up, state: st[0], sub: sub, win: winner(x),
        detail: { state: st[1] || (ended ? "done" : ""), kind: s.kind, took: t, engine: e || own, words: s.detail || "", out: s.out || "", diff: s.diff || "", cards: s.cards || [] } };
      if (e && e !== own) { ent.tag = "→ " + cap1(e); ent.crossed = e; }
      return ent;
    }
    lanes.forEach(function (g) {
      if (g.steps.length === 1) { entities.push(step(g.steps[0], g.lane, "", true)); return; }
      var ents = g.steps.map(function (x) { return step(x, g.lane, g.id); }), fail = ents.filter(function (e) { return e.state === "failed"; }).length, won = ents.some(function (e) { return e.win; }), run1 = ents.some(function (e) { return e.state === "running"; });
      var tail = ents[ents.length - 1], st = won ? "done" : ents.every(function (e) { return !e.state; }) ? "" : run1 ? "running" : fail === ents.length || (g.lane.named && fail && tail.state === "failed") ? "failed" : tail.state === "failed" ? "failed" : tail.state === "waiting" ? "waiting" : "done";
      var a = g.steps[0].s.t0, zs = g.steps[g.steps.length - 1].s, b = zs.end > 0 ? zs.end : typeof now === "number" && !over ? now : 0;
      entities.push({ id: g.id, label: g.lane.label, depth: 0, state: st, win: won, sub: [{ s: ents.length + " steps" + (fail ? " · " + fail + (fail === 1 ? " did not work" : " did not work") : "") + (b ? " · " + took(b - a) : ""), tone: toneOf(st) || "muted" }],
        detail: { state: won ? "passed" : st, took: b ? took(b - a) : "", words: ents.map(function (e) { return (e.state === "failed" ? "✗ " : e.state === "done" ? "✓ " : "· ") + e.label; }).join("\n") } });
      /* a long branch shows its last ones and the one that passed; the rest opens on a tap */
      var hide = open[g.id] || ents.length <= 7 ? 0 : ents.length - 6;
      if (hide) {
        var hid = ents.slice(0, hide).filter(function (e) { return !e.win; }), hf = hid.filter(function (e) { return e.state === "failed"; }).length;
        entities.push({ id: g.id + "-more", label: hid.length + " before", depth: 1, parent: g.id, state: "", more: g.id, sub: [{ s: (hf ? hf + " did not work · " : "") + "tap to see them" }] });
        ents = ents.filter(function (e, i) { return i >= hide || e.win; });
      }
      ents.forEach(function (e) { entities.push(e); });
    });
    /* the way from the step that passed to the end is the way the work went */
    var wonAt = -1; entities.forEach(function (e, i) { if (e.win && !e.depth && wonAt < 0) wonAt = i; });
    if (wonAt >= 0) entities.forEach(function (e, i) { if (i > wonAt && !e.depth) e.via = "win"; });
    if (over) entities.push({ id: "end", label: run.summary || (run.ok ? "Done" : "Not done"), depth: 0, state: run.ok ? "done" : "failed", via: wonAt >= 0 ? "win" : "", sub: [{ s: (run.ok ? "done" : "failed") + " · " + took(run.end - run.t0) + " in all", tone: run.ok ? "ok" : "bad" }], detail: { state: run.ok ? "done" : "failed", took: took(run.end - run.t0), words: run.summary || "" } });
    else if (typeof now === "number" && !entities.some(function (e) { return e.state === "running"; })) entities.push({ id: "end", label: "Working", depth: 0, state: "running", sub: [{ s: took(Math.max(0, now - run.t0)) + " so far", tone: "accent" }], detail: { state: "running", words: "The next step has not been said yet." } });
    if (!steps.length) notes.push("No steps yet.");
    return { schemaVersion: 1, kind: "ladder", title: run.engine + (run.title ? ": " + run.title : ""), producer: run.engine || "steps", entities: entities, relations: [], unknown: [], findings: [], limits: notes };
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
    function line(ev, what) { return (ev.how === "authored" ? "Written, not read: " : "From the source: ") + what + (ev.path || "") + (typeof ev.line === "number" ? ":" + ev.line : ""); }
    var lines = (e && e.evidence || []).map(function (ev) { return line(ev, ""); });
    (ir.relations || []).forEach(function (r) {
      if (r.from !== id && r.to !== id) return;
      (r.evidence || []).forEach(function (ev) { lines.push(line(ev, r.from + " → " + r.to + " ")); });
    });
    return lines;
  }

  /* what a diagram says besides its boxes: what was left out and why, and what was found */
  function notesOf(ir, lay, pic) {
    var note = (ir.limits || []).concat((ir.unknown || []).map(function (u) { return u.from + ":" + u.line + " " + (u.verb || "imports") + " " + u.spec + " (" + u.why + ")"; })).concat((ir.findings || []).map(function (f) { return f.text; })).concat(lay.skipped.map(function (s) { return s.id + ": " + s.why; }));
    if (pic && pic.why) note.unshift(pic.why);
    return note;
  }
  function d1(v) { return Math.round(v * 10) / 10; }
  /* one box as it stands on the page: a button, so a finger, a keyboard and TalkBack reach it; its name says its state and
     where it leads */
  function nodeHtml(ir, n, leads) {
    var ev = evidenceOf(ir, n.id).join("\n"), box = n.cap ? { x: n.cap.x, y: n.cap.y, w: Math.max(n.cap.w, n.x + n.w - n.cap.x), h: n.y + n.h - n.cap.y } : n;
    var lines = n.cap ? n.cap.lines : n.lines || [{ s: n.label, size: F }], cls = "mdg-n" + (n.state ? " is-" + esc(n.state) : "") + (n.band ? " mdg-b" : "") + (n.win ? " mdg-win" : "") + (n.off ? " mdg-off" : "") + (n.bar ? " mdg-t" : "") + (n.shape ? " mdg-" + esc(n.shape) : "") + (n.more ? " mdg-more" : "");
    var says = [n.label].concat(n.fields && n.fields.length ? [n.fields.join(", ")] : [], (n.lines || []).filter(function (l) { return l.tone; }).length && !n.fields ? [n.lines.filter(function (l) { return l.tone; }).map(function (l) { return l.s; }).join(" ")] : n.state && !n.bar ? [n.state] : [], n.tag ? ["goes to " + n.tag.s.replace(/^→ /, "")] : [], leads && leads.length ? ["leads to " + leads.slice(0, 8).join(", ")] : []).join(". ");
    return '<button type="button" class="' + cls + '" data-id="' + esc(n.id) + '"' + (n.more ? ' data-more="' + esc(n.more) + '"' : "") + ' style="left:' + d1(box.x) + "px;top:" + d1(box.y) + "px;width:" + d1(box.w) + "px;height:" + d1(box.h) + 'px" data-ev="' + esc(ev) + '" aria-label="' + esc(says) + '">'
      + lines.map(function (l) { return '<span class="mdg-l' + (l.tone ? " t-" + l.tone : "") + (l.bold ? " b" : "") + '" style="font-size:' + (l.size || F) + "px;line-height:" + (l.lh || LH) + 'px">' + esc(l.s) + "</span>"; }).join("")
      + (n.bar ? '<i class="mdg-bar1" style="left:' + d1(n.x - box.x) + "px;width:" + d1(n.w) + 'px"></i>' : "")
      + (n.meter ? '<i class="mdg-m" style="left:' + n.meter.x + "px;top:" + (n.meter.y - 1) + "px;width:" + n.meter.w + 'px"><i style="width:' + d1(n.meter.part * 100) + '%"></i></i>' : "")
      + (n.tag ? '<em class="mdg-tag">' + esc(n.tag.s) + "</em>" : "") + "</button>";
  }
  /* every line of the diagram in one drawing under the boxes */
  function edgesHtml(lay, b) {
    var h = "";
    (lay.groups || []).forEach(function (g) { h += '<rect class="mdg-grp' + (g.depth > 0 ? " d1" : "") + '" x="' + d1(g.x) + '" y="' + d1(g.y) + '" width="' + d1(g.w) + '" height="' + d1(g.h) + '" rx="8"/>'; });
    (lay.frames || []).forEach(function (f) { h += '<path class="mdg-life" d="M' + d1(f.x) + " " + d1(f.y) + "H" + d1(f.x + f.w) + '"/>'; });
    (lay.lifelines || []).forEach(function (l) { h += '<path class="mdg-life" d="M' + d1(l.x) + " " + d1(l.y1) + "V" + d1(l.y2) + '"/>'; });
    lay.edges.forEach(function (e) {
      h += '<path class="mdg-e e-' + edgeTone(e) + (e.state ? " s-" + esc(e.state) : "") + (e.dash ? " dash" : "") + '" data-from="' + esc(e.from) + '" data-to="' + esc(e.to) + '" d="M' + e.pts.map(function (p) { return d1(p[0]) + " " + d1(p[1]); }).join("L") + '"/>';
      if (!e.plain) (e.both ? [e.pts, e.pts.slice().reverse()] : [e.pts]).forEach(function (q) { h += '<path class="mdg-h e-' + edgeTone(e) + (e.state ? " s-" + esc(e.state) : "") + '" d="M' + head(q).map(function (p) { return d1(p[0]) + " " + d1(p[1]); }).join("L") + 'Z"/>'; });
    });
    (lay.notes || []).forEach(function (t) { h += '<rect class="mdg-nb" x="' + d1(t.x) + '" y="' + d1(t.y) + '" width="' + d1(t.w) + '" height="' + d1(t.h) + '" rx="4"/>'; });
    h = '<svg class="mdg-es" aria-hidden="true" width="' + Math.ceil(b.w + 8) + '" height="' + Math.ceil(b.h + 8) + '">' + h + "</svg>";
    (lay.groups || []).forEach(function (g) { h += '<span class="mdg-grpt" style="left:' + d1(g.x + 8) + "px;top:" + d1(g.y + 4) + 'px">' + esc(g.title) + "</span>"; });
    lay.edges.forEach(function (e) { if (e.label) labelAt(e, lay.groups).forEach(function (l) { h += '<span class="mdg-w bg" style="left:' + (l.x - 3) + "px;top:" + l.y + 'px">' + esc(l.s) + "</span>"; }); });
    (lay.words || []).forEach(function (t) { h += '<span class="mdg-w' + (t.tone === "accent" ? " t-accent" : "") + (t.on ? "" : " bg2") + '" style="left:' + t.x + "px;top:" + t.y + 'px">' + esc(t.s) + "</span>"; });
    /* the family's one light runs down a path while the work is on it */
    lay.edges.forEach(function (e) {
      if (e.state !== "running") return;
      e.pts.forEach(function (p, i) { if (!i) return; var q = e.pts[i - 1], up = Math.abs(p[1] - q[1]) > Math.abs(p[0] - q[0]); if (!up || Math.abs(p[1] - q[1]) < 8) return; h += '<i class="mdg-run" style="left:' + (d1(p[0]) - 1) + "px;top:" + d1(Math.min(p[1], q[1])) + "px;height:" + d1(Math.abs(p[1] - q[1])) + 'px"></i>'; });
    });
    return h;
  }
  function parts(ir) {
    var lay = layout(ir), names = {}, leads = {}, b = bounds(lay);
    lay.nodes.forEach(function (n) { names[n.id] = n.label; });
    if (ir.kind !== "ladder") lay.edges.forEach(function (e) { (leads[e.from] = leads[e.from] || []).push(names[e.to]); });
    return { lay: lay, b: b, w: Math.max(lay.width || 0, b.w + 16), h: b.h + 16, edges: edgesHtml(lay, b), nodes: lay.nodes.map(function (n) { return { id: n.id, html: nodeHtml(ir, n, leads[n.id]) }; }) };
  }
  function noteHtml(note) {
    if (!note.length) return "";
    var all = note.join(" · ");
    return note.length === 1 && all.length < 120 ? '<p class="mdg-note">' + esc(all) + "</p>" : '<details class="mdg-note"><summary>' + esc(note.length === 1 ? "A note on this diagram" : note.length + " notes on this diagram") + "</summary>" + note.map(function (n) { return "<p>" + esc(n) + "</p>"; }).join("") + "</details>";
  }
  function html(ir) {
    if (!ir) return '<p class="mdg-note">Nothing to draw yet. Nothing was invented.</p>';
    var c = check(ir);
    if (!c.ok) return '<p class="mdg-note">' + esc(c.errors.map(function (e) { return e.message; }).join(" ")) + "</p>";
    var p = parts(ir), note = notesOf(ir, p.lay, scene(ir));
    if (!p.lay.nodes.length) return '<p class="mdg-note">' + esc((ir.limits && ir.limits.length ? ir.limits : note).join(" · ") || "Nothing to draw yet. Nothing was invented.") + "</p>";
    return noteHtml(note) + '<div class="mdg-view" role="group" aria-label="' + esc((ir.title || "Diagram") + ", " + p.lay.nodes.length + (p.lay.nodes.length === 1 ? " box" : " boxes")) + '"><div class="mdg-world" style="width:' + Math.ceil(p.w) + "px;height:" + Math.ceil(p.h) + 'px"><div class="mdg-under">' + p.edges + "</div>" + p.nodes.map(function (n) { return n.html; }).join("") + "</div></div>";
  }

  /* the diagram as a still picture inside a page's own text (an answer in Chat): the same boxes and lines, no letter under
     11 px; a wide one is moved sideways, a tall one is cut and opens whole */
  function inline(ir, width) {
    if (!ir || !check(ir).ok) return "";
    var p = parts(ir), s = Math.max(11 / F, Math.min(1, (Number(width) || 340) / p.w)), h = Math.ceil(p.h * s);
    if (!p.lay.nodes.length) return "";
    style();
    return '<div class="mdg-in" role="img" aria-label="' + esc(text(ir).replace(/\n+/g, ". ").slice(0, 900)) + '"><div class="mdg-still" style="height:' + Math.min(h, 420) + 'px"><div class="mdg-world" aria-hidden="true" style="width:' + Math.ceil(p.w) + "px;height:" + Math.ceil(p.h) + "px;transform:scale(" + Math.round(s * 1000) / 1000 + ')"><div class="mdg-under">' + p.edges + "</div>"
      + p.nodes.map(function (n) { return n.html.replace(/^<button type="button"/, "<div").replace(/<\/button>$/, "</div>"); }).join("") + "</div></div>" + (h > 420 ? '<p class="mdg-note">Only the top is shown here. Open it to see all of it.</p>' : "") + "</div>";
  }

  /* ---------------------------------------------------------------- out of the page: words, Mermaid text, a picture */
  function text(ir) {
    if (!ir || !check(ir).ok) return "";
    var names = {}, out = [ir.title || "Diagram"], lay = layout(ir);
    (ir.entities || []).forEach(function (e) { names[e.id] = String(e.label || e.id); });
    out.push("");
    lay.nodes.forEach(function (n) {
      var e = (ir.entities || []).filter(function (x) { return x.id === n.id; })[0] || {}, d = e.depth || 0;
      var sub = (e.sub || []).map(function (q) { return q.s; }).filter(Boolean).join(" · ");
      out.push(new Array(d + 1).join("  ") + "- " + names[n.id] + (sub ? " (" + sub + ")" : n.state ? " (" + n.state + ")" : "") + (e.tag ? " " + e.tag : "") + (n.fields && n.fields.length ? ": " + n.fields.join(", ") : ""));
    });
    var rel = (ir.relations || []).filter(function (r) { return names[r.from] != null && names[r.to] != null; });
    if (rel.length) out.push("", "Arrows:");
    rel.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).forEach(function (r) { out.push("- " + names[r.from] + " → " + names[r.to] + (r.label ? ": " + r.label : r.kind ? " (" + r.kind + ")" : "")); });
    var note = notesOf(ir, lay, null);
    if (note.length) out.push("", "Notes:", note.map(function (n) { return "- " + n; }).join("\n"));
    return out.join("\n");
  }
  /* the diagram in Mermaid's own words (https://mermaid.js.org/intro/syntax-reference.html), to paste into a note or a
     page that draws it. A block that was read from Mermaid is given back as it was written. */
  function mermaid(ir) {
    if (!ir || !check(ir).ok) return "";
    if (ir.source) return ir.source;
    var ids = {}, out = [], es = ir.entities || [], rs = ir.relations || [];
    es.forEach(function (e, i) { ids[e.id] = "n" + i; });
    function q(t) { return '"' + String(t == null ? "" : t).replace(/"/g, "#quot;").replace(/\s+/g, " ") + '"'; }
    function plain(t) { return String(t || "").replace(/[:;,#\n]+/g, " ").replace(/\s+/g, " ").trim() || "step"; }
    if (ir.kind === "sequence") {
      out.push("sequenceDiagram");
      es.forEach(function (e) { out.push("  participant " + ids[e.id] + " as " + plain(e.label || e.id)); });
      rs.filter(function (r) { return typeof r.order === "number"; }).sort(function (a, b) { return a.order - b.order; }).forEach(function (r) { out.push("  " + ids[r.from] + (r.dash ? "-->>" : "->>") + ids[r.to] + ": " + (plain(r.label || r.kind || "message"))); });
      return out.join("\n");
    }
    if (ir.kind === "erd") {
      out.push("erDiagram");
      es.forEach(function (e) { out.push("  " + ids[e.id] + "[" + q(e.label || e.id) + "] {"); (e.fields || []).forEach(function (f) { out.push("    field " + String(typeof f === "string" ? f : f.name).replace(/\W+/g, "_")); }); out.push("  }"); });
      rs.forEach(function (r) { if (r.kind) out.push("  " + ids[r.from] + " ||--o{ " + ids[r.to] + " : " + q(r.label || r.kind)); });
      return out.join("\n");
    }
    if (ir.kind === "class") {
      out.push("classDiagram");
      es.forEach(function (e) { out.push("  class " + ids[e.id] + "[" + q(e.label || e.id) + "]"); });
      rs.forEach(function (r) { if (r.kind === "extends") out.push("  " + ids[r.to] + " <|-- " + ids[r.from]); else if (r.kind === "implements") out.push("  " + ids[r.to] + " <|.. " + ids[r.from]); });
      return out.join("\n");
    }
    if (ir.kind === "timeline" && ir.unit !== "day" && es.length) {
      var lo = Math.min.apply(null, es.map(function (e) { return e.t0; }));
      out.push("gantt", "  dateFormat x", "  axisFormat %M:%S", "  title " + plain(ir.title));
      es.forEach(function (e) { out.push("  " + plain(e.label) + " :" + (e.state === "failed" ? "crit, " : e.state === "running" ? "active, " : e.state === "done" ? "done, " : "") + ids[e.id] + ", " + Math.round(e.t0 - lo) + ", " + Math.max(Math.round(e.t0 - lo) + 1, Math.round(e.t1 - lo))); });
      return out.join("\n");
    }
    out.push("flowchart " + (ir.dir === "LR" || ir.kind === "workflow" || ir.kind === "lifecycle" ? "LR" : "TD"));
    es.forEach(function (e) { var sub = (e.sub || []).map(function (x) { return x.s; }).filter(Boolean).join(" · "); out.push("  " + ids[e.id] + "[" + q((e.label || e.id) + (sub ? " (" + sub + ")" : "")) + "]"); });
    if (ir.kind === "ladder") { var prev = null; es.forEach(function (e) { if (e.depth && ids[e.parent]) out.push("  " + ids[e.parent] + " --- " + ids[e.id]); else { if (prev) out.push("  " + ids[prev.id] + (e.via === "win" ? " ==> " : " --> ") + ids[e.id]); prev = e; } }); }
    rs.forEach(function (r) { out.push("  " + ids[r.from] + (r.dash ? " -.->" : " -->") + (r.label || r.kind ? "|" + q(r.label || r.kind) + "|" : "") + " " + ids[r.to]); });
    return out.join("\n");
  }
  function b64(t) { return W.btoa(unescape(encodeURIComponent(String(t)))); }
  /* the diagram through Android's share sheet (front/shell ShareOut), from where it is also saved: the painter's picture
     as a PNG or an SVG, or as words */
  function share(ir, as) {
    if (!W.MeridianShareOut || typeof W.MeridianShareOut.file !== "function") return "Sharing works in the app, through Android's share sheet.";
    var name = String((ir && ir.title) || "diagram").slice(0, 60);   /* ShareOut makes it a plain file name */
    if (as === "text") { var t = text(ir); return t ? String(W.MeridianShareOut.text(name, t)) : "Nothing to share."; }
    var last = "ok", sent = 0;
    var r = paintPages(ir, { scale: 2 }, function (pic, idx, total) {
      var suffix = total > 1 ? " (" + (idx + 1) + " of " + total + ")" : "";
      if (as === "svg") {
        if (!pic.svg) { last = "This diagram has no SVG."; return false; }
        last = String(W.MeridianShareOut.file(name + suffix + ".svg", "image/svg+xml", b64(pic.svg)));
      } else {
        if (!pic.png) { last = "The picture could not be drawn."; return false; }
        last = String(W.MeridianShareOut.file(name + suffix + ".png", "image/png", String(pic.png).replace(/^data:[^,]*,/, "")));
      }
      sent++;
    });
    if (!r || !r.ok) return (r && r.why) || "The picture could not be drawn.";
    return sent ? last : "The picture could not be drawn.";
  }
  function copyText(t) {
    var P = W.MeridianPhone, N = W.NC;
    try {
      if (P && typeof P.copy === "function") { P.copy(t); return Promise.resolve(true); }
      if (P && typeof P.clip === "function") { P.clip(t); return Promise.resolve(true); }
      if (N && typeof N.clip === "function") { N.clip(t); return Promise.resolve(true); }
    } catch (e) { /* the page's own way below */ }
    function old() {
      var a = W.document.createElement("textarea"), ok = false; a.value = t; a.style.cssText = "position:fixed;opacity:0"; W.document.body.appendChild(a); a.select();
      try { ok = W.document.execCommand("copy"); } catch (e) { ok = false; }
      a.remove(); return ok;
    }
    var C = W.navigator && W.navigator.clipboard;
    return C && C.writeText ? C.writeText(t).then(function () { return true; }, old) : Promise.resolve(old());
  }

  /* ---------------------------------------------------------------- the sheet */
  /* the same names, in the same order, as the work steps' sheet: Core's own (--u-*), then the suite theme's (--th-*). An
     app's --bg and --fg are not used: with no suite theme its page is see-through over the scene, so its ground is no colour */
  var CSS = "#mdg,.mdg-ink,.mdg-in{--dg-accent:var(--u-a,var(--th-accent,var(--mf-a,var(--accent,#4fd1ff))));--dg-bg:var(--u-bg,var(--th-bg,var(--mf-bg,#04060b)));--dg-text:var(--u-fg,var(--th-text,#eef1f8));"
    + "--dg-muted:var(--u-mut,var(--th-muted,var(--mf-mut,#8f9ab0)));--dg-ok:var(--u-ok,var(--th-ok,var(--mf-ok,#5ee6a8)));--dg-bad:var(--u-bad,var(--th-bad,var(--mf-bad,#ff6b6b)));--dg-warn:var(--u-warn,var(--th-warn,var(--mf-warn,#f2c94c)));"
    + "--dg-panel:color-mix(in srgb,var(--dg-text) 6%,var(--dg-bg));--dg-line:color-mix(in srgb,var(--dg-text) 24%,var(--dg-bg));--dg-r:var(--th-r,8px);"
    /* a small word in a state's colour goes toward the text colour, so it reads in the light themes too (3:1 and more) */
    + "--dg-okt:color-mix(in srgb,var(--dg-ok) 55%,var(--dg-text));--dg-badt:color-mix(in srgb,var(--dg-bad) 62%,var(--dg-text));--dg-warnt:color-mix(in srgb,var(--dg-warn) 48%,var(--dg-text));--dg-accentt:color-mix(in srgb,var(--dg-accent) 65%,var(--dg-text))}"
    + "#mdg{position:fixed;z-index:2147483100;inset:0;display:flex;flex-direction:column;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 10px calc(10px + env(safe-area-inset-bottom,0px));background:var(--dg-bg);color:var(--dg-text);font-size:14px;box-sizing:border-box}"
    + "#mdg *{box-sizing:border-box}#mdg .mdg-bar{display:flex;gap:6px;align-items:center;flex:none}#mdg .mdg-bar b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px}"
    + "#mdg .mdg-btn{flex:none;min-width:40px;min-height:40px;padding:4px 10px;background:var(--dg-panel);color:var(--dg-text);border:1px solid var(--dg-line);border-radius:min(var(--dg-r),12px);font:inherit;font-size:13px}"
    + "#mdg .mdg-btn.on{border-color:var(--dg-accent);box-shadow:inset 3px 0 0 var(--dg-accent)}#mdg .mdg-btn[hidden]{display:none}#mdg .mdg-row{display:flex;gap:6px;flex-wrap:wrap;flex:none}#mdg .mdg-row[hidden]{display:none}#mdg .mdg-gap{flex:1}"
    + "#mdg .mdg-body{flex:1;min-height:0;display:flex;flex-direction:column;gap:6px}"
    + ".mdg-note{margin:0;color:var(--dg-muted);font-size:12.5px;flex:none;overflow-wrap:anywhere}.mdg-note p{margin:4px 0}details.mdg-note{max-height:28vh;overflow:auto}.mdg-note summary{min-height:28px;line-height:28px}"
    + ".mdg-view{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none;border:1px solid var(--dg-line);border-radius:min(var(--dg-r),14px)}"
    + ".mdg-world{position:absolute;left:0;top:0;transform-origin:0 0}.mdg-world.glide{transition:transform .28s ease-out}.mdg-es{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}"
    + ".mdg-grp{fill:color-mix(in srgb,var(--dg-panel) 55%,transparent);stroke:var(--dg-line);stroke-width:1.4;stroke-dasharray:6 3}.mdg-grp.d1{fill:color-mix(in srgb,var(--dg-accent) 7%,var(--dg-panel));stroke:color-mix(in srgb,var(--dg-accent) 55%,var(--dg-line))}"
    + ".mdg-grpt{position:absolute;font-size:11.5px;font-weight:700;line-height:18px;color:var(--dg-text);padding:1px 6px;border-radius:4px;background:var(--dg-panel);border:1px solid var(--dg-line);pointer-events:none;white-space:nowrap}"
    + ".mdg-e{fill:none;stroke-width:1.4}.mdg-e.dash,.mdg-life{stroke-dasharray:6 4}.mdg-life{stroke:var(--dg-line);fill:none}"
    + "#mdg .mdg-e.e-accent,.mdg-e.e-accent{stroke:var(--dg-accent)}.mdg-e.e-ok{stroke:var(--dg-ok);stroke-width:2.6}.mdg-e.e-bad{stroke:var(--dg-bad)}.mdg-e.e-line{stroke:var(--dg-line)}.mdg-e.s-running{stroke-width:2.6}"
    + ".mdg-h{stroke:none}.mdg-h.e-accent{fill:var(--dg-accent)}.mdg-h.e-ok{fill:var(--dg-ok)}.mdg-h.e-bad{fill:var(--dg-bad)}.mdg-h.e-line{fill:var(--dg-line)}"
    + "html body .mdg-world .mdg-n{position:absolute;margin:0;padding:0 8px;overflow:hidden;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;text-align:left;background:var(--dg-panel)!important;color:var(--dg-text)!important;border:1px solid var(--dg-accent)!important;border-radius:min(var(--dg-r),10px)!important;clip-path:none!important;box-shadow:none!important;font-family:inherit;font-weight:400;min-width:0;min-height:0;letter-spacing:0;text-transform:none;transform:none!important}"
    + "html body .mdg-world .mdg-n.mdg-b{justify-content:flex-start;padding:6px 10px 6px 11px;border-color:var(--dg-line)!important}.mdg-b::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--dg-line)}"
    + ".mdg-b.is-done::before{background:var(--dg-ok)}.mdg-b.is-failed::before{background:var(--dg-bad)}.mdg-b.is-running::before{background:var(--dg-accent)}.mdg-b.is-waiting::before{background:var(--dg-warn)}"
    + "html body .mdg-world .mdg-n.mdg-b.is-failed{border-color:color-mix(in srgb,var(--dg-bad) 55%,var(--dg-bg))!important}html body .mdg-world .mdg-n.mdg-b.is-running{border-color:var(--dg-accent)!important;box-shadow:0 0 0 2px color-mix(in srgb,var(--dg-accent) 25%,transparent)!important}"
    + "html body .mdg-world .mdg-n.mdg-win{border-color:var(--dg-ok)!important;box-shadow:0 0 0 2px color-mix(in srgb,var(--dg-ok) 30%,transparent)!important}html body .mdg-world .mdg-n.mdg-off{border-style:dashed!important;opacity:.86}html body .mdg-world .mdg-n.mdg-more{border-style:dashed!important}"
    + "html body .mdg-world .mdg-n.mdg-t{background:transparent!important;border:0!important;padding:0;justify-content:flex-start}.mdg-bar1{position:absolute;bottom:0;height:12px;border-radius:3px;background:var(--dg-accent)}.is-done .mdg-bar1{background:var(--dg-ok)}.is-failed .mdg-bar1{background:var(--dg-bad)}.is-waiting .mdg-bar1{background:var(--dg-warn)}"
    + "html body .mdg-world .mdg-n.mdg-dot{border-radius:50%!important;background:var(--dg-accent)!important}html body .mdg-world .mdg-n.mdg-round{border-radius:18px!important}html body .mdg-world .mdg-n.mdg-pick{outline:2px solid var(--dg-accent);outline-offset:2px}"
    + ".mdg-m{position:absolute;height:4px;border-radius:2px;background:var(--dg-line);overflow:hidden}.mdg-m i{display:block;height:100%;background:var(--dg-accent)}.is-done .mdg-m i{background:var(--dg-ok)}.is-failed .mdg-m i{background:var(--dg-bad)}.is-waiting .mdg-m i{background:var(--dg-warn)}"
    + ".mdg-l{display:block;max-width:100%;white-space:pre;overflow:hidden}.mdg-l.b{font-weight:600}.mdg-l.t-muted{color:var(--dg-muted)}.mdg-l.t-ok{color:var(--dg-okt)}.mdg-l.t-bad{color:var(--dg-badt)}.mdg-l.t-warn{color:var(--dg-warnt)}.mdg-l.t-accent{color:var(--dg-accentt)}"
    + ".mdg-tag{position:absolute;right:4px;top:6px;font-style:normal;font-size:12px;line-height:19px;padding:0 7px;border-radius:9px;background:var(--dg-line);color:var(--dg-text)}"
    + ".mdg-w{position:absolute;white-space:pre;font-size:12px;line-height:15px;pointer-events:none}.mdg-w.t-accent{color:var(--dg-accentt)}.mdg-w.bg2{background:color-mix(in srgb,var(--dg-bg) 80%,transparent)}.mdg-nb{fill:var(--dg-panel);stroke:var(--dg-line)}.mdg-w.bg{background:var(--dg-bg);color:var(--dg-muted);padding:0 3px}"
    + ".mdg-run{position:absolute;width:3px;overflow:hidden;pointer-events:none}.mdg-run::before{content:'';position:absolute;inset:0;background:linear-gradient(180deg,transparent 30%,color-mix(in srgb,var(--dg-accent) 55%,#fff) 60%,transparent 90%);animation:mdg-down calc(var(--ml-p,6s) / 2) linear infinite;will-change:transform,opacity}"
    + "@keyframes mdg-down{0%{transform:translateY(-60%);opacity:0}15%{opacity:.5}70%{opacity:1}100%{transform:translateY(50%);opacity:0}}"
    + "html:is(.mf-still,.u-still,.u-nolights,[data-motion=\"reduce\"],[data-motion=\"off\"],[data-mglow=\"off\"]) .mdg-run{display:none}html:is(.mf-still,.u-still,[data-motion=\"reduce\"],[data-motion=\"off\"]) .mdg-world.glide{transition:none}@media (prefers-reduced-motion:reduce){.mdg-run{display:none}.mdg-world.glide{transition:none}}"
    + "#mdg .mdg-panel{flex:none;max-height:46vh;overflow:auto;border:1px solid var(--dg-line);border-top:2px solid var(--dg-accent);border-radius:min(var(--dg-r),14px);padding:10px 12px;background:var(--dg-panel)}#mdg .mdg-panel[hidden]{display:none}"
    + "#mdg .mdg-ph{display:flex;gap:8px;align-items:flex-start}#mdg .mdg-ph b{flex:1;min-width:0;overflow-wrap:anywhere;font-size:14.5px}#mdg .mdg-panel small{color:var(--dg-muted);font-size:12.5px;display:block;margin:2px 0}#mdg .mdg-panel h4{margin:10px 0 4px;font-size:12.5px;color:var(--dg-muted);font-weight:600}"
    + "#mdg pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.45 'JetBrains Mono','Roboto Mono',ui-monospace,monospace;color:var(--dg-text)}#mdg pre .add{color:var(--dg-okt)}#mdg pre .del{color:var(--dg-badt)}"
    + ".mdg-in{color:var(--dg-text)}.mdg-still{position:relative;overflow-x:auto;overflow-y:hidden;border-radius:min(var(--dg-r),12px);background:var(--dg-bg)}.mdg-still .mdg-n{pointer-events:none}"
    + "#mdg .mdg-ev{margin:0;white-space:pre-wrap;font-size:13px;color:var(--dg-muted);flex:none;overflow-wrap:anywhere}#mdg .mdg-ev:empty{display:none}#mdg .mdg-text{flex:1;overflow:auto;border:1px solid var(--dg-line);border-radius:min(var(--dg-r),14px);padding:10px}";
  function style() {
    var D = W.document; if (!D || !D.head || D.getElementById("mdg-css")) return;
    var css = D.createElement("style"); css.id = "mdg-css"; css.textContent = CSS; D.head.appendChild(css);
  }
  function diffHtml(t) { return String(t).split("\n").map(function (l) { return /^\+(?!\+\+)/.test(l) ? '<span class="add">' + esc(l) + "</span>" : /^-(?!--)/.test(l) ? '<span class="del">' + esc(l) + "</span>" : esc(l); }).join("\n"); }

  var shown = null;   /* the one sheet that is open */
  function open(ir, o) {
    if (typeof document === "undefined") return { ok: false, why: "no page" };
    o = o || {};
    if (shown) shown.close();
    var stale = document.getElementById("mdg"); if (stale) stale.remove();
    style();
    var root = document.createElement("div"); root.id = "mdg"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true");
    var views = o.views || [], cur = views.length ? views[0].id : "", unfold = {}, asText = false, drawn = {}, under = "", noteWas = null, late = false, picked = "", said = "";
    var z = 1, ox = 0, oy = 0, own = false, base = 1, me = { ok: true, root: root, update: update, close: close, back: back };
    if (views.length) ir = make(ir);
    root.setAttribute("aria-label", (ir && ir.title) || "Diagram");
    root.innerHTML = '<div class="mdg-bar"><b></b><button type="button" class="mdg-btn" data-out="1" aria-expanded="false">Share</button><button type="button" class="mdg-btn" data-x="1">Close</button></div>'
      + '<div class="mdg-row mdg-outs" hidden><button type="button" class="mdg-btn" data-share="1">Picture (PNG)</button><button type="button" class="mdg-btn" data-share="svg">Drawing (SVG)</button><button type="button" class="mdg-btn" data-copy="mermaid">Copy as Mermaid</button><button type="button" class="mdg-btn" data-share="text">As words</button></div>'
      + '<div class="mdg-row">' + views.map(function (v) { return '<button type="button" class="mdg-btn" data-view="' + esc(v.id) + '">' + esc(v.label) + "</button>"; }).join("") + '<button type="button" class="mdg-btn" data-text="1">Words</button><span class="mdg-gap"></span><button type="button" class="mdg-btn" data-z="-1" aria-label="Smaller">−</button><button type="button" class="mdg-btn" data-z="1" aria-label="Larger">+</button><button type="button" class="mdg-btn" data-reset="1">Reset</button></div>'
      + '<p class="mdg-ev" aria-live="polite"></p><div class="mdg-body"></div><div class="mdg-panel" hidden></div>';
    document.body.appendChild(root);
    var body = root.querySelector(".mdg-body"), panel = root.querySelector(".mdg-panel"), world = null, view = null;
    function make(was) { var v = views.filter(function (x) { return x.id === cur; })[0]; try { return v ? v.make(unfold) : was; } catch (e) { return was; } }
    function say(t) { said = t || ""; var el = root.querySelector(".mdg-ev"); if (el) el.textContent = said; }
    function place() { if (world) world.style.transform = "translate(" + d1(ox) + "px," + d1(oy) + "px) scale(" + Math.round(z * 1000) / 1000 + ")"; }
    function zoomAt(nz, x, y) { nz = Math.max(0.15, Math.min(3, nz)); ox = x - (x - ox) * nz / z; oy = y - (y - oy) * nz / z; z = nz; place(); }
    /* the start: as wide as the page, but never so small that a letter is under 11 px */
    function reset(p) {
      if (!view || !world) return;
      var vw = view.clientWidth || 390, vh = view.clientHeight || 600, w = parseFloat(world.style.width) || vw, h = parseFloat(world.style.height) || vh;
      base = z = Math.max(11 / F, Math.min(1.15, vw / w)); own = false;
      ox = w * z < vw ? (vw - w * z) / 2 : 0; oy = 0;
      /* what runs now is on the page from the start */
      if (p) follow(p, vh, true);
      place();
    }
    function follow(p, vh, now) {
      var n = p.lay.nodes.filter(function (x) { return x.state === "running"; }).pop(); if (!n || own) return;
      var top = oy + n.y * z, low = oy + (n.y + n.h) * z;
      if (low <= vh - 8 && top >= 0) return;
      oy = Math.min(0, vh * 0.7 - (n.y + n.h) * z);
      if (!now) { world.classList.add("glide"); setTimeout(function () { if (world) world.classList.remove("glide"); }, 320); }
      place();
    }
    function mount() {
      body.innerHTML = ""; world = view = null; drawn = {}; under = ""; noteWas = null;
      root.querySelector(".mdg-bar b").textContent = (ir && ir.title) || "Diagram";
      Array.prototype.forEach.call(root.querySelectorAll("[data-view]"), function (b) { b.classList.toggle("on", !asText && b.getAttribute("data-view") === cur); b.setAttribute("aria-pressed", String(!asText && b.getAttribute("data-view") === cur)); });
      var tb = root.querySelector("[data-text]"); tb.classList.toggle("on", asText); tb.setAttribute("aria-pressed", String(asText));
      if (asText && ir) { body.innerHTML = '<pre class="mdg-text" tabindex="0">' + esc(text(ir)) + "</pre>"; return; }
      body.innerHTML = html(ir);
      view = body.querySelector(".mdg-view"); world = body.querySelector(".mdg-world");
      if (!view || !world) return;
      var p = parts(ir); under = p.edges; p.nodes.forEach(function (n) { drawn[n.id] = n.html; });
      noteWas = JSON.stringify(notesOf(ir, p.lay, null));
      gestures(); reset(p);
    }
    /* only what is different is drawn again: the boxes stay where the finger is */
    function update(next) {
      if (document.hidden) { late = true; if (next) ir = next; return; }
      late = false;
      ir = next || (views.length ? make(ir) : ir);
      if (!ir || asText || !world || !check(ir).ok) { var keep = body.firstChild ? body.firstChild.scrollTop : 0; mount(); if (asText && body.firstChild) body.firstChild.scrollTop = keep; return; }
      var p = parts(ir), have = {}, at = {}, ns = JSON.stringify(notesOf(ir, p.lay, null));
      if (!p.lay.nodes.length || (ns !== noteWas && !own)) { mount(); return; }
      Array.prototype.forEach.call(world.querySelectorAll(".mdg-n"), function (el) { at[el.getAttribute("data-id")] = el; });
      p.nodes.forEach(function (n) {
        have[n.id] = n.html;
        if (drawn[n.id] === n.html && at[n.id]) return;
        var t = document.createElement("template"); t.innerHTML = n.html; var el = t.content.firstChild;
        if (n.id === picked) el.classList.add("mdg-pick");
        if (at[n.id]) { var focus = document.activeElement === at[n.id]; at[n.id].replaceWith(el); if (focus) el.focus({ preventScroll: true }); } else world.appendChild(el);
      });
      Object.keys(drawn).forEach(function (id) { if (!have[id] && at[id]) at[id].remove(); });
      drawn = have;
      if (p.edges !== under) { under = p.edges; world.querySelector(".mdg-under").innerHTML = p.edges; }
      world.style.width = Math.ceil(p.w) + "px"; world.style.height = Math.ceil(p.h) + "px";
      follow(p, view.clientHeight || 600, false);
      if (picked) detail(picked, true);
    }
    function entity(id) { return ((ir && ir.entities) || []).filter(function (e) { return e.id === id; })[0]; }
    /* a tap: what this box is, in the words that were recorded for it */
    function detail(id, again) {
      var e = entity(id), el = Array.prototype.filter.call(world ? world.querySelectorAll(".mdg-n") : [], function (x) { return x.getAttribute("data-id") === id; })[0];
      if (!e) { if (again) shut(); return; }
      var d = e.detail || {}, ev = evidenceOf(ir, id), h = '<div class="mdg-ph"><b>' + esc(e.label || e.id) + '</b><button type="button" class="mdg-btn" data-shut="1">Close</button></div>';
      var meta = [d.state || (d.kind ? "" : e.state), d.took, d.engine ? "by the " + cap1(d.engine) + " engine" : ""].filter(Boolean).join(" · ");
      if (meta) h += "<small>" + esc(meta) + "</small>";
      if (d.html) h += d.html;
      if (d.words) h += (d.kind ? "<h4>What it said</h4>" : "") + "<pre>" + (/^@@|^--- |^diff /m.test(d.words) ? diffHtml(d.words) : esc(d.words)) + "</pre>";
      if (d.diff) h += "<h4>The change</h4><pre>" + diffHtml(d.diff) + "</pre>";
      if (d.out) h += "<h4>Output</h4><pre>" + esc(d.out) + "</pre>";
      if (d.cards && d.cards.length) h += "<h4>Knowledge cards</h4><div class=\"mdg-row\">" + d.cards.map(function (c) { return '<button type="button" class="mdg-btn" data-card="' + esc(c) + '">' + esc(c) + "</button>"; }).join("") + "</div><div class=\"mdg-card\"></div>";
      if (ev.length) h += "<h4>Where it stands</h4><pre>" + esc(ev.join("\n")) + "</pre>";
      if (!d.html && !d.words && !d.diff && !d.out && !(d.cards && d.cards.length) && !ev.length) h += "<small>" + esc(d.kind ? "It recorded no words." : "Nothing more is recorded about it.") + "</small>";
      if (d.act) h += '<div class="mdg-row" style="margin-top:10px"><button type="button" class="mdg-btn" data-act="' + esc(d.act.id) + '">' + esc(d.act.label) + "</button></div>";
      if (again && panel.__h === h) return;
      var top = again ? panel.scrollTop : 0; panel.__h = h; panel.innerHTML = h; panel.hidden = false; panel.scrollTop = top;
      if (!again) { unpick(); picked = id; if (el) { el.classList.add("mdg-pick"); reveal(el); } }
    }
    /* the box that was tapped stays in sight over the panel that opened */
    function reveal(el) {
      var v = view.getBoundingClientRect(), r = el.getBoundingClientRect();
      if (r.bottom > v.bottom) { oy -= Math.min(r.bottom - v.bottom + 8, Math.max(0, r.top - v.top - 8)); place(); }
    }
    function unpick() { var was = root.querySelector(".mdg-pick"); if (was) was.classList.remove("mdg-pick"); picked = ""; }
    function shut() { panel.hidden = true; panel.innerHTML = ""; panel.__h = ""; unpick(); }
    function back() { if (!panel.hidden) { shut(); return true; } var outs = root.querySelector(".mdg-outs"); if (!outs.hidden) { outs.hidden = true; return true; } close(); return true; }
    function wake() { if (!document.hidden && late) update(); }
    function close() { if (shown !== me) return; shown = null; document.removeEventListener("visibilitychange", wake); document.removeEventListener("keydown", keys, true); root.remove(); if (typeof o.onClose === "function") { try { o.onClose(); } catch (e) { } } }
    function keys(ev) { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); back(); } }
    root.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!b) return;
      function g(n) { return b.getAttribute(n); }
      if (g("data-x")) { close(); return; }
      if (g("data-shut")) { shut(); return; }
      if (g("data-out")) { var outs = root.querySelector(".mdg-outs"); outs.hidden = !outs.hidden; b.setAttribute("aria-expanded", String(!outs.hidden)); return; }
      if (g("data-share")) {
        if (!ir) { say("Nothing to share: nothing was drawn."); return; }
        say("Drawing the picture…");
        setTimeout(function () { var r = share(ir, g("data-share")); say(r === "ok" ? "" : r); }, 30);
        return;
      }
      if (g("data-copy")) { var t = mermaid(ir); if (!t) { say("Nothing to copy: nothing was drawn."); return; } copyText(t).then(function (ok) { say(ok ? "Copied as Mermaid text." : "The text could not be copied on this page."); }); return; }
      if (g("data-text")) { asText = !asText; shut(); mount(); return; }
      if (g("data-view")) { cur = g("data-view"); asText = false; shut(); ir = make(ir); mount(); return; }
      if (g("data-reset")) { if (world) { world.classList.add("glide"); setTimeout(function () { if (world) world.classList.remove("glide"); }, 320); } reset(ir && world ? parts(ir) : null); return; }
      if (g("data-z")) { if (view) { own = true; zoomAt(z * (Number(g("data-z")) > 0 ? 1.25 : 0.8), view.clientWidth / 2, view.clientHeight / 2); } return; }
      if (g("data-act")) { if (typeof o.onAct === "function") o.onAct(g("data-act"), me); return; }
      if (g("data-card")) {
        var into = panel.querySelector(".mdg-card"), c = typeof o.onCard === "function" ? o.onCard(g("data-card")) : null;
        Promise.resolve(c).then(function (k) { if (into) into.innerHTML = k ? "<h4>" + esc(k.title || g("data-card")) + "</h4><pre>" + esc(k.body || "") + "</pre>" : "<small>This card is not in this app's library.</small>"; }, function () { if (into) into.innerHTML = "<small>The card could not be read.</small>"; });
        return;
      }
      if (b.classList.contains("mdg-n")) {
        if (moved) return;
        if (g("data-more")) { unfold[g("data-more")] = 1; own = true; update(); return; }
        if (picked === g("data-id") && !panel.hidden) shut(); else detail(g("data-id"));
      }
    });
    /* one finger moves it, two fingers zoom, a double tap goes nearer and back. A move that starts on a box is still a move. */
    var moved = false;
    function gestures() {
      var at = {}, start = null, tapAt = 0, tapX = 0, tapY = 0, v = view;
      function pts() { return Object.keys(at).map(function (k) { return at[k]; }); }
      function begin() {
        var p = pts(), r = v.getBoundingClientRect();
        start = p.length > 1 ? { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, z: z, mx: (p[0].x + p[1].x) / 2 - r.left, my: (p[0].y + p[1].y) / 2 - r.top, ox: ox, oy: oy, two: true } : p.length ? { x: p[0].x, y: p[0].y, ox: ox, oy: oy } : null;
      }
      v.addEventListener("pointerdown", function (ev) { if (ev.button) return; at[ev.pointerId] = { x: ev.clientX, y: ev.clientY }; if (pts().length === 1) moved = false; begin(); });
      v.addEventListener("pointermove", function (ev) {
        if (!at[ev.pointerId] || !start) return;
        at[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
        var p = pts(), r = v.getBoundingClientRect();
        if (start.two && p.length > 1) {
          var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), mx = (p[0].x + p[1].x) / 2 - r.left, my = (p[0].y + p[1].y) / 2 - r.top, nz = Math.max(0.15, Math.min(3, start.z * d / start.d));
          moved = own = true; ox = mx - (start.mx - start.ox) * nz / start.z; oy = my - (start.my - start.oy) * nz / start.z; z = nz; place(); return;
        }
        var dx = p[0].x - start.x, dy = p[0].y - start.y;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 8) return;
        if (!moved) { try { v.setPointerCapture(ev.pointerId); } catch (e) { } }
        moved = own = true; ox = start.ox + dx; oy = start.oy + dy; place();
      });
      function up(ev) {
        if (!at[ev.pointerId]) return;
        delete at[ev.pointerId]; begin();
        if (moved || ev.type === "pointercancel") { tapAt = 0; return; }
        var t = ev.timeStamp || Date.now();
        if (t - tapAt < 320 && Math.hypot(ev.clientX - tapX, ev.clientY - tapY) < 30) {
          var r = v.getBoundingClientRect(); tapAt = 0; moved = own = true; shut();
          if (world) { world.classList.add("glide"); setTimeout(function () { if (world) world.classList.remove("glide"); }, 320); }
          if (z > base * 1.3) reset(null); else zoomAt(z * 1.8, ev.clientX - r.left, ev.clientY - r.top);
          return;
        }
        tapAt = t; tapX = ev.clientX; tapY = ev.clientY;
      }
      v.addEventListener("pointerup", up); v.addEventListener("pointercancel", up);
      v.addEventListener("wheel", function (ev) { ev.preventDefault(); var r = v.getBoundingClientRect(); own = true; zoomAt(z * (ev.deltaY < 0 ? 1.12 : 0.9), ev.clientX - r.left, ev.clientY - r.top); }, { passive: false });
      /* a box reached with the keyboard or TalkBack comes into sight */
      v.addEventListener("focusin", function (ev) { v.scrollLeft = v.scrollTop = 0; var el = ev.target.closest && ev.target.closest(".mdg-n"); if (!el || !el.matches(":focus-visible")) return; var a = v.getBoundingClientRect(), r = el.getBoundingClientRect(); if (r.top < a.top || r.bottom > a.bottom || r.left < a.left || r.right > a.right) { own = true; ox += a.left + 12 - r.left; oy += a.top + a.height / 3 - r.top; place(); } });
    }
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("keydown", keys, true);
    shown = me; mount();
    return me;
  }

  /* media.diagram: another engine's (or a page's) way to a diagram. What it has is drawn, nothing is filled in; show opens
     it on the page. The answer is its words, so an engine that only needs the text has it too. */
  if (W.MeridianEngines) W.MeridianEngines.answer("media", "diagram", function (q) {
    var ir = q.ir || null, m = null;
    if (q.run) ir = fromLadder(q.run, q.now); else if (q.map) ir = q.classes ? classesFromMap(q.map) : fromMap(q.map); else if (q.files) ir = q.classes ? fromClasses(q.files) : fromSources(q.files); else if (q.work) ir = fromWork(q.work);
    else if (q.mermaid != null) { m = W.MeridianMermaid ? W.MeridianMermaid.parse(q.mermaid) : { ok: false, why: "Mermaid blocks are not read in this app." }; if (!m.ok) throw new Error(m.why); ir = m.ir; }
    if (!ir) throw new Error("There is nothing to draw: give a run, a map, files, work lines, a Mermaid block or a diagram.");
    var c = check(ir); if (!c.ok) throw new Error(c.errors[0].message);
    if (q.title) ir.title = String(q.title);
    var shown_ = !!(q.show && open(ir).ok);
    return { title: ir.title, kind: ir.kind, boxes: layout(ir).nodes.length, text: text(ir), mermaid: mermaid(ir), shown: shown_ };
  });

  W.MeridianDiagram = { check: check, layout: layout, scene: scene, scenes: scenes, paint: paint, paintPages: paintPages, fromSources: fromSources, fromMap: fromMap, fromClasses: fromClasses, classesFromMap: classesFromMap, fromRun: fromRun, fromText: fromText, fromLadder: fromLadder, fromWork: fromWork, importSpec: importSpec, html: html, open: open, share: share,
    text: text, inline: inline, mermaid: mermaid, took: took, style: style, isOpen: function () { return !!shown; }, back: function () { return shown ? shown.back() : false; }, close: function () { if (shown) shown.close(); } };
})(typeof window === "undefined" ? globalThis : window);
