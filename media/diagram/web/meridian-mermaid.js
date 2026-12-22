/* MERIDIAN_MERMAID  meridian-mermaid.js: a Mermaid block read into this station's diagram, so the one painter draws it.
     MeridianMermaid.parse(text) -> { ok: true, ir } or { ok: false, why }
   It reads the common syntax of flowchart, sequence, class, state, ER, gantt and mindmap, as Mermaid's documentation
   writes it (https://mermaid.js.org/syntax/flowchart.html and its neighbours, read 2026-12-22). What only decorates
   (colours, classes, links, icons) is left out without a word. What it cannot read is refused with the line, and the
   caller shows the source as code: a diagram is never half a guess. */
(function (W) {
  "use strict";
  if (W.MeridianMermaid) return;
  function Bad(line, why) { this.line = line; this.why = why || "this line is not one it knows"; }
  function text(t) {
    t = String(t == null ? "" : t).trim();
    if (/^"[\s\S]*"$/.test(t)) t = t.slice(1, -1).trim();
    if (/^`[\s\S]*`$/.test(t)) t = t.slice(1, -1);
    return t.replace(/<br\s*\/?>/gi, " ").replace(/<[^<>]*>/g, "").replace(/#quot;/g, '"').replace(/#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/#35;/g, "#").replace(/\*\*|__/g, "").replace(/\bfa[bklrs]?:fa-[\w-]+\s*/g, "").replace(/\s+/g, " ").trim();
  }
  function pad(n) { return ("000" + n).slice(-4); }

  /* what a diagram is made of, in the order it was written: the ids keep that order, so the picture does too */
  function book(kind) {
    var at = {}, list = [], rel = [], notes = [];
    return {
      list: list, rel: rel, notes: notes,
      put: function (key, label) {
        if (!Object.prototype.hasOwnProperty.call(at, key)) { at[key] = { id: "m" + pad(list.length) + ":" + key, label: label != null ? label : key, evidence: [] }; list.push(at[key]); }
        else if (label != null) at[key].label = label;
        return at[key];
      },
      has: function (key) { return Object.prototype.hasOwnProperty.call(at, key); },
      link: function (a, b, o) { var r = Object.assign({ id: "r" + pad(rel.length), from: a.id, to: b.id, kind: "written" }, o || {}); if (!r.label) delete r.label; rel.push(r); return r; },
      ir: function (more) { return Object.assign({ schemaVersion: 1, kind: kind, title: "Diagram", producer: "mermaid", entities: list, relations: rel, unknown: [], findings: [], limits: notes }, more || {}); }
    };
  }

  /* ---------------------------------------------------------------- flowchart */
  var SHAPES = [["(((", ")))"], ["((", "))", "round"], ["([", "])", "round"], ["[[", "]]"], ["[(", ")]", "round"], ["[/", "/]"], ["[/", "\\]"], ["[\\", "\\]"], ["[\\", "/]"], ["{{", "}}"], ["(", ")", "round"], ["[", "]"], ["{", "}"], [">", "]"]];
  /* a text in brackets, from i: quotes may hold the closing bracket */
  function inside(s, i, close) {
    var q = false, j;
    for (j = i; j < s.length; j++) { if (s.charAt(j) === '"') q = !q; else if (!q && s.substr(j, close.length) === close) return j; }
    return -1;
  }
  function flowNode(s, i, B, line) {
    var m = /^[^\s\[\](){}<>|&;"'`~@:=.\/\\-](?:[^\s\[\](){}<>|&;"'`~@:=.\/\\-]|-(?![-.>=])|\.(?![-.])|=(?!=)|\/|\\)*/.exec(s.slice(i)), k, j;
    if (!m) throw new Bad(line);
    var id = m[0], label = null, shape = ""; i += id.length;
    if (s.substr(i, 2) === "@{") {
      j = inside(s, i + 2, "}"); if (j < 0) throw new Bad(line, "a bracket is not closed");
      var body = s.slice(i + 2, j), l = /\blabel\s*:\s*("(?:[^"]*)"|[^,}]+)/.exec(body); if (l) label = text(l[1]); if (/circ|round|stadium|cyl/.test(body)) shape = "round"; i = j + 1;
    } else for (k = 0; k < SHAPES.length; k++) {
      if (s.substr(i, SHAPES[k][0].length) !== SHAPES[k][0]) continue;
      j = inside(s, i + SHAPES[k][0].length, SHAPES[k][1]); if (j < 0) continue;
      var t = s.slice(i + SHAPES[k][0].length, j); if (k > 0 && /^[\[(\/\\{]/.test(t) && SHAPES[k][0].length === 1 && !/^"/.test(t)) throw new Bad(line, "a bracket is not closed");
      label = text(t.replace(/^[a-z]+:[^|]*\|/, "")); shape = SHAPES[k][2] || ""; i = j + SHAPES[k][1].length; break;
    }
    if (k === SHAPES.length && /^[\[({>]/.test(s.slice(i))) throw new Bad(line, "a bracket is not closed");
    if ((m = /^:::[\w-]+/.exec(s.slice(i)))) i += m[0].length;
    var e = B.put(id, label); if (shape) e.shape = shape;
    return { e: e, i: i };
  }
  var HEAD = "(?:<|[ox](?=[-=]))?", ARROW = "(?:--+>|--+[ox]|---+|==+>|==+[ox]|===+|-\\.+->|-\\.+-[ox]|-\\.+-)", SHUT = "(?:--+>|--+[ox]|---+|==+>|==+[ox]|===+|\\.+->|\\.+-[ox]|\\.+-)";
  var LINK = new RegExp("^\\s*(?:[\\w-]+@)?(?:(~~~+)|(" + HEAD + ARROW + ")(?:\\s*\\|([^|]*)\\|)?|(" + HEAD + "(?:--|==|-\\.)\\s*)((?:\"[^\"]*\"|(?!--|==|\\.-).)+?)\\s*(" + SHUT + "))");
  function flowchart(rows, dir) {
    var B = book("architecture"), stack = [], groups = [], subs = {}, i;
    for (i = 0; i < rows.length; i++) {
      var s = rows[i].s, line = rows[i].n, m;
      if (/^(style|classDef|class|linkStyle|click|accTitle|accDescr|href)\b/.test(s) || /^[\w-]+@\{\s*(animate|animation|curve)/.test(s)) continue;
      if ((m = /^direction\s+(\w+)$/.exec(s))) { if (!stack.length) dir = m[1]; continue; }
      if ((m = /^subgraph\b\s*(.*)$/.exec(s))) {
        var g = /^([^\s\[]+)\s*\[([\s\S]*)\]$/.exec(m[1]) || [0, m[1].replace(/"/g, "").trim() || "group", m[1] || "group"];
        var gr = { key: g[1], title: text(g[2]), start: B.list.length, has: [], line: line, parent: stack.length ? stack[stack.length - 1] : null, depth: stack.length }; stack.push(gr); groups.push(gr); subs[g[1]] = gr; continue;
      }
      if (s === "end") { if (!stack.length) throw new Bad(line, "an end with no group"); stack.pop(); continue; }
      var at = 0, prev = null, n0 = B.list.length;
      for (;;) {
        var set = [];
        for (;;) {
          while (s.charAt(at) === " ") at++;
          var r = flowNode(s, at, B, line); set.push(r.e); at = r.i; stack.forEach(function (gg) { if (gg.has.indexOf(r.e) < 0) gg.has.push(r.e); });
          m = /^\s*&\s*/.exec(s.slice(at)); if (!m) break; at += m[0].length;
        }
        if (prev) prev.set.forEach(function (a) { set.forEach(function (b) {
          if (prev.hidden) return;
          B.link(a, b, { label: prev.label, dash: prev.dash, both: prev.both, plain: prev.plain });
        }); });
        if (/^\s*$/.test(s.slice(at))) break;
        m = LINK.exec(s.slice(at)); if (!m) throw new Bad(line);
        var arrow = m[2] || (m[4] || "") + (m[6] || "");
        prev = { set: set, hidden: !!m[1], label: text(m[3] != null ? m[3] : m[5]), dash: /\./.test(arrow), both: /^\s*[<ox]/.test(arrow) && /[>ox]$/.test(arrow) };
        if (!/[>ox]\s*$/.test(arrow) && !m[1]) prev.plain = true;
        at += m[0].length;
      }
    }
    if (stack.length) throw new Bad(stack[0].line, "a group is not closed");
    /* an arrow to a group's name goes to the group: it gets a box of its own only then */
    var gOut = [];
    groups.forEach(function (g, gi) {
      g.gid = "g" + pad(gi);
      var own = B.list.filter(function (e) { return e.id.split(":").slice(1).join(":") === g.key; })[0];
      if (own && own.label === g.key) own.label = g.title;
      if (g.has.length) {
        B.notes.push("Group " + g.title + ": " + g.has.map(function (e) { return e.label; }).join(", "));
        gOut.push({ id: g.gid, key: g.key, title: g.title, parent: g.parent && g.parent.has.length ? g.parent.gid : null, depth: g.depth, members: g.has.map(function (e) { return e.id; }) });
      }
    });
    return B.ir(gOut.length ? { title: "Flowchart", dir: dir, groups: gOut } : { title: "Flowchart", dir: dir });
  }

  /* ---------------------------------------------------------------- sequence */
  function sequence(rows) {
    var B = book("sequence"), order = 0, depth = 0, i;
    var MSG = /^(.*?\S)\s*(<<-->>|<<->>|--?\|[\\\/]|--?\\\\|--?\/\/|[\\\/]\|--?|\/\/--?|-->>|->>|--\)|-\)|--x|-x|-->|->)\s*(?:\(\)\s*)?([+-]?)\s*(?:\(\)\s*)?([^:]+?)\s*(?::\s*([\s\S]*))?$/;
    function who(name) { name = name.replace(/(?<!\s)\s*\(\)\s*$/, "").trim(); return B.put(name); }
    for (i = 0; i < rows.length; i++) {
      var s = rows[i].s, line = rows[i].n, m;
      if (/^(autonumber|activate|deactivate|links?|properties|details|accTitle|accDescr|destroy|title)\b/.test(s)) continue;
      if ((m = /^(?:create\s+)?(?:participant|actor)\s+(.+)$/.exec(s))) {
        var p = m[1], al = /^(.*?\S)(?:@\{([^}]*)\})?(?:\s+as\s+(.+))?\s*$/.exec(p), in2 = al[2] && /["']?alias["']?\s*:\s*["']([^"']*)/.exec(al[2]); B.put(al[1].trim(), text(al[3] || in2 && in2[1] || al[1])); continue;
      }
      if (/^box\b/.test(s)) { depth++; continue; }
      if ((m = /^(loop|alt|opt|par|critical|break|rect)\b\s*(.*)$/.exec(s))) { depth++; if (m[1] !== "rect") B.rel.push({ frame: true, order: order++, label: m[1] + (m[2] ? ": " + text(m[2]) : "") }); continue; }
      if ((m = /^(else|and|option)\b\s*(.*)$/.exec(s))) { B.rel.push({ frame: true, order: order++, label: m[1] + (m[2] ? ": " + text(m[2]) : "") }); continue; }
      if (s === "end") { if (!depth) throw new Bad(line, "an end with nothing open"); depth--; continue; }
      if ((m = /^note\s+(right of|left of|over)\s+([^:]+):\s*([\s\S]*)$/i.exec(s))) { var ps = m[2].split(",").map(who); B.link(ps[0], ps[ps.length - 1], { order: order++, label: text(m[3]), note: true }); continue; }
      m = MSG.exec(s); if (!m) throw new Bad(line);
      B.link(who(m[1]), who(m[4]), { order: order++, label: text(m[5] || ""), dash: /--/.test(m[2]), plain: /^--?>$/.test(m[2]), both: /^<</.test(m[2]) });
    }
    if (depth) throw new Bad(rows[rows.length - 1].n, "a block is not closed");
    B.rel.forEach(function (r, k) { if (r.frame && B.list.length) { r.id = "f" + pad(k); r.from = B.list[0].id; r.to = B.list[0].id; } });
    B.list.forEach(function (e, k) { e.col = k; });
    return B.ir({ title: "Sequence" });
  }

  /* ---------------------------------------------------------------- class */
  var CLS = "(`[^`]+`|[^\\s:`\"{}<>|*.~\\[\\]()]+)(?:~([^~\\s]*(?:~[^~]*~)?[^~]*)~)?";
  function classes(rows, dir) {
    var B = book("architecture"), open = null, spaces = [], i;
    var REL = new RegExp("^" + CLS + "\\s*(?:\"([^\"]*)\")?\\s*((?:<\\||<|\\*|o|\\(\\))?(?:--|\\.\\.)(?:\\|>|>|\\*|o|\\(\\))?)\\s*(?:\"([^\"]*)\")?\\s*" + CLS + "\\s*(?::\\s*(.*))?$");
    function cls(n, g) { n = n.replace(/`/g, ""); var fresh = !B.has(n), e = B.put(n); if (fresh || g) { if (g) e.label = n + "<" + g.replace(/~([^~]*)~/g, "<$1>") + ">"; } e.fields = e.fields || []; return e; }
    function member(e, t) { t = t.trim().replace(/[*$]$/, "").replace(/~([^~]*)~/g, "<$1>"); var a = /^<<(.+)>>$/.exec(t); if (a) e.fields.unshift("«" + a[1].trim() + "»"); else if (t) e.fields.push(t); }
    for (i = 0; i < rows.length; i++) {
      var s = rows[i].s, line = rows[i].n, m;
      if (open) { if (/\}\s*$/.test(s) && !/\{/.test(s)) { member(open, s.replace(/\}\s*$/, "")); open = null; } else member(open, s); continue; }
      if (/^(style|classDef|cssClass|click|link|callback|accTitle|accDescr)\b/.test(s)) continue;
      if ((m = /^direction\s+(\w+)$/.exec(s))) { dir = m[1]; continue; }
      if ((m = /^namespace\s+([^\s{\[]+)\s*(?:\["([^"]*)"\])?\s*\{\s*(\}?)$/.exec(s))) { if (!m[3]) spaces.push({ t: m[2] || m[1], has: [] }); continue; }
      if (s === "}") { var sp = spaces.pop(); if (!sp) throw new Bad(line, "a bracket with nothing open"); if (sp.has.length) B.notes.push("Namespace " + sp.t + ": " + sp.has.join(", ")); continue; }
      if ((m = /^note\s+for\s+(\S+)\s+"([^"]*)"$/.exec(s))) { B.notes.push("Note for " + m[1] + ": " + text(m[2].replace(/\\n/g, " "))); continue; }
      if ((m = /^note\s+"([^"]*)"$/.exec(s))) { B.notes.push(text(m[1].replace(/\\n/g, " "))); continue; }
      if ((m = new RegExp("^class\\s+" + CLS + "\\s*(?:\\[\"([^\"]*)\"\\])?\\s*(?:<<([^>]+)>>)?\\s*(?::::[\\w-]+)?\\s*(\\{)?\\s*(\\})?$").exec(s))) {
        var e = cls(m[1], m[2]); if (m[3]) e.label = text(m[3]); if (m[4]) member(e, "<<" + m[4] + ">>"); if (m[5] && !m[6]) open = e; spaces.forEach(function (x) { x.has.push(e.label); }); continue;
      }
      if ((m = new RegExp("^class\\s+" + CLS + "\\s*\\{(.*)\\}$").exec(s))) { var f = cls(m[1], m[2]); m[3].split(/;|\n/).forEach(function (x) { member(f, x); }); continue; }
      if ((m = new RegExp("^<<(.+)>>\\s+" + CLS + "$").exec(s))) { member(cls(m[2], m[3]), "<<" + m[1] + ">>"); continue; }
      if ((m = REL.exec(s))) {
        var a = cls(m[1], m[2]), b = cls(m[6], m[7]), op = m[4], left = /^(<\||<|\*|o|\(\))/.exec(op), right = /(\|>|>|\*|o|\(\))$/.exec(op);
        var W_ = { "<|": "extends", "|>": "extends", "*": "is part of", "o": "belongs to", "<": "uses", ">": "uses", "()": "provides" }, end = right ? right[1] : left ? left[1] : "", kind = W_[end] || "", dash = /\.\./.test(op);
        if (kind === "extends" && dash) kind = "implements";
        var say = [text(m[8] || ""), m[8] ? "" : kind, m[3] || m[5] ? "(" + (m[3] || "") + " to " + (m[5] || "") + ")" : ""].filter(Boolean).join(" ");
        /* the arrow runs to the end that carries the mark; a mark at both ends is an arrow both ways */
        if (left && !right) B.link(b, a, { label: say, dash: dash, up: /\||\*|o/.test(op) }); else B.link(a, b, { label: say, dash: dash, up: !left && /\||\*|o/.test(op), plain: !left && !right, both: !!(left && right) });
        continue;
      }
      if ((m = new RegExp("^" + CLS + "\\s*:\\s*(.+)$").exec(s))) { member(cls(m[1], m[2]), m[3]); continue; }
      if ((m = new RegExp("^" + CLS + ":::[\\w-]+$").exec(s))) { cls(m[1], m[2]); continue; }
      throw new Bad(line);
    }
    if (open || spaces.length) throw new Bad(rows[rows.length - 1].n, "a bracket is not closed");
    return B.ir({ title: "Classes", dir: dir });
  }

  /* ---------------------------------------------------------------- state */
  function states(rows, dir) {
    var B = book("architecture"), up = [], note = null, i;
    var ID = "(\\[\\*\\]|[^\\s:{}]+?)(?::::[\\w-]+)?";
    function st(n, end) {
      if (n !== "[*]") { var e = B.put(n); up.forEach(function (u) { if (u.has.indexOf(e) < 0) u.has.push(e); }); return e; }
      var d = B.put((up.length ? up[up.length - 1].k + "." : "") + (end ? "end" : "start"), end ? "End" : "Start"); d.shape = "round"; return d;
    }
    for (i = 0; i < rows.length; i++) {
      var s = rows[i].s, line = rows[i].n, m;
      if (note) { if (/^end note$/i.test(s)) { B.notes.push("Note for " + note.of + ": " + note.t.join(" ")); note = null; } else note.t.push(text(s)); continue; }
      if (/^(classDef|class|style|click|accTitle|accDescr|hide empty description|scale)\b/.test(s) || s === "--") continue;
      if ((m = /^direction\s+(\w+)$/.exec(s))) { if (!up.length) dir = m[1]; continue; }
      if ((m = /^note\s+(?:right|left)\s+of\s+(\S+)\s*:\s*(.+)$/i.exec(s))) { B.notes.push("Note for " + m[1] + ": " + text(m[2])); continue; }
      if ((m = /^note\s+(?:right|left)\s+of\s+(\S+)$/i.exec(s))) { note = { of: m[1], t: [] }; continue; }
      if (s === "}") { var u = up.pop(); if (!u) throw new Bad(line, "a bracket with nothing open"); if (u.has.length) B.notes.push("Inside " + u.e.label + ": " + u.has.filter(function (x) { return x !== u.e; }).map(function (x) { return x.label; }).join(", ")); continue; }
      if ((m = /^state\s+"([^"]*)"\s+as\s+([^\s{]+)\s*(\{)?$/.exec(s))) { var e = st(m[2]); e.label = text(m[1]); if (m[3]) up.push({ e: e, k: m[2], has: [] }); continue; }
      if ((m = /^state\s+([^\s{<]+)\s*(?:<<(\w+)>>|\[\[(\w+)\]\])?\s*(\{)?$/.exec(s))) { var c = st(m[1]); if (m[2] || m[3]) { c.shape = "round"; } if (m[4]) up.push({ e: c, k: m[1], has: [] }); continue; }
      if ((m = new RegExp("^" + ID + "\\s*-->\\s*" + ID + "\\s*(?::\\s*(.*))?$").exec(s))) { B.link(st(m[1], false), st(m[2], true), { label: text(m[3] || "") }); continue; }
      if ((m = /^([^\s:]+)\s*:\s*(.+)$/.exec(s))) { var d = st(m[1]); d.label = d.label === m[1] ? text(m[2]) : d.label + ", " + text(m[2]); continue; }
      if ((m = new RegExp("^" + ID + "$").exec(s))) { st(m[1]); continue; }
      throw new Bad(line);
    }
    if (up.length || note) throw new Bad(rows[rows.length - 1].n, "a block is not closed");
    return B.ir({ title: "States", dir: dir });
  }

  /* ---------------------------------------------------------------- entity relationship */
  var CARD = { "|o": "zero or one", "o|": "zero or one", "||": "one", "}o": "zero or more", "o{": "zero or more", "}|": "one or more", "|{": "one or more" };
  var CARDW = "(?:(?:zero or one|one or zero|zero or more|zero or many|one or more|one or many|many\\(0\\)|many\\(1\\)|only one|0\\+|1\\+|many|1|u)(?=\\s|$))";
  function er(rows, dir) {
    var B = book("erd"), open = null, groups = [], i, N = "(\"[^\"]+\"|`[^`]+`|[^\\s\"`\\[\\]{}:]+)", AL = "(?:\\[\\s*(\"[^\"]*\"|[^\\]]*)\\s*\\])?";
    var ENDS = "(\\|o|o\\||\\|\\||\\}o|o\\{|\\}\\||\\|\\{)", REL = new RegExp("^" + N + "\\s*" + AL + "\\s*(?:" + ENDS + "(--|\\.\\.|\\.-|-\\.)" + ENDS + "|\\s(" + CARDW + ")\\s+(to|optionally to)\\s+(" + CARDW + "))\\s*" + N + "\\s*" + AL + "\\s*(?::\\s*(.*))?$");
    function ent(n, l) { n = text(n); var e = B.put(n, l != null ? text(l) : null); e.fields = e.fields || []; groups.forEach(function (g) { if (g.has.indexOf(e) < 0) g.has.push(e); }); return e; }
    for (i = 0; i < rows.length; i++) {
      var s = rows[i].s.replace(/:::[\w,-]+/g, ""), line = rows[i].n, m;
      if (open) {
        if (s === "}") { open = null; continue; }
        m = /^(\S+)\s+(\S+)\s*((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*)?\s*(?:"([^"]*)")?$/.exec(s); if (!m) throw new Bad(line, "an attribute needs a type and a name");
        open.fields.push(m[2].replace(/^\*/, "") + ": " + m[1] + (m[3] ? " " + m[3] : "")); continue;
      }
      if (/^(style|classDef|class|accTitle|accDescr|title)\b/.test(s)) continue;
      if (/^direction\s+\w+$/.test(s)) continue;
      if ((m = /^subgraph\s+(.+)$/.exec(s))) { groups.push({ t: text(m[1].replace(/^[^\s\[]+\s*\[(.*)\]$/, "$1")), has: [] }); continue; }
      if (s === "end" && groups.length) { var g = groups.pop(); if (g.has.length) B.notes.push("Group " + g.t + ": " + g.has.map(function (e) { return e.label; }).join(", ")); continue; }
      if ((m = REL.exec(s))) {
        var a = ent(m[1], m[2]), b = ent(m[9], m[10]), l = m[3] ? CARD[m[3]] : m[6], r = m[3] ? CARD[m[5]] : m[8];
        B.link(a, b, { kind: "relation", label: (text(m[11] || "") ? text(m[11]) + ", " : "") + l + " to " + r, dash: m[4] ? m[4] !== "--" : m[7] === "optionally to" }); continue;
      }
      if ((m = new RegExp("^" + N + "\\s*" + AL + "\\s*(\\{)?\\s*(\\})?$").exec(s))) { var e = ent(m[1], m[2]); if (m[3] && !m[4]) open = e; continue; }
      throw new Bad(line);
    }
    if (open || groups.length) throw new Bad(rows[rows.length - 1].n, "a bracket is not closed");
    return B.ir({ title: "Entities" });
  }

  /* ---------------------------------------------------------------- gantt */
  var UNIT = { ms: 1, s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 };
  function dateOf(t, f) {
    if (f === "x" || f === "X") return /^\d+(\.\d+)?$/.test(t) ? Number(t) * (f === "X" ? 1000 : 1) : null;
    var names = [], rx = f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/YYYY|YY|MMMM|MMM|MM|M|DD|D|HH|H|mm|ss|SSS/g, function (k) { names.push(k); return k === "YYYY" ? "(\\d{4})" : k === "SSS" ? "(\\d{1,3})" : /MMM/.test(k) ? "([A-Za-z]+)" : "(\\d{1,2})"; });
    var m = new RegExp("^" + rx + "$").exec(t), v = { y: 1970, mo: 1, d: 1, h: 0, mi: 0, s: 0, ms: 0 };
    if (!m) { m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(t); if (!m) return null; return Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); }
    for (var i = 0; i < names.length; i++) {
      var k = names[i], x = m[i + 1];
      if (/^Y/.test(k)) v.y = +x + (k === "YY" ? 2000 : 0); else if (/^MMM/.test(k)) { v.mo = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(x.slice(0, 3).toLowerCase()) / 3 + 1; if (v.mo < 1 || v.mo % 1) return null; }
      else if (/^M/.test(k)) v.mo = +x; else if (/^D/.test(k)) v.d = +x; else if (/^H/.test(k)) v.h = +x; else if (k === "mm") v.mi = +x; else if (k === "ss") v.s = +x; else v.ms = +x;
    }
    return Date.UTC(v.y, v.mo - 1, v.d, v.h, v.mi, v.s, v.ms);
  }
  function gantt(rows) {
    var B = book("timeline"), f = "YYYY-MM-DD", section = "", tasks = [], by = {}, title = "", off = false, i;
    for (i = 0; i < rows.length; i++) {
      var s = rows[i].s, line = rows[i].n, m;
      if ((m = /^dateFormat\s+(.+)$/.exec(s))) { f = m[1].trim(); continue; }
      if ((m = /^title\s+(.+)$/.exec(s))) { title = text(m[1]); continue; }
      if ((m = /^section\s+(.+)$/.exec(s))) { section = text(m[1]); continue; }
      if (/^(excludes|includes|weekend)\b/.test(s)) { if (/^excludes/.test(s)) off = true; continue; }
      if (/^(axisFormat|tickInterval|todayMarker|inclusiveEndDates|topAxis|weekday|displayMode|click|accTitle|accDescr)\b/.test(s)) continue;
      m = /^([^:]*?\S)\s*:\s*(.*)$/.exec(s); if (!m) throw new Bad(line);
      var ps = m[2].split(",").map(function (x) { return x.trim(); }), t = { label: text(m[1]), line: line, section: section };
      while (ps.length && /^(active|done|crit|milestone|vert)$/.test(ps[0])) { t[ps.shift()] = true; }
      if (!ps.length) throw new Bad(line, "a task needs an end or a length");
      if (ps.length > 3) throw new Bad(line, "a task has more parts than it knows");
      t.end = ps.pop(); if (ps.length) t.start = ps.pop(); if (ps.length) t.id = ps.pop();
      tasks.push(t); if (t.id) by[t.id] = t;
    }
    if (!tasks.length) return B.ir({ title: title || "Plan" });
    /* a start may name tasks further down, so the times are worked out until nothing is left open */
    var left = tasks.slice(), guard = 0;
    while (left.length && guard++ < tasks.length + 2) left = left.filter(function (t) {
      var k = tasks.indexOf(t), a, b, m, need;
      if (!t.start) { a = k ? tasks[k - 1].t1 : 0; if (k && a == null) return true; if (!k) { a = dateOf(t.end, f) != null ? null : undefined; if (a === undefined) throw new Bad(t.line, "the first task has no start"); } }
      else if ((m = /^after\s+(.+)$/.exec(t.start))) { need = m[1].split(/\s+/).map(function (x) { if (!by[x]) throw new Bad(t.line, "there is no task " + x); return by[x].t1; }); if (need.some(function (x) { return x == null; })) return true; a = Math.max.apply(null, need); }
      else { a = dateOf(t.start, f); if (a == null) throw new Bad(t.line, "the start is not a date in " + f); }
      if ((m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|M|y)$/.exec(t.end))) b = a + Number(m[1]) * (m[2] === "M" ? 30 * UNIT.d : m[2] === "y" ? 365 * UNIT.d : UNIT[m[2]]);
      else if ((m = /^until\s+(.+)$/.exec(t.end))) { need = m[1].split(/\s+/).map(function (x) { if (!by[x]) throw new Bad(t.line, "there is no task " + x); return by[x].t0; }); if (need.some(function (x) { return x == null; })) return true; b = Math.min.apply(null, need); }
      else { b = dateOf(t.end, f); if (b == null) throw new Bad(t.line, "the end is neither a date nor a length"); }
      if (a == null) a = b;
      t.t0 = a; t.t1 = Math.max(a, b); return false;
    });
    if (left.length) throw new Bad(left[0].line, "its start depends on itself");
    tasks.forEach(function (t, k) { var e = B.put("t" + k, t.label); e.t0 = t.t0; e.t1 = t.t1; e.state = t.done ? "done" : t.active ? "running" : t.crit ? "failed" : ""; e.says = [t.section, t.milestone ? "milestone" : "", t.done ? "done" : t.active ? "active" : t.crit ? "critical" : ""].filter(Boolean).join(" · "); if (t.milestone) e.instant = true; });
    if (off) B.notes.push("The days off that the source names are not counted into the lengths.");
    return B.ir({ title: title || "Plan", unit: /[HhmsxXS]/.test(f.replace(/MM?M?M?/g, "")) ? "time" : "day", ms: true });
  }

  /* ---------------------------------------------------------------- mindmap */
  function mindmap(raw) {
    var B = book("tree"), up = [], n = 0;
    raw.forEach(function (r) {
      var s = r.raw.replace(/\s+$/, "").replace(/\t/g, "    "), ind = s.length - s.trimStart().length; s = s.trim();
      if (/^::icon\(/.test(s) || /^:::/.test(s)) return;
      var m = /^([^\s\[({)]*(?:\s+[^\s\[({)]+)*)?\s*(\(\(|\(-|\)\)|\)|\(|\[|\{\{)?([\s\S]*?)(\)\)|-\)|\(\(|\(|\)|\]|\}\})?$/.exec(s), label = m && m[2] && m[4] ? m[3] : s;
      while (up.length && up[up.length - 1].ind >= ind) up.pop();
      if (!up.length && n) throw new Bad(r.n, "a mind map has one root");
      var e = B.put("k" + pad(n++), text(label)); if (up.length) B.link(up[up.length - 1].e, e, { kind: "parent" });
      up.push({ ind: ind, e: e });
    });
    return B.ir({ title: "Mind map", outline: true });
  }

  function parse(src) {
    var raw = String(src == null ? "" : src).replace(/\r\n?/g, "\n"), title = "", m, off = 0;
    if ((m = /^\s*---\s*\n([\s\S]*?)\n\s*---\s*(?:\n|$)/.exec(raw))) { off = m[0].split("\n").length - 1; var tt = /^[^\S\n]*title[^\S\n]*:[^\S\n]*(.+)$/m.exec(m[1]); if (tt) title = text(tt[1]); raw = raw.slice(m[0].length); }
    raw = raw.replace(/%%\{[\s\S]*?\}%%/g, function (x) { return x.replace(/[^\n]/g, ""); }).replace(/^([^\S\n]*)accDescr\s*\{[\s\S]*?\}/gm, function (x) { return x.replace(/[^\n]/g, ""); });
    /* a text in quotes may run over lines, and so may @{ … } */
    var rows = [], lines = raw.split("\n"), i, buf = "", at = 0;
    for (i = 0; i < lines.length; i++) {
      var l = lines[i].replace(/^\s*%%.*$/, "").replace(/(?<!\s)\s+%%\s.*$/, "");
      if (!buf) at = i + 1 + off;
      buf = buf ? buf + " " + l.trim() : l;
      if ((buf.match(/"/g) || []).length % 2 === 1 && i < lines.length - 1) continue;
      if (/@\{[^}]*$/.test(buf) && i < lines.length - 1) continue;
      if (buf.trim()) rows.push({ raw: buf, s: buf.trim(), n: at });
      buf = "";
    }
    if (!rows.length) return { ok: false, why: "The block is empty." };
    var first = rows.shift().s, k = /^(flowchart|graph|sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gantt|mindmap)\b\s*(.*)$/.exec(first);
    if (!k) return { ok: false, why: "This kind of Mermaid diagram is not drawn here (" + first.split(/\s/)[0].slice(0, 30) + ")." };
    if (k[1] !== "mindmap" && k[1] !== "gantt") {
      var split = []; rows.forEach(function (r) { var q = false, part = "", c; for (var j = 0; j < r.s.length; j++) { c = r.s.charAt(j); if (c === '"') q = !q; if (c === ";" && !q && !/#\w+$/.test(part)) { split.push({ s: part.trim(), n: r.n }); part = ""; } else part += c; } split.push({ s: part.trim(), n: r.n }); });
      rows = split.filter(function (r) { return r.s; });
    }
    try {
      var kind = k[1], rest = k[2].replace(/;$/, "").trim(), ir;
      if (kind === "flowchart" || kind === "graph") { var d = /^(TB|TD|BT|RL|LR|>|<|\^|v)?\s*(.*)$/.exec(rest); if (d[2]) rows.unshift({ s: d[2].replace(/^;/, "").trim(), n: 1 + off }); ir = flowchart(rows, { ">": "LR", "<": "RL", "^": "BT", v: "TB" }[d[1]] || d[1] || "TB"); }
      else if (kind === "sequenceDiagram") ir = sequence(rows);
      else if (/^class/.test(kind)) ir = classes(rows, "TB");
      else if (/^state/.test(kind)) ir = states(rows, "TB");
      else if (kind === "erDiagram") ir = er(rows, "TB");
      else if (kind === "gantt") ir = gantt(rows);
      else ir = mindmap(rows);
      if (!ir.entities.length) return { ok: false, why: "The block names nothing to draw." };
      if (title) ir.title = title;
      ir.source = String(src).trim();
      return { ok: true, ir: ir };
    } catch (e) {
      if (e instanceof Bad) return { ok: false, why: "Line " + e.line + ": " + e.why + "." };
      return { ok: false, why: "This block could not be read." };
    }
  }

  W.MeridianMermaid = { parse: parse };
})(typeof window === "undefined" ? globalThis : window);
