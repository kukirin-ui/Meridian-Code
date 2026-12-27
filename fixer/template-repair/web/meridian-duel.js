/* MERIDIAN_DUEL  meridian-duel.js: two circles repair the same program at the same time and do not see each other's work. The
   reader goes by what the error says (meridian-firstaid.js, then the patterns), the prober by turning every part of the program
   over (meridian-prober.js). A repair that passes the one known run is only a claim. So the two claims are set on each other:
   both programs get inputs neither has seen, and what they do there decides, never which of them came first.

   What counts, and why:
     known     the right answer on a new input is known when the expected output says what the program is for: 10 for [1,2,3,4]
               under the name `total` is a sum, so [5,6] must print 11. Only one reading that fits, or the one the names say
     falls     one falls over or never ends on a fair input and the other answers
     frozen    one prints the same whatever it is given and the other does not: the answer was written in, not worked out
     data      one changed what goes into the program, not the program
     size      the smaller change, when nothing else tells them apart
   A claim that a known answer refutes is out even when nobody stands against it: its circle has to look further. When both
   behave alike everywhere they are the same repair in other words. When they differ and nothing says who is right, the duel
   does not guess: it hands over the input on which they part and what each prints, and the owner says which is right.
   (Differential testing of patches: Gao et al. 2019, PatchSim 2018; distinguishing inputs: S* 2025. Time for an attack:
   what the passing run took, times 1.5, plus 4 s, as PIT and Stryker do it.)

   MeridianRepair.duel(case, { budget, rounds, attacks, onTry, onStep, stop, cards, lessons, locked })
     -> as repair(): { ok, files, tries, pattern, desc, ms, best, error } and
        sure: "won" | "agreed" | "alone" | "open", why, rounds: [{ a, b, attacks: [{ input, a, b, known }], out, why }], ask: null | { input, a, b, files } */
