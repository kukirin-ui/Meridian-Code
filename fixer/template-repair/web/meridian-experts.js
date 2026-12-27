/* MERIDIAN_EXPERTS  meridian-experts.js: one expert for each language, as a model has its adapters. First aid
   (meridian-firstaid.js) asks the ones that know the language of the program at hand, and those that know them all ("*").
   A new expert is one more expert("name", "languages", function (t) { .. }) and touches nothing else. An expert that falls
   over is left out of this repair and named; the others go on.
   t is first aid's own toolbox: ctx, lang, text (what the tool said), diff/want/got, the ways to propose a change
   (line, insert, put; the last number is how sure, 0 the surest) and to walk the program (eachLine, here, lastPlace, sub). */
(function (W) {
  "use strict";
  var R = W.MeridianRepair; if (!R || !R._kit) return;
  var K = R._kit, esc = K.esc, all = [];
  function expert(name, langs, fn) { all = all.filter(function (e) { return e.name !== name; }); all.push({ name: name, langs: " " + langs + " ", fn: fn }); }
  function ask(t) {
    all.forEach(function (e) {
      if (e.langs !== " * " && e.langs.indexOf(" " + t.lang + " ") < 0) return;
      try { e.fn(t); } catch (x) { try { console.warn("the expert " + e.name + " fell over: " + (x && x.message || x)); } catch (y) { } }
    });
  }
  R.expert = expert; R.askExperts = ask; R.experts = function () { return all.map(function (e) { return { name: e.name, langs: e.langs.trim() }; }); };

  function nothing(t) { return t.diff && /undefined|None|nil|NaN|^\s*$/.test(String(t.got)); }
  function header(t, F, n) { var sc = K.scopeOf(F, n, t.lang); return { a: sc.a, b: sc.b, top: sc.top, text: F.L[sc.a - 1] || "" }; }

  /* ---------- every language ---------- */
  expert("order", "*", function (t) {
    if (!t.diff) return;
    /* two rows of one block in the wrong order */
    t.prog.forEach(function (F) { F.L.forEach(function (a, i) {
      var b = F.L[i + 1]; if (b == null || t.blank(a) || t.blank(b) || t.ind(a) !== t.ind(b) || !/^\s+/.test(a) || /[:{]\s*$/.test(a) || /[:{]\s*$/.test(b) || /^\s*[})\]]|^\s*(return|import|break|continue|#|else|elif|case|def|end|fi|done|esac)\b/.test(a + "\n") || /^\s*[})\]]|^\s*(return|break|continue|end|fi|done|esac)\b/.test(b)) return;
      var set = /^\s*(?:self\.|this\.)?(\w+)\s*(?:[-+*\/]?=)(?!=)/, x = set.exec(a), y = set.exec(b), hit = x && new RegExp("\\b" + x[1] + "\\b").test(b) || y && new RegExp("\\b" + y[1] + "\\b").test(a); if (!hit) return;
      var L = F.L.slice(); L[i] = b; L[i + 1] = a; t.put("order", "line " + (i + 2) + " before line " + (i + 1), F, L, 4);
    }); });
  });
  expert("words", "*", function (t) {
    /* a word in quotes that is one letter off another one of the program: "sg" for "sq" */
    var at = {}; t.eachLine(function (F, n, s) { var x, re = /(["'])([A-Za-z_][\w-]{1,30})\1/g; while ((x = re.exec(s))) (at[x[2]] = at[x[2]] || []).push([F, n, x.index + 1]); });
    var ws = Object.keys(at); if (ws.length > 120) return;
    ws.forEach(function (w) { if (at[w].length !== 1) return; ws.forEach(function (o) { if (o === w || Math.abs(o.length - w.length) > 1 || K.dist(o, w) !== 1 || at[o].length < 2 && w.length < 4) return; var p = at[w][0], s = p[0].L[p[1] - 1]; if (!/[=(\[]|case|when|in\b/.test(s)) return; t.line("undefined-name", '"' + w + '" is written "' + o + '" elsewhere', p[0], p[1], s.slice(0, p[2]) + o + s.slice(p[2] + w.length), t.diff ? 3 : 1.5); }); });
  });
  expert("start", "*", function (t) {
    if (!t.diff) return;
    /* the best so far starts at 0, so nothing below 0 can win: it starts with the first one */
    t.eachLine(function (F, n, s) {
      var x = /^(\s*(?:let\s+(?:mut\s+)?|var\s+|int\s+|double\s+|float\s+|long\s+)?)(\w+)(\s*:?=\s*)(-?\d+(?:\.\d+)?)(;?\s*)$/.exec(s); if (!x) return;
      for (var i = n; i < Math.min(F.L.length, n + 8); i++) {
        var l = F.L[i], over = /\bfor\s*\(?.*?\b(?:in|of|range)\s+&?([A-Za-z_][\w.]*)\s*\)?\s*[:{]?/.exec(l) || /\b([A-Za-z_]\w*)\s*\[\s*\w+\s*\]/.exec(l);
        if (over && over[1] !== "range" && new RegExp("[<>]=?\\s*" + x[2] + "\\b|\\b" + x[2] + "\\s*[<>]").test(F.L.slice(i, i + 4).join("\n"))) { t.line("first-value", "`" + x[2] + "` starts with the first one, not with " + x[4], F, n, x[1] + x[2] + x[3] + over[1] + "[0]" + x[5], 1); break; }
      }
    });
  });
  expert("half", "*", function (t) {
    if (!t.diff) return;
    /* pairs exchanged from both ends: past the middle they are exchanged back */
    t.eachLine(function (F, n, s, q) { var x = /^\s*(?:for|while)\b.*?<\s*([\w.]+(?:\(\w*\))?)(?=\s*(?:;|\)|:|\{|$))/.exec(q) || /^\s*for\s+\w+\s+in\s+range\(((?:[^(),]|\([^()]*\))+)(?=\))/.exec(q); if (!x || !/-\s*1\s*-|-\s*\w+\s*-\s*1|\[-\s*\w+\s*-\s*1\]/.test(F.L.slice(n, n + 5).join(" "))) return; var e = x.index + x[0].length; t.line("off-by-one", "only as far as the middle", F, n, s.slice(0, e) + (t.lang === "python" ? " // 2" : " / 2") + s.slice(e), 1); });
  });

  /* ---------- what a kind of value can really do: when a word is not one of them, the ones that are get tried, the nearest in
     spelling and in meaning first ---------- */
  var CAN = {
    python: { set: "add remove discard pop update union intersection difference clear copy issubset", list: "append extend insert remove pop index count sort reverse clear copy", dict: "get keys values items pop update setdefault clear copy", str: "upper lower strip split join replace find startswith endswith title capitalize count index isdigit isalpha zfill lstrip rstrip format", tuple: "count index", int: "bit_length", float: "is_integer" },
    js: { any: "push pop shift unshift slice splice concat join reverse sort map filter reduce forEach some every find findIndex includes indexOf lastIndexOf length fill flat keys values entries split replace replaceAll trim toUpperCase toLowerCase startsWith endsWith padStart padEnd charAt charCodeAt substring repeat toFixed toString get set has add delete clear size then catch finally log error parse stringify floor ceil round abs max min random sqrt pow now getTime test exec match" },
    cpp: { any: "push_back pop_back emplace_back size length empty clear begin end front back insert erase find count at substr append push pop top first second c_str reserve resize" },
    java: { any: "add addAll remove get set size isEmpty contains containsKey put getOrDefault keySet values entrySet getKey getValue length charAt substring toUpperCase toLowerCase trim split equals equalsIgnoreCase indexOf replace startsWith endsWith append toString reverse println printf format valueOf parseInt stream clear" },
    ruby: { any: "push pop shift unshift map each select reject reduce inject sum sort sort_by reverse join split upcase downcase capitalize strip length size count include? key? keys values first last uniq min max to_s to_i to_f to_a gsub sub chars empty? nil? zero? even? odd? times each_with_index merge fetch delete" },
    rust: { any: "push pop len iter iter_mut into_iter collect map filter sum fold max min push_str to_string to_owned clone as_str chars rev trim split parse unwrap unwrap_or expect insert get get_mut contains contains_key entry or_insert is_empty sort sort_by dedup join lines abs pow sqrt first last copied cloned" }
  };
  var MEANS = { append: "add push push_back extend", push: "append push_back add", add: "append push insert", contains: "includes include? in has", includes: "contains include?", has: "includes contains key?", length: "len size count", len: "length size", size: "length len", count: "length size", remove: "discard delete erase splice", "delete": "remove discard erase", upper: "toUpperCase upcase", lower: "toLowerCase downcase", toUpperCase: "upper upcase", toLowerCase: "lower downcase", trim: "strip", strip: "trim", each: "forEach", forEach: "each map", put: "set insert", set: "put insert", insert: "push add unshift", first: "front", last: "back" };
  expert("abilities", "python javascript typescript cpp java ruby rust", function (t) {
    var x = /'(\w+)' object has no attribute '(\w+)'|([\w.$\[\]]+)\.(\w+) is not a function|Property '(\w+)' does not exist|has no member named ['‘](\w+)['’]|no member named ['‘](\w+)['’]|symbol:\s+(?:method|variable) (\w+)|undefined method [`'](\w+[?!]?)['`]|no method named `(\w+)`/.exec(t.text);
    var set = CAN[t.lang] || CAN.js, bad = x && (x[2] || x[4] || x[5] || x[6] || x[7] || x[8] || x[9] || x[10]), pool = (x && x[1] && set[x[1]] || set.any || "").split(" ");
    if (bad && pool[0]) {
      var means = (MEANS[bad] || "").split(" "), order = pool.map(function (p) { return { p: p, d: means.indexOf(p) >= 0 ? means.indexOf(p) * 0.1 : 1 + K.dist(p, bad) / Math.max(p.length, bad.length) }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, x[1] ? 12 : 7);
      t.eachLine(function (F, n, s, q) { var y = new RegExp("\\." + esc(bad) + "(?![\\w])").exec(q); if (y) order.forEach(function (o, i) { t.line("undefined-name", "`." + bad + "` is `." + o.p + "` here", F, n, s.slice(0, y.index + 1) + o.p + s.slice(y.index + 1 + bad.length), 0.6 + (o.d < 1 ? 0 : o.d) + i * 0.05); }); });
    }
    /* a property that is only misspelt says nothing in JavaScript: it is undefined */
    if (t.lang === "javascript" && set.any) { var body = t.prog.map(function (F) { return F.L.join("\n"); }).join("\n"), known = (" " + set.any + " prototype constructor name message stack exports env argv stdout write ").split(" ");
      t.eachLine(function (F, n, s, q) { var y, re = /\.([A-Za-z_]\w{2,})/g; while ((y = re.exec(q))) (function (w, at) { if (known.indexOf(w) >= 0 || (body.match(new RegExp("\\b" + w + "\\b", "g")) || []).length > 1) return; K.nearest(w, known, 2).forEach(function (g, i) { t.line("undefined-name", "`." + w + "` is `." + g + "`", F, n, s.slice(0, at + 1) + g + s.slice(at + 1 + w.length), 0.5 + i * 0.3); }); })(y[1], y.index); }); }
  });
  /* the tool names two kinds: the value or the word that says its kind gives way */
  expert("kinds", "typescript java cpp c rust go", function (t) {
    var x = /Type '(\w+)' is not assignable to type '(\w+)'|incompatible types: (\w+) cannot be converted to (\w+)/.exec(t.text); if (!x) return; var from = x[1] || x[3], to = x[2] || x[4];
    t.here(function (F, n, s) {
      if (from === "string" && to === "number" || from === "String" && to === "int") { var y, re = /(["'])(-?\d+(?:\.\d+)?)\1/g; while ((y = re.exec(s))) t.line("type", "a number, not a text", F, n, s.slice(0, y.index) + y[2] + s.slice(y.index + y[0].length), 0.3); }
      if (from === "number" && to === "string") { var z, r2 = /([:=(,]\s*)(-?\d+(?:\.\d+)?)(?=\s*[,})\];])/g; while ((z = r2.exec(s))) t.line("type", "a text, not a number", F, n, s.slice(0, z.index + z[1].length) + '"' + z[2] + '"' + s.slice(z.index + z[0].length), 0.3); }
      if (/^\s*return\b/.test(s)) { var h = header(t, F, n), a = h.a; if (h.text) { var L = h.text.replace(new RegExp("(\\)\\s*:\\s*)" + esc(to) + "\\b"), "$1" + from); if (L === h.text) L = h.text.replace(new RegExp("\\b" + esc(to) + "(\\s+\\w+\\s*\\()"), from + "$1"); if (L !== h.text) t.line("told", "it gives back a " + from, F, a, L, 0.5); } }
    });
  });

  /* ---------- Python ---------- */
  expert("python", "python", function (t) {
    if (/too many values to unpack \(expected (\d)\)/.test(t.text)) t.lastPlace(function (F, n, s) { var x = /^(\s*for\s+)([\w, ]+)(\s+in\s+.*:\s*)$/.exec(s); if (!x) return; var have = x[2].split(/\s*,\s*/), body = F.L.slice(n, n + 6).join(" "), all = (body.match(/(?<![\w."'])[a-z_]\w*(?!\w*\()/g) || []).filter(function (w, i, a) { return a.indexOf(w) === i && have.indexOf(w) < 0 && !K.keyword(w, "python") && !new RegExp("(^|\\n)\\s*" + w + "\\s*=").test(F.L.slice(0, n).join("\n")); }); all.concat(["_"]).slice(0, 2).forEach(function (w, k) { for (var i = have.length; i >= 0; i--) { var h = have.slice(); h.splice(i, 0, w); t.line("told", "`" + w + "` taken out too", F, n, x[1] + h.join(", ") + x[3], 0.3 + k * 0.3 + Math.abs(i - 1) * 0.05); } }); });
    if (/'(int|float|NoneType)' object is not iterable/.test(t.text)) t.eachLine(function (F, n, s) { if (/^\s+return\s+\w/.test(s) && F.L.slice(Math.max(0, n - 4), n).some(function (z) { return /^\s*(while|for)\b/.test(z); })) t.line("return", "one after the other with yield", F, n, s.replace(/\breturn\b/, "yield"), 0.4); });
    if (/FileNotFoundError|not writable/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(open\([^,()]+,\s*)(["'])r\2/.exec(s) || /(open\([^,()]+)(\))/.exec(s); if (x && F.L.slice(n - 1, n + 3).join(" ").indexOf(".write(") >= 0) t.line("told", "opened to write", F, n, s.replace(x[0], x[2] === ")" ? x[1] + ', "w")' : x[1] + '"w"'), 0); });
    if (t.diff) t.eachLine(function (F, n, s) { var x = /\.append\((\w+\(.*\)|\w+)\)/.exec(s); if (x && /\[/.test(String(t.got))) t.line("pair", "what is in it, one by one", F, n, s.replace(".append(", ".extend("), 0.9); });
    if (t.diff) t.eachLine(function (F, n, s) {
      var x = /(\bin\s+)([A-Za-z_]\w*)(?=\s*[\]}):])/.exec(s); if (x && /\s/.test(F.L.join(" ").replace(/^[^"']*["']|["'][^"']*$/g, "")) && /["'][^"']*\s[^"']*["']/.test(F.L.join("\n"))) t.line("type", "word by word, not letter by letter", F, n, s.replace(x[0], x[1] + x[2] + ".split()"), 1.6);
      x = /\{([^{}]*):\.(\d+)\}|%\.(\d+)(?![\dfdegs])/.exec(s); if (x) t.line("format", "so many places behind the point", F, n, s.slice(0, x.index + x[0].length - (x[1] != null ? 1 : 0)) + "f" + s.slice(x.index + x[0].length - (x[1] != null ? 1 : 0)), 0.2);
      if (/\bdeque\b/.test(F.L.join("\n")) && /\.pop\(\)/.test(s)) t.line("order", "the first one taken, not the last", F, n, s.replace(".pop()", ".popleft()"), 0.4);
      if (/\bdeque\b/.test(F.L.join("\n")) && /\.popleft\(\)/.test(s)) t.line("order", "the last one taken, not the first", F, n, s.replace(".popleft()", ".pop()"), 0.4);
      /* a loop inside a loop goes through what the outer one gives */
      x = /^\s*for\s+(\w+)\s+in\s+(\w+)\s*:/.exec(s); var y = /^(\s*for\s+\w+\s+in\s+)(\w+)(\s*:.*)$/.exec(F.L[n] || ""); if (x && y && y[2] === x[2]) t.line("neighbour", "the inner loop goes through `" + x[1] + "`", F, n + 1, y[1] + x[1] + y[3], 0.1);
    });
    /* what was really raised is what has to be caught */
    var err = /(?:^|\n)(\w+(?:Error|Exception|Iteration)): /g, e, last = null; while ((e = err.exec(t.text))) last = e[1];
    if (last) t.eachLine(function (F, n, s) { var x = /^(\s*except\s+)(\w+)(.*:\s*.*)$/.exec(s); if (x && x[2] !== last) t.line("told", "`" + last + "` is what happens here, so that is caught", F, n, x[1] + last + x[3], 0); });
    if (/invalid syntax|too many values|not enough values|expected 'else'/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(\bfor\s+(\w+)\s*,\s*(\w+)\s+in\s+)(\w+)\s*,\s*(\w+)(?=\s*[\]:)])/.exec(s) || /(\bfor\s+\(?(\w+)\s*,\s*(\w+)\)?\s+in\s+)\(\s*(\w+)\s*,\s*(\w+)\s*\)/.exec(s); if (x) t.line("told", "both walked through together", F, n, s.replace(x[0], x[1] + "zip(" + x[4] + ", " + x[5] + ")"), 0); });
    /* two names exchanged one after the other lose one value */
    if (t.diff) t.prog.forEach(function (F) { F.L.forEach(function (s, i) { var x = /^(\s*)([\w.\[\]+\- ]+?) = ([\w.\[\]+\- ]+?)\s*$/.exec(s), y = x && /^(\s*)([\w.\[\]+\- ]+?) = ([\w.\[\]+\- ]+?)\s*$/.exec(F.L[i + 1] || ""); if (y && y[2] === x[3] && y[3] === x[2]) { var L = F.L.slice(); L.splice(i, 2, x[1] + x[2] + ", " + x[3] + " = " + x[3] + ", " + x[2]); t.put("order", "both exchanged at once", F, L, 0); }
      var z = /^(\s*)(\w+)\.(replace|strip|lower|upper|title|lstrip|rstrip|capitalize)\((.*)\)\s*$/.exec(s); if (z) t.line("return", "the changed text is kept", F, i + 1, z[1] + z[2] + " = " + s.trim(), 0); }); });
    if (/unsupported operand type\(s\) for [-+*\/]=: '(?:int|float)' and 'str'|can only concatenate str/.test(t.text)) t.lastPlace(function (F, n, s) { var x = /^(\s*[\w.\[\]"']+\s*[-+*\/]=\s*)([\w.\[\]"']+(?:\([^()]*\))?)\s*$/.exec(s); if (!x) return; var num = !/must be|concatenate/.test(t.text); [num ? "int" : "str", "float"].forEach(function (f, i) { t.line("type", "`" + x[2] + "` read as " + (f === "str" ? "text" : "a number"), F, n, x[1] + f + "(" + x[2] + ")", 0.2 + i); }); });
    /* a function handed on, not called: return inner() -> return inner */
    if (/missing \d+ required positional argument|'NoneType' object is not callable|object is not callable/.test(t.text)) t.eachLine(function (F, n, s) { var x = /^(\s*(?:return\s+|.*[(,=]\s*))(\w+)\(\)(.*)$/.exec(s); if (x && F.L.some(function (z) { return new RegExp("^\\s*def\\s+" + x[2] + "\\b").test(z); })) t.line("told", "`" + x[2] + "` handed on, not called", F, n, x[1] + x[2] + x[3], 0.4); });
    /* __init__ that keeps its values for itself */
    if (/object has no attribute '(\w+)'/.test(t.text)) t.prog.forEach(function (F) { var L = F.L.map(function (s) { return s.replace(/^(\s+)(\w+)(\s*=\s*)\2\s*$/, "$1self.$2$3$2"); }); t.put("missing-self", "the values belong to the object", F, L, 0.3); });
    if (t.diff) {
      t.eachLine(function (F, n, s) { if (/\.pop\(\)/.test(s)) t.line("order", "the first one taken, not the last", F, n, s.replace(".pop()", ".pop(0)"), 2.2); if (/\.pop\(0\)/.test(s)) t.line("order", "the last one taken, not the first", F, n, s.replace(".pop(0)", ".pop()"), 2.2);
        if (nothing(t) && /^\s+[\w.\[\]]+(\s*[-+*\/%]\s*[\w.\[\]]+)*\s*$/.test(s) && !/^\s*(pass|break|continue|return)\b/.test(s)) t.line("return", "given back", F, n, t.ind(s) + "return " + s.trim(), 0.5); });
      /* a list handed out and then changed: its own copy */
      t.eachLine(function (F, n, s) { var x = /^(\s*\w+\s*=\s*)([A-Za-z_]\w*)\s*$/.exec(s); if (x && !/^\s*(self|def)\b/.test(s)) t.line("copy", "a copy of `" + x[2] + "`, not the same list", F, n, x[1] + x[2] + "[:]", 4.5); x = /\[(\[[^\[\]]*\](?:\s*\*\s*[\w()]+)?)\]\s*\*\s*([\w()]+)/.exec(s); if (x) t.line("copy", "every row its own list", F, n, s.replace(x[0], "[" + x[1] + " for _ in range(" + x[2] + ")]"), 0.4); });
    }
  });

  /* ---------- JavaScript and TypeScript ---------- */
  expert("javascript", "javascript typescript", function (t) {
    if (/type 'unknown'|on type 'T'|is not assignable to type 'T'/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(<(\w)>\s*\(\s*\w+\s*:\s*)\2(?!\[)/.exec(s); if (x) t.line("told", "a list of them", F, n, s.replace(x[0], x[1] + x[2] + "[]"), 0); });
    if (/Cannot read properties of undefined/.test(t.text) || t.diff) t.eachLine(function (F, n, s) { var x = /([=!]==\s*)(["'])(-?\d+)\2/.exec(s); if (x) t.line("type", "a number, not a text", F, n, s.replace(x[0], x[1] + x[3]), 0.3); x = /([=!]==\s*)(-?\d+)(?![\w.])/.exec(s); if (x) t.line("type", "a text, not a number", F, n, s.replace(x[0], x[1] + '"' + x[2] + '"'), 2.5); });
    /* used before it is made: the making goes first */
    var early = /Cannot access '(\w+)' before initialization/.exec(t.text); if (early) t.prog.forEach(function (F) { for (var i = 0; i < F.L.length; i++) if (new RegExp("^(?:const|let|class)\\s+" + early[1] + "\\b").test(F.L[i])) { var e = i, d = 0; for (; e < F.L.length; e++) { var q = K.mask(F.L[e], t.lang); d += q.split(/[({\[]/).length - q.split(/[)}\]]/).length; if (d <= 0) break; } var L = F.L.slice(), part = L.splice(i, e - i + 1), at = 0; while (/^\s*(import\b|["']use strict)|require\(/.test(L[at] || "")) at++; L.splice.apply(L, [at, 0].concat(part)); t.put("order", "`" + early[1] + "` made before it is used", F, L, 0); break; } });
    if (/undefined' is not assignable|possibly 'undefined'|\| undefined' is not/.test(t.text)) t.here(function (F, n, s) { var x = /^(\s*return\s+)([\w.\[\]]+)(;?\s*)$/.exec(s), to = (/to type '(\w+)'/.exec(t.text) || [])[1], w = String(t.want || "").split(/\s+/).filter(function (z) { return to === "number" ? /^-?\d+(\.\d+)?$/.test(z) : z; }); if (x) w.concat([to === "number" ? "0" : ""]).slice(0, 4).forEach(function (v, i) { t.line("null-guard", (to === "number" ? v : '"' + v + '"') + " when it is not there", F, n, x[1] + x[2] + " ?? " + (to === "number" ? v : JSON.stringify(v)) + x[3], 0.2 + i * 0.1); }); });
    if (/on type '(number|string|boolean)'/.test(t.text) || /Type '(\w+)\[\]' is not assignable to type '\1'/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(:\s*)(number|string|boolean)(\s*=\s*\[)/.exec(s); if (x) t.line("told", "a list of them", F, n, s.replace(x[0], x[1] + x[2] + "[]" + x[3]), 0); });
    if (t.diff) t.eachLine(function (F, n, s) {
      if (/\|\|/.test(s)) t.line("operator", "0 and an empty text count too: `??`", F, n, s.replace("||", "??"), 0.9); if (/\?\?/.test(s)) t.line("operator", "anything empty counts as missing: `||`", F, n, s.replace("??", "||"), 1);
      var x, re = /\[([^\[\]]+)\]/g; while ((x = re.exec(s))) { if (!/,/.test(x[1])) continue; x[1].split(",").forEach(function (a) { var v = a.trim(); if (/^[A-Za-z_]\w*$/.test(v)) t.line("type", "what is in `" + v + "`, not the list itself", F, n, s.replace(x[0], x[0].replace(new RegExp("\\b" + v + "\\b"), "..." + v)), 1.1); }); }
      x = /((["']).*?\2)\s*\*\s*([\w.]+)/.exec(s); if (x) t.line("habit", "a text is repeated with repeat()", F, n, s.replace(x[0], x[1] + ".repeat(" + x[3] + ")"), 0.1);
      x = /\.(?:lastIndexOf|indexOf)\([^()]*\)(?!\s*[-+<>=!])/.exec(s); if (x) { var e2 = x.index + x[0].length; t.line("off-by-one", "after it, not from it", F, n, s.slice(0, e2) + " + 1" + s.slice(e2), 0.8); }
    });
    if (/is not iterable/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(\bof\s+)([\w.]+)(\s*\))/.exec(s); if (x) (/\[\s*\w+\s*,/.test(s) ? ["entries", "values"] : ["values", "keys", "entries"]).forEach(function (k, i) { t.line("told", "an object is walked through with Object." + k, F, n, s.replace(x[0], x[1] + "Object." + k + "(" + x[2] + ")" + x[3]), 0.1 * i); }); });
    if (/has already been declared|Cannot redeclare/.test(t.text)) { var dup = (/Identifier '(\w+)'|variable '(\w+)'/.exec(t.text) || []), nm = dup[1] || dup[2], first = true; if (nm) t.eachLine(function (F, n, s) { var r = new RegExp("^(\\s*)(?:let|const|var)\\s+(" + nm + "\\s*=)"); if (!r.test(s)) return; if (first) { first = false; return; } var L = F.L.slice(); L[n - 1] = s.replace(r, "$1$2"); t.put("told", "`" + nm + "` is already there: set, not made again", F, L, 0); t.put("told", "and it may change", F, L.map(function (z, i) { return i < n - 1 ? z.replace(new RegExp("\\bconst(\\s+" + nm + "\\b)"), "let$1") : z; }), 0.1); }); }
    /* an arrow with { } gives nothing back by itself */
    t.eachLine(function (F, n, s) { var x = /=>\s*\{\s*([^{};]+?);?\s*\}/.exec(s); if (x && !/return|console|(?<![<>=!])=(?![=>])|\+\+|\.push\(/.test(x[1]) && (t.diff || /undefined/.test(t.text))) t.line("return", "the arrow gives its value back", F, n, s.replace(x[0], "=> " + x[1]), 0.2); });
    if (/\.reverse is not a function|\.map is not a function|\.join is not a function|\.filter is not a function|\.sort is not a function/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(\w+)\.(reverse|map|join|filter|sort)\(/.exec(s); if (!x) return; var L = s.replace(x[0], x[1] + ".split(\"\")." + x[2] + "("); if (x[2] === "reverse" && !/join\(/.test(L)) L = L.replace(/\.reverse\(\)/, ".reverse().join(\"\")"); t.line("type", "the text taken apart first", F, n, L, 0.2); });
    if (/\[Function/.test(String(t.got))) t.eachLine(function (F, n, s) { var x, re = /\b(\w+)\(([^()]*)\)/g; while ((x = re.exec(s))) { if (x[1] === "log") continue; if (x[2].indexOf(",") > 0) t.line("args", "one argument after the other", F, n, s.replace(x[0], x[1] + "(" + x[2].split(/\s*,\s*/).join(")(") + ")"), 0.3); } var y = /console\.log\((\w+(?:\.\w+)*)\)/.exec(s); if (y) t.line("told", "`" + y[1] + "` called", F, n, s.replace(y[1] + ")", y[1] + "())"), 0.4); });
    /* a plain function has its own `this` */
    if (/Cannot (?:read|set) propert(?:y|ies) of undefined|'this' implicitly has type|is not a function/.test(t.text) || nothing(t)) t.eachLine(function (F, n, s) { var x = /function\s*\(([^()]*)\)\s*\{/.exec(s); if (x && /\bthis\./.test(F.L.slice(n - 1, n + 6).join("\n"))) t.line("missing-self", "an arrow keeps the `this` around it", F, n, s.replace(x[0], "(" + x[1] + ") => {"), 0.2); });
    if (!t.diff) return;
    t.eachLine(function (F, n, s, q) {
      var x;
      if (/NaN/.test(String(t.got)) && (x = /\bMath\.(max|min)\(\s*([\w.]+)\s*\)/.exec(s))) t.line("type", "the values of the list, not the list", F, n, s.replace(x[0], "Math." + x[1] + "(..." + x[2] + ")"), 0);
      if ((x = /([\w.\[\]]+)\s*([=!])==?\s*([\w.\[\]]+)/.exec(q)) && /\b(true|false)\b/.test(String(t.want) + t.got) && !/^\d|null|undefined|length/.test(x[1] + " " + x[3])) t.line("operator", "what is in them compared, not whether they are the same object", F, n, s.replace(x[0], "JSON.stringify(" + x[1] + ") " + x[2] + "== JSON.stringify(" + x[3] + ")"), 1.4);
      if ((x = /^(\s*(?:\}?\s*else\s+|if\s*\(.*\)\s*)?)([A-Za-z_$][\w$]*)\.(concat|slice|filter|map|replace|replaceAll|trim|toUpperCase|toLowerCase|padStart|padEnd)\((.*)$/.exec(s))) t.line("return", "`" + x[3] + "` gives a new one back: kept", F, n, x[1] + x[2] + " = " + x[2] + "." + x[3] + "(" + x[4], 0.3);
      if (nothing(t) && (x = /^(\s+)((?!return|break|continue|throw|const|let|var|if|for|while|else|try|do\b)[A-Za-z_$(\[][^={};]*(?:\([^{}]*\))?);?\s*$/.exec(s)) && !/console\.|\+\+|--|\.push\(|^\s*\}/.test(s)) t.line("return", "given back", F, n, x[1] + "return " + x[2] + ";", 0.6);
      if (nothing(t) && (x = /=>\s*\{\s*([^{};]+?);?\s*\}/.exec(s)) && !/return|console/.test(x[1])) t.line("return", "the arrow gives its value back", F, n, s.replace(x[0], "=> { return " + x[1] + "; }"), 0.4);
      if ((x = /\.sort\(\)/.exec(s))) t.line("args", "numbers sorted as numbers", F, n, s.replace(".sort()", ".sort((a, b) => a - b)"), 0.5);
      if (/\[object Object\]/.test(String(t.got)) && (x = /console\.log\((.*)\);?\s*$/.exec(s))) t.line("format", "written out as JSON", F, n, s.replace(x[0], "console.log(JSON.stringify(" + x[1] + "));"), 1);
    });
  });

  /* ---------- Java ---------- */
  expert("java", "java kotlin", function (t) {
    if (/\[[IDCJ]@|\[Ljava/.test(String(t.got))) t.eachLine(function (F, n, s) { var x = /(\w+)\.toString\(\)/.exec(s) || /println\((\w+)\)/.exec(s); if (x) t.line("format", "what is in the list, written out", F, n, x[0].indexOf("println") === 0 ? s.replace(x[0], "println(java.util.Arrays.toString(" + x[1] + "))") : s.replace(x[0], "java.util.Arrays.toString(" + x[1] + ")"), 0); });
    if (/unexpected return value/.test(t.text)) t.here(function (F, n, s) { var h = header(t, F, n), v = (/\breturn\s+(.+?);/.exec(s) || [])[1] || "", k = /^"/.test(v) ? "String" : /^(true|false)$|[<>]|[=!]=/.test(v) ? "boolean" : /\d\.\d|\bdouble\b/.test(v + h.text) ? "double" : /\bString\b/.test(h.text) && !/length|size/.test(v) ? "String" : "int"; t.line("told", "it gives back a value, so it is not void", F, h.a, h.text.replace(/\bvoid\b/, k), 0); });
    var pk = /package (\w+) does not exist|cannot find symbol[\s\S]*?symbol:\s+(?:variable|class) (\w+)/.exec(t.text), nm = pk && (pk[1] || pk[2]); if (nm) t.eachLine(function (F, n, s) { ["System", "Math", "String", "Integer", "Double", "Object", "Boolean", "Character", "Long", "StringBuilder", "Thread"].forEach(function (g) { if (g !== nm && (g.toLowerCase() === nm.toLowerCase() || K.dist(g, nm) === 1) && new RegExp("(?<![\\w.])" + nm + "\\b").test(s)) t.line("undefined-name", "`" + nm + "` is `" + g + "`", F, n, s.replace(new RegExp("(?<![\\w.])" + nm + "\\b", "g"), g), 0); }); });
    if (/for \(|';' expected|not a statement|illegal start/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(\bfor\s*\(\s*(?:final\s+)?[\w<>\[\]]+\s+\w+)\s+(?:in|of)\s+/.exec(s); if (x) t.line("habit", "`in` is `:` in Java", F, n, s.replace(x[0], x[1] + " : "), 0); });
    if (/NullPointerException/.test(t.text)) t.here(function (F, n, s) { var x = /([\w.]+)\.get\(([^()]+)\)/.exec(s); if (x) t.line("null-guard", "0 when there is nothing yet", F, n, s.replace(x[0], x[1] + ".getOrDefault(" + x[2] + ", 0)"), 0); });
    /* a field and an argument of one name: the field is this.name */
    t.prog.forEach(function (F) { var L = F.L.map(function (s) { return s.replace(/(^\s*|[{;]\s*)(\w+)(\s*=\s*)\2(\s*;)/g, "$1this.$2$3$2$4"); }); t.put("missing-self", "`this.` before the field", F, L, t.diff ? 0.2 : 2); });
    if (/incompatible types: String cannot be converted to char|unclosed character literal/.test(t.text)) t.here(function (F, n, s) { t.line("quotes", "one letter in single quotes", F, n, s.replace(/"(.)"/, "'$1'"), 0.2); t.line("quotes", "a text in double quotes", F, n, s.replace(/'([^']{2,})'/, '"$1"'), 0.2); });
    if (t.diff) t.eachLine(function (F, n, s) { var x = /^(\s*)([A-Za-z_]\w*)\.(trim|replace|toUpperCase|toLowerCase|concat|substring|strip)\((.*)\);\s*$/.exec(s); if (x) t.line("return", "the changed text is kept", F, n, x[1] + x[2] + " = " + s.trim(), 0.3); });
  });

  /* ---------- C and C++ ---------- */
  expert("c", "c cpp", function (t) {
    if (t.diff) t.eachLine(function (F, n, s) { var x = /sizeof\s*\(?(\w+)\)?(?!\s*\/)/.exec(s); if (x && new RegExp("\\b" + x[1] + "\\s*\\[").test(F.L.join("\n"))) t.line("told", "how many, not how many bytes", F, n, s.replace(x[0], "sizeof(" + x[1] + ") / sizeof(" + x[1] + "[0])"), 0.1); x = /(accumulate\([^;]*,\s*)0(\s*\))/.exec(s); if (x && /\.\d/.test(String(t.want))) t.line("type", "added up with decimals", F, n, s.replace(x[0], x[1] + "0.0" + x[2]), 0); });
    if (/cannot be used as a function|called object type/.test(t.text)) t.here(function (F, n, s) { var L = s.replace(/\.(\w+)\(\)/g, function (a, w) { return new RegExp("['‘][^'’]*" + w + "['’] cannot be used|called object").test(t.text) || /first|second/.test(w) ? "." + w : a; }); if (L !== s) t.line("told", "it is a value, not a function", F, n, L, 0); });
    /* a name that was never made */
    var un = /['‘](\w+)['’] undeclared|undeclared identifier ['‘](\w+)['’]|['‘](\w+)['’] was not declared/.exec(t.text), uv = un && (un[1] || un[2] || un[3]);
    if (uv) { var once = false; t.eachLine(function (F, n, s) { var x = new RegExp("^(\\s*)(" + uv + "\\s*=\\s*(.+?);.*)$").exec(s); if (!x || once) return; once = true; var kind = /^-?\d+$/.test(x[3]) ? "int" : /^-?\d*\.\d+$/.test(x[3]) ? "double" : t.lang === "cpp" ? "auto" : /^"/.test(x[3]) ? "const char *" : "int"; t.line("told", "`" + uv + "` made as " + kind, F, n, x[1] + kind + (/\*$/.test(kind) ? "" : " ") + x[2], 0); }); t.eachLine(function (F, n, s) { var x = new RegExp("(for\\s*\\(\\s*)(" + uv + "\\s*=)").exec(s); if (x) t.line("told", "`" + uv + "` made in the loop", F, n, s.replace(x[0], x[1] + "int " + x[2]), 0.1); }); }
    if (t.lang === "cpp" && /operator(>>|<<)|no match for/.test(t.text)) t.eachLine(function (F, n, s) { var L = /cout\b/.test(s) ? s.replace(/>>/g, "<<") : /cin\b/.test(s) ? s.replace(/<</g, ">>") : s; if (L !== s) t.line("told", /cout/.test(s) ? "`cout` takes `<<`" : "`cin` takes `>>`", F, n, L, 0); });
    /* a case that runs into the next one */
    if (t.diff) t.prog.forEach(function (F) { F.L.forEach(function (s, i) { if (!/^\s*(case\b.*:|default\s*:)/.test(F.L[i + 1] || "") || /\b(break|return|continue)\b|:\s*$/.test(s) || !/;\s*$/.test(s)) return; if (/^\s*case\b.*:/.test(s)) t.line("told", "the case ends here", F, i + 1, s.trimEnd() + " break;", 0.2); else t.insert("told", "the case ends here", F, i + 2, [t.ind(s) + "break;"], 0.2); }); });
    if (t.diff) t.eachLine(function (F, n, s, q) { var y = /(\w+)\s(=)\s*\w+\[/.exec(q); if (y && /\bfor\b/.test(q + (F.L[n - 2] || ""))) t.line("operator", "added up, not set again", F, n, s.slice(0, y.index + y[1].length + 1) + "+=" + s.slice(y.index + y[1].length + 2), 0.8); });
    /* one letter is in single quotes */
    if (/comparison between pointer and integer|comparison with string literal|makes integer from pointer|cannot compare|between pointer and/.test(t.text) || t.diff) t.eachLine(function (F, n, s) { var y = /([=!]=\s*)"([^"\\])"/.exec(s); if (y) t.line("quotes", "one letter in single quotes", F, n, s.replace(y[0], y[1] + "'" + y[2] + "'"), 0); });
    if (/passing ['‘]const|discards qualifiers|not marked const|but function is not marked/.test(t.text)) { var cm = /(\w+)\([^()]*\)['’]? discards|function ['‘](\w+)['’] not viable|::(\w+)\(/.exec(t.text), cn = cm && (cm[1] || cm[2] || cm[3]); t.eachLine(function (F, n, s) { if (cn && new RegExp("\\b" + cn + "\\s*\\([^()]*\\)\\s*\\{").test(s) && !/\)\s*const/.test(s)) t.line("told", "`" + cn + "` changes nothing: said with const", F, n, s.replace(/(\([^()]*\))\s*\{/, "$1 const {"), 0); }); }
    /* worked out and then not given back */
    t.prog.forEach(function (F) { F.L.forEach(function (s, i) { if (!/^\}\s*$/.test(s)) return; var h = header(t, F, i), y = /^\s*(?:static\s+)?(int|double|float|long|bool|char|std::\w+|size_t|auto)\s+(\w+)\s*\(/.exec(h.text); if (!y || y[2] === "main" || /\breturn\b/.test(F.L.slice(h.a, i).join("\n"))) return; var v = null; for (var j = h.a; j < i; j++) { var z = /^\s*(?:[\w:<>]+\s+)?(\w+)\s*[-+*\/]?=(?!=)/.exec(F.L[j]); if (z) v = z[1]; } if (v) t.insert("missing-return", "`return " + v + ";` added", F, i + 1, [t.ind(F.L[i - 1]) + "return " + v + ";"], 0.1); }); });
    /* an address where a pointer is asked for */
    var ptr = {}; t.eachLine(function (F, n, s, q) { var x = /^\s*(?:static\s+)?[\w:<>]+[\s*&]+(\w+)\s*\(([^()]*\*[^()]*)\)\s*\{?/.exec(q); if (x && x[1] !== "main") ptr[x[1]] = x[2].split(",").map(function (a) { return /\*/.test(a) && !/char/.test(a); }); });
    Object.keys(ptr).forEach(function (f) { t.eachLine(function (F, n, s, q) {
      var x = new RegExp("(?<![\\w*] )\\b" + f + "\\(([^()]*)\\)").exec(q); if (!x || /\{\s*$/.test(q) && !/^\s*(if|while|for)/.test(q)) return; var body = F.L.join("\n"), args = x[1].split(","), ch = args.map(function (a, i) { var v = a.trim(); return ptr[f][i] && /^[A-Za-z_]\w*$/.test(v) && !new RegExp("\\*\\s*" + v + "\\b|\\b" + v + "\\s*\\[").test(body.replace(s, "")) || ptr[f][i] && /^[A-Za-z_]\w*$/.test(v) && new RegExp("\\b(int|double|float|long|char|struct \\w+)\\s+(?:\\w+(?:\\s*=[^,;]*)?,\\s*)*" + v + "\\b(?!\\s*\\[)").test(body) && header(t, F, n).text.indexOf("*" + v) < 0 ? a.replace(v, "&" + v) : a; });
      if (ch.join(",") !== x[1]) t.line("told", "`" + f + "` wants the address", F, n, s.replace(f + "(" + x[1] + ")", f + "(" + ch.join(",") + ")"), 0.2); }); });
    if (/base operand of ['‘]->['’] has non-pointer|member reference type ['‘][^'’]*['’] is not a pointer|is not a pointer; did you mean to use/.test(t.text)) t.here(function (F, n, s, q) { var x, re = /->/g; while ((x = re.exec(q))) t.line("told", "`->` changed to `.`: it is not a pointer", F, n, s.slice(0, x.index) + "." + s.slice(x.index + 2), 0.2); });
    if (/which is of pointer type|is a pointer; did you mean|maybe you meant to use ['‘]->|request for member .* in something not a structure/.test(t.text)) t.here(function (F, n, s, q) { var x, re = /(?<=[A-Za-z_]\w*)\.(?=[A-Za-z_])/g; while ((x = re.exec(q))) t.line("told", "`.` changed to `->`: it is a pointer", F, n, s.slice(0, x.index) + "->" + s.slice(x.index + 1), 0.2); });
    var x = /['‘](?:\w[\w:]*\s+)*?(\w+)::[~\w]+(?:\([^'’]*\)[^'’]*)?['’] is (?:a )?private|is a private member of ['‘](\w+)['’]/.exec(t.text);
    if (x) t.eachLine(function (F, n, s) { if (new RegExp("^\\s*class\\s+" + (x[1] || x[2]) + "\\b[^;]*\\{\\s*$").test(s)) t.insert("told", "`public:` for what is used from outside", F, n + 1, ["public:"], 0); });
    if (t.lang !== "cpp" || !t.diff) return;
    t.eachLine(function (F, n, s, q) {
      var y = /^(\s*(?:const\s+)?[A-Za-z_][\w:<>]*)\s+(\w+)(\s*=\s*\*?[A-Za-z_][\w.\[\]]*\s*;\s*)$/.exec(q); if (y && !/^\s*(return|using|typedef)\b/.test(q)) t.line("reference", "the thing itself, not a copy", F, n, s.replace(new RegExp("\\s+" + y[2] + "(?=\\s*=)"), " &" + y[2]), 1.2);
      y = /(\bfor\s*\(\s*(?:const\s+)?[\w:<>]+)\s+(\w+)(\s*:\s*)/.exec(q); if (y) t.line("reference", "the thing itself, not a copy", F, n, s.replace(y[0], y[1] + " &" + y[2] + y[3]), 0.8);
    });
    t.prog.forEach(function (F) { F.L.forEach(function (s, i) { var y = /\bvoid\s+(\w+)\s*\([^)]*\)\s*(const\s*)?\{/.exec(s); if (y && !/virtual|override/.test(s) && F.L.some(function (z, j) { return j !== i && new RegExp("\\bvoid\\s+" + y[1] + "\\s*\\(").test(z); })) t.line("virtual", "`" + y[1] + "` can be taken over by the other class", F, i + 1, s.replace(/\bvoid\s+(?=\w+\s*\()/, "virtual void "), 1); }); });
  });

  /* ---------- Rust ---------- */
  expert("rust", "rust", function (t) {
    if (/cannot be indexed by `(\w+)`/.test(t.text)) t.eachLine(function (F, n, s) { var x = /(:\s*)(i32|i64|u32|u64|i8|u8|i16|u16)(\s*=)/.exec(s); if (x) t.line("told", "a place in a list is a usize", F, n, s.replace(x[0], x[1] + "usize" + x[3]), 0.1); x = /\[(\w+)\]/.exec(s); if (x) t.line("told", "a place in a list is a usize", F, n, s.replace(x[0], "[" + x[1] + " as usize]"), 0.3); });
    if (/expected `&str`, found `String`/.test(t.text)) t.eachLine(function (F, n, s) { if (/->\s*&(?:'\w+\s+)?str\b/.test(s)) t.line("told", "it gives back a String", F, n, s.replace(/->\s*&(?:'\w+\s+)?str\b/, "-> String"), 0); });
    if (/`(?:std::option::)?(Option|Result)<[^`]*>` (?:doesn't implement|cannot be formatted)|cannot be formatted with the default formatter/.test(t.text) || /found `?(?:enum `)?(?:std::option::)?Option</.test(t.text)) t.here(function (F, n, s) { var x = /,\s*([\w:.]+\((?:[^()]|\([^()]*\))*\)|\w+)\s*\)/.exec(s); if (x) t.line("told", "the value inside it", F, n, s.replace(x[1] + ")", x[1] + ".unwrap())"), 0.1); });
    var x, re = /pattern[s]? [^\n]*?`(?:&)?([\w:]+(?:\([^`]*\))?)`[^\n]* not covered/g;
    while ((x = re.exec(t.text))) (function (pat) { var nm = pat.replace(/\(.*$/, "").split("::").pop(); t.prog.forEach(function (F) { F.L.forEach(function (s, i) {
      var m = /^(\s*)([\w:]+)::(\w+)(\([^)]*\))?\s*=>\s*(.+?),?\s*$/.exec(s); if (!m || !/^\s*\}/.test(F.L[i + 1] || "")) return;
      var low = m[3].toLowerCase(), v = m[5].split(low).join(nm.toLowerCase()).split(m[3]).join(nm); if (v === m[5]) return;   /* only where the other arms show what this one says */
      t.insert("told", "`" + nm + "` said as the others are", F, i + 2, [m[1] + m[2] + "::" + nm + " => " + v + ","], 0.3); }); }); })(x[1]);
    if (t.diff || /out of bounds/.test(t.text)) t.eachLine(function (F, n, s, q) { var y = /(\.\.)(=?)(?=[\w(])/.exec(q); if (y && !/\[.*\.\..*\]/.test(q)) t.line("off-by-one", y[2] ? "without the last one" : "up to and with the last one", F, n, s.slice(0, y.index) + (y[2] ? ".." : "..=") + s.slice(y.index + 2 + y[2].length), 1); });
    if (/attempt to subtract with overflow|attempt to add with overflow|attempt to multiply with overflow/.test(t.text)) t.prog.forEach(function (F) { ["u8", "u16", "u32", "usize", "i8", "i16", "i32"].forEach(function (a, i) { var b = /^u/.test(a) && /subtract/.test(t.text) ? "i64" : /^u/.test(a) ? "u64" : "i64"; if (F.L.some(function (s) { return new RegExp(":\\s*" + a + "\\b|->\\s*" + a + "\\b").test(s); })) t.put("widen", "numbers of the kind " + b, F, F.L.map(function (s) { return s.replace(new RegExp("\\b" + a + "\\b", "g"), b); }), 1 + i * 0.1); }); });
  });

  /* ---------- Go ---------- */
  expert("go", "go", function (t) {
    t.eachLine(function (F, n, s) { var x = /("[^"]*"|\b\w+)\.(ToUpper|ToLower|TrimSpace|Fields|Contains|HasPrefix|HasSuffix|Split|Repeat|Replace|Index|Title|toUpperCase|toLowerCase)\(([^()]*)\)/.exec(s); if (!x || x[1] === "strings" || !/ToUpper|undefined/.test(t.text)) return; var L = F.L.slice(), w = { toUpperCase: "ToUpper", toLowerCase: "ToLower" }[x[2]] || x[2]; L[n - 1] = s.replace(x[0], "strings." + w + "(" + x[1] + (x[3] ? ", " + x[3] : "") + ")"); t.put("habit", "`strings." + w + "`", F, L, 0); });
    var fd = /undefined \(type (\w+) has no field or method (\w+), but does have (?:field|method) (\w+)\)/.exec(t.text); if (fd) t.here(function (F, n, s) { t.line("told", "`." + fd[3] + "`", F, n, s.replace(new RegExp("\\." + fd[2] + "\\b"), "." + fd[3]), 0); });
    var cap = /undefined: (\w+)\.(\w+) \(but have (\w+)\)/.exec(t.text); if (cap) t.eachLine(function (F, n, s) { if (s.indexOf(cap[1] + "." + cap[2]) >= 0) t.line("told", "`" + cap[1] + "." + cap[3] + "`", F, n, s.split(cap[1] + "." + cap[2]).join(cap[1] + "." + cap[3]), 0); });
    if (/undefined \(type \[\]\w+ has no field or method (length|len|size|Length)/.test(t.text)) t.eachLine(function (F, n, s) { var x = /([\w]+(?:\.[\w]+)*?)\.(?:length|len|size|Length)(?:\(\))?/.exec(s); if (x) t.line("habit", "`len(" + x[1] + ")`", F, n, s.replace(x[0], "len(" + x[1] + ")"), 0); });
    if (/is not used/.test(t.text)) t.here(function (F, n, s) { var x = /^(\s*)append\(\s*([\w.]+)\s*,(.*)$/.exec(s); if (x) t.line("return", "`append` gives the new list back: kept", F, n, x[1] + x[2] + " = " + s.trim(), 0); });
    if (t.diff) t.eachLine(function (F, n, s) { var x = /^(func\s*\(\s*\w+\s+)([A-Za-z]\w*)(\s*\).*)$/.exec(s); if (x) t.line("reference", "the thing itself, not a copy", F, n, x[1] + "*" + x[2] + x[3], 0.5); });
    t.eachLine(function (F, n, s) { var x = /^(\s*for\s+)([A-Za-z]\w*)(\s*:=\s*range\s.*)$/.exec(s); if (x) t.line("told", "the value, not its place", F, n, x[1] + "_, " + x[2] + x[3], /int as string|type int\)|type int /.test(t.text) ? 0 : t.diff ? 0.8 : 3); });
    if (/assignment to entry in nil map/.test(t.text)) t.eachLine(function (F, n, s) { var x = /^(\s*)var\s+(\w+)\s+(map\[.+)$/.exec(s); if (x) t.line("first-value", "the map made before it is used", F, n, x[1] + x[2] + " := make(" + x[3].trim() + ")", 0); x = /^(\s*)(\w+)\s+(map\[[^{]+)$/.exec(s); });
    var m = /([\w.\/-]+\.go):(\d+):\d+: assignment mismatch: (\d+) variables? but [^\n]* returns? (\d+) values?/.exec(t.text);
    if (m) { var F = t.ctx.file(m[1].replace(/^\.\//, "")), n = Number(m[2]), s = F && F.L[n - 1]; if (s) { var y = /^(\s*(?:if\s+)?)([\w, ]+?)(\s*:?=.*)$/.exec(s); if (y) { var names = y[2].split(",").map(function (z) { return z.trim(); }); while (names.length < Number(m[4])) names.push("_"); names = names.slice(0, Number(m[4])); t.line("told", "every value it gives back is taken", F, n, y[1] + names.join(", ") + y[3], 0); } } }
  });

  /* ---------- the shell ---------- */
  expert("shell", "bash", function (t) {
    if (t.diff) { var miss = String(t.want).trim().split(/\s+/).filter(function (w) { return String(t.got).split(/\s+/).indexOf(w) < 0; }); if (miss.length === 1) t.eachLine(function (F, n, s) { var x = /^(\s*(?:local\s+)?\w+=)"?\$\{?(\d)\}?"?\s*$/.exec(s); if (x) t.line("first-value", "`" + miss[0] + "` when nothing is given", F, n, x[1] + "${" + x[2] + ":-" + miss[0] + "}", 0.1); }); if (/^\d+$/.test(String(t.want).trim())) t.eachLine(function (F, n, s) { if (/\bgrep\b(?!.*-c)/.test(s)) t.line("told", "how many, not which", F, n, s.replace(/\bgrep\b/, "grep -c"), 0.2); if (/\|/.test(s)) t.line("told", "how many lines", F, n, s.trimEnd() + " | wc -l", 0.6); }); }
    if (/syntax error/.test(t.text)) t.eachLine(function (F, n, s) { var x = /^(\s*)(\w+)\((.+)\)\s*$/.exec(s); if (x) t.line("habit", "called with blanks, not with brackets", F, n, x[1] + x[2] + " " + x[3].split(/\s*,\s*/).join(" "), 0); });
    if (t.diff) t.eachLine(function (F, n, s) { var names = {}, x, re = /(?:^|\s)(\w+)=|\bread\s+(?:-r\s+)?(\w+)|\bfor\s+(\w+)\s+in/g, all = F.L.join("\n"); while ((x = re.exec(all))) names[x[1] || x[2] || x[3]] = 1; if (!/^\s*(echo|printf)\b/.test(s)) return; Object.keys(names).forEach(function (v) { var z = s.replace(new RegExp("(?<![\\w$\\\\{])" + v + "(?!\\w)"), "$$" + v); if (z !== s) t.line("template", "`$" + v + "`: what is in it", F, n, z, 0.3); }); });
    /* what a command prints, kept in a name */
    t.eachLine(function (F, n, s) { var x = /^(\s*(?:local\s+)?\w+=)([a-z][\w-]*\s+\S.*)$/.exec(s); if (x && t.CMDS.indexOf(x[2].split(/\s/)[0]) >= 0) t.line("told", "what the command prints is kept", F, n, x[1] + "$(" + x[2] + ")", 0.1); x = /^(\s*(?:local\s+)?\w+=)"?([a-z][\w-]*)"?\s*$/.exec(s); if (x && t.diff && t.CMDS.indexOf(x[2]) >= 0) t.line("told", "what the command prints is kept", F, n, x[1] + "$(" + x[2] + ")", 1.5); });
    if (!K.isSyntax(t.text)) return;
    /* a block closed with another language's word, or with another block's */
    t.prog.forEach(function (F) { var open = [], L = F.L.slice(), ch = false; F.L.forEach(function (s, i) { var q = K.mask(s, "bash"), z = q.trim(), end = null;
      if (/^(end|endif|endwhile|endfor|fi|done|esac|\})\s*;?\s*$/.test(z)) { end = open.pop(); if (end && z.replace(/\s*;?\s*$/, "") !== end) { L[i] = t.ind(s) + end; ch = true; } return; }
      if (/^if\b/.test(z) && !/\bfi\b/.test(z)) open.push("fi"); else if (/^case\b/.test(z) && !/\besac\b/.test(z)) open.push("esac"); else if (/^(for|while|until)\b/.test(z) && !/\bdone\b/.test(z)) open.push("done"); else if (/\{\s*$/.test(z)) open.push("}"); });
      if (ch) t.put("syntax", "each block closed with its own word", F, L, 0); });
  });

  /* ---------- Ruby ---------- */
  expert("ruby", "ruby", function (t) {
    if (t.diff) t.eachLine(function (F, n, s) { var x = /\[(["'])(\w+)\1\]/.exec(s); if (x) t.line("type", "the key is a symbol", F, n, s.replace(x[0], "[:" + x[2] + "]"), 0.1); x = /\[:(\w+)\]/.exec(s); if (x) t.line("type", "the key is a text", F, n, s.replace(x[0], '["' + x[1] + '"]'), 0.4); });
    var ar = /[`'](\w+)['`]: wrong number of arguments \(given (\d+), expected (\d+)\)/.exec(t.text);
    if (ar && Number(ar[2]) > Number(ar[3])) t.eachLine(function (F, n, s) { var x = new RegExp("\\b" + ar[1] + "\\(([^()]*)\\)").exec(s); if (x && !/^\s*def\b/.test(s)) t.line("args", "as many as it takes", F, n, s.replace(x[0], ar[1] + "(" + x[1].split(",").slice(0, Number(ar[3])).join(",") + ")"), 1); });
    if (/undefined method [`']\+['`] for nil|undefined method [`']<<['`] for nil|NoMethodError.*nil/.test(t.text)) t.eachLine(function (F, n, s) { var x = /^(\s*[@\w]+\s*=\s*)(\{\}|Hash\.new)\s*$/.exec(s); if (x) { var list = /<</.test(t.text); t.line("first-value", list ? "an empty list when there is nothing yet" : "0 when there is nothing yet", F, n, x[1] + (list ? "Hash.new { |h, k| h[k] = [] }" : "Hash.new(0)"), 0); } });
    if (t.diff) t.eachLine(function (F, n, s, q) { var x = /\.\.(\.?)(?=[\w(])/.exec(q); if (x) t.line("off-by-one", x[1] ? "up to and with the last one" : "without the last one", F, n, s.slice(0, x.index) + (x[1] ? ".." : "...") + s.slice(x.index + x[0].length), 1);
      x = /^(\s*)(\w+)\.(map|select|sort|reverse|upcase|downcase|strip|uniq|reject|gsub|sub)\b(?!!)(.*)$/.exec(s); if (x && !/\bdo\b|=|puts/.test(s)) t.line("return", "`" + x[3] + "` gives a new one back: kept", F, n, x[1] + x[2] + " = " + s.trim(), 0.5); });
  });
})(typeof window !== "undefined" ? window : globalThis);
