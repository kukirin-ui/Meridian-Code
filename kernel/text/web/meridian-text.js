/* MERIDIAN_TEXT  meridian-text.js: what a model wrote and what a terminal printed, as a person should see it. One for every app.

   MeridianText.split(raw)          -> { think, answer, open }: a model's thinking apart from its answer, in the ten ways models mark it;
                                       open: it is still thinking. Marks inside code are left alone.
   MeridianText.html(text, { code })-> safe HTML of Markdown: headings, lists in lists, tables, quotes, code, links, formulas. Nothing in the
                                       text becomes a tag of its own; a link is only ever https, http or mailto. code(language, source, closed)
                                       draws a block of code (without it: a plain one). Works on a text that is still being written.
   MeridianText.screen(raw)         -> the text a terminal would show: colours and titles gone, a line that was written over shown as it ended.
   Tried on 60 answers and 60 outputs that go wrong elsewhere (test/meridiantexttest.js keeps them). */
(function (W) {
  "use strict";
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }

  /* ---------------------------------------------------------------- thinking and answer */
  var PAIRS = [[/^<(think|thinking|seed:think|thought|reasoning)>/i, function (m) { return "</" + m[1] + ">"; }], [/^\[THINK\]/, function () { return "[/THINK]"; }],
    [/^<\|START_THINKING\|>/, function () { return "<|END_THINKING|>"; }], [/^<\|channel>thought\s*/, function () { return "<channel|>"; }]];
  var CLOSES = /<\/(?:think|thinking|seed:think)>|\[\/THINK\]|<\|END_THINKING\|>/;
  function inCode(text, at) { var before = text.slice(0, at); return (before.match(/^ *(```|~~~)/gm) || []).length % 2 === 1 || (before.slice(before.lastIndexOf("\n") + 1).match(/`/g) || []).length % 2 === 1; }
  function split(raw) {
    var t = String(raw == null ? "" : raw).replace(/^\s+/, ""), think = [], m, i;
    if (/^(?:<\|start\|>assistant)?<\|channel\|>/.test(t)) {     /* gpt-oss: channels, the one called final is the answer */
      var answer = "", open = true;
      t.split(/(?:<\|start\|>assistant)?<\|channel\|>/).slice(1).forEach(function (part) {
        var k = part.indexOf("<|message|>"); if (k < 0) return;
        var body = part.slice(k + 11).replace(/<\|(end|return|call)\|>[\s\S]*$/, "").trim();
        if (/^final/.test(part)) { answer += body; open = false; } else think.push(body);
      });
      return { think: think.join("\n"), answer: answer, open: open };
    }
    for (var again = true; again;) {
      again = false;
      for (i = 0; i < PAIRS.length; i++) if ((m = PAIRS[i][0].exec(t))) {
        var end = PAIRS[i][1](m), at = t.indexOf(end);
        if (at < 0) return { think: think.concat(t.slice(m[0].length).trim()).join("\n"), answer: "", open: true };
        think.push(t.slice(m[0].length, at).trim()); t = t.slice(at + end.length).replace(/^\s+/, ""); again = true; break;
      }
    }
    if ((m = /^Here(?: is|'s) my thought process:\s*/.exec(t))) {      /* Granite says it in words */
      var r = /\n\s*Here(?: is|'s) my response:\s*/.exec(t);
      if (r) { think.push(t.slice(m[0].length, r.index).trim()); t = t.slice(r.index + r[0].length); }
    } else if (!think.length && (m = CLOSES.exec(t)) && !inCode(t, m.index)) {   /* the opening mark stood in the model's prompt */
      think.push(t.slice(0, m.index).trim()); t = t.slice(m.index + m[0].length).replace(/^\s+/, "");
    }
    if ((m = /^<(answer|response)>\s*/.exec(t))) t = t.slice(m[0].length).replace(new RegExp("\\s*(?:</" + m[1] + ">)?\\s*$"), "");
    return { think: think.filter(Boolean).join("\n"), answer: t.replace(/<\|(?:end|return|im_end|eot_id|START_RESPONSE|END_RESPONSE)\|>/g, ""), open: false };
  }

  /* ---------------------------------------------------------------- formulas: what LaTeX says, in letters, fractions and small print */
  var SIGN = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
    Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω", infty: "∞", partial: "∂", nabla: "∇", int: "∫", iint: "∬", oint: "∮", sum: "∑", prod: "∏", pm: "±", mp: "∓", times: "×", cdot: "·", div: "÷", ast: "∗", circ: "∘", bullet: "•",
    le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈", equiv: "≡", sim: "∼", propto: "∝", ll: "≪", gg: "≫", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", supset: "⊃", cup: "∪", cap: "∩", emptyset: "∅", varnothing: "∅", forall: "∀", exists: "∃", neg: "¬", land: "∧", lor: "∨", wedge: "∧", vee: "∨", oplus: "⊕", otimes: "⊗", perp: "⊥", parallel: "∥", angle: "∠", degree: "°",
    to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒", Leftarrow: "⇐", leftrightarrow: "↔", Leftrightarrow: "⇔", implies: "⇒", iff: "⇔", mapsto: "↦", uparrow: "↑", downarrow: "↓", ldots: "…", cdots: "⋯", dots: "…", vdots: "⋮", quad: "  ", qquad: "    ", langle: "⟨", rangle: "⟩", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉", mid: "|", vert: "|", Vert: "‖", ell: "ℓ", hbar: "ℏ", prime: "′", checkmark: "✓", therefore: "∴", because: "∵" };
  var SETS = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", P: "ℙ", E: "𝔼" };
  function math(src) {
    var i = 0, s = String(src);
    function group() {        /* {…} or one sign */
      while (s[i] === " ") i++;
      if (s[i] === "{") { i++; var g = run("}"); i++; return g; }
      if (s[i] === "\\") return command();
      return s[i] === undefined ? "" : esc(s[i++]);
    }
    function word() { while (s[i] === " ") i++; if (s[i] !== "{") return ""; var e = s.indexOf("}", i), t = s.slice(i + 1, e < 0 ? s.length : e); i = e < 0 ? s.length : e + 1; return t; }
    function command() {
      var m = /^\\([a-zA-Z]+|[\s\S])/.exec(s.slice(i)); if (!m) { i++; return "\\"; } i += m[0].length; var c = m[1];
      if (c === "frac" || c === "dfrac" || c === "tfrac") { var a = group(), b = group(); return '<span class="mt-f"><span>' + a + '</span><span class="mt-d">' + b + "</span></span>"; }
      if (c === "binom") { var n = group(), k = group(); return "(" + n + " over " + k + ")"; }
      if (c === "sqrt") { var root = ""; if (s[i] === "[") { var e = s.indexOf("]", i); root = "<sup>" + esc(s.slice(i + 1, e)) + "</sup>"; i = e + 1; } return root + "√<span class=\"mt-r\">" + group() + "</span>"; }
      if (/^(text|textbf|textit|mathrm|mathbf|mathit|mathsf|mathtt|operatorname|boldsymbol|textrm|mathcal)$/.test(c)) return esc(word()) || group();
      if (c === "boxed") return '<span class="mt-b">' + group() + "</span>";
      if (c === "mathbb") { var l = word() || s[i++] || ""; return SETS[l] || esc(l); }
      if (/^(left|right|big|Big|bigg|Bigg|displaystyle|limits|nolimits)$/.test(c)) { if (s[i] === "." && /left|right/.test(c)) i++; return ""; }
      if (/^(hat|bar|vec|tilde|dot|overline)$/.test(c)) return group() + { hat: "\u0302", bar: "\u0304", vec: "\u20d7", tilde: "\u0303", dot: "\u0307", overline: "\u0305" }[c];
      if (c === "begin") {
        var env = word(); if (/^array$/.test(env)) word(); var stop = "\\end{" + env + "}", z = s.indexOf(stop, i), inner = s.slice(i, z < 0 ? s.length : z); i = z < 0 ? s.length : z + stop.length;
        var wall = { pmatrix: "()", bmatrix: "[]", vmatrix: "||", Bmatrix: "{}", cases: "{ " }[env] || "  ";
        return '<span class="mt-m">' + wall[0].trim() + "<table>" + inner.split(/\\\\/).filter(function (r) { return r.trim(); }).map(function (r) { return "<tr>" + r.split("&").map(function (c2) { return "<td>" + math(c2.trim()) + "</td>"; }).join("") + "</tr>"; }).join("") + "</table>" + wall[1].trim() + "</span>";
      }
      if (c === "\\") return "<br>"; if (c === "," || c === ";" || c === ":" || c === " ") return " "; if (c === "!") return "";
      if (SIGN[c]) return SIGN[c];
      return esc(c);           /* sin, log, lim … and names nobody knows, by their letters */
    }
    function run(end) {
      var out = "";
      while (i < s.length && s[i] !== end) {
        if (s[i] === "\\") out += command();
        else if (s[i] === "^") { i++; out += "<sup>" + group() + "</sup>"; }
        else if (s[i] === "_") { i++; out += "<sub>" + group() + "</sub>"; }
        else if (s[i] === "{") { i++; out += run("}"); i++; }
        else if (s[i] === "&") { i++; out += " "; }
        else out += esc(s[i++] === "\n" ? " " : s[i - 1]);
      }
      return out;
    }
    return run(null).trim();
  }
  function formula(src, wide) { return '<span class="mt' + (wide ? " mt-w" : "") + '" dir="ltr">' + math(src) + "</span>"; }
  /* $…$ is a formula only when it looks like one: prices and shell names are not */
  function isMath(x) { return /[\\^_=<>+]/.test(x) || /^[A-Za-z]$/.test(x) || /^[A-Za-z0-9]+\s*[-*\/]\s*[A-Za-z0-9]+$/.test(x); }

  /* ---------------------------------------------------------------- inside a line */
  function link(url, words) {
    var u = String(url).trim(); if (!/^(https?:\/\/|mailto:)[^\s"<>]+$/i.test(u)) return words;
    return '<a href="' + esc(u) + '" rel="noopener noreferrer">' + words + "</a>";
  }
  var TOKEN = /(`+)([\s\S]*?[^`])\1(?!`)|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\$(?=[^\s$])([^$\n]*?[^\s$\\])\$(?!\d)|\\([!-\/:-@\[-`{-~])|(!?)\[((?:[^\[\]\\]|\\.|\[[^\[\]]*\])*)\]\(\s*<?((?:[^\s()<>]|\([^\s()]*\))+)>?(?:\s+"[^"]*")?\s*\)|<((?:https?:\/\/|mailto:)[^\s<>]+)>|(https?:\/\/[^\s<>"'`]+)|<br\s*\/?>|<(kbd|sub|sup|mark|u|b|i)>([^<]*)<\/\13>|<!--[\s\S]*?-->/g;
  function inline(src) {
    var kept = [], hold = function (h) { kept.push(h); return "\u0001" + (kept.length - 1) + "\u0002"; };
    var t = String(src).replace(/[\u0001\u0002]/g, "").replace(/[\u202a-\u202e]/g, "").replace(TOKEN, function (all, ticks, code, p1, p2, p3, p4, back, img, label, url, auto, bare, tag, inTag) {
      if (code !== undefined) return hold('<code dir="ltr">' + esc(/^ .*\S.* $/.test(code) ? code.slice(1, -1) : code) + "</code>");
      if (p1 !== undefined) return hold(formula(p1)); if (p2 !== undefined) return hold(formula(p2, true)); if (p3 !== undefined) return hold(formula(p3, true));
      if (p4 !== undefined) return isMath(p4) ? hold(formula(p4)) : all;
      if (back !== undefined) return hold(esc(back));
      if (url !== undefined) return hold(link(url, inline(label || url)));
      if (auto !== undefined) return hold(link(auto, esc(auto)));
      if (bare !== undefined) { var u = bare.replace(/[.,;:!?*_]+$/, ""), o = (u.match(/\(/g) || []).length; while (/\)$/.test(u) && (u.match(/\)/g) || []).length > o) u = u.slice(0, -1).replace(/[.,;:!?]+$/, ""); return hold(link(u, esc(u))) + bare.slice(u.length); }
      if (tag !== undefined) return hold("<" + tag + ">" + esc(inTag) + "</" + tag + ">");
      return /^<br/i.test(all) ? hold("<br>") : "";
    });
    t = esc(t);
    var P = "[\\s.,;:!?)(\\[\\]\"'…—–\\-/]", emph = [["\\*\\*\\*", "b><i", "i></b"], ["\\*\\*", "b", "b"], ["__", "b", "b"], ["\\*", "i", "i"], ["_", "i", "i"], ["~~", "s", "s"]];
    emph.forEach(function (e) {
      var word = e[0][0] === "_" ? "(^|" + P + "|&[a-z#0-9]+;)" : "()", after = e[0][0] === "_" ? "(?=$|" + P + "|&)" : "";
      t = t.replace(new RegExp(word + e[0] + "(?=[^\\s*_~])((?:(?!" + e[0] + ")[^\\n]|\\n(?!\\n))*?[^\\s])" + e[0] + after, "g"), function (m, w, x) { return w + "<" + e[1] + ">" + x + "</" + e[2] + ">"; });
    });
    for (var k = 0; k < 4 && /\u0001/.test(t); k++) t = t.replace(/\u0001(\d+)\u0002/g, function (m, n) { return kept[+n]; });
    return t;
  }

  /* ---------------------------------------------------------------- blocks */
  var LIST = /^(\s*)([-*+•]|\d{1,9}[.)])(\s+(.*)|)$/, FENCE = /^(\s*)(`{3,}|~{3,})\s*([^`]*)$/, HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
  var width = function (l) { var n = 0; for (var i = 0; i < l.length; i++) { if (l[i] === " ") n++; else if (l[i] === "\t") n += 4 - n % 4; else break; } return n; };
  function cut(l, n) { var i = 0, w = 0; while (i < l.length && w < n && (l[i] === " " || l[i] === "\t")) { w += l[i] === "\t" ? 4 - w % 4 : 1; i++; } return (w > n ? " ".repeat(w - n) : "") + l.slice(i); }
  function cells(l) {
    var out = [], c = "", s = l.trim().replace(/^\|/, ""); if (/(^|[^\\])\|$/.test(s)) s = s.slice(0, -1);
    for (var i = 0; i < s.length; i++) { if (s[i] === "\\" && s[i + 1] === "|") { c += "|"; i++; } else if (s[i] === "\\" && s[i + 1] === "\\") { c += "\\\\"; i++; } else if (s[i] === "|") { out.push(c.trim()); c = ""; } else c += s[i]; }
    out.push(c.trim()); return out;
  }
  function isRule(l) { return l !== undefined && /\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l); }
  function starts(l, next) { return FENCE.test(l) || /^ {0,3}#{1,6}\s/.test(l) || HR.test(l) || /^ {0,3}>/.test(l) || LIST.test(l) && !/^\s*\d{4,}[.)]/.test(l) || /^\s*(\$\$|\\\[)/.test(l) || /\|/.test(l) && isRule(next) || /^\s*<details>/i.test(l); }
  function blocks(L, o, tight) {
    var out = [], i = 0, m;
    while (i < L.length) {
      var l = L[i];
      if (!l.trim()) { i++; continue; }
      if ((m = FENCE.exec(l))) {
        var mark = m[2], ind = width(l), body = [], closed = false, shut = new RegExp("^\\s*" + (mark[0] === "`" ? "`" : "~") + "{" + mark.length + ",}\\s*$");
        for (i++; i < L.length; i++) { if (shut.test(L[i])) { closed = true; i++; break; } body.push(cut(L[i], ind)); }
        if (!closed && body.length && new RegExp("^\\s*\\" + mark[0] + "{1,2}$").test(body[body.length - 1])) body.pop();   /* the closing mark is just being written */
        out.push(o.code(m[3].trim().split(/\s+/)[0], body.join("\n"), closed)); continue;
      }
      if (width(l) >= 4 && !LIST.test(l)) { var pre = []; while (i < L.length && (width(L[i]) >= 4 || !L[i].trim())) pre.push(cut(L[i++], 4)); out.push(o.code("", pre.join("\n").replace(/\s+$/, ""), true)); continue; }
      if ((m = /^ {0,3}(#{1,6})\s+(.*?)(\s+#+)?\s*$/.exec(l))) { var h = Math.min(6, m[1].length + 1); if (h < 3) h = 3; out.push("<h" + h + ' dir="auto">' + inline(m[2]) + "</h" + h + ">"); i++; continue; }
      if (HR.test(l)) { out.push("<hr>"); i++; continue; }
      if (/^ {0,3}>/.test(l)) { var q = []; while (i < L.length && (/^ {0,3}>/.test(L[i]) || q.length && L[i].trim() && !starts(L[i], L[i + 1]))) q.push(L[i++].replace(/^ {0,3}> ?/, "")); out.push("<blockquote>" + blocks(q, o) + "</blockquote>"); continue; }
      if (/\|/.test(l) && isRule(L[i + 1]) && cells(l).length === cells(L[i + 1]).length) {
        var head = cells(l), side = cells(L[i + 1]).map(function (c) { return /^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""; }), rows = [];
        for (i += 2; i < L.length && L[i].trim() && (/\|/.test(L[i]) || !starts(L[i], L[i + 1])); i++) rows.push(cells(L[i]));
        var row = function (r, tag) { return "<tr>" + head.map(function (x, k) { return "<" + tag + ' dir="auto"' + (side[k] ? ' style="text-align:' + side[k] + '"' : "") + ">" + inline(r[k] || "") + "</" + tag + ">"; }).join("") + "</tr>"; };
        out.push('<div class="mt-t"><table><thead>' + row(head, "th") + "</thead><tbody>" + rows.map(function (r) { return row(r.length > head.length && /`/.test(r.join("")) ? join(r, head.length) : r, "td"); }).join("") + "</tbody></table></div>"); continue;
      }
      if ((m = LIST.exec(l)) && (m[4] || !m[3].trim())) {
        var base = width(l), num = /\d/.test(m[2]), kind = m[2].slice(-1), items = [], first = parseInt(m[2], 10);
        while (i < L.length) {
          var x = LIST.exec(L[i]); if (!x || width(L[i]) < base || width(L[i]) >= base + 2 && items.length || /\d/.test(x[2]) !== num || x[2].slice(-1) !== kind || HR.test(L[i])) break;
          var gap = width(x[3] || " "), inner = width(L[i]) + x[2].length + (gap > 4 || gap < 1 ? 1 : gap), it = [x[4] || ""], blank = false;
          if (gap > 4) it[0] = " ".repeat(gap - 1) + it[0];
          for (i++; i < L.length; i++) {
            var n = L[i], w = width(n);
            if (!n.trim()) { it.push(""); blank = true; continue; }
            if (w >= inner) { it.push(cut(n, inner)); blank = false; continue; }
            if (w >= base + 2) { it.push(cut(n, w)); blank = false; continue; }     /* models indent by two where three are due */
            if (blank || starts(n, L[i + 1])) break;
            it.push(n.trim());
          }
          while (it.length && !it[it.length - 1]) it.pop();
          items.push(it);
          while (i < L.length && !L[i].trim()) i++;
        }
        var task = function (h) { return h.replace(/^\[( |x|X)\]\s+/, function (a, b) { return b === " " ? "☐ " : "☑ "; }); };
        out.push((num ? "<ol" + (first !== 1 ? ' start="' + first + '"' : "") + ">" : "<ul>") + items.map(function (it) { it[0] = task(it[0] || ""); return '<li dir="auto">' + blocks(it, o, true) + "</li>"; }).join("") + (num ? "</ol>" : "</ul>")); continue;
      }
      if ((m = /^\s*(\$\$|\\\[)/.exec(l))) {
        var stop = m[1] === "$$" ? "$$" : "\\]", all = L.slice(i).join("\n"), from = all.indexOf(m[1]) + 2, to = all.indexOf(stop, from), rest = to < 0 ? "" : all.slice(to + 2).split("\n")[0];
        if (to >= 0 && !rest.trim()) { out.push('<div class="mt-p">' + formula(all.slice(from, to), true) + "</div>"); i += all.slice(0, to + 2).split("\n").length; continue; }
      }
      if (/^\s*<details>/i.test(l)) {
        var d = [], deep = 0; for (; i < L.length; i++) { if (/<details>/i.test(L[i])) deep++; d.push(L[i]); if (/<\/details>/i.test(L[i]) && --deep <= 0) { i++; break; } }
        var full = d.join("\n").replace(/^\s*<details>/i, "").replace(/<\/details>\s*$/i, ""), sm = /<summary>([\s\S]*?)<\/summary>/i.exec(full);
        out.push("<details><summary>" + inline(sm ? sm[1] : "More") + "</summary>" + blocks(full.replace(sm ? sm[0] : "", "").split("\n"), o) + "</details>"); continue;
      }
      var p = [l.trim()];
      for (i++; i < L.length && L[i].trim() && !starts(L[i], L[i + 1]); i++) p.push(L[i].trim());
      var words = p.join("\n"), at = [];
      /* a formula on lines of its own inside a sentence */
      words = inline(words).replace(/\n/g, "<br>");
      out.push(tight && !out.length ? words : '<p dir="auto">' + words + "</p>");
    }
    return out.join("");
  }
  /* an unescaped | inside `code` in a table: the parts belong together, as the writer meant it */
  function join(r, n) { var out = [], c = ""; r.forEach(function (x) { c = c ? c + " | " + x : x; if ((c.match(/`/g) || []).length % 2 === 0) { out.push(c); c = ""; } }); if (c) out.push(c); return out.length >= n ? out : r; }
  function plainCode(lang, src) { return '<pre dir="ltr"><code>' + esc(src) + "</code></pre>"; }
  function html(text, o) { return blocks(String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n"), { code: o && o.code || plainCode }); }

  /* ---------------------------------------------------------------- a terminal's output, as its screen ends */
  function wide(c) { var u = c.codePointAt(0); return u >= 0x1100 && (u <= 0x115f || u >= 0x2e80 && u <= 0xa4cf || u >= 0xac00 && u <= 0xd7a3 || u >= 0xf900 && u <= 0xfaff || u >= 0xfe30 && u <= 0xfe6f || u >= 0xff00 && u <= 0xff60 || u >= 0xffe0 && u <= 0xffe6 || u >= 0x1f300 && u <= 0x1faff || u >= 0x20000 && u <= 0x3fffd); }
  function screen(raw) {
    var s = String(raw == null ? "" : raw).replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "").replace(/\u001b[PX^_][\s\S]*?\u001b\\/g, "").replace(/\r+\n/g, "\n");
    if (!/[\r\b\u001b]/.test(s)) return s;
    var L = [[]], y = 0, x = 0, rx = /\u001b\[([0-9;?]*)[ -\/]*([@-~])|\u001b[()][A-Z0-9]|\u001b[@-Z\\-_=>78]|\n|\r|\x08|\t|[\s\S]/gu, m;
    while ((m = rx.exec(s))) {
      var c = m[0];
      if (c === "\n") { y++; x = 0; if (!L[y]) L[y] = []; continue; }
      if (c === "\r") { x = 0; continue; }
      if (c === "\b") { x = Math.max(0, x - 1); continue; }
      if (m[2]) {
        var n = parseInt(m[1], 10) || 0, one = n || 1, row = L[y];
        if (m[2] === "K") { if (n === 0) row.length = Math.min(row.length, x); else if (n === 2) L[y] = []; else for (var k = 0; k <= x && k < row.length; k++) row[k] = " "; }
        else if (m[2] === "A") y = Math.max(0, y - one); else if (m[2] === "B") { y += one; while (L.length <= y) L.push([]); }
        else if (m[2] === "C") x += one; else if (m[2] === "D") x = Math.max(0, x - one); else if (m[2] === "G") x = Math.max(0, one - 1);
        else if (m[2] === "J" && n === 0) { row.length = Math.min(row.length, x); L.length = y + 1; }
        else if (m[2] === "J" || m[2] === "H" && !m[1]) { if (m[2] === "J") { L = [[]]; y = 0; x = 0; } }   /* a cleared screen starts again; what a program paints at fixed places is not followed */
        continue;
      }
      if (c[0] === "\u001b") continue;
      var r2 = L[y]; while (r2.length < x) r2.push(" ");
      if (/^[\u0300-\u036f\u200d\ufe0f\u20d0-\u20ff]$/.test(c) && x > 0) { r2[x - 1] = (r2[x - 1] || "") + c; continue; }
      if (r2[x] === "" && x > 0) r2[x - 1] = " ";
      r2[x++] = c; if (wide(c)) r2[x++] = ""; else if (r2[x] === "") r2[x] = " ";
    }
    return L.map(function (r) { return r.join(""); }).join("\n");
  }

  W.MeridianText = { split: split, html: html, screen: screen };
  var D = W.document;
  if (D && D.head && D.createElement) {
    var st = D.createElement("style");
    st.textContent = ".mt-t{overflow-x:auto;margin:8px 0;max-width:100%}.mt-t table{border-collapse:collapse;font-size:.94em}.mt-t th,.mt-t td{border:1px solid color-mix(in srgb,currentColor 22%,transparent);padding:5px 9px;text-align:start;vertical-align:top}.mt-t th{background:color-mix(in srgb,currentColor 8%,transparent)}"
      + ".mt{font-family:Georgia,'Noto Serif',serif;font-style:normal;white-space:normal}.mt-p{overflow-x:auto;margin:8px 0;text-align:center;font-size:1.1em}.mt sup,.mt sub{font-size:.72em;line-height:0}.mt-f{display:inline-flex;flex-direction:column;vertical-align:middle;text-align:center;margin:0 .15em}.mt-f>.mt-d{border-top:1px solid currentColor}.mt-f>span{padding:0 .25em}.mt-r{border-top:1px solid currentColor;padding:0 .12em}.mt-b{border:1px solid currentColor;border-radius:4px;padding:1px 6px}.mt-m{display:inline-flex;align-items:center;font-size:1em}.mt-m td{padding:1px 7px;text-align:center}"
      + ".mt-a>p{margin:0 0 8px}.mt-a>p:last-child{margin-bottom:0}.mt-a ul,.mt-a ol{margin:4px 0 8px;padding-inline-start:22px}.mt-a li{margin:2px 0}.mt-a blockquote{margin:8px 0;padding-inline-start:10px;border-inline-start:3px solid color-mix(in srgb,currentColor 30%,transparent);opacity:.9}.mt-a hr{border:0;border-top:1px solid color-mix(in srgb,currentColor 22%,transparent);margin:10px 0}.mt-a a{color:inherit;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}.mt-a{overflow-wrap:anywhere}.mt-a pre{overflow-x:auto;white-space:pre}.mt-a kbd{border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:4px;padding:0 5px;font-size:.9em}.mt-a code{unicode-bidi:isolate;overflow-wrap:anywhere}.mt-k{margin:0 0 8px;font-size:.9em;opacity:.8}.mt-k summary{cursor:pointer}.mt-k div{white-space:pre-wrap;margin-top:6px;padding-inline-start:10px;border-inline-start:2px solid color-mix(in srgb,currentColor 25%,transparent)}";
    D.head.appendChild(st);
  }
})(window);
