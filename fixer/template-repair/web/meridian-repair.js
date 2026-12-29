/* Meridian Repair: template-based program repair (the TBar idea), no model needed.
   Fix patterns are tried systematically at the places the error points to, and every candidate is proven or rejected by
   running the whole program in the Sandbox (MeridianSandbox.verify: build ok, exit 0, stdout === expect). It works the
   same with a strong model, a weak one or none, so Auto feed runs it before it asks the model.

   API (window.MeridianRepair):
     candidates(caseLike, error) -> [{ file, line, desc, pattern, files }]   ordered, cheapest and most likely first
       caseLike = { lang, files: [{ path, text | broken }], expect? }; error = { tool, exit, text, out? }
     repair(caseObj, { budget, onTry, stop, cards, lessons }) -> Promise<{ ok, files, tries, pattern, desc, ms, depth, best?, error? }>
       cards: Core's proven fixes (replayed first, seed the ranking); lessons: Core's lessons (changes that failed before,
       never run again); best: the furthest real progress when nothing passed (see progress below), else null
       onTry({ n, of, depth, pattern, desc, file, line, pass, progress, diff, ms }) after every Sandbox run of a candidate;
       stop() -> true ends the search after the runs in flight (Auto feed's Stop)
     localize(caseLike, error) -> [{ file, line, w }]   the ranked fault locations the patterns use
     change(before, after) -> { file, line, lines, wrong, fixed } | null   the changed region of the first file that changed
     changeKey(wrong, fixed) -> text   one change, spacing inside a line aside: the same key for a template, a model and a
                                       lesson; "" when nothing that counts changed. Indentation and numbers count (n - 1 ->
                                       n - 2 that failed says nothing about n - 1 -> n).
     counted(cardId)   a proven card this phone already learned from (its runs counted): seeding skips it

   Where it looks, from the error alone (caseObj.faults is the generator's answer key and is never read here):
     file:line in tracebacks and compiler messages of the 10 languages, the identifier an error names, and for a wrong
     output the print line that produced the first differing line, then a backward slice from the values that differ
     (assignments in the same function, return values of the functions they call). A program without functions (a one-line
     script) is one top-level scope: nothing below assumes a function or block exists.
   Patterns, cheapest first: unknown name -> nearest identifier; missing module/header -> nearest existing name; syntax
   (missing : ; ) ] } end fi done then do, found by line shape and indentation); null/None/nil defaults; missing close
   before read-back; then on ranked lines: same code from a sibling function, operator swaps, inverted condition,
   off-by-one, wrong return / wrong variable, swapped call arguments, type conversions, integer widening.
   Search: beam of width 2, depth 3. A candidate that makes real progress (multi-fault case) is kept and repaired further.
   Progress (2.6.31) means the run got further and nothing else: more of the expected output printed in order, a build
   error gone, or the same kind of failure at a later line. A crash or a hang that turns into a wrong output with no more
   correct output is not progress: an early return or an inverted base case "stops the crash" and fixes nothing (the
   gcd case: invert + return looked closer, 21 instead of 35 for 7, and taught the ranking a false win). A number that is
   only nearer the expected one orders equal progress, it never makes progress. Budget: 40 Sandbox runs, fewer for slow
   compiles. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("repair", function () { return window.MeridianRepair; });
(function (W) {
  "use strict";

  var BUDGET = 40, BEAM = 2, DEPTH = 3, MAX_CANDS = 400;
  var FAM = { python: "py", ruby: "rb", lua: "lua", bash: "sh", c: "brace", cpp: "brace", javascript: "brace", typescript: "brace", go: "brace", rust: "brace", java: "brace", kotlin: "brace" };
  var KEYWORDS = toSet("if else elif elsif elseif for while do done fi then end return break continue def class function func fn let const var local " +
    "int long char void double float unsigned signed static struct enum typedef include import from as in is not and or true false True False None nil null " +
    "undefined new delete this self super sizeof case switch default try catch except finally raise throw with yield pub mut use mod impl match loop " +
    "package go defer range map chan type interface select echo printf print puts require module begin unless until when then esac auto bool string std constructor");
  var JVM_KEYWORDS = toSet("public private protected final abstract native synchronized transient volatile strictfp extends implements record throws instanceof boolean byte short assert fun val object companion open override internal sealed data suspend inline reified lateinit by where out infix operator tailrec expect actual typealias");
  function keyword(name, lang) { return !!KEYWORDS[name] || (lang === "java" || lang === "kotlin") && !!JVM_KEYWORDS[name]; }

  /* ---------- small text helpers ---------- */
  function toSet(s) { var o = Object.create(null); s.split(/\s+/).forEach(function (k) { if (k) o[k] = 1; }); return o; }
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&"); }
  function indentOf(s) { return /^[ \t]*/.exec(s)[0]; }
  function blank(s) { return !String(s).trim(); }
  /* Damerau-Levenshtein (optimal string alignment): a transposed pair costs 1, the usual typo */
  function dist(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  /* closest names to `bad`, at most `k`, within a distance that grows with the name's length */
  function nearest(bad, pool, k) {
    var lim = Math.max(2, Math.ceil(bad.length / 3)), seen = Object.create(null), out = [];
    pool.forEach(function (p) {
      if (!p || p === bad || seen[p]) return; seen[p] = 1;
      var d = dist(bad.toLowerCase(), p.toLowerCase());
      if (p.indexOf(bad) === 0 || bad.indexOf(p) === 0) d = Math.min(d, 1.5);   /* sys / system, fs/promise / fs/promises */
      if (d <= lim) out.push({ name: p, d: d });
    });
    return out.sort(function (x, y) { return x.d - y.d || x.name.length - y.name.length; }).slice(0, k || 3).map(function (x) { return x.name; });
  }
  /* String literals and comments blanked (same length) so operators, names and brackets are only found in code.
     Bash: double-quoted text is kept, because "$((a - b))" and "$x" inside it are code. */
  function mask(line, lang) {
    var f = FAM[lang], out = "", q = null, i, c;
    for (i = 0; i < line.length; i++) {
      c = line[i];
      if (q) {
        if (f === "sh" && q === "\"") {
          if (c === "\\" && i + 1 < line.length) { out += c + line[++i]; continue; }
          if (c === q) { q = null; out += c; } else out += c;
          continue;
        }
        if (c === "\\" && !(f === "sh" && q === "'")) {
          if (i + 1 < line.length) { out += "\u0001\u0001"; i++; }
          else out += "\u0001";
          continue;
        }   /* bash '...' has no escapes */
        if (c === q) { q = null; out += c; } else out += "\u0001";
        continue;
      }
      if (c === "#" && (f === "py" || f === "rb" || f === "sh") && !(f === "sh" && /[\w${]/.test(line[i - 1] || "")) && !(f === "sh" && line[i + 1] === "{")) { out += line.slice(i).replace(/./g, " "); break; }
      if (c === "/" && line[i + 1] === "/" && f === "brace") { out += line.slice(i).replace(/./g, " "); break; }
      if (c === "-" && line[i + 1] === "-" && f === "lua") { out += line.slice(i).replace(/./g, " "); break; }
      if (c === "\"" || c === "`" && f === "brace" || (c === "'" && (lang !== "rust" || rustChar(line, i)))) { q = c; out += c; continue; }
      out += c;
    }
    return out;
  }
  /* in Rust a ' opens a character only when it closes right after one ('a', '\\n', a sign of two units); else it is a lifetime (<'a>, &'a str) */
  function rustChar(line, i) { return line[i + 1] === "\\" || line[i + 2] === "'" || /[\ud800-\udbff]/.test(line[i + 1] || "") && line[i + 3] === "'"; }
  function idsIn(text, lang) { var m = String(text).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []; return m.filter(function (x) { return !keyword(x, lang); }); }
  function count(s, ch) { var n = 0; for (var i = 0; i < s.length; i++) if (s[i] === ch) n++; return n; }

  /* ---------- the program ---------- */
  function progOf(caseLike) {
    return (caseLike.files || []).map(function (f) {
      var t = String(f.text != null ? f.text : f.broken != null ? f.broken : "");
      return { path: String(f.path), L: t.split("\n") };
    });
  }
  /* a line of a file with its texts and comments blanked, kept: the search below asks for the same lines many times */
  function code(F, i, lang) { var M = F.M || (F.M = []); return M[i] !== undefined ? M[i] : (M[i] = mask(F.L[i] || "", lang)); }
  function fileOf(prog, p) {
    p = String(p || "").replace(/^\.\//, "");
    for (var i = 0; i < prog.length; i++) if (prog[i].path === p) return prog[i];
    var base = p.replace(/^.*\//, "");
    for (i = 0; i < prog.length; i++) if (prog[i].path.replace(/^.*\//, "") === base) return prog[i];
    return null;
  }

  /* functions: [{ name, a, b }] (1-based, inclusive). Empty for a script with none; callers then use the whole file. */
  var FN_HEAD = {
    py: /^(\s*)(?:async\s+)?def\s+(\w+)/, rb: /^(\s*)def\s+(?:self\.)?(\w+[?!]?)/,
    lua: /^(\s*)(?:local\s+)?function\s+(?:[\w.:]*[.:])?(\w+)\s*\(|^(\s*)(?:local\s+)?(\w+)\s*=\s*function\b/,
    sh: /^(\s*)(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\s*\)\s*\{?\s*$|^(\s*)function\s+([A-Za-z_][\w-]*)\s*\{?\s*$/,
    brace: /^(\s*)(?:export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)\s*\(|^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+(\w+)|^(\s*)func\s+(?:\([^)]*\)\s*)?(\w+)\s*[\[(]|^()[A-Za-z_][\w\s\*&:<>,]*?[\s\*&](\w+)\s*\([^;]*\)\s*(?:const\s*)?\{?\s*$|^(\s+)(?:static\s+|async\s+)?(\w+)\s*\([^;]*\)\s*\{\s*$|^(\s*)(?:(?:public|private|protected|static|final|synchronized|abstract)\s+)+[\w<>\[\],.? ]*?\s(\w+)\s*\(|^(\s*)(?:(?:public|private|internal|protected|override|suspend|inline|open)\s+)*fun\s+(?:<[^>]*>\s*)?(?:[\w.<>?]+\.)?(\w+)\s*\(/
  };
  function functions(F, lang) {
    if (F._fns) return F._fns;
    var fam = FAM[lang], re = FN_HEAD[fam], L = F.L, out = [];
    for (var i = 0; i < L.length; i++) {
      var m = re.exec(L[i]); if (!m) continue;
      var name = null; for (var g = 2; g < m.length; g += 2) if (m[g]) { name = m[g]; break; }
      if (!name || keyword(name, lang) && name !== "main") continue;
      var end = endOf(L, i, fam);
      if (end > i || fam === "py") out.push({ name: name, a: i + 1, b: end + 1 });
    }
    return (F._fns = out);
  }
  /* index of the last line of the block that starts at index s */
  function endOf(L, s, fam) {
    var ind = indentOf(L[s]).length, i;
    if (fam === "py") { for (i = s + 1; i < L.length; i++) if (!blank(L[i]) && indentOf(L[i]).length <= ind) break; i--; while (i > s && blank(L[i])) i--; return i; }
    if (fam === "rb" || fam === "lua") { for (i = s + 1; i < L.length; i++) if (/^\s*end\b/.test(L[i]) && indentOf(L[i]).length === ind) return i; return s; }
    var depth = 0, opened = false;
    for (i = s; i < L.length && i < s + 2000; i++) {
      var t = L[i].replace(/"(\\.|[^"\\])*"|'(\\.|[^'\\])*'|`[^`]*`/g, "\"\"").replace(/\/\/.*$/, "").replace(fam === "sh" ? /#.*$/ : /$^/, "");
      for (var c = 0; c < t.length; c++) { if (t[c] === "{") { depth++; opened = true; } else if (t[c] === "}") depth--; }
      if (opened && depth <= 0) return i;
      if (!opened && i > s + 1) return s;   /* a prototype or a call that only looked like a header */
    }
    return s;
  }
  /* the innermost function holding line n, else the whole file as one scope */
  function scopeOf(F, n, lang) {
    var best = null;
    functions(F, lang).forEach(function (f) { if (f.a <= n && f.b >= n && (!best || f.b - f.a < best.b - best.a)) best = f; });
    return best || { name: "", a: 1, b: F.L.length, top: true };
  }
  function findFn(prog, name, lang) {
    for (var i = 0; i < prog.length; i++) {
      var fs = functions(prog[i], lang);
      for (var j = 0; j < fs.length; j++) if (fs[j].name === name) return { F: prog[i], fn: fs[j] };
    }
    return null;
  }

  /* ---------- reading the error ---------- */
  var LOC = [
    /File "([^"]+)", line (\d+)/g,                                         /* Python */
    /-->\s*([^\s:]+):(\d+):\d+/g,                                          /* rustc */
    /(?<![\w.\/-])([\w.\/-]+\.(?:ts|tsx))\((\d+),\d+\)/g,                               /* tsc */
    /(?<![\w.\/-])([\w.\/-]+\.(?:sh|bash)): line (\d+)/g,                               /* bash */
    /(?:Build|Settings) file '([^'\n]+)' line: (\d+)/g,                                /* gradle */
    /Invalid (package\.json):[^\n]*?\(line (\d+) column/g,                             /* npm */
    /(?:^|[\s(\[])((?:\.{0,2}\/)?[\w.\/-]+\.(?:c|h|cc|cpp|cxx|hpp|go|rs|js|mjs|cjs|ts|lua|rb|py|sh|java|kt|kts)):(\d+)/gm   /* gcc/clang/go/node/lua/ruby/panics */
  ];
  /* compilers in a UTF-8 terminal write ‘name’ (gcc), the patterns here say 'name' */
  function plain(text) { return String(text == null ? "" : text).replace(/[‘’]/g, "'"); }
  /* the place at this point of the text belongs to a warning: its own line says so, or (rustc) the line above the arrow */
  function warned(text, at) {
    while (at < text.length && /\s/.test(text.charAt(at))) at++;
    var a = text.lastIndexOf("\n", Math.max(0, at - 1)) + 1, e = text.indexOf("\n", at), line = text.slice(a, e < 0 ? text.length : e);
    if (line.indexOf("-->") >= 0) { var b = a < 2 ? 0 : text.lastIndexOf("\n", a - 2) + 1; return text.slice(b, Math.max(b, a - 1)).indexOf("warning") === 0; }
    return line.indexOf(": warning:") >= 0;
  }
  function locations(text, prog) {
    var out = [], seen = Object.create(null);
    LOC.forEach(function (re) {
      re.lastIndex = 0; var m;
      while ((m = re.exec(text))) {
        var F = fileOf(prog, m[1]), n = Number(m[2]);
        if (!F || !(n >= 1) || n > F.L.length + 1) continue;
        n = Math.min(n, F.L.length);
        var k = F.path + ":" + n;
        if (seen[k]) { if (warned(text, seen[k].at) && !warned(text, m.index)) seen[k].at = m.index; continue; }   /* a warning and an error about the same line: the error counts */
        out.push(seen[k] = { file: F.path, line: n, at: m.index });
      }
    });
    out.sort(function (a, b) { return a.at - b.at; });
    if (/Traceback \(most recent call last\)/.test(text)) out.reverse();   /* Python lists the failing frame last */
    /* a compiler prints its warnings first; what stopped it is the error, so a warning's place comes after every error's */
    else if (/(?:^|: )(?:fatal )?error(?:\[\w+\])?:/m.test(text)) { var bad = out.filter(function (o) { return !warned(text, o.at); }); out = bad.concat(out.filter(function (o) { return bad.indexOf(o) < 0; })); }
    return out;
  }
  var NAME_RX = [
    /undefined reference to [`'](\w+)'/, /no field `(\w+)`/, /(?:undeclared crate or module|unlinked crate|undeclared type) `(\w+)`/, /Could not find method (\w+)\(/,
    /unknown property '(\w+)'/, /Task '(\w+)' not found/, /name '(\w+)' is not defined/, /undeclared (?:function|identifier) '(\w+)'/,
    /'(\w+)' was not declared/, /implicit declaration of function '(\w+)'/, /\b(\w+) is not defined/, /\b(?:[\w.]+\.)?(\w+) is not a function/,
    /(?:^|: )([\w-]+): command not found/m, /undefined: (\w+)/, /cannot find (?:function|value|type|macro|struct|trait)(?: `[\w:]*::)? `?(\w+)`/, /no method named `(\w+)`/,
    /has no attribute '(\w+)'/, /undefined (?:local variable or )?method [`'](\w+[?!]?)'/, /\((?:global|field|method|upvalue|local) '(\w+)'\)/, /Cannot find name '(\w+)'/,
    /unknown type name '(\w+)'/, /no member named '(\w+)'/, /Property '(\w+)' does not exist/, /uninitialized constant (\w+)/,
    /identifier "(\w+)" is undefined/, /symbol:\s*(?:class|variable|method|package)\s+([A-Za-z_$][\w$]*)/, /[Uu]nresolved reference:?\s+([A-Za-z_$][\w$]*)/, /\b([A-Za-z_]\w*): unbound variable/,
    /['‘](\w+)['’] undeclared/
  ];
  var BUILTINS = {
    javascript: "toUpperCase toLowerCase slice substring split join reverse replace replaceAll includes indexOf trim padStart padEnd repeat charAt charCodeAt startsWith endsWith map filter reduce forEach push pop shift unshift sort concat toFixed parseInt parseFloat length log".split(" "),
    python: "upper lower strip split join replace append extend insert pop remove sort reverse items keys values get startswith endswith find count format isdigit isalpha range len print sum min max sorted enumerate".split(" "),
    go: "Println Printf Sprintf Itoa Atoi ToUpper ToLower Split Join Contains Repeat TrimSpace len append".split(" ")
  };
  BUILTINS.typescript = BUILTINS.javascript;
  function namesIn(text) {
    var out = [], more = []; text = plain(text);   /* the first name of each kind comes first; the compiler often names several more */
    NAME_RX.forEach(function (re) {
      var g = new RegExp(re.source, re.flags.indexOf("g") < 0 ? re.flags + "g" : re.flags), m, first = true;
      while ((m = g.exec(text))) { if (!KEYWORDS[m[1]]) (first ? out : more).push(m[1]); first = false; }
    });
    return out.concat(more).filter(function (n, i, l) { return l.indexOf(n) === i; });
  }
  /* what the compiler itself suggests is the cheapest candidate there is */
  function suggestions(text) {
    text = plain(text); var out = [], re = /[Dd]id you mean:? ['`‘]?(\w+)['`’]?|similar name exists: `(\w+)`|Did you mean\?\s+(\w+)/g, m;
    while ((m = re.exec(text))) { var s = m[1] || m[2] || m[3]; if (s && out.indexOf(s) < 0) out.push(s); }
    return out;
  }
  var MOD_RX = [
    /No module named '([\w.]+)'/, /'([\w.\/+-]+)' file not found/, /fatal error: ([\w.\/+-]+): No such file or directory/, /Cannot find module '([^']+)'/,
    /line \d+: ([^:\n]+): No such file or directory/, /module '([\w.\/]+)' not found/, /cannot load such file -- ([\w.\/]+)/, /package ([\w.\/]+) is not in (?:GOROOT|std)/,
    /cannot find package "([^"]+)"/, /unresolved import `([\w:]+)`/, /file not found for module `(\w+)`/, /package ([\w.]+) does not exist/,
    /Unresolved reference: ([A-Za-z_][\w.]*)/
  ];
  function missingModule(text) { text = plain(text); for (var i = 0; i < MOD_RX.length; i++) { var m = MOD_RX[i].exec(text); if (m) return m[1]; } return null; }
  var STD = {
    python: "sys os re math json collections itertools functools string io random heapq bisect typing dataclasses copy operator statistics struct array textwrap fractions decimal",
    c: "stdio.h stdlib.h string.h math.h stdint.h stdbool.h ctype.h limits.h assert.h stddef.h errno.h inttypes.h",
    cpp: "iostream vector string map unordered_map set unordered_set algorithm sstream fstream cstdio cstdlib cstring cmath cstdint memory numeric functional iomanip utility array deque queue stack tuple optional climits cassert string.h stdio.h",
    javascript: "fs fs/promises path os util assert crypto events child_process readline stream zlib url buffer",
    go: "fmt os strings sort strconv math bufio errors bytes unicode io",
    rust: "std::collections::HashMap std::collections::HashSet std::collections::BTreeMap std::collections::VecDeque std::fs std::io std::fmt std::fs::File std::io::Write std::io::Read std::io::BufRead std::io::BufReader",
    lua: "string table math io os", ruby: "set json stringio"
  };
  STD.typescript = STD.javascript;
  function isSyntax(text) {
    return /SyntaxError|syntax error|IndentationError|[Ee]xpected [`'"]?[,;:)\]}]|'[;:,(){}\[\]]' expected|expected (?:one of|expression|declaration|statement)|Unexpected (?:token|end|identifier|string|number)|unexpected end of file|end of input|'(?:end|then|do|\)|\]|\})' expected|unexpected end-of-input|expecting (?:end|'\)')|unclosed delimiter|was never closed|missing \) after|missing terminating|unterminated|EOF while|unmatched|reached end of file while parsing|class, interface, enum, or record expected|Expecting a top level declaration|Expecting .+/.test(plain(text));   /* the same as fixer/error-facts */
  }

  /* ---------- localization ---------- */
  function addW(map, file, line, w) { var k = file + ":" + line; if (!map[k] || map[k].w < w) map[k] = { file: file, line: line, w: w }; }
  function localize(caseLike, error, prog) {
    prog = prog || progOf(caseLike);
    var text = String((error && error.text) || ""), lang = caseLike.lang, map = Object.create(null);
    locations(text, prog).forEach(function (h, i) { addW(map, h.file, h.line, 100 - 8 * Math.min(i, 8)); });
    namesIn(text).forEach(function (n) {
      var re = new RegExp("(^|[^\\w$])" + esc(n) + "(?![\\w$])");
      prog.forEach(function (F) { F.L.forEach(function (t, i) { if (re.test(t)) addW(map, F.path, i + 1, 70); }); });
    });
    if (isDiff(error) || !Object.keys(map).length) outputSlice(caseLike, error, prog, map);
    /* everything else stays reachable, last: a tiny program is tried whole, a big one rarely gets this far */
    prog.forEach(function (F) { F.L.forEach(function (t, i) { if (!blank(t)) addW(map, F.path, i + 1, 1); }); });
    var ranked = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.w - a.w || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line); });
    if (caseLike.coverage && W.MeridianStruct) ranked = applyOchiai(ranked, caseLike.coverage);
    return ranked;
  }
  function isDiff(error) { return !!error && (error.tool === "diff" || /stdout differs/.test(String(error.text || ""))); }

  /* the expected and printed output lines that differ (the error text has the first one; a verify result has all) */
  function differing(caseLike, error) {
    var want = String(caseLike.expect || "").split("\n"), text = String((error && error.text) || ""), out = [];
    var got = error && error.out != null ? String(error.out).split("\n") : null;
    if (!got) {
      var m = /--- stdout \(end\) ---\n([\s\S]*)$/.exec(text);
      if (m && m[1].length < 2900) got = m[1].split("\n");   /* only a tail that was not cut lines up with expect */
    }
    if (got) { for (var i = 0; i < Math.max(want.length, got.length); i++) if (want[i] !== got[i]) out.push({ want: want[i] || "", got: got[i] || "" }); }
    var e = /expected: (.*)\ngot:\s+(.*)/.exec(text);
    if (e && !out.some(function (d) { return d.want === e[1]; })) out.unshift({ want: e[1] === "(end of output)" ? "" : e[1], got: e[2] });
    return out.slice(0, 4);
  }
  var PRINT = /\b(print|printf|println|puts|echo|console\.log|io\.write|fmt\.Print\w*|cout|write|format|fprintf)\b|print!|println!/;
  /* For a wrong output: the print line that wrote the first differing line, the values on it that differ, and a backward
     slice from them. Works the same for a block's own line and for the final summary line. */
  function outputSlice(caseLike, error, prog, map) {
    var lang = caseLike.lang;
    differing(caseLike, error).slice(0, 2).forEach(function (d, k) {
      var words = (d.want.match(/[A-Za-z_][\w]{2,}/g) || []), best = [], top = 0;
      prog.forEach(function (F) {
        F.L.forEach(function (t, i) {
          if (!PRINT.test(t)) return;
          var s = 0; words.forEach(function (w) { if (t.indexOf(w) >= 0) s++; });
          if (s > top) { top = s; best = [{ F: F, i: i }]; } else if (s === top && s > 0) best.push({ F: F, i: i });
        });
      });
      best.slice(0, 2).forEach(function (b) {
        var ids = changedIds(b.F.L[b.i], lang, d.want, d.got);
        slice(prog, b.F, b.i + 1, ids, 60 - 10 * k, lang, map);
      });
    });
  }
  /* split a print line into literal pieces and value expressions, to see which printed value differs */
  function fmtOf(line, lang) {
    var m, exprs = [], pieces = [];
    if ((m = /`((?:[^`\\]|\\.)*)`/.exec(line)) && /\$\{/.test(m[1])) return splitBy(m[1], /\$\{([^}]*)\}/g);
    if ((m = /\bf(["'])(.*?)\1/.exec(line)) && lang === "python") return splitBy(m[2], /\{([^{}:!]*)[^{}]*\}/g);
    if (lang === "ruby" && (m = /"((?:[^"\\]|\\.)*)"/.exec(line)) && /#\{/.test(m[1])) return splitBy(m[1], /#\{([^}]*)\}/g);
    if (lang === "bash" && (m = /"((?:[^"\\]|\\.)*)"/.exec(line)) && !/\bprintf\b/.test(line)) return splitBy(m[1], /\$\(\((.+?)\)\)|\$\{#?([^}]+)\}|\$(\w+)/g);
    if ((m = /"((?:[^"\\]|\\.)*)"/.exec(line))) {
      var fmt = m[1], rest = line.slice(m.index + m[0].length), spec = lang === "rust" ? /\{(\w*)[^}]*\}/g : /%[-+ #0]*\d*(?:\.\d+)?(?:hh|h|ll|l|z|j|t|L|q)?[diouxXeEfgGcspvq]/g;
      var args = splitArgs(rest.replace(/^\s*(%\s*\(?|,)/, "")), j = 0;
      var res = splitBy(fmt, spec);
      res.exprs = res.exprs.map(function (e) { return e && lang === "rust" ? e : args[j++] || ""; });
      return res;
    }
    return { pieces: [line], exprs: exprs };
    function splitBy(s, re) {
      var last = 0, mm; re.lastIndex = 0;
      while ((mm = re.exec(s))) { pieces.push(s.slice(last, mm.index)); exprs.push(mm[1] || mm[2] || mm[3] || mm[4] || ""); last = mm.index + mm[0].length; }
      pieces.push(s.slice(last)); return { pieces: pieces, exprs: exprs };
    }
  }
  function splitArgs(s) {
    var out = [], depth = 0, cur = "", q = "";
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) { cur += c; if (c === "\\" && i + 1 < s.length) cur += s[++i]; else if (c === q) q = ""; continue; }   /* a comma in a text parts nothing */
      if (c === "\"" || c === "'" && s.indexOf("'", i + 1) > 0) { q = c; cur += c; continue; }
      if ("([{".indexOf(c) >= 0) depth++;
      else if (")]}".indexOf(c) >= 0) { if (depth === 0) break; depth--; }
      if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
      cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  /* what stands between the pieces of a print in the line it printed, each as short as it can be; null when it is not that line.
     Read once from left to right: a regular expression with ten (.*?) can try for minutes on one long line that does not fit */
  function between(pieces, line) {
    if (line.slice(0, pieces[0].length) !== pieces[0]) return null;
    var out = [], at = pieces[0].length, last = pieces.length - 1;
    for (var i = 1; i <= last; i++) {
      var to = i < last ? line.indexOf(pieces[i], at) : line.length - pieces[i].length;
      if (to < at || line.slice(to, to + pieces[i].length) !== pieces[i]) return null;
      out.push(line.slice(at, to)); at = to + pieces[i].length;
    }
    return at === line.length ? out : null;
  }
  function changedIds(line, lang, want, got) {
    var f = fmtOf(line, lang), all = idsIn(mask(line, lang), lang).filter(function (x) { return !PRINT.test(x); });
    if (!f.exprs.length) return all;
    var ps = f.pieces.map(function (p) { return p.replace(/\\n$/, "").replace(/\\t/g, "\t"); }), a = between(ps, want), b = between(ps, got);
    if (!a || !b) return all;
    var ids = [];
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) idsIn(f.exprs[i], lang).forEach(function (x) { if (ids.indexOf(x) < 0) ids.push(x); });
    return ids.length ? ids : all;
  }
  /* backward slice: lines that assign the ids (and the conditions around them), the return lines of the functions they
     call, and those functions' bodies at a lower weight */
  function slice(prog, F0, line0, ids0, w0, lang, map) {
    var queue = [{ F: F0, line: line0, ids: ids0, w: w0, d: 0 }], seen = Object.create(null), steps = 0;
    while (queue.length && steps++ < 300) {
      var q = queue.shift(), key = q.F.path + ":" + q.line + ":" + q.ids.join(",");
      if (seen[key] || q.w < 3) continue; seen[key] = 1;
      addW(map, q.F.path, q.line, q.w);
      var sc = scopeOf(q.F, q.line, lang), t = q.F.L[q.line - 1] || "";
      /* the conditions that decide whether this line runs */
      var ind = indentOf(t).length;
      for (var u = q.line - 2; u >= sc.a - 1 && u >= 0; u--) {
        var tu = q.F.L[u]; if (blank(tu)) continue;
        var iu = indentOf(tu).length;
        var branch = /^\s*(\}\s*)?(if|elif|elsif|elseif|else|while|for|until|unless|case|switch)\b/.test(tu);
        if (iu < ind) { ind = iu; if (branch) queue.push({ F: q.F, line: u + 1, ids: idsIn(mask(tu, lang), lang), w: q.w * 0.85, d: q.d + 1 }); }
        /* an earlier guard that can leave the function also decides whether this line runs */
        else if (branch && iu === ind && guardExits(q.F, u, lang)) queue.push({ F: q.F, line: u + 1, ids: idsIn(mask(tu, lang), lang), w: q.w * 0.8, d: q.d + 1 });
      }
      q.ids.forEach(function (id) {
        var re = assignRe(id, lang), local = false;
        for (var i = sc.a - 1; i < sc.b; i++) if (i !== q.line - 1 && re.test(code(q.F, i, lang))) { local = true; queue.push({ F: q.F, line: i + 1, ids: idsIn(mask(q.F.L[i], lang), lang), w: q.w * 0.85, d: q.d + 1 }); }
        /* a global or an object field is set elsewhere: follow its assignments in the whole program */
        if (!local || isGlobal(prog, id, lang)) prog.forEach(function (G) {
          G.L.forEach(function (t, j) { if ((G !== q.F || j < sc.a - 1 || j >= sc.b) && re.test(code(G, j, lang))) queue.push({ F: G, line: j + 1, ids: idsIn(mask(t, lang), lang), w: q.w * 0.6, d: q.d + 1 }); });
        });
      });
      callsIn(mask(t, lang), lang).forEach(function (name) {
        var hit = findFn(prog, name, lang); if (!hit || q.d > 4) return;
        for (var i = hit.fn.a; i <= hit.fn.b; i++) {
          var tl = hit.F.L[i - 1];
          if (!blank(tl)) addW(map, hit.F.path, i, q.w * 0.35);
          if (/^\s*return\b/.test(tl)) queue.push({ F: hit.F, line: i, ids: idsIn(mask(tl.replace(/^\s*return\b/, ""), lang), lang), w: q.w * 0.75, d: q.d + 1 });
        }
        callees(hit, prog, lang, q.w * 0.25, map, 2);   /* helpers of helpers (and bash, which returns through globals) */
      });
    }
  }
  function guardExits(F, u, lang) {
    var L = F.L, ind = indentOf(L[u]).length;
    if (/\b(return|break|continue|exit)\b/.test(code(F, u, lang))) return true;
    for (var j = u + 1; j < L.length && j < u + 12; j++) { if (blank(L[j])) continue; if (indentOf(L[j]).length <= ind) return false; if (/^\s*(return|break|continue|exit)\b/.test(L[j])) return true; }
    return false;
  }
  /* assigned at top level, outside every function */
  function isGlobal(prog, id, lang) {
    var re = assignRe(id, lang);
    return prog.some(function (F) { return F.L.some(function (t, i) { return re.test(code(F, i, lang)) && scopeOf(F, i + 1, lang).top; }); });
  }
  function callees(hit, prog, lang, w, map, depth) {
    if (depth <= 0 || w < 3) return;
    for (var i = hit.fn.a; i <= hit.fn.b; i++) callsIn(mask(hit.F.L[i - 1], lang), lang).forEach(function (n) {
      var h = findFn(prog, n, lang); if (!h || h.fn === hit.fn) return;
      for (var j = h.fn.a; j <= h.fn.b; j++) if (!blank(h.F.L[j - 1])) addW(map, h.F.path, j, w);
      callees(h, prog, lang, w * 0.7, map, depth - 1);
    });
  }
  function callsIn(t, lang) {
    var out = [], re = lang === "bash" ? /(?:^|[;&|(]\s*|\$\(\s*|\bthen\s+|\bdo\s+|\bif\s+|!\s+)([A-Za-z_][\w-]*)/g : /\b([A-Za-z_]\w*)\s*\(/g, m;
    while ((m = re.exec(t))) if (!keyword(m[1], lang) && out.indexOf(m[1]) < 0) out.push(m[1]);
    return out;
  }
  function assignRe(id, lang) {
    var i = esc(id);
    return new RegExp("(^|[^\\w$])" + i + "\\s*(\\[[^\\]]*\\]\\s*)?([-+*/%|&^]|<<|>>|\\?\\?|\\|\\||&&)?=(?!=)|(\\+\\+|--)\\s*" + i + "\\b|\\b" + i + "\\s*(\\+\\+|--)|\\b" + i +
      "\\s*:=|\\b" + i + "\\s*\\.\\s*(push|append|add|insert|set|extend|update|pop|push_back|emplace_back)\\s*\\(|(^|,\\s*)" + i + "\\s*,[^=]*=[^=]|\\b(let|const|var|local|my|mut|declare)\\s+(mut\\s+)?" + i + "\\b|\\(\\(\\s*" + i + "\\b");
  }

  /* ---------- edits ---------- */
  /* one candidate = one edit on one file: replace `del` lines at `line` with `ins` */
  function cand(pattern, desc, F, line, del, ins, cost) { return { pattern: pattern, desc: desc, file: F.path, line: line, del: del, ins: ins, cost: cost || 1 }; }
  function replaceLine(pattern, desc, F, line, text, cost) { return text === F.L[line - 1] ? null : cand(pattern, desc, F, line, 1, [text], cost); }
  function applyEdit(prog, c) {
    return prog.map(function (F) {
      if (F.path !== c.file) return { path: F.path, text: F.L.join("\n") };
      var L = F.L.slice(); L.splice.apply(L, [c.line - 1, c.del].concat(c.ins));
      return { path: F.path, text: L.join("\n") };
    });
  }
  function short(s) { s = String(s).trim(); return s.length > 60 ? s.slice(0, 57) + "..." : s; }

  /* ---------- patterns tied to the error message (high precision, tried first) ---------- */
  function namePatterns(ctx) {
    var out = [], text = ctx.text, prog = ctx.prog, sugg = suggestions(text);
    namesIn(text).forEach(function (bad) {
      var pool = [];
      prog.forEach(function (F) { F.L.forEach(function (t, i) { idsIn(mask(t, ctx.lang), ctx.lang).forEach(function (x) { pool.push(x); }); }); });
      (BUILTINS[ctx.lang] || []).forEach(function (x) { pool.push(x); });   /* 2.6.29: toUppercase -> toUpperCase, revers -> reverse */
      var pick = sugg.filter(function (s) { return s !== bad; }).concat(nearest(bad, pool, 3)).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 4);
      var re = new RegExp("(^|[^\\w" + (ctx.lang === "bash" ? "" : "$") + "])" + esc(bad) + "(?![\\w$])", "g");   /* in a shell the $ before a name is not a part of it */
      pick.forEach(function (good) {
        /* every use of the unknown name, in every file: it names nothing anywhere */
        prog.forEach(function (F) {
          var L = F.L.map(function (t) { return t.replace(re, "$1" + good); });
          var ch = []; L.forEach(function (t, i) { if (t !== F.L[i]) ch.push(i); });
          if (!ch.length) return;
          out.push(cand("undefined-name", "`" + bad + "` renamed to `" + good + "`", F, ch[0] + 1, ch[ch.length - 1] - ch[0] + 1, L.slice(ch[0], ch[ch.length - 1] + 1)));
        });
      });
    });
    return out;
  }
  /* 2.6.28: type bugs. A number written as text ("3" - 1, '36') loses its quotes; in Python, a str + int join gets str()
     around the number or name after the +. Lines the error points to come first, then every line that has the shape. */
  function textNumberPatterns(ctx) {
    var out = [], t = String(ctx.text || ""), py = ctx.lang === "python";
    /* Go (and other typed languages): a number joined to a string becomes a string literal: "x"[1:6] + 47 -> + "47" */
    var mixed = /mismatched types string and untyped (int|float)|invalid operands? .*(string|str).*(int|untyped)/i.test(t);
    var concat = py && /can only concatenate str|unsupported operand type\(s\) for \+: '(int|str)' and '(str|int)'/.test(t);
    ctx.prog.forEach(function (F) {
      F.L.forEach(function (L, i) {
        if (/^\s*(#|\/\/)/.test(L)) return;
        /* only a string of its own: '5' inside a longer text, or in a comment, is that text's */
        var qm = mask(L, ctx.lang), q = L.replace(/(["'])(-?\d+(?:\.\d+)?)\1(?=\s*[-+*\/%)\],;]|\s*$)/g, function (all, mark, num, at) { return qm.charAt(at) === mark && qm.charAt(at + all.length - 1) === mark ? num : all; });
        if (q !== L) { var c = replaceLine("type", "a number written as text loses its quotes", F, i + 1, q, 0.8); if (c) out.push(c); }
        if (mixed) {
          var g = L.replace(/((?:["'][^"']*["']|\])\s*(?:\[[^\]]*\])?\s*\+\s*)(-?\d+(?:\.\d+)?)(?![\w.])/g, '$1"$2"');
          if (g !== L) { var e = replaceLine("type", "the number joined to a string becomes text", F, i + 1, g, 0.85); if (e) out.push(e); }
        }
        if (concat && /["'][^"']*["']\s*\+|\+\s*["']/.test(L)) {
          var w = L.replace(/(["'][^"']*["']\s*\+\s*)(-?\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\[[^\]]*\])?)(?!\s*\()/g, function (m, a, b) { return /^str$/.test(b) ? m : a + "str(" + b + ")"; });
          if (w !== L) { var d = replaceLine("type", "str() around the number joined to text", F, i + 1, w, 0.85); if (d) out.push(d); }
        }
      });
    });
    return out;
  }
  /* Java's own classes that a program uses without saying where they are: every one the compiler misses, in one edit */
  var JAVA_HOME = { "java.util": "List ArrayList LinkedList Map HashMap TreeMap LinkedHashMap Set HashSet TreeSet LinkedHashSet Collection Collections Arrays Deque ArrayDeque Queue PriorityQueue Iterator Scanner Random Optional Objects Comparator StringJoiner UUID Locale",
    "java.util.function": "Function BiFunction Supplier Consumer Predicate UnaryOperator BinaryOperator", "java.util.stream": "Collectors Stream IntStream", "java.io": "File IOException BufferedReader InputStreamReader InputStream OutputStream PrintWriter FileReader FileWriter",
    "java.nio.file": "Files Path Paths", "java.math": "BigInteger BigDecimal", "java.time": "LocalDate LocalDateTime Instant Duration", "java.util.concurrent": "ExecutorService Executors ConcurrentHashMap TimeUnit CompletableFuture", "java.util.regex": "Pattern Matcher" };
  function javaImports(ctx) {
    if (ctx.lang !== "java") return [];
    var out = [], re = /([\w\/.-]+\.java):\d+: error: cannot find symbol[\s\S]{0,300}?symbol:\s+(?:class|variable) (\w+)/g, m, by = {};
    while ((m = re.exec(ctx.text))) Object.keys(JAVA_HOME).forEach(function (p) { if ((" " + JAVA_HOME[p] + " ").indexOf(" " + m[2] + " ") >= 0) { var l = by[m[1]] = by[m[1]] || [], t = "import " + p + "." + m[2] + ";"; if (l.indexOf(t) < 0) l.push(t); } });
    Object.keys(by).forEach(function (f) {
      var F = fileOf(ctx.prog, f); if (!F) return;
      var at = 0; F.L.forEach(function (t, i) { if (/^\s*package\s/.test(t)) at = i + 1; });
      out.push(cand("missing-import", "added " + by[f].join(" "), F, at + 1, 0, by[f], 0.5));
    });
    return out;
  }
  function importPatterns(ctx) {
    var bad = missingModule(ctx.text); if (!bad) return [];
    var out = [], prog = ctx.prog, base = bad.replace(/^.*\//, ""), pool = (STD[ctx.lang] || "").split(" ");
    prog.forEach(function (F) {
      var p = F.path, stem = p.replace(/\.\w+$/, "");
      pool.push(p, stem, "./" + p, "./" + stem, p.replace(/^.*\//, ""), stem.replace(/^.*\//, ""));
    });
    /* std::collections::HashMap also offers std::collections, fs/promises also fs */
    pool.slice().forEach(function (p) { var parts = p.split(/(::|\/)/); for (var k = 1; k < parts.length; k += 2) pool.push(parts.slice(0, k).join("")); });
    var names = nearest(bad, pool, 3).concat(base !== bad ? nearest(base, pool, 2) : []);
    prog.forEach(function (F) {
      F.L.forEach(function (t, i) {
        var at = t.indexOf(bad), key = bad;
        if (at < 0 && base !== bad) { at = t.indexOf(base); key = base; }
        if (at < 0 || !/\b(import|include|require|require_relative|source|use|from|mod|load)\b|^\s*\./.test(mask(t, ctx.lang))) return;   /* the word itself, not one in a text or a comment */
        names.forEach(function (good) {
          if (good === key) return;
          var g = key === base && good.indexOf("/") >= 0 && base !== bad ? good.replace(/^.*\//, "") : good;
          var c = replaceLine("missing-import", "`" + key + "` changed to `" + g + "`", F, i + 1, t.slice(0, at) + g + t.slice(at + key.length));
          if (c) out.push(c);
        });
      });
    });
    return out;
  }
  /* syntax: lines whose shape says a token is missing, closest to the reported line first */
  function syntaxPatterns(ctx) {
    var out = [], lang = ctx.lang, fam = FAM[lang], near = ctx.first;
    function rank(F, i) { return near && near.file === F.path ? Math.abs(near.line - (i + 1)) : 50; }
    /* javac names the token and the line it is missing from, without a column: "Main.java:3: error: ';' expected" */
    var je = lang === "java" && /([\w\/.-]+\.java):(\d+): error: '([;)\]}{(])' expected/.exec(ctx.text), JF = je && fileOf(ctx.prog, je[1]), jt = JF ? JF.L[je[2] - 1] : null;
    if (jt != null) push(cand("syntax", "added '" + je[3] + "' at the end of line " + je[2], JF, Number(je[2]), 1, [jt.trimEnd() + je[3]]), -1);
    /* the compiler named the token and its column (clang, gcc, go, tsc: "file:12:23: error: expected ';'") */
    var ex = /(?<![\w.\/-])([\w.\/-]+):(\d+):(\d+):[^\n]*?\bexpected [`'"]?([;:)\]}])[`'"]?/.exec(ctx.text) || /(?<![\w.\/-])([\w.\/-]+)\((\d+),(\d+)\):[^\n]*?'([;:)\]}])' expected/.exec(ctx.text);
    var EF = ex && fileOf(ctx.prog, ex[1]);
    if (EF && EF.L[ex[2] - 1] != null) {
      var et = EF.L[ex[2] - 1], col = Math.min(et.length, Math.max(0, ex[3] - 1));
      push(cand("syntax", "added '" + ex[4] + "' where the compiler expects it (line " + ex[2] + ")", EF, Number(ex[2]), 1, [et.slice(0, col) + ex[4] + et.slice(col)]), -1);
      if (col >= et.trimEnd().length - 1 && ex[2] > 1) { var pt = EF.L[ex[2] - 2]; push(cand("syntax", "added '" + ex[4] + "' at the end of line " + (ex[2] - 1), EF, ex[2] - 1, 1, [pt.trimEnd() + ex[4]]), -0.5); }
    }
    ctx.prog.forEach(function (F) {
      F.L.forEach(function (t, i) {
        var m = mask(t, lang), body = m.trimEnd(), raw = t.trimEnd(), r = rank(F, i);
        if (blank(t)) return;
        var opens = count(m, "(") - count(m, ")"), sq = count(m, "[") - count(m, "]");
        /* a header that lost its terminator */
        if (fam === "py" && /^\s*(def|class|if|elif|else|for|while|try|except|finally|with|async\s+def)\b/.test(m) && !/:\s*$/.test(body) && opens <= 0)
          push(cand("syntax", "added ':' at the end of line " + (i + 1), F, i + 1, 1, [raw + ":"]), r);
        if (fam === "sh" && /^\s*(if|elif)\s/.test(m) && !/\bthen\b/.test(m) && !/^\s*then\b/.test(F.L[i + 1] || ""))
          push(cand("syntax", "added '; then' on line " + (i + 1), F, i + 1, 1, [raw + "; then"]), r);
        if (fam === "sh" && /^\s*(for|while|until)\s/.test(m) && !/\bdo\b/.test(m) && !/^\s*do\b/.test(F.L[i + 1] || ""))
          push(cand("syntax", "added '; do' on line " + (i + 1), F, i + 1, 1, [raw + "; do"]), r);
        /* one-liners (`for i in 1 2; echo $i; done`): the keyword goes after the header's ';' */
        var ol = fam === "sh" && /^\s*(?:\S.*;\s*)?(if|elif|for|while|until)\s[^;]*;/.exec(m);
        if (ol) { var kw = /if|elif/.test(ol[1]) ? "then" : "do", at = ol[0].length;
          if (!new RegExp("^\\s*" + kw + "\\b").test(m.slice(at))) push(cand("syntax", "added '" + kw + "' after the header on line " + (i + 1), F, i + 1, 1, [raw.slice(0, at) + " " + kw + raw.slice(at)]), r + 0.1); }
        if (fam === "lua" && /^\s*(if|elseif)\b/.test(m) && !/\bthen\b/.test(m)) push(cand("syntax", "added 'then' on line " + (i + 1), F, i + 1, 1, [raw + " then"]), r);
        if (fam === "lua" && /^\s*(for|while)\b/.test(m) && !/\bdo\b/.test(m)) push(cand("syntax", "added 'do' on line " + (i + 1), F, i + 1, 1, [raw + " do"]), r);
        /* an unclosed ( or [ : the closer goes before the line's terminator, or at its end */
        [[opens, ")"], [sq, "]"]].forEach(function (p) {
          if (p[0] !== 1 || r > 4) return;
          var tm = /((?<!\s)\s*(?:(?:[;{:]|\)\s*\{|\bthen|\bdo)\s*)?)$/.exec(body), cut = body.length - (tm ? tm[1].length : 0);
          push(cand("syntax", "added '" + p[1] + "' on line " + (i + 1), F, i + 1, 1, [raw.slice(0, cut) + p[1] + raw.slice(cut)]), r);
          if (cut !== body.length) push(cand("syntax", "added '" + p[1] + "' at the end of line " + (i + 1), F, i + 1, 1, [raw + p[1]]), r + 0.5);
        });
        /* a statement that lost its ';' (Go needs none) */
        if (fam === "brace" && lang !== "go" && r <= 2 && /[\w)\]"'`]$/.test(body) && !/^\s*(#|\/\/|\*|\/\*)/.test(t) && !/^\s*(if|for|while|else|switch|do|fn|func|function|class|struct|enum|impl|pub)\b.*[^;]$/.test(m) && !/[{(,]$/.test(body))
          push(cand("syntax", "added ';' at the end of line " + (i + 1), F, i + 1, 1, [raw + ";"]), r + 0.2);
      });
      closers(F, lang).forEach(function (c) { push(c, 0.5); });
    });
    return out.sort(function (a, b) { return a._r - b._r; });
    function push(c, r) { if (c) { c._r = r; out.push(c); } }
  }
  /* missing closers found by indentation: a line at or left of an open block's indent that does not close it means the
     block's closer was lost just before it. Generated and most hand-written code is indented consistently. */
  var BLOCK = {
    brace: { open: function (m) { return count(m, "{") - count(m, "}"); }, close: /^\s*\}/, middle: /^[^\S\n]*(?:\}[^\S\n]*)?(else|catch|finally)\b/, text: function () { return "}"; } },
    sh: { open: function (m) { return (m.match(/\b(if|case)\b|\bdo\b|\{\s*$/g) || []).length - (m.match(/\b(fi|esac|done)\b|^\s*\}/g) || []).length; },
          close: /^\s*(fi|done|esac|\})\b/, middle: /^\s*(else|elif|then|do|;;|\S+\))/, text: function (o) { return /\bif\b/.test(o) ? "fi" : /\bcase\b/.test(o) ? "esac" : /\{\s*$/.test(o) ? "}" : "done"; } },
    lua: { open: function (m) { return (m.match(/\b(function|if|do|repeat)\b/g) || []).length - (m.match(/\b(end|until)\b/g) || []).length; },
           close: /^\s*(end|until)\b/, middle: /^\s*(else|elseif)\b/, text: function () { return "end"; } },
    rb: { open: function (m) { return (m.match(/^\s*(def|class|module|if|unless|while|until|case|begin)\b|\bdo\b(\s*\|[^|]*\|)?\s*$/g) || []).length - (m.match(/\bend\b/g) || []).length; },
          close: /^\s*end\b/, middle: /^\s*(else|elsif|when|rescue|ensure|in)\b/, text: function () { return "end"; } }
  };
  function closers(F, lang) {
    var B = BLOCK[FAM[lang]]; if (!B) return [];
    var stack = [], out = [], L = F.L;
    for (var i = 0; i <= L.length && out.length < 2; i++) {
      var t = i < L.length ? L[i] : "", eof = i === L.length;
      if (!eof && blank(t)) continue;
      var m = mask(t, lang), ind = eof ? -1 : indentOf(t).length;
      if (!eof && /^\s*(#|\/\/|--|\*)/.test(t)) continue;
      while (stack.length && ind <= stack[stack.length - 1].ind && !((B.close.test(m) || B.middle.test(m)) && ind === stack[stack.length - 1].ind)) {
        var top = stack.pop(), at = i; while (at > 0 && blank(L[at - 1])) at--;
        var text = indentOf(L[top.line]) + B.text(top.src);
        out.push(cand("syntax", "added '" + text.trim() + "' closing line " + (top.line + 1), F, at + 1, 0, [text], 1));
        if (out.length >= 2) break;
      }
      if (eof) break;
      var net = B.open(m);
      if (B.middle.test(m) && /^\s*\}/.test(m) && FAM[lang] === "brace") net = 0;
      for (; net > 0; net--) stack.push({ ind: ind, line: i, src: m });
      for (; net < 0 && stack.length; net++) stack.pop();
    }
    return out;
  }
  /* null / None / nil: give the missing value a default where the error happened */
  function nullPatterns(ctx) {
    var t = ctx.text, lang = ctx.lang, out = [];
    if (!/NoneType|KeyError|undefined \(reading|of undefined|of null|is undefined|unbound variable|nil value|for nil|undefined method .* for nil|Option::unwrap\(\)|on a `None`|nil pointer|null pointer|Segmentation fault|exit 139|SIGSEGV/.test(t)) return out;
    ctx.top(6).forEach(function (h) {
      var F = ctx.file(h.file), s = F.L[h.line - 1], i = h.line, ind = indentOf(s);
      function rep(re, to, d) { var x = s.replace(re, to); if (x !== s) push(replaceLine("null-guard", d, F, i, x)); }
      if (lang === "python") {
        rep(/\.get\(([^(),]+)\)/, ".get($1, 0)", "default 0 for a missing key");
        rep(/\.get\(([^(),]+)\)/, ".get($1, [])", "default [] for a missing key");
        var km = /\b(\w+)\[([^\[\]]+)\]\.(append|add|extend)\(/.exec(s);
        if (km) push(cand("null-guard", "create the missing list first", F, i, 0, [ind + km[1] + ".setdefault(" + km[2] + ", " + (km[3] === "add" ? "set()" : "[]") + ")"]));
        rep(/\b(\w+)\[([^\[\]=]+)\](?=\s*[-+*\/]|\s*\))/, "$1.get($2, 0)", "missing key reads as 0");
      } else if (lang === "javascript" || lang === "typescript") {
        var jm = /\b(\w+)\.get\(([^()]*(?:\([^()]*\))?[^()]*)\)\.(\w+)/.exec(s);
        if (jm) push(cand("null-guard", "create the missing Map entry first", F, i, 0, [ind + "if (!" + jm[1] + ".has(" + jm[2] + ")) " + jm[1] + ".set(" + jm[2] + ", " + (/^(get|set|has)$/.test(jm[3]) ? "new Map()" : "[]") + ");"]));
        var om = /\b(\w+)\[([^\[\]]+)\]\.(push|length)/.exec(s);
        if (om) push(cand("null-guard", "create the missing array first", F, i, 0, [ind + "if (!" + om[1] + "[" + om[2] + "]) " + om[1] + "[" + om[2] + "] = [];"]));
        rep(/\b(\w+(?:\.get\([^()]*\)|\[[^\[\]]+\]))(?=\s*[-+*\/])/, "($1 || 0)", "missing value reads as 0");
      } else if (lang === "bash") {
        rep(/\$\{(\w+)\[([^\]]+)\]\}/, "${$1[$2]:-0}", "unset entry reads as 0");
        rep(/\$\{(\w+)\}/, "${$1:-0}", "unset variable reads as 0");
        rep(/\$\{(\w+)\[([^\]]+)\]\}/, "${$1[$2]:-}", "unset entry reads as empty");
      } else if (lang === "lua") {
        rep(/\b(\w+\[[^\[\]]+\])(?=\s*[-+*\/])/, "($1 or 0)", "missing entry reads as 0");
        var lm = /\b(\w+)\[([^\[\]]+)\]\[/.exec(s);
        if (lm) push(cand("null-guard", "create the missing table first", F, i, 0, [ind + lm[1] + "[" + lm[2] + "] = " + lm[1] + "[" + lm[2] + "] or {}"]));
      } else if (lang === "ruby") {
        rep(/\b(\w+\[[^\[\]]+\])(?=\s*[-+*\/])/, "($1 || 0)", "missing entry reads as 0");
        rep(/\b(\w+)\[([^\[\]]+)\]\s*<</, "($1[$2] ||= []) <<", "create the missing array first");
      } else if (lang === "rust") {
        rep(/\.unwrap\(\)/, ".unwrap_or_default()", "a missing value becomes the default");
        rep(/\.get\(([^()]*)\)\.unwrap\(\)/, ".get($1).copied().unwrap_or(0)", "a missing entry reads as 0");
      }
    });
    return out;
    function push(c) { if (c) out.push(c); }
  }
  /* a file written and read back in one function, never closed in between: the reader sees nothing (buffered) */
  var OPENW = {
    python: [/^\s*(\w+)\s*=\s*open\(.*["'][wa]b?\+?["']/, "{v}.close()"], c: [/\bFILE\s*\*\s*(\w+)\s*=\s*fopen\(.*"[wa]b?\+?"/, "fclose({v});"],
    cpp: [/\b(?:std::)?ofstream\s+(\w+)|\bFILE\s*\*\s*(\w+)\s*=\s*fopen\(.*"[wa]/, "{v}.close();"], javascript: [/\b(?:const|let|var)\s+(\w+)\s*=\s*fs\.openSync\(.*["'][wa]/, "fs.closeSync({v});"],
    ruby: [/^\s*(\w+)\s*=\s*File\.open\(.*["'][wa]/, "{v}.close"], lua: [/\blocal\s+(\w+)\s*=\s*(?:assert\()?io\.open\(.*["'][wa]/, "{v}:close()"],
    go: [/^\s*(\w+),\s*\w+\s*:?=\s*os\.(?:Create|OpenFile)\(/, "{v}.Close()"], rust: [/\blet\s+(?:mut\s+)?(\w+)\s*=\s*(?:std::fs::)?File::create\(/, "drop({v});"],
    bash: [/\bexec\s+(\d+)>/, "exec {v}>&-"]
  };
  OPENW.typescript = OPENW.javascript;
  function closePatterns(ctx) {
    var o = OPENW[ctx.lang], out = []; if (!o) return out;
    ctx.prog.forEach(function (F) {
      F.L.forEach(function (t, i) {
        var m = o[0].exec(t); if (!m) return;
        var v = m[1] || m[2], sc = scopeOf(F, i + 1, ctx.lang), last = i, closeT = o[1].replace("{v}", v);
        var closed = new RegExp("\\b" + esc(v) + "\\s*(\\.|:)\\s*(close|Close|end)\\b|fclose\\(\\s*" + esc(v) + "\\s*\\)|closeSync\\(\\s*" + esc(v) + "\\b|drop\\(\\s*" + esc(v) + "\\s*\\)|exec\\s+" + esc(v) + ">&-");
        var used = new RegExp("(^|[^\\w])" + esc(v) + "(?![\\w])");
        for (var j = i + 1; j < sc.b; j++) { if (closed.test(F.L[j])) return; if (used.test(F.L[j])) last = j; }
        if (ctx.lang === "c" && /^\s*if\s*\(\s*!\s*\w+\s*\)/.test(F.L[last] || "") && last === i + 1) last = i + 1;
        out.push(cand("close", "close `" + v + "` after its last write (line " + (last + 1) + ")", F, last + 2, 0, [indentOf(F.L[last]).replace(/^$/, indentOf(t)) + closeT]));
      });
    });
    return out;
  }
  /* type errors at the reported line: address-of, conversion calls added or removed */
  function typePatterns(ctx) {
    var out = [], lang = ctx.lang;
    if (!/[Tt]ype|incompatible|cannot convert|mismatched|expected .* found|can't multiply|can only concatenate|not assignable|no implicit conversion|unsupported operand/.test(ctx.text)) return out;
    ctx.top(3).forEach(function (h) {
      var F = ctx.file(h.file), s = F.L[h.line - 1], m = mask(s, lang);
      callArgs(m).forEach(function (a) {
        var x = s.slice(a.at, a.at + a.len), alts = [];
        if (/^\w+$/.test(x)) {
          if (FAM[lang] === "brace" && lang !== "javascript" && lang !== "typescript" && lang !== "go") alts.push("&" + x);
          if (lang === "python") alts.push("int(" + x + ")", "str(" + x + ")");
          if (lang === "javascript" || lang === "typescript") alts.push("Number(" + x + ")", "String(" + x + ")");
          if (lang === "ruby") alts.push(x + ".to_i", x + ".to_s");
        } else if (/^&\w+$/.test(x)) alts.push(x.slice(1));
        else if (/^\*\w+$/.test(x)) alts.push(x.slice(1));
        var un = /^(?:int|str|float|Number|String|parseInt|tostring|tonumber)\((.*)\)$/.exec(x); if (un) alts.push(un[1]);
        alts.forEach(function (y) { var c = replaceLine("type", "`" + x + "` changed to `" + y + "`", F, h.line, s.slice(0, a.at) + y + s.slice(a.at + a.len)); if (c) out.push(c); });
      });
      var pm = lang === "python" && /\*\s*([A-Za-z_]\w*)\b/.exec(m);   /* "ab" * n with n a str */
      if (pm) { var c = replaceLine("type", "`" + pm[1] + "` made an int", F, h.line, s.slice(0, pm.index) + "* int(" + pm[1] + ")" + s.slice(pm.index + pm[0].length)); if (c) out.push(c); }
    });
    return out;
  }
  function callArgs(m) {
    var out = [], re = /\b\w+\s*\(/g, k;
    while ((k = re.exec(m))) {
      var i = k.index + k[0].length, depth = 0, start = i;
      for (; i < m.length; i++) {
        var c = m[i];
        if (c === "(" || c === "[" || c === "{") depth++;
        else if (c === ")" || c === "]" || c === "}") { if (depth === 0) break; depth--; }
        if ((c === "," && depth === 0) || i === m.length - 1) { push(start, i); start = i + 1; }
      }
      push(start, i);
    }
    return out;
    function push(a, b) { var s = m.slice(a, b), l = s.length - s.replace(/^\s+/, "").length, r = s.length - s.trimEnd().length; if (b - a - l - r > 0 && out.every(function (o) { return o.at !== a + l; })) out.push({ at: a + l, len: b - a - l - r }); }
  }

  /* ---------- generic mutations on ranked lines (TBar's fix templates) ---------- */
  var SWAP = {
    "<": [">=", "<=", ">"], "<=": [">", "<", ">="], ">": ["<=", ">=", "<"], ">=": ["<", ">", "<="], "==": ["!="], "!=": ["=="], "===": ["!=="], "!==": ["==="],
    "~=": ["=="], "&&": ["||"], "||": ["&&"], "and": ["or"], "or": ["and"], "+": ["-"], "-": ["+"], "*": ["/"], "/": ["*"], "+=": ["-="], "-=": ["+="],
    "-eq": ["-ne"], "-ne": ["-eq"], "-lt": ["-ge", "-le", "-gt"], "-le": ["-gt", "-lt", "-ge"], "-gt": ["-le", "-ge", "-lt"], "-ge": ["-lt", "-gt", "-le"], "=": ["!="]
  };
  function operatorPatterns(F, n, lang) {
    var s = F.L[n - 1], m = mask(s, lang), out = [], re = / (===|!==|==|!=|~=|<=|>=|&&|\|\||\+=|-=|<|>|\+|-|\*|\/|and|or|-eq|-ne|-lt|-le|-gt|-ge) /g, k;
    while ((k = re.exec(m))) {
      var op = k[1], at = k.index + 1;
      if (op === "~=" && lang !== "lua") continue;
      if (/^-(eq|ne|lt|le|gt|ge)$/.test(op) && lang !== "bash") continue;
      if ((op === "and" || op === "or") && !(lang === "python" || lang === "lua" || lang === "ruby")) continue;
      (SWAP[op] || []).forEach(function (to) { var c = replaceLine("operator", "`" + op + "` changed to `" + to + "`", F, n, s.slice(0, at) + to + s.slice(at + op.length)); if (c) out.push(c); });
      re.lastIndex = k.index + k[0].length - 1;
    }
    /* the same operators written without blanks: a<b, x+1, i-1. In a language with <T> a tight < or > may be a type. */
    if (lang !== "bash" && !/^\s*(\/\*|\*|#)/.test(s)) {
      var tight = /(?<=[\w)\]])(?<!\d[eE])(===|!==|==|!=|<=|>=|&&|\|\||<|>|\+|-|\*)(?=[\w(])/g;
      while ((k = tight.exec(m))) {
        if ((k[1] === "<" || k[1] === ">") && /^(cpp|rust|java|kotlin|typescript)$/.test(lang)) continue;
        (SWAP[k[1]] || []).forEach(function (to) { var c = replaceLine("operator", "`" + k[1] + "` changed to `" + to + "`", F, n, s.slice(0, k.index) + to + s.slice(k.index + k[1].length)); if (c) out.push(c); });
      }
    }
    if (lang === "bash") { var b = / (!?=) /.exec(m); if (b && /\[/.test(m)) { var to = b[1] === "=" ? "!=" : "="; var c = replaceLine("operator", "`" + b[1] + "` changed to `" + to + "`", F, n, s.slice(0, b.index + 1) + to + s.slice(b.index + 1 + b[1].length)); if (c) out.push(c); } }
    /* operands of a non-commutative operator swapped */
    var ow = /(?<![\w.\[\]])([\w.\[\]]+) ([-\/]) ([\w.\[\]]+)/g;
    while ((k = ow.exec(m))) {
      if (/^\d+$/.test(k[1]) && /^\d+$/.test(k[3])) continue;
      var c2 = replaceLine("operator", "`" + k[0] + "` changed to `" + k[3] + " " + k[2] + " " + k[1] + "`", F, n, s.slice(0, k.index) + k[3] + " " + k[2] + " " + k[1] + s.slice(k.index + k[0].length), 1);
      if (c2) out.push(c2);
    }
    return out;
  }
  function invertPatterns(F, n, lang) {
    var s = F.L[n - 1], m = mask(s, lang), out = [], fam = FAM[lang], k;
    function put(t, d) { var c = replaceLine("invert", d, F, n, t); if (c) out.push(c); }
    if (fam === "brace" && (k = /^(\s*(?:\}\s*)?(?:else\s+)?(?:if|while)\s*)\(/.exec(m))) {
      var a = k[0].length, depth = 1, i = a;
      for (; i < m.length && depth; i++) { if (m[i] === "(") depth++; else if (m[i] === ")") depth--; }
      var cond = s.slice(a, i - 1);
      put(s.slice(0, a) + (/^!\s*\(.*\)$|^!\w+$/.test(cond.trim()) ? cond.trim().replace(/^!\s*/, "") : "!(" + cond + ")") + s.slice(i - 1), "condition inverted");
    } else if ((lang === "go" || lang === "rust") && (k = /^(\s*(?:\}\s*else\s+)?(?:if|for)\s+)(.+?)(\s*\{.*)$/.exec(s))) {
      put(k[1] + (/^!/.test(k[2]) ? k[2].replace(/^!\(?|\)$/g, "") : "!(" + k[2] + ")") + k[3], "condition inverted");
    } else if (fam === "py" && (k = /^(\s*(?:if|elif|while)\s+)(.+)(:\s*)$/.exec(s))) {
      put(k[1] + (/^not\s+/.test(k[2]) ? k[2].replace(/^not\s+\(?|\)$/g, "") : "not (" + k[2] + ")") + k[3], "condition inverted");
    } else if (fam === "lua" && (k = /^(\s*(?:if|elseif|while)\s+)(.+?)(\s+(?:then|do)\b.*)$/.exec(s))) {
      put(k[1] + (/^not\s+/.test(k[2]) ? k[2].replace(/^not\s+\(?|\)$/g, "") : "not (" + k[2] + ")") + k[3], "condition inverted");
    } else if (fam === "sh" && (k = /^(\s*(?:if|elif|while)\s+)(.+?)(;\s*(?:then|do)\b.*)$/.exec(s))) {
      put(k[1] + (/^!\s/.test(k[2]) ? k[2].slice(2) : "! " + k[2]) + k[3], "condition inverted");
    } else if (fam === "rb" && (k = /^(\s*)(if|unless|while|until)(\s.*)$/.exec(s))) {
      put(k[1] + { "if": "unless", unless: "if", "while": "until", until: "while" }[k[2]] + k[3], "condition inverted");
    }
    if ((k = /\?\s*([\w"'.]+)\s*:\s*([\w"'.]+)/.exec(m))) put(s.slice(0, k.index) + "? " + s.substr(k.index + k[0].indexOf(k[2], k[0].indexOf(":")), k[2].length) + " : " + s.substr(k.index + k[0].indexOf(k[1]), k[1].length) + s.slice(k.index + k[0].length), "ternary branches swapped");
    if (fam === "py" && (k = /(?<!\S)(\S+) if (.+?) else (\S+)/.exec(m))) put(s.slice(0, k.index) + s.substr(k.index + k[0].lastIndexOf(k[3]), k[3].length) + " if " + s.substr(k.index + k[1].length + 4, k[2].length) + " else " + s.substr(k.index, k[1].length) + s.slice(k.index + k[0].length), "conditional branches swapped");
    if (fam === "sh" && (k = /\] (\|\||&&) /.exec(m)) && /^\s*\[/.test(m)) put(s.slice(0, k.index + 2) + (k[1] === "||" ? "&&" : "||") + s.slice(k.index + 4), "test outcome inverted");
    return out;
  }
  function offByOnePatterns(F, n, lang) {
    var s = F.L[n - 1], m = mask(s, lang), out = [], k;
    function put(t, d, c) { var x = replaceLine("off-by-one", d, F, n, t, c); if (x) out.push(x); }
    var rm = / ([+-]) 1(?![\w.])/g;
    while ((k = rm.exec(m))) put(s.slice(0, k.index) + s.slice(k.index + 4), "`" + k[1] + " 1` removed");
    /* the last one is at length - 1: xs[len(xs)], xs[xs.length], v[v.size()], v[v.len()] */
    var end = /\[(len\([\w.]+\)|[\w.]+\.(?:length|size\(\)|len\(\)|length\(\)))\]/g;
    while ((k = end.exec(m))) put(s.slice(0, k.index + 1) + s.substr(k.index + 1, k[1].length) + " - 1" + s.slice(k.index + 1 + k[1].length), "the last one is at `" + k[1] + " - 1`", 0.6);
    /* Python's range stops before its end */
    var rg = /\brange\((?:[^(),]+,\s*)?([A-Za-z_][\w.]*|len\([\w.]+\))\)/g;
    if (lang === "python") while ((k = rg.exec(m))) { var re = k.index + k[0].length - 1; put(s.slice(0, re) + " + 1" + s.slice(re), "range includes `" + k[1] + "`", 0.9); put(s.slice(0, re) + " - 1" + s.slice(re), "range stops one sooner", 1.2); }
    var ix = /\[([A-Za-z_]\w*)\]/g;
    while ((k = ix.exec(m))) { var id = k[1], at = k.index + 1; put(s.slice(0, at) + id + " + 1" + s.slice(at + id.length), "index `" + id + "` + 1", 1.1); put(s.slice(0, at) + id + " - 1" + s.slice(at + id.length), "index `" + id + "` - 1", 1.2); }
    var lit = /(^|[^\w.$#])(\d+)(?![\w.])/g;
    while ((k = lit.exec(m))) {
      var v = Number(k[2]), p = k.index + k[1].length; if (v > 100000 || PRINT.test(s) && v > 1) continue;
      put(s.slice(0, p) + (v + 1) + s.slice(p + k[2].length), "`" + v + "` changed to `" + (v + 1) + "`", 1.3);
      if (v > 0) put(s.slice(0, p) + (v - 1) + s.slice(p + k[2].length), "`" + v + "` changed to `" + (v - 1) + "`", 1.3);
    }
    return out;
  }
  function returnPatterns(F, n, lang, scope) {
    var s = F.L[n - 1], m = mask(s, lang), out = [], k;
    function put(t, d, c) { var x = replaceLine("return", d, F, n, t, c); if (x) out.push(x); }
    var flip = { "true": "false", "false": "true", True: "False", False: "True", "0": "1", "1": "0" };
    if ((k = /^(\s*return\s+)(true|false|True|False|0|1)\b/.exec(m))) put(s.slice(0, k[1].length) + flip[k[2]] + s.slice(k[0].length), "returns " + flip[k[2]] + " instead of " + k[2]);
    var locals = []; for (var i = scope.a; i <= scope.b; i++) idsIn(mask(F.L[i - 1] || "", lang), lang).forEach(function (x) { if (locals.indexOf(x) < 0) locals.push(x); });
    if ((k = /^(\s*return\s+)([A-Za-z_]\w*)\s*;?\s*$/.exec(m))) {
      var v = k[2];
      locals.filter(function (x) { return x !== v && !/^[A-Z_]+$/.test(x); }).map(function (x) { return { x: x, d: dist(x, v) / Math.max(x.length, v.length) }; })
        .sort(function (a, b) { return a.d - b.d; }).slice(0, 2).forEach(function (o) { put(s.slice(0, k[1].length) + o.x + s.slice(k[1].length + v.length), "returns `" + o.x + "` instead of `" + v + "`"); });
    }
    /* a constant index where a loop variable belongs (m[0][i] for m[i][i]) */
    var loops = []; for (i = scope.a; i <= n; i++) { var lv = /\bfor\s*\(+\s*(?:let\s+|var\s+|int\s+|size_t\s+|auto\s+|long\s+)?(\w+)\s*=|\bfor\s+(\w+)(?:\s*,\s*\w+)?\s+(?:in|:=)\b|\bfor\s+(?:mut\s+)?(\w+)\s+in\b/.exec(F.L[i - 1] || ""); if (lv) { var nm = lv[1] || lv[2] || lv[3]; if (loops.indexOf(nm) < 0) loops.push(nm); } }
    var ci = /\[(0|1)\]/g;
    while ((k = ci.exec(m))) loops.forEach(function (lv2) { put(s.slice(0, k.index + 1) + lv2 + s.slice(k.index + 2), "index `" + k[1] + "` changed to `" + lv2 + "`", 1.2); });
    return out;
  }
  /* 2.6.31: a call whose arguments are in the wrong order (gcd(a % b, b) for gcd(b, a % b)): every pair of top-level
     arguments swapped, for calls of 2 or 3 arguments. A call to the function the line is in (recursion) comes first. */
  function argsPatterns(F, n, lang, scope) {
    var s = F.L[n - 1], m = mask(s, lang), out = [], re = /(?<!\w)([A-Za-z_][\w.]*)\s*\(/g, k;
    while ((k = re.exec(m))) {
      var name = k[1], open = k.index + k[0].length - 1;
      if (keyword(name, lang) || PRINT.test(name)) continue;
      var depth = 0, cut = [open], i = open;
      for (; i < m.length; i++) {
        var ch = m[i];
        if (ch === "(" || ch === "[" || ch === "{") depth++;
        else if (ch === ")" || ch === "]" || ch === "}") { if (--depth === 0) break; }
        else if (ch === "," && depth === 1) cut.push(i);
      }
      if (i >= m.length || cut.length < 2 || cut.length > 3) continue;
      cut.push(i);
      var args = []; for (var j = 0; j + 1 < cut.length; j++) args.push(s.slice(cut[j] + 1, cut[j + 1]));
      var self = scope && scope.name && (name === scope.name || name.split(".").pop() === scope.name);
      for (var a = 0; a < args.length; a++) for (var b = a + 1; b < args.length; b++) {
        if (args[a].trim() === args[b].trim()) continue;
        var sw = args.slice(), lead = function (x) { return /^\s*/.exec(x)[0]; };
        sw[a] = lead(args[a]) + args[b].trim(); sw[b] = lead(args[b]) + args[a].trim();
        var c = replaceLine("args", "`" + name + "(...)`: arguments " + (a + 1) + " and " + (b + 1) + " swapped", F, n, s.slice(0, open + 1) + sw.join(",") + s.slice(i), self ? 0.8 : 1.2);
        if (c) out.push(c);
      }
    }
    return out;
  }
  /* a library's call used for its near twin; the error or the None in the output says which */
  function twinPatterns(ctx) {
    var out = [], t = String(ctx.text || ""), py = ctx.lang === "python", js = ctx.lang === "javascript" || ctx.lang === "typescript";
    if (!py && !js) return out;
    var asText = /'(?:str|bytes)' object has no attribute 'read'/.test(t), asFile = /must be str, bytes or bytearray, not \w*(?:IO|Reader)\w*/.test(t), key = /\bKeyError\b/.test(t);
    ctx.prog.forEach(function (F) { F.L.forEach(function (L, i) {
      var m = mask(L, ctx.lang), k;
      function put(p, d, n, c) { var x = replaceLine(p, d, F, i + 1, n, c); if (x) out.push(x); }
      if (py && asText) put("type", "`load` reads a file; a text goes to `loads`", L.replace(/\b(json|pickle|marshal|tomllib|toml)\.load\(/g, "$1.loads("), 0.4);
      if (py && asFile) put("type", "`loads` reads a text; a file goes to `load`", L.replace(/\b(json|pickle|marshal|tomllib|toml)\.loads\(/g, "$1.load("), 0.4);
      /* sort() and reverse() change the list and give None: as a value, their twins are meant */
      if (py && !/^\s*[\w.]+\.(?:sort|reverse)\(.*\)\s*$/.test(m)) {
        if ((k = /([A-Za-z_][\w.]*)\.sort\(/.exec(m))) put("return", "`" + k[1] + ".sort()` gives None; `sorted` gives the list", L.slice(0, k.index) + "sorted(" + k[1] + (/^\s*\)/.test(m.slice(k.index + k[0].length)) ? "" : ", ") + L.slice(k.index + k[0].length), 0.5);
        if ((k = /([A-Za-z_][\w.]*)\.reverse\(\)/.exec(m))) put("return", "`" + k[1] + ".reverse()` gives None; `reversed` gives the list", L.slice(0, k.index) + "list(reversed(" + k[1] + "))" + L.slice(k.index + k[0].length), 0.5);
      }
      /* JavaScript sorts numbers as words unless it is told how */
      if (js && /\.sort\(\)/.test(m)) put("args", "numbers are sorted as numbers", L.replace(/\.sort\(\)/, ".sort((a, b) => a - b)"), 0.9);
      /* a key that is not there: get() gives None instead of ending the program */
      if (py && key) { var at = /([A-Za-z_][\w.]*)\[((?:"[^"]*"|'[^']*'|[A-Za-z_]\w*))\](?!\s*(?:[-+*\/%|&^]|\/\/|\*\*)?=(?!=))/g; while ((k = at.exec(L))) put("null-guard", "`" + k[1] + ".get(" + k[2] + ")` for a key that may not be there", L.slice(0, k.index) + k[1] + ".get(" + k[2] + ")" + L.slice(k.index + k[0].length), 0.9); }
    }); });
    return out;
  }
  /* a conversion call that changes what a value is: drop it */
  function unwrapPatterns(F, n, lang) {
    var s = F.L[n - 1], m = mask(s, lang), out = [], re = /\b(String|Number|parseInt|parseFloat|str|int|float|tostring|tonumber|Integer|Float)\(([^()]*)\)/g, k;
    while ((k = re.exec(m))) { var c = replaceLine("type", "`" + k[1] + "(...)` removed", F, n, s.slice(0, k.index) + s.substr(k.index + k[1].length + 1, k[2].length) + s.slice(k.index + k[0].length)); if (c) out.push(c); }
    return out;
  }
  /* a name used exactly once that is one typo away from a name used often: almost always a misspelling (bash and
     Python create the misspelled variable silently, so there is no error to name it) */
  function lonePatterns(ctx) {
    var cnt = Object.create(null), where = Object.create(null), out = [];
    ctx.prog.forEach(function (F) { F.L.forEach(function (t, i) { idsIn(mask(t, ctx.lang), ctx.lang).forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; where[x] = { F: F, i: i }; }); }); });
    var many = Object.keys(cnt).filter(function (x) { return cnt[x] >= 2 && x.length >= 3; });
    Object.keys(cnt).forEach(function (x) {
      if (cnt[x] !== 1 || x.length < 4) return;
      var near = many.filter(function (y) { return Math.abs(y.length - x.length) <= 1 && dist(x, y) === 1; });
      if (near.length !== 1) return;
      var w = where[x], t = w.F.L[w.i], re = new RegExp("(^|[^\\w" + (ctx.lang === "bash" ? "" : "$") + "])" + esc(x) + "(?![\\w$])");
      var c = replaceLine("undefined-name", "`" + x + "` (used once) renamed to `" + near[0] + "`", w.F, w.i + 1, t.replace(re, "$1" + near[0]));
      if (c) out.push(c);
    });
    return out.slice(0, 4);
  }
  function widenPatterns(F, n, lang) {
    var s = F.L[n - 1], out = [], pairs = { c: [[/\bunsigned int\b|\bunsigned\b(?! long)/, "unsigned long long"], [/\bint\b(?! main)/, "long long"], [/\blong\b(?! long)/, "long long"]],
      go: [[/\bint32\b/, "int64"], [/\bint\b/, "int64"], [/\buint32\b/, "uint64"]], rust: [[/\bi32\b/, "i64"], [/\bu32\b/, "u64"], [/\busize\b/, "u64"]] };
    pairs.cpp = pairs.c;
    (pairs[lang] || []).forEach(function (p) { var x = replaceLine("widen", "integer type widened", F, n, s.replace(p[0], p[1]), 1.5); if (x) out.push(x); });
    return out;
  }
  /* ingredients from a sibling: a function with the same name stem elsewhere in the program (a copy of the same code)
     whose lines differ from the suspect function only in a few places; those hunks are copied over */
  function donorPatterns(ctx, F, fn) {
    if (!fn || fn.top || !/_/.test(fn.name)) return [];
    var stem = fn.name.slice(0, fn.name.lastIndexOf("_")), suf = fn.name.slice(fn.name.lastIndexOf("_")), out = [];
    var mine = F.L.slice(fn.a - 1, fn.b), norm = function (t, sf) { return t.replace(new RegExp(esc(sf) + "\\b", "g"), "\u0002").replace(/\d+/g, "#").trim(); };
    var sibs = [];
    ctx.prog.forEach(function (G) { functions(G, ctx.lang).forEach(function (g) { if (g !== fn && g.name.lastIndexOf("_") > 0 && g.name.slice(0, g.name.lastIndexOf("_")) === stem) sibs.push({ G: G, g: g }); }); });
    sibs.slice(0, 3).forEach(function (sb) {
      var gsuf = sb.g.name.slice(sb.g.name.lastIndexOf("_")), theirs = sb.G.L.slice(sb.g.a - 1, sb.g.b);
      var A = mine.map(function (t) { return norm(t, suf); }), B = theirs.map(function (t) { return norm(t, gsuf); });
      var hunks = diffHunks(A, B); if (!hunks.length || hunks.length > 3) return;
      hunks.forEach(function (h) {
        var ins = theirs.slice(h.c, h.d).map(function (t, j) {
          var u = t.replace(new RegExp(esc(gsuf) + "\\b", "g"), suf), tgt = mine[h.a + j];
          /* the sibling's own constants are kept only where the suspect line has a different number of them */
          if (tgt != null) { var na = tgt.match(/\d+/g) || [], nb = u.match(/\d+/g) || []; if (na.length === nb.length) { var q = 0; u = u.replace(/\d+/g, function () { return na[q++]; }); } }
          return u;
        });
        var c = cand("donor", "lines " + (fn.a + h.a) + (h.b - h.a > 1 ? "-" + (fn.a + h.b - 1) : "") + " taken from " + sb.g.name, F, fn.a + h.a, h.b - h.a, ins, 0.9);
        if (h.b - h.a !== ins.length || ins.some(function (t, j) { return t !== mine[h.a + j]; })) out.push(c);
      });
    });
    return out;
  }
  function diffHunks(A, B) {
    var n = A.length, m = B.length, d = [], i, j;
    if (n * m > 250000) return [];
    for (i = 0; i <= n; i++) { d[i] = new Array(m + 1).fill(0); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) d[i][j] = A[i] === B[j] ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
    var out = [], cur = null; i = 0; j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) { if (cur) { out.push(cur); cur = null; } i++; j++; continue; }
      if (!cur) cur = { a: i, b: i, c: j, d: j };
      if (j < m && (i >= n || d[i][j + 1] >= d[i + 1][j])) { j++; cur.d = j; } else { i++; cur.b = i; }
    }
    if (cur) out.push(cur);
    return out;
  }

  /* ---------- one change, in one form for templates, models, cards and lessons ---------- */
  /* the changed region of the first file that changed: common lines cut from both ends */
  function change(before, after) {
    var byPath = Object.create(null); (after || []).forEach(function (f) { byPath[f.path] = String(f.text); });
    for (var i = 0; i < (before || []).length; i++) {
      var f = before[i], t = String(f.text != null ? f.text : f.broken || ""), a = t.split("\n"), b = (f.path in byPath ? byPath[f.path] : t).split("\n");
      var s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
      if (s === a.length && s === b.length) continue;
      var ea = a.length - 1, eb = b.length - 1; while (ea >= s && eb >= s && a[ea] === b[eb]) { ea--; eb--; }
      return { file: f.path, line: s + 1, lines: [s + 1, Math.max(s + 1, ea + 1)], wrong: a.slice(s, ea + 1).slice(0, 200).join("\n"), fixed: b.slice(s, eb + 1).slice(0, 200).join("\n") };
    }
    return null;
  }
  function changeKey(wrong, fixed) {
    var n = function (t) { return String(t).split("\n").map(function (l) { var ind = /^[ \t]*/.exec(l)[0]; return l.trim() ? ind + l.trim().replace(/\s+/g, " ") : ""; }).filter(Boolean).join("\n"); };
    var w = n(wrong), f = n(fixed);
    return w === f ? "" : w + "\u0001" + f;   /* "": nothing that counts changed (spacing inside a line, blank lines) */
  }
  /* a lesson that only put lines in does not say where: the same line may be right in another place, so it blocks nothing */
  function lessonKeys(lessons, lang) {
    var out = Object.create(null);
    (lessons || []).forEach(function (l) { if (l && l.kind === "lesson" && l.lang === lang && l.tried != null) { var k = l.wrong ? changeKey(l.wrong, l.tried) : ""; if (k) out[k] = 1; } });
    return out;
  }

  /* ---------- candidates ---------- */
  /* ---------- learning (2.6.24): every Sandbox run of a template updates a Beta(wins + 1, losses + 1) estimate per
     language, error class and pattern; the generic templates are ranked by it (posterior mean against the 0.5 prior), so
     the patterns that keep fixing a kind of error move up and the ones that never do sink, for every error class. A
     progress run (the program really got further, see progress()) counts as half a win. Stored in localStorage, so it
     grows across runs. Why here and not in Core: these are this phone's ranking statistics, written on every Sandbox run
     (hundreds an hour) and read for every candidate; Core holds the knowledge they are learned from (proven cards) and
     seeds them, so nothing is kept twice: a card this phone proved itself is marked counted() and never seeded again. ---------- */
  var PRI_KEY = "meridian-repair-priors", pri = null;
  function priors() {
    if (pri) return pri;
    try { pri = JSON.parse((W.localStorage && W.localStorage.getItem(PRI_KEY)) || "{}") || {}; } catch (e) { pri = {}; }
    return pri;
  }
  function savePriors() { try { if (W.localStorage) W.localStorage.setItem(PRI_KEY, JSON.stringify(priors())); } catch (e) { } }
  function errClass(error) {
    var t = plain((error && error.text) || "");
    if (isDiff(error)) return "diff";
    if (isSyntax(t)) return "syntax";
    if (/timed out/i.test(t)) return "timeout";
    if (/not defined|undeclared|was not declared|cannot find symbol|Unresolved reference|NameError|ReferenceError|undefined (reference|variable|name)/i.test(t)) return "name";
    if (/ModuleNotFound|No module|cannot find module|No such file|import|include|package [\w.\/]+ is not in (?:GOROOT|std)/i.test(t)) return "import";
    if (/TypeError|type mismatch|incompatible|invalid operands|cannot convert|makes (?:pointer|integer) from/i.test(t)) return "type";
    return "crash";
  }
  function patBase(p) { return String(p || "").split(/[+:(]/)[0]; }
  function learnedWeight(lang, cls, pattern) {
    var st = (priors()[lang + "|" + cls] || {})[patBase(pattern)];
    return st ? 2 * (st[0] + 1) / (st[1] + 2) : 1;   /* posterior mean / prior mean: 1 = nothing learned yet */
  }
  function learn(lang, cls, pattern, gain) {
    var p = priors(), k = lang + "|" + cls, m = p[k] = p[k] || {}, b = patBase(pattern), st = m[b] = m[b] || [0, 0];
    st[0] += gain; st[1] += 1;
    if (st[1] > 400) { st[0] *= 0.5; st[1] *= 0.5; }   /* old evidence fades, so the ranking follows the cases of now */
  }
  /* ---------- cards (2.6.26): Core's proven fixes go into the search two ways. Replay: a card's wrong line whose shape
     (numbers masked, spaces collapsed) matches a line here gets the card's change applied to it, tried first. Seed: each
     card a template proved counts once as a win for its patterns in its error class, so the ranking starts from what the
     library knows, not from zero. ---------- */
  function shapeLine(t) { return String(t).replace(/\d+(\.\d+)?/g, "#").replace(/\s+/g, " ").trim(); }
  function toks(t) { return String(t).match(/\w+|\s+|[^\s\w]+/g) || []; }
  function replayPatterns(ctx, cards) {
    var out = [];
    (cards || []).forEach(function (card) {
      if (!card || card.lang !== ctx.lang || card.wrong == null || card.fixed == null) return;
      var w = String(card.wrong).split("\n"), f = String(card.fixed).split("\n");
      if (w.length !== f.length || w.length > 6) return;
      w.forEach(function (wl, k) {
        var fl = f[k]; if (wl === fl || !wl.trim()) return;
        var tw = toks(wl), tf = toks(fl), a = 0, z = 0;
        while (a < tw.length && a < tf.length && tw[a] === tf[a]) a++;
        while (z < tw.length - a && z < tf.length - a && tw[tw.length - 1 - z] === tf[tf.length - 1 - z]) z++;
        var key = shapeLine(wl);
        ctx.prog.forEach(function (F) {
          F.L.forEach(function (L, i) {
            if (shapeLine(L) !== key) return;
            var tl = toks(L.trim()), lead = indentOf(L); if (tl.length !== toks(wl.trim()).length) return;
            var tw2 = toks(wl.trim()), a2 = a - (toks(wl).length - tw2.length);   /* the same span, measured without the indent */
            if (a2 < 0) return;
            var text = lead + tl.slice(0, a2).concat(tf.slice(a, tf.length - z), tl.slice(tl.length - z)).join("");
            var c = replaceLine("replay", "the change of card " + (card.id || "?") + " (" + short(wl) + " -> " + short(fl) + ")", F, i + 1, text, 0.5);
            if (c) out.push(c);
          });
        });
      });
    });
    return out;
  }
  /* a card this phone made from its own runs (already learned run by run): never seeded on top */
  function counted(id) {
    if (!id) return;
    var p = priors(), done = p.__cards = p.__cards || {}; done[id] = 1; savePriors();
  }
  function seedFromCards(cards) {
    var p = priors(), done = p.__cards = p.__cards || {}, n = 0;
    (cards || []).forEach(function (card) {
      var via = String((card && card.tools && card.tools.repair) || ""), id = card && card.id;
      if (!id || done[id] || via.indexOf("template:") !== 0) return;
      done[id] = 1; n++;
      var cls = errClass({ text: (card.error && card.error.text) || "" });
      via.slice(9).split("+").forEach(function (pat) { learn(card.lang, cls, pat, 1); });
    });
    var ids = Object.keys(done); if (ids.length > 2000) ids.slice(0, ids.length - 2000).forEach(function (k) { delete done[k]; });
    return n;
  }
  /* Core runs the Fixer's tested engine for every app (fixer.candidates: fixer/template-repair FixerEngine, the same engine,
     held equal by the same-as-old tests). This page's own copy runs only when Core cannot be reached (an app on its own)
     or the case is too big for one call to Core. */
  function coreCandidates(caseLike, error) {
    try {
      var d = W.MeridianData;
      if (!d || typeof d.call !== "function") return null;
      var req = JSON.stringify({ "case": caseLike, error: error || {}, priors: priors() });
      if (req.length > 300000 && unescape(encodeURIComponent(req)).length > 900000) return null;   /* bytes, as the bridge counts them */
      var o = JSON.parse(d.call("fixer.candidates", req) || "null");
      return o && o.ok === true && Array.isArray(o.candidates) ? o.candidates : null;
    } catch (e) { return null; }
  }
  /* circle: nothing (all of it), "reader" (what the error says, then the patterns) or "prober" (every part of the program
     turned over, see meridian-prober.js, without a look at first aid). The two circles are the two sides of a duel. */
  function candidates(caseLike, error, circle) {
    var first = circle === "prober" ? aid(API.probe, caseLike, error) : aid(API.firstAid, caseLike, error), own = circle === "prober" ? [] : coreCandidates(caseLike, error) || ownCandidates(caseLike, error);
    var forms = circle === "prober" ? [] : aid(API.forms, caseLike, error), loose = forms.loose || [];
    if (loose.length && (isSyntax(String((error && error.text) || "")) || error && /build/.test(String(error.phase || "")))) { own = own.concat(loose); loose = []; }
    if (loose.length) { var mixed = [], w = Object.create(null); localize(caseLike, error || {}).forEach(function (h) { w[h.file + ":" + h.line] = h.w; }); loose = loose.map(function (c, n) { return { c: c, n: n, w: w[c.file + ":" + c.line] || 0 }; }).sort(function (a, b) { return b.w - a.w || a.n - b.n; }).map(function (x) { return x.c; });
       for (var i = 0; i < Math.max(own.length, loose.length); i++) { if (i < loose.length) mixed.push(loose[i]); if (i < own.length) mixed.push(own[i]); } own = mixed; }   /* forms that right programs have too: in turn with the patterns */
    var was = Object.create(null); (caseLike.files || []).forEach(function (f) { was[f.path] = String(f.broken == null ? f.text || "" : f.broken).split("\n"); });
    return ahead(forms.concat(first), own.concat(circle ? [] : aid(API.probe, caseLike, error)).filter(function (c) { return !senseless(c, was[c.file]); }));
  }
  /* changes that can only fail, so no run is spent on them: a loop that reads turned round, a minus beside a text, a name cut out of the middle of a type */
  function senseless(c, old) {
    var f = c.files.filter(function (x) { return x.path === c.file; })[0]; if (!f || !old) return false; var a = old[c.line - 1] || "", b = f.text.split("\n")[c.line - 1] || "";
    if (/\bfor !\(|\bwhile ! ?(?:\(|(?:IFS=\S* )?read\b)/.test(b) && !/\bfor !\(|\bwhile !/.test(a) && /range|read|scanf|getline|cin|Scan|each| in /.test(a)) return true;
    if (/\bwhile\b.*(?:readLine|scanf|fgets|getline|\bcin\b|\bread\b|\.Scan\()/.test(a) && /^(?:operator|invert)/.test(c.pattern)) return true;
    if (/["'`)] - |- ["'`]/.test(b) && /["'`] \+ |\+ ["'`]/.test(a) && a.replace(/\+/g, "-") === b.replace(/\+/g, "-") && (b.match(/["'`] - |- ["'`]/g) || []).length > (a.match(/["'`] - |- ["'`]/g) || []).length) return true;
    if (/^args/.test(c.pattern) && /[(,]\s*(?:const )?[\w:.]+>+[&*\s,)]/.test(b) && !/[(,]\s*(?:const )?[\w:.]+>+[&*\s,)]/.test(a)) return true;
    return false;
  }
  /* the forms of a whole program (meridian-forms.js) and first aid (meridian-firstaid.js) before the patterns, here and with Core's list alike; the same program is not tried twice */
  function ahead(first, rest) { var seen = Object.create(null); return first.concat(rest).filter(function (c) { var k = c.files.map(function (f) { return f.text; }).join("\u0000"); if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, MAX_CANDS); }
  function aid(from, caseLike, error) {
    if (typeof from !== "function") return [];
    try {
      var prog = progOf(caseLike), lang = caseLike.lang, text = String((error && error.text) || ""), failed = lessonKeys(caseLike.lessons, lang), byFile = Object.create(null); if (!FAM[lang] || !prog.length) return [];
      prog.forEach(function (F) { byFile[F.path] = F; });
      var d = isDiff(error), dm = /\nexpected: ([^\n]*)[\s\S]*?\ngot: +([^\n]*)/.exec(text), want = null, got = null;
      if (d) { want = dm ? dm[1] : String(caseLike.expect || "").split("\n")[0]; got = dm ? dm[2] : ""; if (got === "(end of output)") got = ""; }
      else if (caseLike.expect != null) want = String(caseLike.expect).split("\n").filter(Boolean).pop();   /* the line it did not reach, as far as anyone can say */
      var ctx = { lang: lang, prog: prog, text: text, diff: d, want: want, got: got, slow: !!(error && (error.exit === 124 || /^timed out|Timed out/i.test(text))), first: locations(text, prog)[0] || null, file: function (p) { return byFile[p] || null; } };
      if (from === API.probe) ctx.ranked = localize(caseLike, error || {}, prog);
      var got2 = from(ctx), done = fit(got2); if (got2.loose) done.loose = fit(got2.loose); return done;
    } catch (e) { try { console.warn("this circle gave nothing: " + (e && e.stack || e)); } catch (x) { } return []; }
    function fit(list) { return list.filter(function (c) { var F = byFile[c.file]; return F && !failed[changeKey(F.L.slice(c.line - 1, c.line - 1 + c.del).join("\n"), c.ins.join("\n"))]; })
        .map(function (c) { return { file: c.file, line: c.line, desc: c.desc, pattern: c.pattern, files: applyEdit(prog, c) }; }); }
  }
  function ownCandidates(caseLike, error) {
    var prog = progOf(caseLike), lang = caseLike.lang, text = String((error && error.text) || ""), failed = lessonKeys(caseLike.lessons, lang);
    if (!FAM[lang] || !prog.length) return [];
    var ranked = localize(caseLike, error, prog), byFile = Object.create(null);
    prog.forEach(function (F) { byFile[F.path] = F; });
    var ctx = { lang: lang, prog: prog, text: text, ranked: ranked, first: locations(text, prog)[0] || null,
                file: function (p) { return byFile[p]; }, top: function (k) { return ranked.filter(function (h) { return h.w > 1; }).slice(0, k); } };
    var tier0 = replayPatterns(ctx, caseLike.cards);
    tier0 = tier0.concat(javaImports(ctx), namePatterns(ctx), importPatterns(ctx), textNumberPatterns(ctx));
    if (isSyntax(text) || (error && /build/.test(String(error.phase || "")))) tier0 = tier0.concat(syntaxPatterns(ctx));
    tier0 = tier0.concat(twinPatterns(ctx), nullPatterns(ctx), typePatterns(ctx), lonePatterns(ctx));
    if (isDiff(error) || /\b(0 rows|empty|EOF|no such file)/i.test(text)) tier0 = tier0.concat(closePatterns(ctx));
    /* generic templates, ordered by how suspicious the line is, then by pattern cost */
    var gen = [], doneFn = Object.create(null), cls = errClass(error);
    ranked.slice(0, 160).forEach(function (h) {
      var F = byFile[h.file], sc = scopeOf(F, h.line, lang), w = h.w;
      if (!doneFn[F.path + sc.a] && !sc.top) { doneFn[F.path + sc.a] = 1; donorPatterns(ctx, F, sc).forEach(function (c) { c._s = w * 1.3 / c.cost; gen.push(c); }); }
      if (/^\s*(#include|import |from |require|use |package |source )/.test(F.L[h.line - 1])) return;
      var line = [];
      [[operatorPatterns(F, h.line, lang), 1], [invertPatterns(F, h.line, lang), 0.9], [offByOnePatterns(F, h.line, lang), 0.8],
       [returnPatterns(F, h.line, lang, sc), 0.7], [argsPatterns(F, h.line, lang, sc), 0.85], [unwrapPatterns(F, h.line, lang), 0.95], [widenPatterns(F, h.line, lang), 0.4]].forEach(function (p) {
        p[0].forEach(function (c) { c._s = w * p[1] / c.cost; line.push(c); });
      });
      /* the 2nd, 3rd... candidate of one line counts less, so the budget reaches more lines (localization is rough) */
      line.forEach(function (c) { c._s *= learnedWeight(lang, cls, c.pattern); });
      line.sort(function (a, b) { return b._s - a._s; }).forEach(function (c, k) { c._s = c._s / (1 + 0.35 * k); gen.push(c); });
    });
    gen.sort(function (a, b) { return b._s - a._s; });
    var seen = Object.create(null), out = [];
    tier0.concat(gen).forEach(function (c) {
      if (!c || out.length >= MAX_CANDS) return;
      var F = byFile[c.file]; if (F && failed[changeKey(F.L.slice(c.line - 1, c.line - 1 + c.del).join("\n"), c.ins.join("\n"))]) return;   /* Core: it failed before */
      var files = applyEdit(prog, c), key = files.map(function (f) { return f.text; }).join("\u0000");
      if (seen[key]) return; seen[key] = 1;
      out.push({ file: c.file, line: c.line, desc: c.desc, pattern: c.pattern, files: files });
    });
    return out;
  }

  /* ---------- repair: verify candidates in the Sandbox, beam search over multi-fault progress ---------- */
  function budgetFor(c) {
    var lines = (c.files || []).reduce(function (n, f) { return n + String(f.broken || f.text || "").split("\n").length; }, 0), lang = c.lang;
    if (lang === "cpp" || lang === "rust" || lang === "go") return lines >= 5000 ? 8 : lines >= 2500 ? 14 : lines >= 1000 ? 24 : BUDGET;
    if (lang === "c" || lang === "typescript") return lines >= 5000 ? 20 : lines >= 2500 ? 30 : BUDGET;
    return lines <= 60 && /^(python|javascript|bash|ruby|lua|perl|php)$/.test(lang) ? 2 * BUDGET : BUDGET;   /* a small script runs in a blink */
  }
  /* the error a verify result shows, in the generator's shape, with the full stdout for the next localization */
  function errorFrom(v, expect) {
    var tool = v.phase === "build" ? "build" : "run";
    if (v.phase === "build") return { tool: tool, phase: "build", exit: v.exit, text: String(v.err || "") + String(v.out || ""), out: null };
    if (v.timedOut) return { tool: tool, exit: v.exit, text: "timed out\n" + String(v.err || ""), out: v.out };
    if (v.exit !== 0 && String(v.err || "").trim()) return { tool: tool, exit: v.exit, text: String(v.err), out: v.out };
    var a = String(expect).split("\n"), b = String(v.out || "").split("\n"), i = 0; while (i < a.length && a[i] === b[i]) i++;
    return { tool: v.exit === 0 ? "diff" : tool, exit: v.exit, out: v.out,
             text: (v.exit === 0 ? "exit 0, but " : "exit " + v.exit + ", ") + "stdout differs from the expected output at line " + (i + 1) + "\nexpected: " + (a[i] == null ? "(end of output)" : a[i]) + "\ngot:      " + (b[i] == null ? "(end of output)" : b[i]) };
  }
  /* How far a run got (2.6.31): { pass, cls: 0 does not build or parse, 1 crash or hang, 2 ran to its end; prefix: expected
     lines printed in order; sim: how near the first differing line is }. */
  function reach(v, expect) {
    var a = String(expect).split("\n"), b = String(v.out || "").split("\n"), k = 0;
    while (k < a.length && a[k] === b[k]) k++;
    var cls = v.pass ? 3 : v.phase === "build" || (v.exit !== 0 && isSyntax(String(v.err || ""))) ? 0 : v.timedOut || (v.exit !== 0 && String(v.err || "").trim()) ? 1 : 2;
    return { pass: !!v.pass, cls: cls, prefix: cls === 0 ? 0 : k, sim: cls === 0 || k >= a.length ? 0 : lineSim(a[k], b[k]) };
  }
  /* real progress from s to t: more of the expected output, or a build error gone, or the same failure at a later line
     (loc: where each error points; moved: the lines the change itself put in above it, which are no progress). Never: a crash or hang that became a wrong output with no more correct lines. */
  function progress(s, t, sLoc, tLoc, editLine, moved) {
    if (t.pass) return true;
    if (t.prefix > s.prefix) return true;
    if (t.prefix < s.prefix) return false;
    if (s.cls === 0 && t.cls > 0) return true;
    return t.cls === s.cls && t.cls < 2 && !!(sLoc && tLoc && sLoc.file === tLoc.file && tLoc.line - (tLoc.line > editLine ? moved || 0 : 0) > sLoc.line && tLoc.line !== editLine);
  }
  function linesOf(files, path) { return files.reduce(function (n, f) { return f.path === path ? String(f.text).split("\n").length : n; }, 0); }
  /* the order of equal progress: further output, then a later kind of failure, then a nearer first differing line */
  function better(t, s) { return !s || t.prefix - s.prefix || t.cls - s.cls || t.sim - s.sim; }
  /* 2.6.25: how close a wrong line is. Words that match count 1, a number counts by how near it is
     (1 - |a-b| / max(|a|, |b|, 1)) at half weight, and only an exact line reaches 1. It orders runs of equal progress. */
  function lineSim(x, y) {
    if (x === y) return 1;
    if (y == null) return 0;
    var ta = String(x).trim().split(/\s+/), tb = String(y).trim().split(/\s+/), m = 0, num = /^-?\d+(\.\d+)?$/;
    for (var j = 0; j < ta.length; j++) {
      var p = ta[j], q = tb[j];
      if (q == null) continue;
      if (p === q) m += 1;
      else if (num.test(p) && num.test(q)) { var u = Number(p), w = Number(q); if (isFinite(u) && isFinite(w)) m += 0.5 * (1 - Math.min(1, Math.abs(u - w) / Math.max(Math.abs(u), Math.abs(w), 1))); }
    }
    return 0.9 * m / Math.max(ta.length, tb.length);
  }
  function firstLoc(err, prog) { var l = locations(String(err.text || ""), prog)[0]; return l ? { file: l.file, line: l.line } : null; }

  /* one run of a case with these files (null: as it is), by the run engine (run.code): { pass, diff, exit, out, err, ms,
     timedOut, phase, unsure, error }. pass "exit" in the case: exit 0 is the pass, else stdout must be expect, byte for byte */
  function check(caseObj, files, o) {
    var c = caseObj || {}, rn = c.run || {}, by = Object.create(null);
    (files || []).forEach(function (f) { if (f && f.path != null) by[String(f.path)] = String(f.text == null ? "" : f.text); });
    return W.MeridianEngines.code({ lang: c.lang, files: (c.files || []).map(function (f) { return { path: f.path, text: f.path in by ? by[f.path] : String(f.broken == null ? "" : f.broken) }; }),
      build: rn.build, cmd: rn.cmd, expect: c.pass === "exit" ? null : String(c.expect == null ? "" : c.expect), limit: rn.timeoutS, buildLimit: rn.buildTimeoutS, memMB: rn.memMB }, { from: "fixer", signal: o && o.signal })
      .then(function (r) { r.diff = r.pass ? "" : r.why; return r; });
  }
  /* many versions of a case at once: [{ n, pass, diff, .. as check }] in order; one that was still running when another passed
     is not among them. An engine that takes no tries is asked for each */
  function checkMany(caseObj, list, o) {
    var c = caseObj || {}, rn = c.run || {}, start = (c.files || []).map(function (f) { return { path: f.path, text: String(f.broken == null ? "" : f.broken) }; }), was = Object.create(null);
    if (list.length < 2) return check(c, list[0], o).then(function (v) { v.n = 0; return [v]; });
    start.forEach(function (f) { was[f.path] = f.text; });
    return W.MeridianEngines.code({ lang: c.lang, files: start, tries: list.map(function (files) { return files.filter(function (f) { return f.text !== was[f.path]; }); }),
      build: rn.build, cmd: rn.cmd, expect: c.pass === "exit" ? null : String(c.expect == null ? "" : c.expect), limit: rn.timeoutS, buildLimit: rn.buildTimeoutS, memMB: rn.memMB }, { from: "fixer", signal: o && o.signal }).then(function (r) {
      if (r.error) return [{ n: 0, pass: false, error: r.error }];
      if (Array.isArray(r.tried)) return r.tried.map(function (x) { x.diff = x.pass ? "" : x.why; x.unsure = !!x.unsure; return x; });
      return list.reduce(function (p, files, n) { return p.then(function (got) { return got.some(function (x) { return x.pass || x.error; }) ? got : check(c, files, o).then(function (v) { v.n = n; return got.concat([v]); }); }); }, Promise.resolve([]));
    });
  }
  var TOGETHER = 6;   /* versions handed over at once: enough to fill the phone's cores twice, few enough to learn from between */
  function repair(caseObj, opts) {
    opts = opts || {};
    var t0 = Date.now();
    if (!W.MeridianEngines.has("run", "code")) return Promise.resolve({ ok: false, files: null, tries: 0, pattern: "", error: "The Sandbox is not in this app." });
    var budget = Math.max(1, Number(opts.budget) || budgetFor(caseObj)), onTry = typeof opts.onTry === "function" ? opts.onTry : function () { };
    var stopped = typeof opts.stop === "function" ? opts.stop : function () { return false; };
    var deep = Number(opts.depth) || DEPTH, own = caseObj.run && caseObj.run.timeoutS;
    if (opts.cards && opts.cards.length) seedFromCards(opts.cards);
    var expect = String(caseObj.expect == null ? "" : caseObj.expect);
    var start = (caseObj.files || []).map(function (f) { return { path: f.path, text: String(f.broken == null ? "" : f.broken) }; });
    var tries = 0, seen = Object.create(null), win = null, fatal = null, frontier = [], best = null;   /* best: the furthest real progress of a failed run */
    seen[start.map(function (f) { return f.text; }).join("\u0000")] = 1;
    (opts.not || []).forEach(function (files) { seen[files.map(function (f) { return f.text; }).join("\u0000")] = 1; });   /* what the other side of a duel already has */
    var locked = Array.isArray(opts.locked) ? opts.locked.map(String) : [], startText = Object.create(null);
    start.forEach(function (f) { startText[f.path] = f.text; });

    function explore(st, depth, cap) {
      var list = candidates({ lang: caseObj.lang, files: st.files, expect: expect, cards: opts.cards, lessons: opts.lessons }, st.error, opts.circle).filter(function (c) {
        var k = c.files.map(function (f) { return f.text; }).join("\u0000"); if (seen[k]) return false; seen[k] = 1;
        /* 3.0.20 opts.locked: a candidate that changes a locked file (a locked test) is never run */
        if (locked.length && c.files.some(function (f) { return locked.indexOf(f.path) >= 0 && f.text !== startText[f.path]; })) return false;
        return true;
      });
      var idx = 0, used = 0, found = [];
      return pump();
      function pump() {
        /* a level keeps going after it finds progress (the real fix may be further down its list), but once it has some
           it leaves 40% of the budget to the next level */
        var last = found.length && depth < deep ? Math.floor(budget * 0.6) : budget, k = Math.min(TOGETHER, list.length - idx, last - tries, cap - used);
        if (win || fatal || stopped() || k < 1) return Promise.resolve(found);
        var part = list.slice(idx, idx + k), first = tries; idx += k; tries += k; used += k;
        /* opts.limit: seconds a version may take, once it is known what the right program needs */
        var lim = typeof opts.limit === "function" ? opts.limit() : 0, cs = lim && (!own || lim < own) ? Object.assign({}, caseObj, { run: Object.assign({}, caseObj.run, { timeoutS: lim }) }) : caseObj;
        return checkMany(cs, part.map(function (c) { return c.files; })).then(function (vs) { if (vs.some(function (v) { return v.pass; })) tries = first + 1 + vs.reduce(function (n, v) { return Math.max(n, v.n); }, 0); vs.forEach(function (v) { if (!fatal) hear(part[v.n], v, first + v.n + 1); }); },
          function (e) { fatal = String(e && e.message || e); }).then(pump);
      }
      function hear(c, v, n) {
        if (v && v.error) { fatal = v.error; return; }
        var sc = reach(v, expect), err = sc.pass ? null : errorFrom(v, expect), loc = err ? firstLoc(err, progOf({ files: c.files })) : null;
        var prog = progress(st.s, sc, st.loc, loc, c.line, loc && loc.file === c.file ? linesOf(c.files, c.file) - linesOf(st.files, c.file) : 0);
        learn(caseObj.lang, errClass(st.error), c.pattern, v.pass ? 1 : prog ? 0.5 : 0);
        onTry({ n: n, of: budget, depth: depth, pattern: c.pattern, desc: c.desc, file: c.file, line: c.line, pass: !!v.pass, progress: prog && !v.pass, diff: v.diff || "", ms: v.ms || 0 });
        if (v.pass) { if (!win) win = { files: c.files, pattern: st.chain.concat([c.pattern]).join("+"), desc: (st.descs || []).concat([c.desc]).join("; "), depth: depth }; return; }
        if (!prog) return;
        var at = { files: c.files, error: err, s: sc, loc: loc, chain: st.chain.concat([c.pattern]), descs: (st.descs || []).concat([c.desc]) };
        if (better(sc, best && best.s) > 0) best = at;
        if (depth < deep) found.push(at);
      }
    }
    function level(depth) {
      if (win || fatal || stopped() || tries >= budget || !frontier.length || depth > deep) return Promise.resolve();
      var next = [], i = 0;
      function one() {
        if (i >= frontier.length || win || fatal) return Promise.resolve();
        var st = frontier[i++], left = budget - tries, cap = Math.ceil(left / (frontier.length - i + 1));
        return explore(st, depth, cap).then(function (f) { next = next.concat(f); return one(); });
      }
      return one().then(function () {
        frontier = next.sort(function (a, b) { return better(b.s, a.s); }).slice(0, BEAM);
        return level(depth + 1);
      });
    }
    /* one baseline run of the broken program: the real score to beat and its whole stdout (the case's error text has
       only the first differing line), so "progress" on a multi-fault case is measured, not guessed */
    return check(caseObj, start).then(function (v) {
      tries++;
      if (v && v.error) { fatal = v.error; return; }
      if (v.pass) { fatal = "The broken program already passes; nothing to repair."; return; }
      var err = Object.assign({}, typeof caseObj.error === "string" && caseObj.error ? { text: caseObj.error } : caseObj.error || errorFrom(v, expect), { out: v.out, phase: v.phase });
      frontier = [{ files: start, error: err, s: reach(v, expect), loc: firstLoc(err, progOf({ files: start })), chain: [] }];
      return level(1);
    }, function (e) { fatal = String(e && e.message || e); }).then(function () {
      savePriors();
      var ms = Date.now() - t0;
      if (win) return { ok: true, files: win.files, tries: tries, pattern: win.pattern, desc: win.desc, depth: win.depth, ms: ms };
      /* 2.6.22: no full fix, but how far the templates really got (a build error fixed, one of three faults gone): the
         models start from there. Only real progress counts (2.6.31); without any, best is null and they get the original. */
      return { ok: false, files: null, tries: tries, pattern: "", ms: ms, error: fatal || "", best: !fatal && best ? best : null };
    });
  }

  /* ---------- the skill tree (2.6.27): which Code Master skills a fix uses. The kind of error gives the main skill, the
     language and the patterns that fixed it add theirs; surgical editing, the debugging method and the self-learning loop
     are in every fix. One map for the cards, the router and the counters. ---------- */
  var SK_LANG = { python: "L-11", c: "L-12", cpp: "L-12", javascript: "L-13", typescript: "L-13", rust: "L-14", go: "L-14", bash: "L-05", lua: "L-10", ruby: "L-10", java: "L-25", kotlin: "L-25" };
  var SK_CLS = { diff: "L-16", crash: "L-17", import: "L-07", type: "L-22", timeout: "L-20" };
  var SK_PAT = { "off-by-one": "L-08", operator: "L-08", invert: "L-08", "return": "L-08", args: "L-08", widen: "L-09", "null-guard": "L-21", donor: "L-18",
                 replay: "L-32", "missing-import": "L-07", "undefined-name": "L-10", type: "L-22", syntax: "L-10", close: "L-26" };
  function skillsFor(lang, cls, via) {
    var list = [SK_CLS[cls] || SK_LANG[lang] || "L-16", SK_LANG[lang]];
    String(via || "").replace(/^(template|model):/, "").split("+").forEach(function (p) { list.push(SK_PAT[patBase(p)]); });
    list.push("L-03", "L-16", "L-32");
    return list.filter(function (x, i) { return x && list.indexOf(x) === i; });
  }
  /* what the templates learned: [{ lang, cls, pattern, wins, runs, rate }] best first */
  function learned() {
    var p = priors(), out = [];
    Object.keys(p).forEach(function (k) { var a = k.split("|"); if (a.length !== 2) return; Object.keys(p[k]).forEach(function (b) { var st = p[k][b]; out.push({ lang: a[0], cls: a[1], pattern: b, wins: st[0], runs: st[1], rate: (st[0] + 1) / (st[1] + 2) }); }); });
    return out.sort(function (x, y) { return y.rate - x.rate || y.runs - x.runs; });
  }

  function proposeMined(cards) {
    if (!W.MeridianStruct) return null;
    var m = W.MeridianStruct.mineTemplates(cards || []);
    return m.length ? { kind: "mined-template", template: m[0].template, covered: m[0].covered, status: "proposed" } : null;
  }
  function acceptMined(entry, ok) {
    if (!entry) return null;
    entry.status = ok ? "accepted" : "rejected";
    if (!ok) entry.reason = "regression";
    return entry;
  }
  function applyOchiai(ranked, coverage) {
    if (!W.MeridianStruct || !coverage || !coverage.totalFailed) return ranked;
    return ranked.map(function (h) {
      var k = h.file + ":" + h.line;
      var f = (coverage.failed && coverage.failed[k]) || 0;
      var p = (coverage.passed && coverage.passed[k]) || 0;
      var o = W.MeridianStruct.ochiai(f, p, coverage.totalFailed);
      return { file: h.file, line: h.line, w: h.w * (1 + o) };
    }).sort(function (a, b) { return b.w - a.w; });
  }
  function regressionOk(results) {
    if (!results || !results.length) return true;
    return results.every(function (r) { return r && r.pass; });
  }
  var API = { read: { locations: locations, namesIn: namesIn, suggestions: suggestions, missingModule: missingModule }, candidates: candidates, repair: repair, check: check, checkMany: checkMany, localize: localize, budgetFor: budgetFor, learned: learned, skillsFor: skillsFor, errClass: errClass,
              change: change, changeKey: changeKey, lessonKeys: lessonKeys, counted: counted, _errorFrom: errorFrom,
              _kit: { dist: dist, keyword: keyword, localize: localize, mask: mask, scopeOf: scopeOf, esc: esc, cand: cand, nearest: nearest, isSyntax: isSyntax } };
  if (W.MeridianStruct) {
    API.similarity = W.MeridianStruct.similarity;
    API.mineTemplates = W.MeridianStruct.mineTemplates;
    API.ochiai = W.MeridianStruct.ochiai;
    API.rankCards = W.MeridianStruct.rankCards;
    API.topSimilar = W.MeridianStruct.topSimilar;
    API.proposeMined = proposeMined;
    API.acceptMined = acceptMined;
    API.applyOchiai = applyOchiai;
    API.regressionOk = regressionOk;
  } else if (W.MeridianStart && Array.isArray(W.MeridianStart.failed) && W.document) {
    /* 3.0.30: in the app the structural layer must be there (index.html loads meridian-struct.js first); without it the
       ranking, mined templates and Ochiai are off, so it is said (Core's roster) instead of being skipped quietly */
    W.MeridianStart.failed.push("meridian-struct.js: not loaded before meridian-repair.js (ranking and mined fixes are off)");
  }
  W.MeridianRepair = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