(function (W) {
  "use strict";
  var R = W.MeridianRepair; if (!R || !R._kit) return;
  var K = R._kit, mask = K.mask;
  var NOBODY = "\u0001 no program prints this";   /* so that no try ends the others: every one is run to its end */
  function esc(s) { return K.esc(s); }
  function textOf(files) { return files.map(function (f) { return f.text; }).join("\u0000"); }

  /* ---------- what goes into the program: the values written at its top, in main, and in the calls there ---------- */
  function sites(files, lang) {
    var out = [];
    files.forEach(function (f) {
      var F = { path: f.path, L: f.text.split("\n") };
      F.L.forEach(function (t, i) {
        var q = mask(t, lang), sc = K.scopeOf(F, i + 1, lang), head = F.L[(sc.a || 1) - 1] || "";
        if (!sc.top && !/\bmain\b/.test(head) || /^\s*(#|import\b|from\b|use\b|using\b|package\b|def\b|class\b|fn\b|func\b|function\b|return\b|for\b|while\b|else\b|\/\/)/.test(q)) return;
        if (/^\s*(const\s+)?[A-Z_]{3,}\s*=/.test(q)) return;
        var x, taken = [], re = /\[([^\[\]]*)\]|(?:=\s*|\(\s*)\{([^{}]*)\}/g;
        while ((x = re.exec(t))) { var body = x[1] != null ? x[1] : x[2], v = values(body); if (!v || q[x.index] !== t[x.index] || x[1] != null && /[\w)\]]$/.test(t.slice(0, x.index)) && !/vec!$/.test(t.slice(0, x.index)) && !/\]\w+\{$/.test(t.slice(0, x.index + 1))) continue; var a = x.index + x[0].indexOf(body, 1); taken.push([a, a + body.length]); out.push({ file: f.path, line: i, at: a, len: body.length, raw: body, kind: "list", v: v, loose: !/^(c|cpp|java|go)$/.test(lang) || /\[\]\w*\s*[={]|vector|List/.test(t) && !/^(c)$/.test(lang) }); }
        function free(a) { return !taken.some(function (z) { return a >= z[0] && a < z[1]; }); }
        re = /(["'])((?:(?!\1)[^\\])*)\1/g;
        while ((x = re.exec(t))) { if (!free(x.index) || !x[2] || x[1] === "'" && /^(c|cpp|java|go|rust)$/.test(lang) || /[%{$\\]|^\s*$/.test(x[2]) || /[:=]\s*$/.test(x[2]) || /\b(printf|require|open|join|split|replace|format|getenv|echo|println!?)\s*!?\(?\s*$/.test(t.slice(0, x.index)) || /^\s*(puts|print|echo|console\.log|std::cout|printf|System\.out)/.test(t) && !/[\w)]\(\s*$|,\s*$/.test(t.slice(0, x.index).replace(/^\s*(puts|print|console\.log|fmt\.Println|System\.out\.println)\s*\(/, "")) || /^\s*[:\]]/.test(t.slice(x.index + x[0].length)) || !/[A-Za-z0-9]/.test(x[2])) continue;
          out.push({ file: f.path, line: i, at: x.index + 1, len: x[2].length, raw: x[2], kind: "text", v: x[2] }); }
        re = /(?<![\w.$\[])-?\d+(?:\.\d+)?(?![\w.\]])/g;
        while ((x = re.exec(q))) { if (!free(x.index)) continue; var pre = q.slice(0, x.index); if (!/(\w\(\s*(?:[^()]*,\s*)?|(?<![=<>!+\-*\/%])=\s*)$/.test(pre) || /\b(range|printf|slice|toFixed|round|exit|return|substr|substring)\($/.test(pre) || /^\s*(int|let|var|auto|let mut|double|float)?\s*(i|j|k|total|sum|count|n?res|result|out|acc|best)\s*(:=|=)\s*$/.test(pre)) continue;
          out.push({ file: f.path, line: i, at: x.index, len: x[0].length, raw: x[0], kind: "number", v: Number(x[0]) }); }
      });
    });
    return out;
  }
  function values(body) {
    var p = body.split(",").map(function (s) { return s.trim(); }).filter(Boolean); if (!p.length || p.length > 40) return null;
    if (p.every(function (s) { return /^-?\d+(\.\d+)?$/.test(s); })) return p.map(Number);
    if (p.every(function (s) { return /^(["'])[^"'\\]*\1$/.test(s); })) return p.map(function (s) { return s.slice(1, -1); });
    return null;
  }
  /* other values of the same kind. fair: what anybody would give it; the edge ones (nothing, one, zero, below zero) count for less */
  function others(s) {
    var v = s.v, out = []; function add(x, fair) { var raw = write(s, x); if (raw !== s.raw && !out.some(function (o) { return o.raw === raw; })) out.push({ v: x, raw: raw, fair: fair }); }
    if (s.kind === "list" && typeof v[0] === "number") {
      var whole = v.every(function (n) { return n === Math.floor(n); }), up = v.map(function (n, i) { return n + (whole ? [4, 1, 7, 2, 9, 3][i % 6] : 1.5); });
      add(up, true); add(v.slice().reverse(), true); if (s.loose) { add(v.concat([Math.max.apply(null, v) + 5, 3]), true); if (v.length > 2) add(v.slice(0, -1), true); }
      add(v.map(function (n, i) { return i % 2 ? n : v[0]; }), true); add(v.map(function (n, i) { return i % 2 ? -n : n; }), false); if (s.loose) { add([v[0]], false); add([], false); }
    } else if (s.kind === "list") { add(v.slice().reverse(), true); if (s.loose) { add(v.concat(["zed", v[0]]), true); if (v.length > 2) add(v.slice(1), true); add([], false); } }
    else if (s.kind === "text") {
      if (/^-?\d+$/.test(v)) { add(String(Number(v) + 6), true); add("0", false); }
      else { add(v.split(/\s+/).length > 1 ? v.split(/\s+/).reverse().join(" ") + " again" : v + "ab", true); add(v.replace(/[a-z]/g, function (c) { return c === "z" ? "a" : String.fromCharCode(c.charCodeAt(0) + 1); }), true); if (v.length > 3) add(v.slice(0, -1), true); add(v[0], false); }
    } else { var w = v === Math.floor(v); add(v + (w ? 1 : 0.5), true); add(w ? v * 2 + 3 : v * 2, true); if (v > 3) add(v - 2, true); add(0, false); if (v > 0) add(-v, false); }
    return out;
  }
  function write(s, x) {
    if (s.kind === "text") return x; if (s.kind === "number") return String(x);
    var q = /["']/.exec(s.raw); return x.map(function (e) { return typeof e === "string" ? (q ? q[0] : '"') + e + (q ? q[0] : '"') : String(e); }).join(s.raw.indexOf(", ") >= 0 || s.raw.indexOf(",") < 0 ? ", " : ",");
  }
  /* a repair moves lines and words, so a value is found again by its line: the same line, or the only one that holds it */
  function setIn(files, s, line, raw) {
    var hit = false, out = files.map(function (f) {
      if (f.path !== s.file) return f; var L = f.text.split("\n"), at = -1;
      if (L[s.line] === line) at = s.line; else { var all = []; L.forEach(function (t, i) { if (t === line) all.push(i); }); if (all.length) at = all.sort(function (a, b) { return Math.abs(a - s.line) - Math.abs(b - s.line); })[0]; }
      if (at >= 0) { L[at] = L[at].slice(0, s.at) + raw + L[at].slice(s.at + s.len); hit = true; }
      else { var one = []; L.forEach(function (t, i) { var p = t.indexOf(s.raw); if (p >= 0 && s.raw.length > (s.kind === "number" ? 0 : 2) && t.indexOf(s.raw, p + 1) < 0 && Math.abs(i - s.line) < 4 && like(t, line)) one.push([i, p]); }); if (one.length === 1) { L[one[0][0]] = L[one[0][0]].slice(0, one[0][1]) + raw + L[one[0][0]].slice(one[0][1] + s.raw.length); hit = true; } }
      return { path: f.path, text: L.join("\n") };
    });
    return hit ? out : null;
  }
  function like(a, b) { var x = a.trim(), y = b.trim(), n = 0, m = Math.min(x.length, y.length); while (n < m && x[n] === y[n]) n++; var e = 0; while (e < m - n && x[x.length - 1 - e] === y[y.length - 1 - e]) e++; return (n + e) / Math.max(x.length, y.length, 1) > 0.5; }

  /* ---------- what the expected output says the program is for ---------- */
  function num(n) { return n === Math.floor(n) ? [String(n), n + ".0"] : [String(n), String(Math.round(n * 100) / 100), n.toFixed(1), n.toFixed(2), n.toFixed(3)]; }
  function seq(a) { var q = a.map(function (e) { return typeof e === "string" ? "'" + e + "'" : String(e); }); return ["[" + q.join(", ") + "]", a.join(" "), a.join(","), a.join(", "), a.join("-"), a.join(" ") + " ", a.join("\n"), JSON.stringify(a), "[ " + q.join(", ") + " ]", "[" + a.join(" ") + "]"]; }
  function add(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function prime(n) { if (n < 2) return false; for (var i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; }
  function up(a) { return a.slice().sort(function (x, y) { return x < y ? -1 : x > y ? 1 : 0; }); }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  var READ = {
    list: { sum: [/sum|total|add|bill|cost|price/i, function (a) { return nums(a) && num(add(a)); }], mean: [/avg|average|mean/i, function (a) { return nums(a) && a.length && num(add(a) / a.length); }], max: [/max|top|high|larg|big|best/i, function (a) { return nums(a) && a.length && num(Math.max.apply(null, a)); }], min: [/min|low|small|least/i, function (a) { return nums(a) && a.length && num(Math.min.apply(null, a)); }],
      len: [/len|size|count|how/i, function (a) { return num(a.length); }], product: [/prod|mul/i, function (a) { return nums(a) && num(a.reduce(function (x, y) { return x * y; }, 1)); }], sorted: [/sort|order/i, function (a) { return seq(up(a)); }], falling: [/desc|sort|rank/i, function (a) { return seq(up(a).reverse()); }], reversed: [/rev|back/i, function (a) { return seq(a.slice().reverse()); }],
      unique: [/uniq|dedup|distinct/i, function (a) { return seq(uniq(a)); }], evens: [/even/i, function (a) { return nums(a) && seq(a.filter(function (n) { return n % 2 === 0; })); }], odds: [/odd/i, function (a) { return nums(a) && seq(a.filter(function (n) { return Math.abs(n % 2) === 1; })); }], evenCount: [/even/i, function (a) { return nums(a) && num(a.filter(function (n) { return n % 2 === 0; }).length); }], oddCount: [/odd/i, function (a) { return nums(a) && num(a.filter(function (n) { return Math.abs(n % 2) === 1; }).length); }],
      evenSum: [/even/i, function (a) { return nums(a) && num(add(a.filter(function (n) { return n % 2 === 0; }))); }], oddSum: [/odd/i, function (a) { return nums(a) && num(add(a.filter(function (n) { return Math.abs(n % 2) === 1; }))); }], squares: [/sq/i, function (a) { return nums(a) && seq(a.map(function (n) { return n * n; })); }], squareSum: [/sq/i, function (a) { return nums(a) && num(add(a.map(function (n) { return n * n; }))); }], doubled: [/doub|twice/i, function (a) { return nums(a) && seq(a.map(function (n) { return n * 2; })); }],
      spread: [/range|spread|diff/i, function (a) { return nums(a) && a.length && num(Math.max.apply(null, a) - Math.min.apply(null, a)); }], median: [/med/i, function (a) { if (!nums(a) || !a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return num(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2); }], second: [/second|2nd/i, function (a) { var s = uniq(nums(a) ? a.slice().sort(function (x, y) { return y - x; }) : []); return s.length > 1 && num(s[1]); }], running: [/run|accum|cum|prefix/i, function (a) { var s = 0; return nums(a) && seq(a.map(function (n) { return s += n; })); }],
      first: [/first|head/i, function (a) { return a.length && [String(a[0])]; }], last: [/last|tail/i, function (a) { return a.length && [String(a[a.length - 1])]; }], rows: [/show|print|list|each/i, function (a) { return seq(a); }] },
    text: { reversed: [/rev|back|mirror/i, function (s) { return [s.split("").reverse().join("")]; }], upper: [/up|shout|loud|big/i, function (s) { return [s.toUpperCase()]; }], lower: [/low|small/i, function (s) { return [s.toLowerCase()]; }], len: [/len|size|chars/i, function (s) { return num(s.length); }], words: [/word|count/i, function (s) { return num(s.trim().split(/\s+/).filter(Boolean).length); }], vowels: [/vow/i, function (s) { return num((s.match(/[aeiou]/gi) || []).length); }],
      swapped: [/rev|swap|turn/i, function (s) { return [s.trim().split(/\s+/).reverse().join(" ")]; }], title: [/title|cap/i, function (s) { return [s.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); })]; }], mirror: [/pal/i, function (s) { return /^\w+$/.test(s) && (s === s.split("").reverse().join("") ? ["True", "true"] : ["False", "false"]); }] },
    number: { fact: [/fac/i, function (n) { if (n < 0 || n > 18 || n % 1) return null; for (var r = 1, i = 2; i <= n; i++) r *= i; return num(r); }], fib: [/fib/i, function (n) { if (n < 0 || n > 60 || n % 1) return null; for (var a = 0, b = 1, i = 0; i < n; i++) { var c = a + b; a = b; b = c; } return num(a); }], square: [/sq|pow|area/i, function (n) { return num(n * n); }], cube: [/cub|pow|vol/i, function (n) { return num(n * n * n); }], twice: [/doub|twice/i, function (n) { return num(2 * n); }], half: [/half/i, function (n) { return num(n / 2); }],
      upto: [/sum|total|tri/i, function (n) { return n >= 0 && n % 1 === 0 && num(n * (n + 1) / 2); }], under: [/sum|total/i, function (n) { return n >= 0 && n % 1 === 0 && num(n * (n - 1) / 2); }], even: [/even/i, function (n) { return n % 2 === 0 ? ["True", "true"] : ["False", "false"]; }], odd: [/odd/i, function (n) { return n % 2 ? ["True", "true"] : ["False", "false"]; }], prime: [/prim/i, function (n) { return prime(n) ? ["True", "true"] : ["False", "false"]; }], abs: [/abs/i, function (n) { return num(Math.abs(n)); }], digits: [/dig/i, function (n) { return n >= 0 && num(add(String(n).split("").map(Number))); }] }
  };
  function nums(a) { return a.every(function (n) { return typeof n === "number"; }); }
  /* the readings of this value that give exactly what was expected. A name in the program that says one of them settles it;
     without a name only a single reading is an answer, and only for a list or a text (a lone number fits too many) */
  function readings(s, expect, code) {
    var set = READ[s.kind], want = String(expect).replace(/\n$/, ""), fit = [], named = [];
    for (var k in set) { var o = set[k][1](s.v), j = o ? o.indexOf(want) : -1; if (j < 0) continue; fit.push([k, j]); if (set[k][0].test(code)) named.push([k, j]); }
    return named.length ? named : s.kind === "number" || fit.length !== 1 || String(want).length < 2 ? [] : fit;
  }
  function known(s, reads, v) {
    var set = READ[s.kind], a = reads.map(function (r) { var o = set[r[0]][1](v); return o ? ["True", "False"].indexOf(o[0]) >= 0 || o.length < 10 && s.kind !== "text" ? o : [o[r[1]]] : null; });
    if (!a.length || a.some(function (x) { return !x; })) return null;
    var first = a[0]; return a.every(function (x) { return x[0] === first[0]; }) ? first : null;
  }

  /* ---------- the attack ---------- */
  function plan(claims, start, lang, expect, most, trust) {
    var code = claims[0].files.map(function (f) { return f.text.split("\n").map(function (t) { return mask(t, lang); }).join(" "); }).join(" "), out = [];
    var ss = sites(claims[0].files, lang), one = ss.length === 1, rows = [];
    ss.forEach(function (s, si) {
      var F = claims[0].files.filter(function (f) { return f.path === s.file; })[0], line = F.text.split("\n")[s.line], reads = one && trust !== false ? readings(s, expect, code) : [];
      others(s).forEach(function (o, i) {
        var sets = claims.map(function (c) { return setIn(c.files, s, line, o.raw); }); if (sets.some(function (x) { return !x; })) return;
        rows.push({ rank: i * 10 + si + (o.fair ? 0 : 25), input: (s.kind === "list" ? "[" + o.raw + "]" : s.kind === "text" ? '"' + o.raw + '"' : o.raw), instead: s.raw, fair: o.fair, sets: sets, known: o.fair || s.kind !== "number" ? known(s, reads, o.v) : null, start: setIn(start, s, line, o.raw), reads: reads.map(function (r) { return r[0]; }) });
      });
    });
    return rows.sort(function (a, b) { return a.rank - b.rank; }).slice(0, most);
  }
  function said(v) { return v.phase === "build" ? { fell: true, text: "does not build" } : v.timedOut ? { fell: true, slow: true, text: "never ends" } : v.exit !== 0 ? { fell: true, text: "falls over: " + String(v.err || "").trim().split("\n").pop().slice(0, 90) } : { fell: false, text: String(v.out || "").trimEnd() }; }
  function right(k, t) { var w = t.replace(/\s+$/, ""); return k.some(function (x) { return String(x).replace(/\s+$/, "") === w; }); }

  function fight(c, claims, start, o) {
    var rows = plan(claims, start, c.lang, c.expect, o.attacks, o.reads()), tries = [], t = Object.assign({}, c, { expect: NOBODY, pass: "", run: Object.assign({}, c.run, { timeoutS: o.limit }) });
    if (!rows.length) return Promise.resolve({ rows: [], runs: 0 });
    rows.forEach(function (r) { r.sets.forEach(function (s) { tries.push(s); }); });
    return all(t, tries, o).then(function (vs) {
      rows.forEach(function (r, i) { r.said = claims.map(function (_, k) { var v = vs[i * claims.length + k]; return v && !v.error ? said(v) : { fell: false, text: "", none: true }; }); });
      return { rows: rows.filter(function (r) { return !r.said.some(function (x) { return x.none; }); }), runs: tries.length };
    });
  }
  /* handed over in handfuls; two handfuls at a time, so that the phone's fast cores have work and no more than that */
  function all(c, tries, o) {
    var got = new Array(tries.length), at = 0;
    function lane() { if (at >= tries.length || o.stopped()) return Promise.resolve(); var a = at, part = tries.slice(a, a + 4); at += part.length; return R.checkMany(c, part).then(function (vs) { vs.forEach(function (v) { got[a + v.n] = v; }); return lane(); }); }
    return Promise.all([lane(), lane()]).then(function () { return got; });
  }

  /* points of every claim, with the reasons in plain words */
  function weigh(rows, claims, start, lang) {
    var p = claims.map(function (c) { return { n: 0, why: [], refuted: "" }; });
    function give(k, n, why) { p[k].n += n; if (why && p[k].why.indexOf(why) < 0) p[k].why.push(why); }
    rows.forEach(function (r) {
      r.said.forEach(function (s, k) {
        if (r.known) { if (!s.fell && right(r.known, s.text)) give(k, 3, "gives the known answer on new input"); else { give(k, -4, "for " + r.input + " the answer is " + r.known[0] + ", it " + (s.fell ? s.text : "prints " + (s.text || "nothing"))); if (!p[k].refuted) p[k].refuted = p[k].why[p[k].why.length - 1]; } }
        else if (s.fell && r.said.some(function (z) { return !z.fell; })) give(k, r.fair ? -3 : -1.5, "on " + r.input + " it " + s.text + ", the other one answers");
      });
    });
    var fair = rows.filter(function (r) { return r.fair; });
    if (fair.length > 1 && claims.length > 1) claims.forEach(function (_, k) {
      var mine = fair.map(function (r) { return r.said[k].text; }), his = fair.map(function (r) { return r.said[1 - k].text; });
      if (mine.every(function (x) { return x === mine[0]; }) && !his.every(function (x) { return x === his[0]; })) give(k, -3, "prints the same whatever it is given");
    });
    claims.forEach(function (c, k) {
      if (dataChanged(start, c.files, lang)) give(k, -2.5, "changed what goes in, not the program");
      if (/^(told|missing-import|missing-self|undefined-name|missing-await)/.test(c.pattern || "")) give(k, 1, "is what the error itself asked for");
    });
    return p;
  }
  function dataChanged(a, b, lang) {
    return sites(a, lang).some(function (s) { var f = b.filter(function (x) { return x.path === s.file; })[0], A = a.filter(function (x) { return x.path === s.file; })[0]; if (!f) return false; var L = f.text.split("\n"), was = A.text.split("\n")[s.line]; if (L.indexOf(was) >= 0) return false; var now = L[s.line] || "", q = mask(now, lang); return now !== was && now.slice(0, s.at) === was.slice(0, s.at) && now.indexOf(s.raw) < 0 && q.length > 0; });
  }
  function size(a, b) { var A = textOf(a).match(/\w+|[^\s\w]/g) || [], B = textOf(b).match(/\w+|[^\s\w]/g) || [], i = 0, j = 0; while (i < A.length && i < B.length && A[i] === B[i]) i++; while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++; return A.length + B.length - 2 * (i + j); }

  /* ---------- the duel ---------- */
  function duel(c, opts) {
    opts = opts || {}; var t0 = Date.now(), tries = 0, rounds = [], known = [], passMs = 0, best = null, fatal = "", names = { reader: "the reader", prober: "the prober" };
    var budget = Number(opts.budget) || R.budgetFor(c), stopped = typeof opts.stop === "function" ? opts.stop : function () { return false; }, step = typeof opts.onStep === "function" ? opts.onStep : function () { };
    var start = (c.files || []).map(function (f) { return { path: f.path, text: String(f.broken == null ? "" : f.broken) }; }), max = Number(opts.rounds) || 3, gone = { reader: false, prober: false }, out = [], claimed = false, trust = true;
    /* a circle that falls over is started once more; if it falls again the other one goes on alone, and it is said. Once the
       other side has a claim a circle looks only a while longer, with the time the passing run needed */
    function circle(name, room, again) {
      var mine = 0, enough = Math.max(12, Math.round(room * 0.6));
      return R.repair(c, { circle: name, budget: room, not: known, cards: name === "reader" ? opts.cards : null, lessons: opts.lessons, locked: opts.locked, depth: claimed ? 1 : 0,
        stop: function () { return stopped() || claimed && mine >= enough; }, limit: function () { return passMs ? Math.max(1, Math.ceil(passMs * 1.5 / 1000 + 1)) : 0; },
        onTry: function (t) { t.circle = name; mine++; if (t.pass) claimed = true; if (t.pass && t.ms) passMs = Math.max(passMs, t.ms); if (opts.onTry) opts.onTry(t); } }).then(function (r) {
        tries += r.tries || 0; if (r.error && !fatal) fatal = r.error; if (r.best && !best) best = r.best;
        if (!r.ok) { gone[name] = true; step({ at: "nothing", circle: name, tries: r.tries }); return null; }
        claimed = true; var claim = { by: name, files: r.files, pattern: r.pattern, desc: r.desc, depth: r.depth }; step({ at: "claim", circle: name, desc: r.desc, tries: r.tries }); return claim;
      }).catch(function (e) { step({ at: "fell", circle: name, why: String(e && e.message || e), again: !again }); if (!again) return circle(name, room, true); gone[name] = true; if (!fatal) fatal = String(e && e.message || e); return null; });
    }
    var o = { attacks: Number(opts.attacks) || 8, stopped: stopped, reads: function () { return trust; } };
    function limit() { var own = Number(c.run && c.run.timeoutS) || 10; return Math.max(1, Math.min(own, Math.ceil(passMs * 1.5 / 1000 + 4))); }
    /* one claim alone: only a known answer can throw it out */
    function alone(a) {
      o.limit = limit(); return fight(c, [a], start, o).then(function (f) { tries += f.runs; var p = weigh(f.rows, [a], start, c.lang)[0]; a.refuted = p.refuted; a.proven = f.rows.filter(function (r) { return r.known; }).length; a.rows = f.rows; a.why = p.why; if (p.refuted) step({ at: "refuted", circle: a.by, why: p.refuted }); return a; });
    }
    function meet(a, b) {
      o.limit = limit(); step({ at: "fight", a: a.desc, b: b.desc });
      return fight(c, [a, b], start, o).then(function (f) {
        tries += f.runs; var p = weigh(f.rows, [a, b], start, c.lang), part = f.rows.filter(function (r) { return r.said[0].text !== r.said[1].text || r.said[0].fell !== r.said[1].fell; }), d = p[0].n - p[1].n;
        var r = { a: a, b: b, attacks: f.rows.map(function (x) { return { input: x.input, instead: x.instead, a: x.said[0].text, b: x.said[1].text, known: x.known ? x.known[0] : null }; }), out: "", why: "" };
        if (!part.length && f.rows.length) { r.same = true; var sa = size(start, a.files), sb = size(start, b.files); r.win = Math.abs(d) >= 2 ? (d > 0 ? a : b) : sa <= sb ? a : b; r.why = "Both behave alike on " + f.rows.length + " new inputs; the smaller change stays."; }
        else if (Math.abs(d) >= 2) { r.win = d > 0 ? a : b; r.why = (p[d > 0 ? 1 : 0].why[0] ? "The other one: " + p[d > 0 ? 1 : 0].why[0] : p[d > 0 ? 0 : 1].why[0] || "") + "."; }
        else if (p[0].refuted && p[1].refuted) { r.win = null; r.why = "Both fail a known answer."; }
        else { r.win = null; r.open = part.filter(function (x) { return x.fair; })[0] || part[0] || null; r.why = r.open ? "They part on " + r.open.input + " and nothing says who is right." : "There was nothing to set them on each other with."; if (!r.open) { r.win = size(start, a.files) <= size(start, b.files) ? a : b; r.blind = true; } }
        r.lost = r.win === a ? b : r.win === b ? a : null; r.out = r.win ? r.win.by : "open"; if (r.win) r.win.refuted = p[r.win === a ? 0 : 1].refuted;
        rounds.push(r); step({ at: "round", n: rounds.length, out: r.out, why: r.why, attacks: r.attacks.length }); return r;
      });
    }
    function done(w, sure, why, open) {
      var ms = Date.now() - t0;
      if (!w) return { ok: false, files: null, tries: tries, pattern: "", ms: ms, error: rounds.length || known.length ? "" : fatal, best: best, sure: "", why: why || "", rounds: rounds, ask: null };
      return { ok: true, files: w.files, tries: tries, pattern: w.pattern, desc: w.desc, depth: w.depth, by: w.by, ms: ms, best: null, sure: sure, why: why, rounds: rounds,
        ask: open ? { input: open.r.open.input, instead: open.r.open.instead, a: open.r.open.said[0].text, b: open.r.open.said[1].text, files: [open.r.a.files, open.r.b.files] } : null };
    }
    function next(champ, left) {
      if (stopped()) return done(champ, "alone", "Stopped.");
      if (left <= 0) return done(champ, champ && rounds.length ? "won" : "alone", champ && rounds.length ? rounds[rounds.length - 1].why : "No round left for a second claim.");
      /* the side that has nothing standing looks further; both, when neither has */
      var who = champ ? [champ.by === "reader" ? "prober" : "reader"] : ["reader", "prober"]; if (champ && gone[who[0]]) who = [champ.by]; who = who.filter(function (n) { return !gone[n]; });
      /* nobody meets the known answer: then it was read wrongly out of the names, not every repair is wrong */
      if (!who.length && !champ && out.length && trust) { trust = false; step({ at: "reading", why: "No repair gives the answer the names suggest, so that reading is dropped." }); out.forEach(function (x) { x.refuted = ""; x.proven = 0; }); var b0 = out[1]; if (!b0) return end(out[0]); return meet(out[0], b0).then(function (r) { return r.win ? end(r.win) : r.open ? done(simpler(r), "open", r.why, { r: r }) : end(simpler(r)); }); }
      if (!who.length) return champ ? end(champ) : done(null, "", known.length ? "Every repair that passed this run fails on another input." : "Neither circle found a repair.");
      var room = champ ? Math.max(12, Math.round(budget * 0.75)) : budget;
      return Promise.all(who.map(function (n) { return circle(n, room); })).then(function (cs) {
        cs = cs.filter(Boolean); cs.forEach(function (x) { known.push(x.files); });
        if (cs.length === 2 && textOf(cs[0].files) === textOf(cs[1].files)) { cs = [cs[0]]; cs[0].both = true; }
        if (!cs.length) return champ ? end(champ) : next(champ, left - 1);
        return Promise.all(cs.map(alone)).then(function () {
          out = out.concat(cs.filter(function (x) { return x.refuted; })); cs = cs.filter(function (x) { return !x.refuted; }); var a = champ || cs.shift(); if (!a) return next(null, left - 1); var b = cs[0];
          if (!b) return a === champ ? next(a, left - 1) : a.both ? done(a, "agreed", "Both circles came to the same repair, each on its own way.") : next(a, left - 1);
          return meet(a, b).then(function (r) { if (!r.win) return r.open ? done(simpler(r), "open", r.why, { r: r }) : next(null, left - 1); return next(r.win, left - 1); });
        });
      });
    }
    function simpler(r) { return size(start, r.a.files) <= size(start, r.b.files) ? r.a : r.b; }
    function end(w) {
      var last = rounds.filter(function (r) { return r.win; }).pop();
      if (w.proven) return done(w, "won", "It gives the known answer on " + w.proven + " new input" + (w.proven > 1 ? "s" : "") + ".");
      if (last) return done(w, last.blind ? "alone" : last.same ? "agreed" : "won", last.why);
      return done(w, "alone", "Nobody found another repair to set against it" + (w.rows && w.rows.length ? "; it answered " + w.rows.length + " new inputs." : "."));
    }
    return Promise.resolve(next(null, max));
  }
  R.duel = duel; R._duel = { sites: sites, others: others, readings: readings, known: known, plan: plan, weigh: weigh };
})(typeof window !== "undefined" ? window : globalThis);
