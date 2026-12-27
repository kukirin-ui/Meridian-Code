/* MERIDIAN_PROBER  meridian-prober.js: the second circle of the Fixer's duel (meridian-duel.js). First aid reads what the
   error says; the prober does not listen to it. It takes the program apart line by line and asks of every part "what if this
   were the other thing?": the other operator, one more or one less, the two sides exchanged, the line one block further out,
   the neighbouring name. So the two circles rarely come with the same idea, and that is the point of having two.
   MeridianRepair.probe(ctx) -> candidates, the likeliest first. ctx is the repair engine's own, with ranked lines when it has them. */
(function (W) {
  "use strict";
  var R = W.MeridianRepair; if (!R || !R._kit) return;
  var K = R._kit, mask = K.mask, esc = K.esc;
  function ind(s) { return /^[ \t]*/.exec(s)[0]; }
  function blank(s) { return !String(s).trim(); }

  var PAIRS = [["min", "max"], ["any", "all"], ["append", "extend"], ["push", "unshift"], ["pop", "shift"], ["floor", "ceil"], ["some", "every"], ["upper", "lower"], ["toUpperCase", "toLowerCase"], ["first", "last"], ["startsWith", "endsWith"], ["startswith", "endswith"], ["indexOf", "lastIndexOf"], ["sin", "cos"], ["left", "right"], ["width", "height"], ["lo", "hi"], ["low", "high"], ["start", "end"], ["keys", "values"], ["True", "False"], ["true", "false"], ["begin", "end"], ["rows", "cols"], ["row", "col"], ["prev", "next"], ["continue", "break"], ["select", "reject"], ["filter", "filterNot"], ["break", "continue"], ["sum", "count"], ["length", "size"], ["return", "yield"], ["i32", "usize"], ["i32", "i64"], ["int", "double"], ["float", "double"]];

  function diffCompare(q) { return /\w\)?\s*[=!]=+\s*\w/.test(q); }

  function probe(ctx) {
    var out = [], lang = ctx.lang, py = lang === "python", sh = lang === "bash", rb = lang === "ruby", weight = Object.create(null);
    var want = ctx.want == null ? "" : String(ctx.want), got = ctx.got == null ? "" : String(ctx.got), nw = Number(want), ng = Number(got), num = want.trim() !== "" && got.trim() !== "" && isFinite(nw) && isFinite(ng);
    (ctx.ranked || []).forEach(function (h) { weight[h.file + ":" + h.line] = h.w; });
    var total = ctx.prog.reduce(function (n, F) { return n + F.L.length; }, 0);
    ctx.prog.forEach(function (F) {
      F.L.forEach(function (t, i) {
        var q = mask(t, lang), w = weight[F.path + ":" + (i + 1)] || 1; if (blank(q) || /^\s*(#\s*include|import\b|from\b.*\bimport\b|package\b|use\s|using\b|#)/.test(t) || /^\s*[{}()\[\];,]+\s*$/.test(q)) return;
        if (total > 80 && w <= 1) return;   /* in a long program only the lines the failure leads to */
        /* one w step is worth less here than in the pattern list: the prober looks everywhere */
        var lw = 1 + Math.log(1 + w) / 3, k = 0;
        function put(pattern, desc, text, cost) { if (text === t || text == null) return; var L = F.L.slice(); L[i] = text; put2(pattern, desc, L, i + 1, 1, [text], cost); }
        function put2(pattern, desc, L, at, del, ins, cost) { var x = K.cand(pattern, desc, F, at, del, ins); x._s = lw / cost / (1 + 0.04 * k++); out.push(x); }
        function at(p, len, s) { return t.slice(0, p) + s + t.slice(p + len); }
        var x, re;

        /* the other operator */
        var ops = { "+": "-*", "-": "+%*", "*": "+/", "/": "*%", "%": "/", "<": ["<=", ">"], "<=": ["<", ">="], ">": [">=", "<"], ">=": [">", "<="], "==": ["!="], "!=": ["=="], "===": ["!=="], "!==": ["==="], "&&": ["||"], "||": ["&&"], "+=": ["-=", "*="], "-=": ["+="], "*=": ["+="], "/=": ["*="], "++": ["--"], "--": ["++"], "//": ["/"], "**": ["*"] };
        re = /===|!==|\*\*|\/\/|<=|>=|==|!=|&&|\|\||\+=|-=|\*=|\/=|\+\+|--|->|=>|<<|>>|::|[-+*\/%<>]/g;
        while ((x = re.exec(q))) {
          var o = x[0], to = ops[o]; if (!to || (o === "<" || o === ">") && (/[\w>]<[\w ,\[\]<>?&:]*>/.test(q) && !/\s[<>]\s/.test(q) || /#include/.test(t)) || (o === "*" || o === "-") && !/[\w)\]]\s*$/.test(q.slice(0, x.index)) || o === "//" && !py || o === "/" && rb && /\/.*\//.test(q)) continue;
          [].concat(typeof to === "string" ? to.split("") : to).forEach(function (y, j) { put("operator", "`" + o + "` changed to `" + y + "`", at(x.index, o.length, y), 1 + j * 0.3 + (/^[-+*\/]$/.test(o) ? 0.1 : 0)); });
        }
        if (py || rb) [["and", "or"], ["or", "and"], ["not in", "in"], ["is not", "is"]].forEach(function (p) { x = new RegExp("\\b" + p[0] + "\\b").exec(q); if (x) put("operator", "`" + p[0] + "` changed to `" + p[1] + "`", at(x.index, p[0].length, p[1]), 1.1); });
        if (sh) [["-lt", "-le"], ["-le", "-lt"], ["-gt", "-ge"], ["-ge", "-gt"], ["-eq", "-ne"], ["-ne", "-eq"], ["-lt", "-gt"], ["-gt", "-lt"], ["$0", "$1"], ["$1", "$2"], ["$2", "$1"], ["$*", "$@"], ["-n", "-z"], ["-z", "-n"]].forEach(function (p) { var a = t.indexOf(p[0]); if (a >= 0 && !/\w/.test(t[a + p[0].length] || "")) put("operator", "`" + p[0] + "` changed to `" + p[1] + "`", at(a, p[0].length, p[1]), 1); });

        /* one more, one less: the numbers of the line, and the bounds that are not numbers */
        re = /(?<![\w.$#])\d+(?![\w.])/g;
        while ((x = re.exec(q))) { if (/^\s*#/.test(t)) break; var n = Number(x[0]); if (n > 1e6) continue; [n + 1, n - 1].concat(n > 1 ? [0] : []).forEach(function (v, j) { if (v < 0 && !/[\[(,]\s*$/.test(q.slice(0, x.index))) return; put("off-by-one", "`" + n + "` changed to `" + v + "`", at(x.index, x[0].length, String(v)), (num && nw - ng === v - n ? 0.8 : 1.15) + j * 0.25); }); }
        re = /(\brange\s*\((?:[^()]*,\s*)?)((?:[^(),]|\([^()]*(?:\([^()]*\)[^()]*)*\))+)(?=\))|(\[[^\[\]:]*:\s*)([^\[\]:]+)(?=\])|([<>]=?\s*)([\w.]+(?:\([^()]*\))?)(?=\s*(?:;|\)|:|$|&&|\|\|| and | or | then|\{| do))/g;
        while ((x = re.exec(q))) { var pre = x[1] || x[3] || x[5], e = x[2] || x[4] || x[6]; if (!pre || /^\d+$/.test(e)) continue; var p0 = x.index + pre.length, src = t.substr(p0, e.length); put("off-by-one", "one further: `" + src.trim() + " + 1`", at(p0, e.length, src + " + 1"), 0.95); put("off-by-one", "one less: `" + src.trim() + " - 1`", at(p0, e.length, src + " - 1"), 0.95); if (/ - \d+$/.test(src)) put("off-by-one", "the whole of it", at(p0, e.length, src.replace(/ - \d+$/, "")), 1); }
        re = /\[\s*([A-Za-z_]\w*)\s*\]/g; while ((x = re.exec(q))) { put("off-by-one", "the one before: `[" + x[1] + " - 1]`", at(x.index, x[0].length, "[" + x[1] + " - 1]"), 1.5); put("off-by-one", "the one after: `[" + x[1] + " + 1]`", at(x.index, x[0].length, "[" + x[1] + " + 1]"), 1.6); }

        /* the two sides exchanged */
        re = /([\w.]+(?:\([^()]*\)|\[[^\[\]]*\])*)(\s*[-+\/%]\s*|\s*[<>]=?\s*)([\w.]+(?:\([^()]*\)|\[[^\[\]]*\])*)/g;
        while ((x = re.exec(q))) { var a1 = t.substr(x.index, x[1].length), b1 = t.substr(x.index + x[1].length + x[2].length, x[3].length); if (a1 !== b1) put("order", "`" + a1 + "` and `" + b1 + "` exchanged", at(x.index, x[0].length, b1 + x[2] + a1), 1.05); re.lastIndex = x.index + x[1].length + 1; }
        re = /\[(\w+)\]\[(\w+)\]/g; while ((x = re.exec(q))) if (x[1] !== x[2]) put("order", "`[" + x[1] + "][" + x[2] + "]` the other way round", at(x.index, x[0].length, "[" + x[2] + "][" + x[1] + "]"), 0.9);
        re = /\(\s*([\w.&*]+)\s*,\s*([\w.&*]+)\s*\)/g; while ((x = re.exec(q))) if (x[1] !== x[2]) put("args", "`" + x[1] + "` and `" + x[2] + "` exchanged", at(x.index, x[0].length, "(" + t.substr(x.index, x[0].length).replace(/^\(|\)$/g, "").split(",").reverse().map(function (s) { return s.trim(); }).join(", ") + ")"), 1.1);

        /* the pair word */
        PAIRS.forEach(function (p) { [[p[0], p[1]], [p[1], p[0]]].forEach(function (d) { x = new RegExp("(?<![\\w])" + d[0] + "(?!\\w)").exec(q); if (x) put("pair", "`" + d[0] + "` changed to `" + d[1] + "`", at(x.index, d[0].length, d[1]), 1); }); });
        if (/\bif\b|\bwhile\b|\bunless\b/.test(q)) {
          if (py) { x = /^(\s*(?:el)?if\s+|\s*while\s+)(.+?)(:\s*)$/.exec(t); if (x) put("invert", "the condition the other way round", x[1] + (/^not \w+$/.test(x[2]) ? x[2].slice(4) : "not (" + x[2] + ")") + x[3], 1.2); }
          else if (!sh && !rb) { x = /^(\s*(?:\}\s*else\s+)?if\s*\()(.+)(\)\s*\{?.*)$/.exec(t); if (x && x[2].split("(").length === x[2].split(")").length) put("invert", "the condition the other way round", x[1] + "!(" + x[2] + ")" + x[3], 1.3); }
        }
        x = /^(.*\?\s+|.*\?(?=["'\w]))([^?:]+?)(\s*:\s*)([^?:;]+?)(\s*[;)}]*\s*)$/.exec(t); if (x && !py && /\?/.test(q) && !/\bcase\b/.test(q)) put("order", "the two answers exchanged", x[1] + x[4] + x[3] + x[2] + x[5], 0.9);
        if (py && (x = /^(\s*(?:\w+\s*=\s*|return\s+)?)(.+?)( if .+ else )(.+)$/.exec(t)) && !/^\s*(if|elif|while)\b/.test(t)) put("order", "the two answers exchanged", x[1] + x[4] + x[3] + x[2], 0.9);
        /* whole numbers divided as whole numbers, and the other way round */
        if (/\//.test(q) && !/\/\//.test(q) && !py && /\.\d/.test(want) && !sh) { x = /([\w)\]]\s*\/\s*)(\d+)(?![\w.])/.exec(q); if (x) put("division", "divided with decimals", at(x.index + x[1].length, x[2].length, x[2] + ".0" + (lang === "rust" ? "_f64" : "")), 0.7); x = /(?<![\w.\])])([A-Za-z_][\w.]*)(\s*\/\s*[A-Za-z_])/.exec(q); if (x && /^(c|cpp|java)$/.test(lang)) put("division", "divided with decimals", at(x.index, 0, "(double) "), 0.7); }
        if (py && /[^\/]\/[^\/]/.test(q) && !/\.\d/.test(want)) put("division", "divided as whole numbers", t.replace(/([^\/])\/([^\/])/, "$1//$2"), 0.9);

        /* called, or only named; set, or added up, also inside a line */
        re = /\.([A-Za-z_]\w*)(\(\))?(?![\w(])/g; while ((x = re.exec(q))) put("call", x[2] ? "`" + x[1] + "` without a call" : "`" + x[1] + "()` called", x[2] ? at(x.index + 1 + x[1].length, 2, "") : at(x.index + 1 + x[1].length, 0, "()"), 1.7);
        re = /([{;|]\s*)([A-Za-z_]\w*)\s=\s(?=[A-Za-z_(])/g; while ((x = re.exec(q))) put("operator", "added up instead of set again", at(x.index + x[1].length + x[2].length + 1, 1, "+="), 1.1);
        /* a list started from the second one; a step as big as the piece that is cut */
        if (py && (x = /([+]\s*)([A-Za-z_]\w*)(\s*\)*\s*)$/.exec(q))) put("off-by-one", "from the second one on", at(x.index + x[1].length + x[2].length, 0, "[1:]"), 1.3);
        x = /\.(?:slice|substring)\(\s*(\w+)\s*,\s*\1\s*\+\s*(\w+)\s*\)/.exec(F.L.slice(i, i + 4).join(" ")); if (x) { var y3 = new RegExp("\\b" + x[1] + "\\+\\+").exec(q); if (y3) put("off-by-one", "as far as the piece is long", at(y3.index, y3[0].length, x[1] + " += " + x[2]), 0.3); }
        /* one side of a comparison made as the other one is */
        if (diffCompare(q)) (function () { var z = /(\w+)\((\w+)\)(\s*[=!]=+\s*)(\w+)(?![\w(.\[])/.exec(q), y4 = /(?<![\w.)\]])(\w+)(\s*[=!]=+\s*)(\w+)\((\w+)\)/.exec(q); if (z) put("args", "both sides through `" + z[1] + "`", at(z.index + z[0].length - z[4].length, z[4].length, z[1] + "(" + z[4] + ")"), 0.6); if (y4) put("args", "both sides through `" + y4[3] + "`", at(y4.index, y4[1].length, y4[3] + "(" + y4[1] + ")"), 0.6); })();

        /* a line in the wrong block: one step out, one step in; for braces the return after the block */
        var u = ind(t), prev = i ? F.L[i - 1] : "", nx = F.L[i + 1] || "";
        if (py && i) {
          var step = /^( +|\t)/.exec(F.L.filter(function (z) { return /^[ \t]/.test(z); })[0] || "    ")[1];
          if (u.length > step.length - 1 && !/:\s*$/.test(prev) && ind(prev).length >= u.length) put("block", "the line one block further out", t.slice(step.length), 0.9 + (/\breturn\b|\bprint\b|\+=|\.append/.test(q) ? 0 : 0.4));
          if (ind(prev).length > u.length) put("block", "the line belongs to the block above", ind(prev) + t.trim(), 1.1);
        } else if (!py && !sh && !rb && /^\s*(return|console\.log|printf|std::cout|System\.out|fmt\.|println)/.test(t) && /^\s*\}\s*$/.test(nx)) { var L2 = F.L.slice(); L2.splice(i, 2, nx, ind(nx) + t.trim()); put2("block", "the line after its block, not inside", L2, i + 1, 2, [nx, ind(nx) + t.trim()], 1); }

        /* what is left over after a loop, a sorted copy that was thrown away */
        if (py && (x = /^(\s*)(\w+)\.(strip|replace|upper|lower|title|lstrip|rstrip)\((.*)\)\s*$/.exec(t))) put("return", "the changed text kept", x[1] + x[2] + " = " + t.trim(), 0.6);
        if (py && (x = /^(\s*)sorted\((\w+)(.*)\)\s*$/.exec(t))) put("return", "the sorted list kept", x[1] + x[2] + " = " + t.trim(), 0.6);
        if (py && (x = /^(\s*\w+\s*=\s*)(\w+)\.sort\((.*)\)\s*$/.exec(t))) put("return", "`sort()` gives nothing back, `sorted(...)` does", x[1] + "sorted(" + x[2] + (x[3] ? ", " + x[3] : "") + ")", 0.6);
        if (/^\s*\w+\s*=[^=]/.test(q) && (x = /^(\s*\w+\s*)=(\s*.+)$/.exec(t)) && /^\s+/.test(t)) put("operator", "added up instead of set again", x[1] + "+=" + x[2], 1.6);
      });
    });
    leftovers(); neighbours(); wrapped(); endings();
    var seen = Object.create(null);
    return out.filter(function (c) { var k = c.file + ":" + c.line + ":" + c.del + ":" + c.ins.join("\n"); if (seen[k]) return false; seen[k] = 1; return true; }).sort(function (a, b) { return b._s - a._s; }).slice(0, 400);

    /* two lists walked side by side until one ends: the rest of both belongs to the answer */
    function leftovers() {
      if (!py) return;
      ctx.prog.forEach(function (F) { F.L.forEach(function (t, i) {
        var x = /^\s*while\s+(\w+)\s*<\s*len\((\w+)\)\s+and\s+(\w+)\s*<\s*len\((\w+)\)\s*:/.exec(t); if (!x) return;
        for (var j = i + 1; j < F.L.length; j++) { var r = /^(\s*return\s+)(\w+)\s*$/.exec(F.L[j]); if (r && ind(F.L[j]).length <= ind(t).length) { var c = K.cand("leftover", "what is left of both lists added", F, j + 1, 1, [r[1] + r[2] + " + " + x[2] + "[" + x[1] + ":] + " + x[4] + "[" + x[3] + ":]"]); c._s = 9; out.push(c); break; } }
      }); });
    }
    /* counted round: a letter or an hour that runs past its end starts again */
    function wrapped() { ctx.prog.forEach(function (F) { F.L.forEach(function (t, i) { var x = /\(([^()]*(?:\([^()]*\)[^()]*)*)\s*-\s*(97|65)\s*\+\s*(\w+)\)\s*\+\s*\2/.exec(t); if (x) { var c = K.cand("wrap", "round again after z", F, i + 1, 1, [t.replace(x[0], "(" + x[1] + " - " + x[2] + " + " + x[3] + ") % 26 + " + x[2])]); c._s = 5; out.push(c); } }); }); }
    /* a function that ends without an answer: what the expected output says there, or what was filled in last */
    function endings() {
      if (!/^(python|javascript|typescript)$/.test(lang) || !/None|undefined/.test(got)) return;
      var a = want.split(/\s+/), b = got.split(/\s+/), v = []; a.forEach(function (w, j) { if (/^(None|undefined)$/.test(b[j] || "") && v.indexOf(w) < 0) v.push(w); });
      ctx.prog.forEach(function (F) { F.L.forEach(function (t, i) {
        var h = py ? /^(\s*)def\s+\w+/.exec(t) : /^(\s*)(?:async\s+)?function\s+\w+|^(\s*)(?:const|let)\s+\w+\s*=\s*\(.*=>\s*\{\s*$/.exec(t); if (!h) return; var w0 = (h[1] || h[2] || "").length, e = i + 1; while (e < F.L.length && (blank(F.L[e]) || ind(F.L[e]).length > w0)) e++; while (e > i + 1 && blank(F.L[e - 1])) e--; if (/^\s*return\b/.test(F.L[e - 1]) && ind(F.L[e - 1]).length <= w0 + 4) return;
        var step = ind(F.L[i + 1] || "    "), names = []; for (var j = e - 1; j > i; j--) { var x = /^\s*(?:const\s+|let\s+|var\s+)?([\w.]+(?:\[[^\]]+\])?)\s*[-+*\/]?=(?!=)/.exec(F.L[j]); if (x && names.indexOf(x[1]) < 0) names.push(x[1]); }
        v.map(function (z) { return /^-?\d+(\.\d+)?$|^(True|False|None|true|false|null)$/.test(z) ? z : JSON.stringify(z); }).concat(names.slice(0, 3)).forEach(function (z, k2) { var c = K.cand("missing-return", "`return " + z + "` at the end", F, e + 1, 0, [step + "return " + z + (py ? "" : ";")]); c._s = 4 - k2 * 0.2; out.push(c); });
      }); });
      if (!py) ctx.prog.forEach(function (F) { F.L.forEach(function (t, i) { var x = /^(\s+)(["'\d][^;=]*|\w+(?:\[[^\]]*\])?);\s*$/.exec(t); if (x) { var c = K.cand("return", "given back", F, i + 1, 1, [x[1] + "return " + x[2] + ";"]); c._s = 4; out.push(c); } }); });
    }
    /* another name of the same function where one stands */
    function neighbours() {
      ctx.prog.forEach(function (F) { F.L.forEach(function (t, i) {
        var q = mask(t, lang), w = weight[F.path + ":" + (i + 1)] || 1; if (blank(q) || total > 80 && w <= 1 || /^\s*(def|function|class|import|from|for|#|fn|func|public|static|int|double|const char)\b/.test(q)) return;
        var sc = K.scopeOf(F, i + 1, lang), names = [], x, re = /(?<![\w.'"$])([A-Za-z_]\w*)(?![\w(])/g;
        for (var j = sc.a; j <= sc.b; j++) { var z = mask(F.L[j - 1] || "", lang), y, r2 = /(?:^\s*|\b(?:let|const|var|int|double|float|auto|local|mut|for)\s+|[(,]\s*)([A-Za-z_]\w*)(?=\s*(?:=(?!=)|:=|in\b|of\b|,|\)))/g; while ((y = r2.exec(z))) if (names.indexOf(y[1]) < 0 && !K.keyword(y[1], lang)) names.push(y[1]); }
        if (names.length < 2 || names.length > 9) return;
        while ((x = re.exec(q))) { if (names.indexOf(x[1]) < 0 || /^\s*=(?!=)/.test(q.slice(x.index + x[1].length))) continue; names.forEach(function (o) { if (o === x[1]) return; var c = K.cand("neighbour", "`" + x[1] + "` changed to `" + o + "`", F, i + 1, 1, [t.slice(0, x.index) + o + t.slice(x.index + x[1].length)]); c._s = (1 + Math.log(1 + w) / 3) / 1.7; out.push(c); }); }
      }); });
    }
  }
  R.probe = probe;
})(typeof window !== "undefined" ? window : globalThis);
