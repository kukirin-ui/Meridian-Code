/* MERIDIAN_FIRSTAID  meridian-firstaid.js: what an experienced programmer changes first, read from the error itself.
   The repair loop (meridian-repair.js) tries these before its own patterns; like every candidate, each one counts only when
   the program then runs and prints what it should. Nothing here decides that a program is fixed.
     told      what the compiler or interpreter says to write: rustc's help, a header or module it names, "did you mean"
     habits    another language's words (push in Python, True in JavaScript, && in Python, print without brackets)
     missing   a return, an await, self, an import, a first value, an f before a text with {name}, a step in a loop
     values    a number read as text, a whole-number division, a default that is shared, a format that does not fit
   What only one language knows is with its expert (meridian-experts.js).
   MeridianRepair.firstAid(ctx) -> candidates, the surest first. ctx is the repair engine's own: lang, prog, text, ranked, first. */
(function (W) {
  "use strict";
  var R = W.MeridianRepair; if (!R || !R._kit) return;
  var K = R._kit, mask = K.mask, scopeOf = K.scopeOf, esc = K.esc;

  function ind(s) { return /^[ \t]*/.exec(s)[0]; }
  function blank(s) { return !String(s).trim(); }
  function list(s) { return s.split(" "); }

  /* ---------- names that live somewhere: where to get them ---------- */
  var PY_FROM = { collections: "defaultdict Counter deque OrderedDict namedtuple", itertools: "permutations combinations product chain groupby accumulate count cycle islice", functools: "reduce lru_cache partial wraps",
    dataclasses: "dataclass field", datetime: "datetime date timedelta", random: "randint choice shuffle", math: "sqrt floor ceil pi gcd sin cos log factorial", typing: "List Dict Optional Tuple Set Any Union Callable", decimal: "Decimal",
    fractions: "Fraction", pathlib: "Path", enum: "Enum", abc: "ABC abstractmethod", copy: "deepcopy", statistics: "mean median stdev", heapq: "heappush heappop heapify", bisect: "bisect_left bisect_right insort", string: "ascii_lowercase ascii_uppercase digits", time: "sleep perf_counter" };
  var PY_MOD = list("math re os sys json random time datetime collections itertools functools string statistics copy operator heapq bisect typing textwrap pathlib subprocess shutil csv hashlib base64 urllib tempfile threading decimal fractions struct io argparse logging glob uuid sqlite3 calendar secrets inspect contextlib traceback");
  var GO_PKG = { fmt: "fmt", strings: "strings", strconv: "strconv", os: "os", sort: "sort", math: "math", bufio: "bufio", errors: "errors", bytes: "bytes", time: "time", io: "io", regexp: "regexp", unicode: "unicode", rand: "math/rand", json: "encoding/json", sync: "sync", filepath: "path/filepath", slices: "slices", maps: "maps", utf8: "unicode/utf8", log: "log", context: "context" };
  var CPP_IN = { vector: "vector", string: "string to_string getline stoi stol stod", map: "map multimap", unordered_map: "unordered_map", set: "set multiset", unordered_set: "unordered_set", algorithm: "sort max min reverse find count transform max_element min_element swap unique binary_search lower_bound upper_bound fill", iostream: "cout cin cerr endl", sstream: "stringstream ostringstream istringstream", numeric: "accumulate iota gcd lcm", cmath: "sqrt pow abs floor ceil round", utility: "pair make_pair move", memory: "unique_ptr shared_ptr make_unique make_shared", queue: "queue priority_queue", stack: "stack", deque: "deque", array: "array", functional: "function greater less", fstream: "ifstream ofstream fstream", iomanip: "setprecision setw setfill fixed", climits: "INT_MAX INT_MIN LONG_MAX", limits: "numeric_limits", tuple: "tuple make_tuple tie get", optional: "optional nullopt", cstdint: "int64_t uint64_t int32_t uint32_t uint8_t", stdexcept: "runtime_error invalid_argument out_of_range logic_error", cstring: "strlen strcpy strcmp memset memcpy", cstdio: "printf scanf puts" };
  var C_IN = { "stdio.h": "printf scanf puts putchar getchar fopen fclose fprintf fgets sprintf snprintf FILE stdin stdout stderr perror", "stdlib.h": "malloc free calloc realloc exit atoi atof strtol rand srand qsort abs system getenv", "string.h": "strlen strcpy strcmp strcat strncpy strncmp strchr strstr memset memcpy memcmp strdup strtok", "math.h": "sqrt pow floor ceil fabs sin cos tan log exp round fmod", "ctype.h": "isdigit isalpha toupper tolower isspace isalnum isupper islower", "stdbool.h": "bool true false", "stdint.h": "int64_t uint64_t int32_t uint32_t uint8_t int8_t uint16_t", "limits.h": "INT_MAX INT_MIN LONG_MAX UINT_MAX CHAR_BIT", "assert.h": "assert", "time.h": "time clock time_t CLOCKS_PER_SEC", "stddef.h": "size_t NULL ptrdiff_t", "unistd.h": "sleep usleep read write close" };
  var RS_USE = { HashMap: "std::collections::HashMap", HashSet: "std::collections::HashSet", BTreeMap: "std::collections::BTreeMap", BTreeSet: "std::collections::BTreeSet", VecDeque: "std::collections::VecDeque", BinaryHeap: "std::collections::BinaryHeap", Rc: "std::rc::Rc", RefCell: "std::cell::RefCell", Arc: "std::sync::Arc", Mutex: "std::sync::Mutex", Read: "std::io::Read", Write: "std::io::Write", BufRead: "std::io::BufRead", File: "std::fs::File", Ordering: "std::cmp::Ordering", Duration: "std::time::Duration", Instant: "std::time::Instant" };
  function home(map, name) { for (var h in map) if ((" " + map[h] + " ").indexOf(" " + name + " ") >= 0) return h; return null; }
  var CMDS = list("ls cat echo grep sed awk sort uniq head tail cut tr wc find xargs mkdir rmdir rm cp mv ln touch chmod chown tar gzip gunzip zip unzip curl wget git python3 python node npm make gcc clang date sleep printf seq tee diff which basename dirname readlink realpath stat du df ps kill env export read test expr bc jq ssh scp rsync md5sum sha256sum od xxd rev paste join comm split nl fold column pkg apt termux-open");

  /* another language's word for the same thing. "x" stands for what stands before the dot, "()" keeps the arguments */
  var WORDS = {
    python: { toUpperCase: "upper", toLowerCase: "lower", trim: "strip", trimStart: "lstrip", trimEnd: "rstrip", indexOf: "find", push: "append", add: "append", addAll: "extend", concat: "extend", charAt: "[]", substring: "[:]", length: "len", size: "len", includes: "in", contains: "in", has_key: "in", has: "in", iteritems: "items", itervalues: "values", iterkeys: "keys", replaceAll: "replace", splice: "pop", forEach: "", println: "" , uppercase: "upper", lowercase: "lower", startsWith: "startswith", endsWith: "endswith" },
    javascript: { append: "push", upper: "toUpperCase", lower: "toLowerCase", strip: "trim", lstrip: "trimStart", rstrip: "trimEnd", extend: "push", startswith: "startsWith", endswith: "endsWith", contains: "includes", add: "push", find_all: "filter", size: ".length", len: ".length", count: ".length", remove: "splice", items: "", each: "forEach", collect: "map", select: "filter", replace_all: "replaceAll", index: "indexOf", get: "[]" },
    ruby: { append: "push", toUpperCase: "upcase", upper: "upcase", toLowerCase: "downcase", lower: "downcase", trim: "strip", len: "length", includes: "include?", contains: "include?", has_key: "key?", forEach: "each", println: "puts" },
    java: { push: "add", append: "add", upper: "toUpperCase", lower: "toLowerCase", len: "length", strip: "trim", includes: "contains" }
  };
  WORDS.typescript = WORDS.javascript;

  function firstAid(ctx) {
    var out = [], lang = ctx.lang, prog = ctx.prog, text = String(ctx.text || ""), py = lang === "python", js = lang === "javascript" || lang === "typescript", c = lang === "c", cpp = lang === "cpp", sh = lang === "bash", go = lang === "go", rs = lang === "rust", java = lang === "java", rb = lang === "ruby";
    var diff = !!ctx.diff, want = ctx.want == null ? null : String(ctx.want), got = ctx.got == null ? null : String(ctx.got), slow = !!ctx.slow, m;

    /* a new text of a whole file as the smallest change */
    function put(pattern, desc, F, L, sure) {
      var a = 0, b = F.L.length, d = L.length; if (L.join("\n") === F.L.join("\n")) return;
      while (a < b && a < d && F.L[a] === L[a]) a++;
      while (b > a && d > a && F.L[b - 1] === L[d - 1]) { b--; d--; }
      var x = K.cand(pattern, desc, F, a + 1, b - a, L.slice(a, d)); x._sure = sure == null ? 5 : sure; x._n = out.length; out.push(x);
    }
    function line(pattern, desc, F, n, t, sure) { var L = F.L.slice(); L[n - 1] = t; put(pattern, desc, F, L, sure); }
    function insert(pattern, desc, F, at, rows, sure) { var L = F.L.slice(); L.splice.apply(L, [at - 1, 0].concat(rows)); put(pattern, desc, F, L, sure); }
    function eachLine(fn) { prog.forEach(function (F) { F.L.forEach(function (t, i) { if (!blank(t)) fn(F, i + 1, t, mask(t, lang)); }); }); }
    function here(fn) { if (!ctx.first) return; var F = ctx.file(ctx.first.file); if (F && F.L[ctx.first.line - 1] != null) fn(F, ctx.first.line, F.L[ctx.first.line - 1], mask(F.L[ctx.first.line - 1], lang)); }
    /* the last place the error names is where Python stopped */
    function lastPlace(fn) { var re = /File "([^"]+)", line (\d+)/g, k, l = null; while ((k = re.exec(text))) { var F = ctx.file(k[1]) || ctx.file(k[1].replace(/^.*\//, "")); if (F) l = [F, Number(k[2])]; } if (l && l[0].L[l[1] - 1] != null) fn(l[0], l[1], l[0].L[l[1] - 1], mask(l[0].L[l[1] - 1], lang)); else here(fn); }
    /* replace in the code of a line, never inside a text or a comment */
    function sub(t, re, to) { var k = mask(t, lang), r = new RegExp(re.source, re.flags.replace("g", "")), x = r.exec(k); if (!x) return t; var part = t.substr(x.index, x[0].length), y = r.exec(part); return t.slice(0, x.index) + (y ? part.replace(r, to) : part) + t.slice(x.index + x[0].length); }
    /* where a block that opens on line n ends (its last line), by its indentation */
    function blockEnd(F, n) { var w = ind(F.L[n - 1]).length, e = n; for (var i = n; i < F.L.length; i++) { if (blank(F.L[i])) continue; if (ind(F.L[i]).length <= w) break; e = i + 1; } return e; }
    function step(F, n) { var w = ind(F.L[n - 1]); for (var i = n; i < F.L.length; i++) if (!blank(F.L[i])) return ind(F.L[i]).length > w.length ? ind(F.L[i]) : w + (/^\t/.test(F.L.join("\n")) ? "\t" : py ? "    " : "  "); return w + (py ? "    " : "  "); }
    function importAt(F) { var at = 1; F.L.forEach(function (t, i) { if (py && /^(import|from)\s/.test(t) || py && i === 0 && /^#!|coding[:=]/.test(t) || (c || cpp) && /^\s*#\s*include/.test(t) || rs && /^use\s/.test(t) || js && /^import\s/.test(t)) at = i + 2; }); return at; }

    /* ===== told: the tool says what to write ===== */
    if (rs) rustHelp();
    if (go) goSays();
    if (c || cpp) headers();
    if (py) pythonNames();
    if (java) javaSays();
    if (js) jsSays();
    if (rb) rubySays();
    if (sh) shell();
    strings(); brackets(); commas(); habits(); foreignCalls(); pastTheEnd();
    if (py) pythonSays();
    methods();
    emptyResult(); numbers(); sharedDefault(); loops(); together(); fallback(); firstValue(); assignInTest();
    if (c || cpp) cRuntime();
    if (diff && got != null && !got.trim()) callMain();
    if (R.askExperts) R.askExperts({ ctx: ctx, lang: lang, prog: prog, text: text, diff: diff, want: want, got: got, slow: slow, put: put, line: line, insert: insert, eachLine: eachLine, here: here, lastPlace: lastPlace, sub: sub, ind: ind, blank: blank, CMDS: CMDS });
    return out.sort(function (a, b) { return a._sure - b._sure || a._n - b._n; }).slice(0, 60);

    function rustHelp() {
      var F = null, rows = text.split("\n"), help = false, L = null, note = "", add = 0;
      function done() { if (L && F) put("told", "the compiler's own suggestion: " + note, F, L, 0); L = null; add = 0; }
      rows.forEach(function (r, i) {
        var k = /-->\s*([^\s:]+):\d+:\d+/.exec(r); if (k && !help) F = ctx.file(k[1]) || F;
        if ((k = /^\s*(?:=\s*)?help:\s*(.*)$/.exec(r))) { done(); help = true; note = k[1].slice(0, 90); return; }
        if (/^(error|warning)/.test(r)) { done(); help = false; return; }
        if (!help) return;
        if ((k = /^\s*(\d+)\s*([-+~|])\s?(.*)$/.exec(r)) && F) {
          var n = Number(k[1]), mark = /^\s*\|\s*[+~]+[+~ ]*$/.test(rows[i + 1] || "");
          if (k[2] === "+") { L = L || F.L.slice(); if (/^\s*\d+\s*-/.test(rows[i - 1] || "")) L[n - 1 + add] = k[3]; else { L.splice(n - 1 + add, 0, k[3]); add++; } }
          else if (k[2] === "~" || k[2] === "|" && mark) { L = L || F.L.slice(); L[n - 1 + add] = k[3]; }
        }
      });
      done();
      var lab = null; rows.forEach(function (r) { var k = /-->\s*([^\s:]+):\d+:\d+/.exec(r); if (k) F = ctx.file(k[1]) || F; k = /^\s*(\d+)\s*\|/.exec(r); if (k) lab = Number(k[1]); if (F && lab && /help: remove this semicolon/.test(r)) line("told", "the value without `;` is what the function gives back", F, lab, F.L[lab - 1].replace(/;\s*$/, ""), 0); });
      if (/types differ in mutability|expected mutable reference/.test(text)) here(function (F1, n, t) { line("told", "handed over so that it may be changed", F1, n, sub(t, /([(,]\s*)&(?!mut\b)/, "$1&mut "), 0); });
      var re = /cannot find (?:type|function|value|struct|trait)[^`]*`(\w+)`|use of undeclared type `(\w+)`|undeclared type `(\w+)`/g, u;
      while ((u = re.exec(text))) { var nm = u[1] || u[2] || u[3]; if (RS_USE[nm]) prog.forEach(function (G) { if (G.L.some(function (t) { return new RegExp("\\b" + nm + "\\b").test(mask(t, lang)); })) insert("missing-import", "`use " + RS_USE[nm] + ";` added", G, importAt(G), ["use " + RS_USE[nm] + ";"], 1); }); }
    }

    function goSays() {
      var re = /([\w.\/-]+\.go):(\d+):(\d+): (.*)/g, k, adds = {}, seen = {};
      while ((k = re.exec(text))) (function (file, n, col, msg) {
        var F = ctx.file(file.replace(/^\.\//, "")); if (!F || F.L[n - 1] == null) return; var t = F.L[n - 1], x;
        if ((x = /^undefined: (\w+)/.exec(msg)) && GO_PKG[x[1]] && F.L.some(function (q) { return new RegExp("\\b" + x[1] + "\\.").test(mask(q, lang)); })) { (adds[F.path] = adds[F.path] || {})[GO_PKG[x[1]]] = 1; return; }
        if ((x = /declared and not used: (\w+)|(\w+) declared (?:and|but) not used/.exec(msg))) {
          var v = x[1] || x[2], sc = scopeOf(F, n, lang), before = false; for (var i = sc.a; i < n; i++) if (new RegExp("\\b" + v + "\\b[^=\\n]*:=|\\bvar\\s+" + v + "\\b|[(,]\\s*" + v + "\\s+\\w").test(mask(F.L[i - 1], lang))) before = true;
          if (before && /:=/.test(t)) line("told", "`" + v + "` is the one from outside: `:=` made a second one", F, n, t.replace(":=", "="), 0);
          if (/^\s*\w+\s*:=\s*[\w."'`\-+*\/ ]+$/.test(t)) { var L = F.L.slice(); L.splice(n - 1, 1); put("told", "`" + v + "` is never used: its line removed", F, L, 1); }
          insert("told", "`" + v + "` marked as not needed", F, n + 1, [ind(t) + "_ = " + v], 2);
        }
        if ((x = /^"([\w\/]+)" imported and not used/.exec(msg))) { var M = F.L.filter(function (q) { return q.trim() !== '"' + x[1] + '"' && q.trim() !== 'import "' + x[1] + '"'; }); put("told", "the unused import " + x[1] + " removed", F, M, 0); }
        if (/no new variables on left side of :=/.test(msg)) line("told", "`:=` changed to `=`: the variable is already there", F, n, t.replace(":=", "="), 0);
        if ((x = /cannot use (\w+) \((?:variable|constant[^)]*) of type (\w+)\) as (\w+) value/.exec(msg))) { var conv = x[3] === "string" && /^int$/.test(x[2]) ? "strconv.Itoa(" + x[1] + ")" : x[3] === "string" ? "fmt.Sprint(" + x[1] + ")" : /^(u?int\d*|float\d+)$/.test(x[2]) && /^(u?int\d*|float\d+)$/.test(x[3]) ? x[3] + "(" + x[1] + ")" : null;
          if (conv) { var N = F.L.slice(); N[n - 1] = t.slice(0, col - 1) + t.slice(col - 1).replace(x[1], conv); if (/strconv/.test(conv)) N = goImport(N, ["strconv"]); put("told", "`" + x[1] + "` converted to " + x[3], F, N, 1); } }
        if ((x = /mismatched types (\w+) and (\w+)/.exec(msg)) && /^(u?int\d*|float\d+)$/.test(x[1]) && /^(u?int\d*|float\d+)$/.test(x[2])) { var e = /invalid operation: (\w+) [-+*\/%<>=!]+ (\w+)/.exec(msg); if (e) { [[e[1], x[2]], [e[2], x[1]]].sort(function (a, b) { return (/float/.test(b[1]) ? 1 : 0) - (/float/.test(a[1]) ? 1 : 0); }).forEach(function (p) { line("told", "`" + p[0] + "` converted to " + p[1], F, n, t.slice(0, col - 1) + t.slice(col - 1).replace(new RegExp("\\b" + p[0] + "\\b"), p[1] + "(" + p[0] + ")"), 1); }); } }
        if (/missing return/.test(msg) && !seen[n]) { seen[n] = 1; var ret = lastAssigned(F, n); restOf(F, n).forEach(function (v, j) { if (v !== ret) insert("missing-return", "`return " + v + "` added for the other case", F, n, [step(F, scopeOf(F, n, lang).a) + "return " + v], 1.2 + j * 0.1); }); if (ret) insert("missing-return", "`return " + ret + "` added", F, n, [step(F, scopeOf(F, n, lang).a) + "return " + ret], 1); }
      })(k[1], Number(k[2]), Number(k[3]), k[4]);
      Object.keys(adds).forEach(function (p) { var F = ctx.file(p), a = Object.keys(adds[p]); put("missing-import", "import " + a.join(", ") + " added", F, goImport(F.L.slice(), a), 0); });
    }
    /* what a function could still give back: what its earlier returns say without the sign or the call around it, then its arguments */
    function restOf(F, n) {
      var sc = scopeOf(F, n, lang), v = []; function add(z) { if (z && v.indexOf(z) < 0) v.push(z); }
      for (var i = sc.a; i <= sc.b; i++) { var x = /\breturn\s+(.+?);?\s*\}?\s*$/.exec(F.L[i - 1] || ""); if (x) { add(x[1].replace(/^-\s*/, "")); add(/^(true|false|True|False)$/.test(x[1]) ? { "true": "false", "false": "true", True: "False", False: "True" }[x[1]] : ""); } }
      var h = /\(([^()]*)\)/.exec(String(F.L[sc.a - 1] || "").replace(/^\s*func\s*\([^)]*\)/, "")); if (h) h[1].split(",").forEach(function (a) { var z = /(?:^|\s)([A-Za-z_]\w*)\s*(?::.*|=.*)?$/.exec(go || rs ? a.trim().split(/[\s:]/)[0] : a.trim()); if (z) add(z[1]); });
      return v.slice(0, 5);
    }
    function goImport(L, pk) {
      pk = pk.filter(function (p) { return !L.some(function (t) { return t.indexOf('"' + p + '"') >= 0; }); }); if (!pk.length) return L;
      for (var i = 0; i < L.length; i++) { if (/^import \(/.test(L[i])) { L.splice.apply(L, [i + 1, 0].concat(pk.map(function (p) { return '\t"' + p + '"'; }))); return L; } }
      for (i = 0; i < L.length; i++) if (/^package /.test(L[i])) { L.splice.apply(L, [i + 1, 0].concat(pk.map(function (p) { return 'import "' + p + '"'; }))); return L; }
      return L;
    }

    function headers() {
      var need = {}, re, k;
      re = /include (?:the header )?['‘<"]*<?([\w.\/]+)>?['’>"]*(?: or| \?)|defined in header ['‘]<([\w.\/]+)>['’]|forget to ['‘]#include <([\w.\/]+)>['’]/g;
      while ((k = re.exec(text))) need[k[1] || k[2] || k[3]] = 1;
      re = /(?:implicit declaration of function|undeclared identifier|use of undeclared identifier|unknown type name|implicitly declaring library function|call to undeclared (?:library )?function) ['‘](\w+)['’]|['‘](\w+)['’] undeclared|['‘](?:std::)?(\w+)['’] was not declared|no (?:member|template|type) named ['‘](\w+)['’] in (?:namespace )?['‘]std['’]|['‘](\w+)['’] (?:is not a member of|in namespace) ['‘]std['’]|undefined template ['‘]std::(?:\w+::)*(\w+)/g;
      while ((k = re.exec(text))) { var nm = k[1] || k[2] || k[3] || k[4] || k[5] || k[6], h = home(cpp ? CPP_IN : C_IN, nm); if (h) need[h] = 1; }
      var F = ctx.first && ctx.file(ctx.first.file) || prog[0], hs = F ? Object.keys(need).filter(function (h) { return !F.L.some(function (t) { return t.indexOf("<" + h + ">") >= 0; }); }) : [];
      var add = hs.map(function (h) { return "#include <" + h + ">"; });
      if (add.length) insert("missing-import", add.join(" ") + " added", F, importAt(F), add, 0);
      if (cpp) prog.forEach(function (G) {
        if (/using namespace std/.test(G.L.join("\n"))) return;
        var names = {}; re = /['‘](\w+)['’] was not declared|undeclared identifier ['‘](\w+)['’]|unknown type name ['‘](\w+)['’]|no template named ['‘](\w+)['’]|['‘](\w+)['’] does not name a type/g; while ((k = re.exec(text))) { var n = k[1] || k[2] || k[3] || k[4] || k[5]; if (home(CPP_IN, n)) names[n] = 1; }
        var ns = Object.keys(names); if (!ns.length) return;
        var L = G.L.map(function (t) { if (/^\s*#/.test(t)) return t; var q = mask(t, lang), o = "", at = 0, r = new RegExp("(?<![\\w:.>])(" + ns.join("|") + ")\\b", "g"), x; while ((x = r.exec(q))) { o += t.slice(at, x.index) + "std::" + x[1]; at = x.index + x[1].length; } return o + t.slice(at); });
        var L2 = L.slice(); if (add.length && G === F) L2.splice.apply(L2, [importAt(G) - 1, 0].concat(add));
        put("told", "`std::` before " + ns.join(", "), G, L2, 0);
      });
      if (c && (m = /error: assignment of read-only variable ['‘](\w+)['’]|cannot assign to variable ['‘](\w+)['’] with const/.exec(text))) { var v = m[1] || m[2]; eachLine(function (F1, n, t, q) { if (new RegExp("\\bconst\\b[^;]*\\b" + v + "\\b").test(q)) line("told", "`" + v + "` is changed later: `const` removed", F1, n, sub(t, /\bconst\s+/, ""), 1); }); }
    }

    function pythonNames() {
      var names = {}, re = /name '(\w+)' is not defined/g, k; while ((k = re.exec(text))) names[k[1]] = 1;
      Object.keys(names).forEach(function (n) {
        prog.forEach(function (F) {
          if (!F.L.some(function (t) { return new RegExp("(?<![\\w.])" + n + "\\b").test(mask(t, lang)); })) return;
          var dotted = F.L.some(function (t) { return new RegExp("(?<![\\w.])" + n + "\\.").test(mask(t, lang)); }), at = importAt(F), h = home(PY_FROM, n);
          if (PY_MOD.indexOf(n) >= 0 && dotted && !(n === "datetime" && F.L.some(function (t) { return /datetime\.(now|today|strptime|utcnow)\(/.test(t); }))) insert("missing-import", "`import " + n + "` added", F, at, ["import " + n], 0);
          if (h) insert("missing-import", "`from " + h + " import " + n + "` added", F, at, ["from " + h + " import " + n], 0);
          if (n === "np" || n === "pd" || n === "plt") insert("missing-import", "import added", F, at, [{ np: "import numpy as np", pd: "import pandas as pd", plt: "import matplotlib.pyplot as plt" }[n]], 1);
          var other = { "true": "True", "false": "False", "null": "None", nil: "None", undefined: "None", xrange: "range", raw_input: "input", unicode: "str", "this": "self", NULL: "None", unichr: "chr", basestring: "str", long: "int" }[n];
          if (other) put("habit", "`" + n + "` is `" + other + "` in Python", F, F.L.map(function (t) { return swapWord(t, n, other); }), 0);
        });
        lastPlace(function (F, ln, t) {
          var all = F.L.join("\n");
          if (new RegExp("self\\." + n + "\\b").test(all) && /\bself\b/.test(F.L.slice(scopeOf(F, ln, lang).a - 1, ln).join("\n"))) line("missing-self", "`" + n + "` belongs to the object: `self." + n + "`", F, ln, swapWord(t, n, "self." + n), 0);
            /* `for n in pairs` where the body also uses s: each one is a pair */
          for (var up = ln; up > 0; up--) { var lp = /^(\s*for\s+)(\w+)(\s+in\s+.+:\s*)$/.exec(F.L[up - 1]); if (lp) { line("told", "each one is taken apart: `" + lp[2] + ", " + n + "`", F, up, lp[1] + lp[2] + ", " + n + lp[3], 1); break; } if (up < ln && /^\s*def\s/.test(F.L[up - 1])) break; }
        /* a word that was meant as text */
          if (!new RegExp("\\b" + n + "\\s*(=|\\()").test(all)) line("quotes", "`" + n + "` written as text", F, ln, swapWord(t, n, '"' + n + '"'), 6);
        });
      });
    }
    function swapWord(t, a, b) { var q = mask(t, lang), r = new RegExp("(?<![\\w.$])" + esc(a) + "(?![\\w$])", "g"), o = "", at = 0, x; while ((x = r.exec(q))) { o += t.slice(at, x.index) + b; at = x.index + a.length; } return o + t.slice(at); }

    function javaSays() {
      var re = /([\w\/.-]+\.java):(\d+): error: ([^\n]*)\n([^\n]*)\n(\s*)\^([\s\S]{0,260})/g, k;
      while ((k = re.exec(text))) (function (file, n, msg, src, col, rest) {
        var F = ctx.file(file) || ctx.file(file.replace(/^.*\//, "")); if (!F || F.L[n - 1] == null) return; var t = F.L[n - 1], x;
        if ((x = /symbol:\s+variable length\s*\n\s*location:\s+(?:variable \w+ of type|class) String/.exec(rest))) line("told", "a String's length is `length()`", F, n, sub(t, /\.length(?!\s*\()/, ".length()"), 0);
        if (/symbol:\s+variable (length|size)\b/.test(rest) && /(List|Set|Map|Collection)/.test(rest)) line("told", "a collection's length is `size()`", F, n, sub(t, /\.(length|size)(?!\s*\()/, ".size()"), 0);
        if (/symbol:\s+method (length|size)\(\)/.test(rest) && /\[\]/.test(rest)) line("told", "an array's length is `length`", F, n, sub(t, /\.(length|size)\(\)/, ".length"), 0);
        if (/symbol:\s+method length\(\)/.test(rest) && /(List|Set|Map)/.test(rest)) line("told", "a collection's length is `size()`", F, n, sub(t, /\.length\(\)/, ".size()"), 0);
        if ((x = /incompatible types: (?:possible lossy conversion from )?(\w+)(?: cannot be converted)? to (\w+)/.exec(msg))) {
          var from = x[1], to = x[2], d = new RegExp("^(\\s*(?:final\\s+)?)" + to + "(\\s+\\w+\\s*=)").exec(t);
          if (d) line("told", "the value is a " + from + ": so is the variable", F, n, t.replace(d[0], d[1] + from + d[2]), 0);
          if (/^(int|long|short|byte|float|char)$/.test(to) && /=/.test(t)) line("told", "converted to " + to, F, n, t.replace(/=\s*(.+);\s*$/, "= (" + to + ") ($1);"), 1);
          if (to === "String") { line("told", "converted to text", F, n, t.replace(/=\s*(.+);\s*$/, "= String.valueOf($1);"), 1); line("told", "converted to text", F, n, t.replace(/\breturn\s+(.+);\s*$/, "return String.valueOf($1);"), 1); }
          if (from === "String" && to === "int") { line("told", "the text read as a number", F, n, t.replace(/=\s*(.+);\s*$/, "= Integer.parseInt($1);"), 1); line("told", "the text read as a number", F, n, t.replace(/\breturn\s+(.+);\s*$/, "return Integer.parseInt($1);"), 1); }
          if (to === "boolean" && /\b(if|while)\s*\(/.test(t)) line("told", "`=` changed to `==`", F, n, sub(t, /(?<![=!<>])=(?!=)/, "=="), 0);
          if (/^return/.test(t.trim())) { var sc = scopeOf(F, n, lang), hd = F.L[sc.a - 1]; if (hd) line("told", "the method gives back a " + from, F, sc.a, hd.replace(new RegExp("\\b" + to + "(\\s+\\w+\\s*\\()"), from + "$1"), 2); }
        }
        if (/missing return statement/.test(msg)) { var ret = lastAssigned(F, n); restOf(F, n).forEach(function (v, j) { if (v !== ret) insert("missing-return", "`return " + v + ";` added for the other case", F, n, [step(F, scopeOf(F, n, lang).a) + "return " + v + ";"], 1.2 + j * 0.1); }); if (ret) insert("missing-return", "`return " + ret + ";` added", F, n, [step(F, scopeOf(F, n, lang).a) + "return " + ret + ";"], 0); }
        if ((x = /non-static (?:method|variable) (\w+)/.exec(msg))) F.L.forEach(function (q, i) { if (new RegExp("\\b" + x[1] + "\\b\\s*[(=;]").test(q) && !/\bstatic\b/.test(q) && i + 1 !== n && /^\s*(public|private|protected)?\s*[\w<>\[\]]+\s+\w+\s*[(=;]/.test(q)) line("told", "`" + x[1] + "` made static", F, i + 1, /^\s*(public|private|protected)\s/.test(q) ? q.replace(/^(\s*(?:public|private|protected)\s+)/, "$1static ") : q.replace(/^(\s*)/, "$1static "), 0); });
        if ((x = /variable (\w+) might not have been initialized/.exec(msg))) F.L.forEach(function (q, i) { var d2 = new RegExp("^(\\s*(\\w+(?:\\[\\])?)\\s+" + x[1] + ")\\s*;").exec(q); if (d2) line("first-value", "`" + x[1] + "` starts with a value", F, i + 1, d2[1] + " = " + (/^(int|long|short|byte|double|float|char)$/.test(d2[2]) ? "0" : d2[2] === "boolean" ? "false" : d2[2] === "String" ? '""' : "null") + ";", 0); });
        if ((x = /cannot assign a value to final variable (\w+)/.exec(msg))) eachLine(function (F1, i, q) { if (new RegExp("\\bfinal\\b.*\\b" + x[1] + "\\b").test(q)) line("told", "`" + x[1] + "` is changed later: `final` removed", F1, i, q.replace(/\bfinal\s+/, ""), 0); });
        if ((x = /unreported exception (\w+)/.exec(msg))) { var s2 = scopeOf(F, n, lang), h2 = F.L[s2.a - 1]; if (h2 && !/throws/.test(h2)) line("told", "the method says it may throw " + x[1], F, s2.a, h2.replace(/\)\s*\{/, ") throws " + x[1] + " {"), 0); }
      })(k[1], Number(k[2]), k[3], k[4], k[5].length, k[6]);
    }

    function jsSays() {
      if (/Assignment to constant variable|Cannot assign to '(\w+)' because it is a constant/.test(text)) {
        var at = null; here(function (F, n, t, q) { var x = /(?<![\w.])([A-Za-z_$][\w$]*)\s*(?:[-+*\/%]?=(?!=)|\+\+|--)/.exec(q) || /(?:\+\+|--)\s*([A-Za-z_$][\w$]*)/.exec(q); at = x && x[1]; });
        eachLine(function (F, n, t, q) { var x = /\bconst\s+([A-Za-z_$][\w$]*)/.exec(q); if (x && (!at || x[1] === at) || x && new RegExp("\\bfor\\s*\\(\\s*const\\s").test(q)) line("told", "`" + x[1] + "` is changed later: `const` is `let`", F, n, sub(t, /\bconst\b/, "let"), x[1] === at ? 1 : 2); });
      }
      if ((m = /(?:ReferenceError: |Cannot find name ')(\w+)(?: is not defined|')/.exec(text))) {
        var nm = m[1], other = { True: "true", False: "false", None: "null", nil: "null", self: "this", elif: "else if", print: "console.log", println: "console.log", len: null, str: "String", int: "parseInt", float: "parseFloat", range: null, NULL: "null" }[nm];
        eachLine(function (F, n, t, q) {
          if (other && new RegExp("(?<![\\w.])" + nm + "\\b").test(q)) put("habit", "`" + nm + "` is `" + other + "` in JavaScript", F, F.L.map(function (z) { return swapWord(z, nm, other); }), 0);
          if (nm === "len" && /\blen\(/.test(q)) line("habit", "`len(x)` is `x.length`", F, n, t.replace(/\blen\(([^()]*)\)/g, "$1.length"), 0);
        });
        if (/^(fs|path|os|util|crypto|assert|readline|events|http|https|url|child_process)$/.test(nm)) prog.forEach(function (F) { if (F.L.some(function (t) { return new RegExp("\\b" + nm + "\\.").test(t); })) insert("missing-import", "`" + nm + "` loaded", F, 1, [/^\s*import\s/m.test(F.L.join("\n")) ? "import " + nm + " from \"" + nm + "\";" : "const " + nm + " = require(\"" + nm + "\");"], 0); });
        here(function (F, n, t) {
          if (new RegExp("this\\." + nm + "\\b").test(F.L.join("\n"))) line("missing-self", "`" + nm + "` belongs to the object: `this." + nm + "`", F, n, swapWord(t, nm, "this." + nm), 0);
          if (new RegExp("^\\s*" + nm + "\\s*=(?!=)").test(t) || new RegExp("\\(\\s*" + nm + "\\s*(=|of|in)\\b").test(t)) line("told", "`" + nm + "` declared", F, n, t.replace(new RegExp("\\b" + nm + "\\b"), "let " + nm), 1);
        });
      }
      var pr = /\[object Promise\]|Promise \{/.test(String(got)) || /Promise \{|\[object Promise\]|\.then is not|is not iterable/.test(text);
      if (pr) prog.forEach(function (F) {
        var as = []; F.L.forEach(function (t) { var x = /\basync\s+function\s+(\w+)|(?:const|let|var)\s+(\w+)\s*=\s*async\b|^\s*async\s+(\w+)\s*\(/.exec(t); if (x) as.push(x[1] || x[2] || x[3]); });
        if (!as.length) return;
        F.L.forEach(function (t, i) {
          var r = new RegExp("(?<!await\\s)(?<!function\\s)(?<!async\\s)(?<![\\w.])((?:[\\w]+\\.)*(?:" + as.join("|") + ")\\s*\\()"); if (!r.test(mask(t, lang)) || /\basync\b/.test(t)) return;
          var sc = scopeOf(F, i + 1, lang), L = F.L.slice(), y = t.replace(r, "await $1"); L[i] = /\+|\)\s*\./.test(t) && /console\.log|return/.test(t) ? t.replace(new RegExp(r.source + "([^()]*)\\)"), "(await $1$2))") : y;
          if (!sc.top && !/\basync\b/.test(L[sc.a - 1])) L[sc.a - 1] = L[sc.a - 1].replace(/\bfunction\b/, "async function");
          if (sc.top && !/^\s*(import|export)\b/m.test(F.L.join("\n"))) { L = F.L.slice(); L[i] = "(async () => { " + L[i].trim() + " })();"; L[i] = L[i].replace(r, "await $1"); }
          put("missing-await", "`await` before a call that answers later", F, L, 1);
        });
      });
      if ((m = /Cannot read properties of (?:undefined|null) \(reading '(\w+)'\)/.exec(text))) here(function (F, n, t) {
        var prop = m[1], r = new RegExp("(?<!\\?)\\." + prop + "\\b"), a = sub(t, r, "?." + prop); if (a === t) return;
        words().forEach(function (w, i) { var full = new RegExp("((?:[\\w$]+(?:\\?)?\\.)+(?:[\\w$]+)?\\??\\.?" + prop + "\\b)").exec(a); if (full) line("null-guard", "`" + w + "` when it is not there", F, n, a.replace(full[1], "(" + full[1] + " ?? " + w + ")"), 1 + i); });
        line("null-guard", "`?.` where the value may be missing", F, n, a, 4);
      });
      if (lang === "typescript" && (m = /error TS(?:18048|18047|2532|2531)[^\n]*?(?:'([\w.]+)' is possibly|Object is possibly)/.exec(text))) here(function (F, n, t) {
        var v = m[1] || (/([\w]+)\.\w+/.exec(t) || [])[1]; if (!v) return; var x = /^(\s*(?:return\s+|(?:const|let|var)\s+\w+[^=]*=\s*))(.+?);?\s*$/.exec(t);
        words().forEach(function (w, i) { if (x) line("null-guard", w + " when `" + v + "` is not there", F, n, x[1] + v + " ? " + x[2] + " : " + w + ";", 0.2 + i * 0.1); });
        line("null-guard", "`" + v + "` is there: said to the compiler", F, n, sub(t, new RegExp("(?<![\\w.])" + esc(v) + "(?=\\.)"), v + "!"), 3);
      });
      /* a count that starts from nothing: undefined + 1 is NaN */
      if (/NaN/.test(String(got)) || /NaN/.test(text)) eachLine(function (F, n, t, q) {
        var x = /(?<!\()((?:[\w$.]+)(?:\.get\([^()]*\)|\[[^\[\]]+\]))\s*\+\s*/.exec(q); if (x) line("first-value", "0 when there is nothing yet", F, n, t.slice(0, x.index) + "(" + t.substr(x.index, x[1].length) + " || 0)" + t.slice(x.index + x[1].length), 0);
        x = /([\w$.]+\[[^\[\]]+\])\s*(\+\+|\+=)/.exec(q); if (x) line("first-value", "0 when there is nothing yet", F, n, t.replace(x[0], x[1] + " = (" + x[1] + " || 0) + " + (x[2] === "++" ? "1" : "")), 0);
      });
      /* JSON that is still a text */
      if (/undefined|NaN|TypeError/.test(String(got) + text)) eachLine(function (F, n, t) { var x = /^(\s*(?:const|let|var)\s+\w+\s*=\s*)((['"`])\s*[\[{].*[\]}]\s*\3)(;?\s*)$/.exec(t); if (x) line("type", "the text read as JSON", F, n, x[1] + "JSON.parse(" + x[2] + ")" + x[4], 0); });
      /* a list of answers that come later */
      if (pr) eachLine(function (F, n, t, q) { var x = /^(\s*(?:(?:const|let|var)\s+\w+\s*=\s*|return\s+))(?!await\b)(.+\.map\(.*\))(;?\s*)$/.exec(t); if (!x) return; line("missing-await", "waits for the whole list", F, n, x[1] + "await Promise.all(" + x[2] + ")" + x[3], 0); });
      if (diff) eachLine(function (F, n, t, q) {
        if (/\bfor\s*\((?:const|let|var)?\s*\w+\s+in\s/.test(q)) line("in-of", "`in` gives the places, `of` the values", F, n, sub(t, /(\bfor\s*\((?:const|let|var)?\s*\w+\s+)in(\s)/, "$1of$2"), 2);
        /* ${name} in plain quotes is printed as it stands */
        var z = t.replace(/(["'])((?:(?!\1).)*\$\{[^}]+\}(?:(?!\1).)*)\1/g, "`$2`"); if (z !== t && /\$\{/.test(String(got))) line("template", "a text with ${...} needs backquotes", F, n, z, 0);
      });
      if (/\.map is not a function|\.forEach is not a function|is not iterable|\.reduce is not a function|\.filter is not a function/.test(text)) here(function (F, n, t) { var x = /([\w$.]+)\.(map|forEach|reduce|filter)\(/.exec(t) || /\bof\s+([\w$.]+)\s*\)/.exec(t); if (x) ["Object.values", "Object.keys", "Array.from", "JSON.parse"].forEach(function (f, i) { line("type", "`" + x[1] + "` as a list: " + f, F, n, t.replace(x[1], f + "(" + x[1] + ")"), 2 + i); }); });
    }

    function rubySays() {
      if ((m = /undefined local variable or method [`'](\w+)['`]/.exec(text))) here(function (F, n, t) {
        var o = { "true": "true", True: "true", False: "false", None: "nil", "null": "nil", elif: "elsif", println: "puts" }[m[1]]; if (o) line("habit", "`" + m[1] + "` is `" + o + "` in Ruby", F, n, swapWord(t, m[1], o), 0);
        if (new RegExp("@" + m[1] + "\\b").test(F.L.join("\n"))) line("missing-self", "`@" + m[1] + "` of the object", F, n, swapWord(t, m[1], "@" + m[1]), 0);
      });
      if (/String can't be coerced|no implicit conversion of (Integer|Float) into String/.test(text)) here(function (F, n, t) { var a = t.replace(/(["'][^"']*["']\s*\+\s*)([A-Za-z_]\w*)(?!\.to_s)/g, "$1$2.to_s"); line("type", "the number joined as text", F, n, a, 0); });
      if (diff) eachLine(function (F, n, t) { var z = t.replace(/'([^']*#\{[^}]+\}[^']*)'/g, '"$1"'); if (z !== t && /#\{/.test(String(got))) line("template", "a text with #{...} needs double quotes", F, n, z, 0); });
    }

    function shell() {
      var re = /(?:line )?(\d+): ([^\s:]+): (?:command )?not found|line (\d+): (\S+): command not found/g, k;
      while ((k = re.exec(text))) { var nm = k[2] || k[4], n = Number(k[1] || k[3]); prog.forEach(function (F) {
        var t = F.L[n - 1]; if (t == null) return;
        if (new RegExp("^\\s*(?:local\\s+|export\\s+)?" + esc(nm) + "\\s+=|^\\s*" + esc(nm) + "=\\s+").test(t)) line("told", "no blanks around `=`", F, n, t.replace(/^(\s*(?:local\s+|export\s+)?\w+)\s*=\s*/, "$1="), 0);
        K.nearest(nm, CMDS, 3).forEach(function (g, i) { line("undefined-name", "`" + nm + "` is `" + g + "`", F, n, t.replace(nm, g), 1 + i); });
        if (/^\[.+/.test(nm)) line("told", "a blank after `[`", F, n, t.replace(/\[(?=[^\s\[])/, "[ "), 0);
      }); }
      eachLine(function (F, n, t, q) {
        if (/^\s*\w+ = \S/.test(t)) line("told", "no blanks around `=`", F, n, t.replace(/^(\s*\w+)\s*=\s*/, "$1="), 1);
        if (/missing [`']?\]/.test(text) && /\[[^\]]*[^\s\]]\]/.test(t)) line("told", "a blank before `]`", F, n, t.replace(/([^\s\]])\](?=\s*(;|$|&&|\|\|))/, "$1 ]"), 0);
        if (/\[[^\s\[]/.test(q) && /^\s*(if|while|elif)\b/.test(q)) line("told", "a blank after `[`", F, n, t.replace(/\[(?=[^\s\[])/, "[ "), 1);
        var x = /^(\s*echo\s+)"?(\$\w+|\d+)((?:\s*[-+*\/%]\s*(?:\$\w+|\d+))+)"?\s*$/.exec(t); if (x && diff) line("arithmetic", "counted with $(( ))", F, n, x[1] + "$((" + (x[2] + x[3]).replace(/\$/g, "") + "))", 0);
        x = /^(\s*(?:local\s+)?\w+=)"?(\$\w+|\d+)\s*([-+*\/%])\s*(\$\w+|\d+)"?\s*$/.exec(t); if (x) line("arithmetic", "counted with $(( ))", F, n, x[1] + "$((" + (x[2] + " " + x[3] + " " + x[4]).replace(/\$/g, "") + "))", 1);
        x = /^(\s*(?:local\s+)?\w+=)([A-Za-z_]\w*(?:\s*[-+*\/%]\s*(?:[A-Za-z_]\w*|\d+))+)\s*$/.exec(t); if (x) line("arithmetic", "counted with $(( ))", F, n, x[1] + "$((" + x[2] + "))", diff ? 0 : 2);
        x = /^(\s*)(\w+)\s*(\+\+|\+=\s*\d+)\s*$/.exec(t); if (x) line("arithmetic", "counted with (( ))", F, n, x[1] + "((" + t.trim() + "))", 1);
        var z = t.replace(/'([^']*\$\w+[^']*)'/g, '"$1"'); if (diff && z !== t && /\$\w/.test(String(got))) line("template", "a text with $name needs double quotes", F, n, z, 0);
        if (/integer expression expected|unary operator expected|too many arguments/.test(text) && /\[ /.test(q)) line("told", "the names in quotes", F, n, t.replace(/(?<!["\w{(])\$(\w+|\{\w+\})(?!")/g, '"$$$1"'), 0);
        if (diff && /\[ .*(?:<|>) .*\]/.test(q)) line("told", "numbers compared as numbers", F, n, t.replace(/ > /, " -gt ").replace(/ < /, " -lt "), 0);
      });
    }

    /* a text that is not closed: the quote at the end, or before what closes the line */
    function strings() {
      if (!/unterminated|EOL while scanning|Invalid or unexpected token|missing terminating|unclosed string|unexpected EOF while looking for matching|newline in string|not terminated|string literal/.test(text)) return;
      var hit = function (F, n, t) {
        ['"', "'", "`"].forEach(function (q) {
          var s = t.replace(new RegExp("\\\\.", "g"), "__"), cnt = s.split(q).length - 1; if (cnt % 2 === 0) return;
          var other = q === '"' ? "'" : '"'; if (q === "'" && s.split(other).length % 2 === 1 && s.split(other).length > 1) { var o1 = s.indexOf(other), o2 = s.lastIndexOf(other), a = s.indexOf(q); if (a > o1 && a < o2) return; }
          var end = t.trimEnd(), tail = /[)\]};:,\s]+$/.exec(end), spots = [end.length]; if (tail) for (var i = tail.index; i < end.length; i++) spots.push(i);
          spots.sort(function (a, b) { return a - b; }).forEach(function (at, j) { line("quotes", "the text closed with " + q, F, n, end.slice(0, at) + q + end.slice(at), 0 + j * 0.1); });
          line("quotes", "a quote opened where the text starts", F, n, t.replace(new RegExp("([(=,:]\\s*)([A-Za-z][^" + q + "]*" + q + ")"), "$1" + q + "$2"), 1);
          line("quotes", "a quote too many removed", F, n, t.slice(0, t.lastIndexOf(q)) + t.slice(t.lastIndexOf(q) + 1), 2);
        });
      };
      here(hit); if (!ctx.first || sh) prog.forEach(function (F) { F.L.forEach(function (t, i) { hit(F, i + 1, t); }); });
    }
    /* a comma missing between two rows of a list, an object or a call */
    function commas() {
      if (!K.isSyntax(text) || sh) return;
      prog.forEach(function (F) { F.L.forEach(function (t, i) {
        var nx = F.L[i + 1], q = mask(t, lang).trimEnd(); if (nx == null || !/[\w"'\])}]$/.test(t.trimEnd()) || !/^\s*(["'\w\[{(])/.test(nx) || ind(nx) !== ind(t) || ind(t) === "" || !/^\s*(["'\w-]+\s*[:=]\s*\S|["'\d\[{(])/.test(t) || /^\s*(return|if|for|while|let|const|var|def|function)\b/.test(nx)) return;
        line("syntax", "a comma between line " + (i + 1) + " and the next", F, i + 1, t.trimEnd() + ",", ctx.first && Math.abs(ctx.first.line - i - 1) < 3 ? 0.5 : 3);
      }); F.L.forEach(function (t, i) { if (!ctx.first || Math.abs(ctx.first.line - i - 1) > 1) return; var re = /(["'\d\])}])(\s+)(?=["'\d\[{(])/g, x, q = t; while ((x = re.exec(q))) line("syntax", "a comma between two values", F, i + 1, t.slice(0, x.index + 1) + "," + t.slice(x.index + 1), 1); }); });
    }
    /* one bracket too few or too many: every place in the line where it can stand */
    function brackets() {
      if (!K.isSyntax(text)) return;
      var tried = 0;
      function at(F, n, t, q) {
        [["(", ")"], ["[", "]"], ["{", "}"]].forEach(function (p) {
          var d = q.split(p[0]).length - q.split(p[1]).length; if (!d || Math.abs(d) > 2 || p[0] === "{" && !py) return;
          if (d > 0) { var pos = [], re = /[\w"'\])}](?![\w"'(\[.])/g, k; while ((k = re.exec(q))) if (k.index > q.indexOf(p[0])) pos.push(k.index + 1); pos.slice(-8).forEach(function (a) { if (tried++ < 14) line("syntax", "`" + p[1] + "` added in line " + n, F, n, t.slice(0, a) + (d === 2 ? p[1] + p[1] : p[1]) + t.slice(a), 3); }); }
          else { var i = q.length; while ((i = q.lastIndexOf(p[1], i - 1)) >= 0 && i > 0) if (tried++ < 14) line("syntax", "a `" + p[1] + "` too many removed", F, n, t.slice(0, i) + t.slice(i + 1), 3); }
        });
      }
      here(at); if (ctx.first) { var F = ctx.file(ctx.first.file), n = ctx.first.line - 1; while (F && n > 0 && blank(F.L[n - 1])) n--; if (F && n > 0) at(F, n, F.L[n - 1], mask(F.L[n - 1], lang)); }
    }

    /* a function of another language, or a name that is nearly right: `to_str` for `std::to_string` */
    function foreignCalls() {
      if (!cpp && !c) return; var re = /['‘](\w+)['’] was not declared|undeclared identifier ['‘](\w+)['’]|implicit declaration of function ['‘](\w+)['’]|call to undeclared function ['‘](\w+)['’]/g, k, map = cpp ? CPP_IN : C_IN, all = [];
      for (var h in map) map[h].split(" ").forEach(function (n) { all.push(n); });
      var same = cpp ? { str: "to_string", to_str: "to_string", toString: "to_string", itoa: "to_string", parseInt: "stoi", print: "cout", len: "size", sorted: "sort" } : { print: "printf", println: "puts", len: "strlen", length: "strlen", strequal: "strcmp" };
      while ((k = re.exec(text))) (function (bad) { var near = (same[bad] ? [same[bad]] : []).concat(K.nearest(bad, all, 2), all.filter(function (n) { return n.length > 4 && bad.length > 3 && (n.indexOf(bad) === 0 || bad.indexOf(n) === 0); })).filter(function (z, i, a) { return a.indexOf(z) === i && z !== bad; }).slice(0, 4);
        near.forEach(function (g, i) { prog.forEach(function (F) { var hd = home(map, g), L = F.L.map(function (t) { return swapWord(t, bad, (cpp ? "std::" : "") + g); }); if (L.join("\n") === F.L.join("\n")) return; if (hd && !F.L.some(function (t) { return t.indexOf("<" + hd + ">") >= 0; })) L.splice(importAt(F) - 1, 0, "#include <" + hd + ">"); put("undefined-name", "`" + bad + "` is `" + g + "`", F, L, 0.5 + i * 0.2); }); });
      })(k[1] || k[2] || k[3] || k[4]);
    }

    /* the words and signs of another language */
    function habits() {
      if (!K.isSyntax(text) && !/invalid (syntax|decimal)|not defined/.test(text)) return;
      if (py) prog.forEach(function (F) {
        var L = F.L.map(function (t) {
          var q = mask(t, lang), z = t;
          if (/^\s*print\s+[^(=]/.test(q)) z = t.replace(/^(\s*)print\s+(.*?)\s*$/, "$1print($2)");
          z = sub(z, /^(\s*(?:\}\s*)?)else\s+if\b/, "$1elif");
          z = z.replace(/\belse\s*:\s*if\b/, "elif");
          for (var i = 0; i < 4; i++) { z = sub(z, /\s*&&\s*/, " and "); z = sub(z, /\s*\|\|\s*/, " or "); }
          z = sub(z, /!(?=[A-Za-z_(])/, "not "); z = sub(z, /(\b[A-Za-z_][\w.\[\]]*)\+\+/, "$1 += 1"); z = sub(z, /(\b[A-Za-z_][\w.\[\]]*)--(?!\w)/, "$1 -= 1");
          z = sub(z, /===/, "=="); z = sub(z, /!==/, "!="); z = sub(z, /;\s*$/, ""); z = sub(z, /^(\s*)(?:let|const|var)\s+/, "$1"); z = sub(z, /^(\s*)(?:function|func|fn)\s+(\w+\s*\([^)]*\))\s*:?\s*$/, "$1def $2:");
          if (/\/\//.test(q) && /^\s*\/\//.test(q)) z = z.replace(/\/\//, "#");
          z = sub(z, /^(\s*)catch\b(.*):\s*$/, "$1except$2:"); z = z.replace(/^(\s*)except\s*\(\s*(\w+)\s+(\w+)\s*\)\s*:/, "$1except $2 as $3:").replace(/^(\s*)except\s+(\w+)\s*,\s*(\w+)\s*:/, "$1except $2 as $3:");
          z = z.replace(/^(\s*)raise\s+(\w+)\s*,\s*(.+)$/, "$1raise $2($3)");
          return z;
        });
        put("habit", "written the Python way", F, L, 0);
      });
      if (js) prog.forEach(function (F) { put("habit", "written the JavaScript way", F, F.L.map(function (t) {
        var z = sub(t, /\belif\b/, "else if"); z = sub(z, /\band\b/, "&&"); z = sub(z, /\bor\b/, "||"); z = sub(z, /\bnot\s+/, "!"); z = sub(z, /^(\s*)def\s+(\w+\s*\([^)]*\))\s*:?\s*\{?/, "$1function $2 {"); z = /^\s*#(?!\w*!)/.test(t) ? t.replace("#", "//") : z; z = sub(z, /^(\s*(?:\}\s*)?(?:if|else if|while)\s+)([^({].*?)\s*\{\s*$/, "$1($2) {"); return z; }), 0); });
      if (rb) prog.forEach(function (F) { put("habit", "written the Ruby way", F, F.L.map(function (t) { var z = sub(t, /\b(elif|else if)\b/, "elsif"); z = sub(z, /(\w)\+\+/, "$1 += 1"); return z; }), 0); });
      if (rs) prog.forEach(function (F) { put("habit", "written the Rust way", F, F.L.map(function (t) { var z = sub(t, /(\w)\+\+/, "$1 += 1"); z = z.replace(/\bprintln\(/, "println!(").replace(/\bprint\(/, "print!(").replace(/\bvec\[/, "vec!["); return sub(z, /\belif\b/, "else if"); }), 0); });
      if (go) prog.forEach(function (F) { put("habit", "written the Go way", F, F.L.map(function (t) { var z = sub(t, /\bwhile\b/, "for"); z = sub(z, /^(\s*(?:if|for)\s*)\((.*)\)(\s*\{\s*)$/, "$1$2$3"); z = sub(z, /;\s*$/, ""); return sub(z, /\bnull\b/, "nil"); }), 0); });
    }

    /* one step too far: the loop around the line that fell ends one earlier, or the comparison leaves the end out */
    function pastTheEnd() {
      if (!/index out of (range|bounds)|IndexError|ArrayIndexOutOfBounds|StringIndexOutOfBounds|IndexOutOfBounds/.test(text)) return;
      (py ? lastPlace : here)(function (F, n, t, q) {
        for (var i = n, k = 0; i > 0 && k < 2; i--) {
          var h = F.L[i - 1], z = mask(h, lang), x; if (i < n && ind(h).length >= ind(t).length && !blank(h)) continue;
          if (py && (x = /^(\s*for\s+\w+\s+in\s+range\()(.*)(\)\s*:.*)$/.exec(h))) { line("off-by-one", "the loop ends one earlier", F, i, x[1] + x[2] + " - 1" + x[3], 0.2 + k++); if (/ \+ 1$/.test(x[2])) line("off-by-one", "the loop ends at the end", F, i, x[1] + x[2].replace(/ \+ 1$/, "") + x[3], 0.1 + k); }
          else if (/^\s*(for|while)\b/.test(z) && /<=/.test(z)) { line("off-by-one", "`<=` changed to `<`", F, i, sub(h, /<=/, "<"), 0.1 + k++); }
          else if (rs && (x = /^(\s*for\s+\w+\s+in\s+.+?\.\.)=(.+)$/.exec(h))) line("off-by-one", "`..=` changed to `..`", F, i, x[1] + x[2], 0.1 + k++);
          else if (/^\s*(for|while)\b/.test(z) && (x = /<\s*([^;&|)]+?(?:\([^()]*\))?)(?=\s*(;|&&|\)|\{))/.exec(z))) { var e = x.index + x[0].length; line("off-by-one", "the loop ends one earlier", F, i, h.slice(0, e) + " - 1" + h.slice(e), 0.3 + k++); }
        }
      });
    }

    function pythonSays() {
      if ((m = /expected an indented block after .*? on line (\d+)/.exec(text))) { var head = Number(m[1]); prog.forEach(function (F) {
        if (F.L[head - 1] == null || !/:\s*(#.*)?$/.test(F.L[head - 1])) return;
        var w = ind(F.L[head - 1]) + "    ", i = head; while (i < F.L.length && blank(F.L[i])) i++;
        var one = F.L.slice(); if (one[i] != null) one[i] = w + one[i].trim(); put("indent", "line " + (i + 1) + " belongs inside line " + head, F, one, 0);
        var all = F.L.slice(), base = i < all.length ? ind(all[i]).length : 0; for (var j = i; j < all.length && !blank(all[j]) && ind(all[j]).length >= base; j++) all[j] = w + all[j].slice(base); put("indent", "the lines after line " + head + " belong inside it", F, all, 0.5);
        insert("indent", "`pass` as the body of line " + head, F, head + 1, [w + "pass"], 3);
      }); }
      if (/unexpected indent|unindent does not match|inconsistent use of tabs/.test(text)) lastPlace(function (F, n, t) {
        var p = n - 1; while (p > 0 && blank(F.L[p - 1])) p--; if (p > 0) { var w = ind(F.L[p - 1]); line("indent", "line " + n + " stands where line " + p + " does", F, n, (/:\s*$/.test(F.L[p - 1]) ? w + "    " : w) + t.trim(), 0); }
        var ws = {}; for (var i = 0; i < n - 1; i++) if (!blank(F.L[i])) ws[ind(F.L[i])] = 1; Object.keys(ws).sort(function (a, b) { return Math.abs(a.length - ind(t).length) - Math.abs(b.length - ind(t).length); }).slice(0, 3).forEach(function (q) { line("indent", "line " + n + " moved to its block", F, n, q + t.trim(), 1); });
        put("indent", "tabs as four blanks", F, F.L.map(function (q) { return q.replace(/^\t+/, function (z) { return z.replace(/\t/g, "    "); }); }), 1);
      });
      if (/Maybe you meant '==' /.test(text) || /cannot assign to .* here\. Maybe you meant '=='/.test(text)) lastPlace(function (F, n, t) { line("told", "`=` changed to `==`", F, n, sub(t, /(?<![=!<>:])=(?!=)/, "=="), 0); });
      if (/takes (\d+) positional arguments? but (\d+) (?:was|were) given/.test(text)) {
        m = /(?:TypeError: )?(?:(\w+)\.)?(\w+)\(\) takes (\d+) positional arguments? but (\d+)/.exec(text);
        if (m && Number(m[4]) === Number(m[3]) + 1) eachLine(function (F, n, t) { var d = new RegExp("^(\\s+(?:async\\s+)?def\\s+" + esc(m[2]) + "\\s*\\()(?!\\s*(?:self|cls)\\b)(.*)$").exec(t); if (d) line("missing-self", "`self` added to `" + m[2] + "`", F, n, d[1] + "self" + (/^\s*\)/.test(d[2]) ? "" : ", ") + d[2], 0); });
      }
      if ((m = /missing 1 required positional argument: 'self'/.exec(text))) lastPlace(function (F, n, t) { var x = /\b([A-Z]\w*)\.(\w+)\(/.exec(t); if (x) line("missing-self", "an object of `" + x[1] + "` made first", F, n, t.replace(x[1] + ".", x[1] + "()."), 0); });
      /* text where a number is needed */
      if (/unsupported operand type\(s\) for .*'str'|not supported between instances of '(?:str|int|float)' and '(?:str|int|float)'|can't multiply sequence|must be str, not int|can only concatenate|bad operand type for .*'str'|an integer is required|'str' object cannot be interpreted as an integer|list indices must be integers/.test(text)) {
        eachLine(function (F, n, t, q) {
          var x = /\[(\w+) for \1 in (.*?\.split\(.*?\))( if [^\]]*)?\]/.exec(t); if (x) line("type", "each part read as a number", F, n, t.replace(x[0], "[int(" + x[1] + ") for " + x[1] + " in " + x[2] + (x[3] || "") + "]"), 0);
          x = /^(\s*[\w, ]+=\s*)(.*?\.split\([^)]*\))\s*$/.exec(t); if (x) line("type", "each part read as a number", F, n, x[1] + "[int(x) for x in " + x[2] + "]", 0.5);
          if (/\binput\(/.test(q) && !/int\(\s*input|float\(\s*input/.test(q)) line("type", "what is typed read as a number", F, n, t.replace(/\binput\(((?:[^()]|\([^()]*\))*)\)/, "int(input($1))"), 0);
          x = /^(\s*\w+\s*=\s*)((?:sys\.argv|os\.environ|\w+)\[[^\]]+\])\s*$/.exec(t); if (x) line("type", "read as a number", F, n, x[1] + "int(" + x[2] + ")", 1.5);
          x = /^(\s*\w+\s*=\s*)["'](-?\d+)["']\s*$/.exec(t); if (x) line("type", "a number, not a text", F, n, x[1] + x[2], 2.5);
        });
        lastPlace(function (F, n, t, q) {
          var x = /([\w.\[\]]+(?:\([^()]*\))?)\s*(\+|-|\*|\/|<=?|>=?|%)\s*([\w.\[\]]+(?:\([^()]*\))?)/.exec(q); if (!x) return;
          var a = t.substr(x.index, x[0].length), l = t.substr(x.index, x[1].length), r = a.slice(a.length - x[3].length);
          var num = want == null || /^-?[\d.]+$/.test(String(want).trim().split(/\s+/).pop());
          (num ? ["int"] : ["str"]).forEach(function (f) { [r, l].forEach(function (side, i) { if (/^(-?\d|int\(|str\()/.test(side)) return; var z = side === l ? f + "(" + l + ")" + a.slice(l.length) : a.slice(0, a.length - r.length) + f + "(" + r + ")"; line("type", "`" + side + "` read as " + (f === "int" ? "a number" : "text"), F, n, t.replace(a, z), 1 + i * 0.2); }); });
        });
      }
      if (/ZeroDivisionError/.test(text)) lastPlace(function (F, n, t, q) { var x = /([\w.]+(?:\([^()]*\))?)\s*(\/\/?|%)\s*([\w.]+(?:\([^()]*\))?)/.exec(q); if (x) { var a = t.substr(x.index, x[0].length), d = a.slice(a.length - x[3].length); line("zero", "0 when `" + d + "` is 0", F, n, t.replace(a, "(" + a + " if " + d + " else 0)"), 1); line("zero", "0.0 when `" + d + "` is 0", F, n, t.replace(a, "(" + a + " if " + d + " else 0.0)"), 2); } });
      if ((m = /'(\w+)' object is not callable/.exec(text))) lastPlace(function (F, n, t, q) {
        var re = /\b(\w+)\(/g, k; while ((k = re.exec(q))) { var nm = k[1], def = -1; F.L.forEach(function (z, i) { if (new RegExp("^\\s*" + nm + "\\s*=(?!=)").test(z)) def = i; }); if (def < 0) continue;
          if (/^(list|str|dict|set|int|float|sum|max|min|len|input|type|id|range|sorted|map|filter|print|next|iter|tuple|any|all)$/.test(nm)) { var nn = nm + "_", L = F.L.map(function (z, i) { return i === n - 1 ? swapName(z, nm, nn, true) : swapName(z, nm, nn, true); }); put("shadow", "`" + nm + "` hid Python's own: renamed to `" + nn + "`", F, L, 0); }
          else line("type", "`" + nm + "[...]` instead of `" + nm + "(...)`", F, n, t.slice(0, k.index) + t.slice(k.index).replace(/\(([^()]*)\)/, "[$1]"), 0.5); }
      });
      if (/'(?:builtin_function_or_method|method|function)' object is not (?:subscriptable|iterable)|type 'builtin_function_or_method'|'builtin_function_or_method'|'method'/.test(text)) lastPlace(function (F, n, t, q) { var re = /\.(\w+)(?![\w(])/g, k; while ((k = re.exec(q))) { var e = k.index + k[0].length; line("told", "`" + k[1] + "()` called", F, n, t.slice(0, e) + "()" + t.slice(e), 0); } var x = /\b(\w+)\[/.exec(q); if (x) line("type", "`" + x[1] + "(...)` instead of `" + x[1] + "[...]`", F, n, t.slice(0, x.index) + t.slice(x.index).replace(/\[([^\[\]]*)\]/, "($1)"), 1); });
      if (/dictionary changed size during iteration|Set changed size during iteration/.test(text)) eachLine(function (F, n, t) { var x = /^(\s*for\s+.+\s+in\s+)([\w.]+(?:\(\))?)(\s*:.*)$/.exec(t); if (x) line("told", "a copy is walked through", F, n, x[1] + "list(" + x[2] + ")" + x[3], 1); });
      if ((m = /(?:local variable '(\w+)' referenced before assignment|cannot access local variable '(\w+)')/.exec(text))) { var v = m[1] || m[2]; lastPlace(function (F, n) { var sc = scopeOf(F, n, lang); if (sc.top) return; if (F.L.some(function (t) { return new RegExp("^" + v + "\\s*=").test(t); })) insert("told", "`" + v + "` is the one of the whole program", F, sc.a + 1, [step(F, sc.a) + "global " + v], 0); }); }
      if ((m = /can only join|expected str instance, (int|float) found/.exec(text))) lastPlace(function (F, n, t) { var x = /(\.join\()((?:[^()]|\([^()]*\))*)(\))/.exec(t); if (x) line("type", "each one as text before joining", F, n, t.replace(x[0], x[1] + "str(x) for x in " + x[2] + x[3]), 0); });
      if (/cannot unpack non-iterable int|'int' object is not iterable/.test(text)) lastPlace(function (F, n, t) { var x = /\bfor\s+\w+\s+in\s+([\w.]+(?:\([^()]*\))?)\s*:/.exec(t); if (x) line("told", "`range(...)` to count", F, n, t.replace("in " + x[1], "in range(" + x[1] + ")"), 0); x = /\bfor\s+\w+\s*,\s*\w+\s+in\s+([\w.]+)\s*:/.exec(t); if (x) { line("told", "`enumerate(...)` gives the place and the value", F, n, t.replace("in " + x[1], "in enumerate(" + x[1] + ")"), 0); line("told", "`.items()` gives the key and the value", F, n, t.replace("in " + x[1], "in " + x[1] + ".items()"), 0); } });
      if (/too many values to unpack|not enough values to unpack/.test(text)) lastPlace(function (F, n, t) { var x = /\bfor\s+(\w+)\s*,\s*(\w+)\s+in\s+([\w.]+)\s*:/.exec(t); if (x) { line("told", "`.items()` gives the key and the value", F, n, t.replace("in " + x[3], "in " + x[3] + ".items()"), 0); line("told", "`enumerate(...)` gives the place and the value", F, n, t.replace("in " + x[3], "in enumerate(" + x[3] + ")"), 0.5); } });
      if (diff && /\{[A-Za-z_][^{}]*\}/.test(String(got))) eachLine(function (F, n, t) { var z = t.replace(/(?<![\w"'])(["'])((?:(?!\1).)*\{[A-Za-z_][^{}]*\}(?:(?!\1).)*)\1(?!\.format)/g, "f$1$2$1"); line("template", "`f` before a text with {...}", F, n, z, 0); });
    }
    function swapName(t, a, b, keepCalls) { var q = mask(t, lang), r = new RegExp("(?<![\\w.])" + esc(a) + "(?!\\w)" + (keepCalls ? "(?!\\s*\\()" : ""), "g"), o = "", at = 0, x; while ((x = r.exec(q))) { o += t.slice(at, x.index) + b; at = x.index + a.length; } return o + t.slice(at); }

    /* a call the object does not have: this language's own word for it */
    function methods() {
      var bad = null, map = WORDS[lang]; if (!map) return;
      if (py) bad = (/has no attribute '(\w+)'/.exec(text) || [])[1]; else if (js) bad = (/(?:\.|')(\w+)'? is not a function|Property '(\w+)' does not exist/.exec(text) || []).slice(1).filter(Boolean)[0]; else if (rb) bad = (/undefined method [`'](\w+)['`]/.exec(text) || [])[1]; else if (java) bad = (/symbol:\s+method (\w+)\(/.exec(text) || [])[1];
      if (!bad || !(bad in map)) return; var to = map[bad];
      (py ? lastPlace : here)(function (F, n, t, q) {
        var x = new RegExp("([\\w$\\])]+(?:\\.[\\w$]+)*)\\." + bad + "\\b(\\((.*?)\\))?").exec(q); if (!x) return;
        var whole = t.substr(x.index, x[0].length), obj = t.substr(x.index, x[1].length), args = x[3] == null ? "" : t.substr(x.index + x[0].length - 1 - x[3].length, x[3].length), r;
        if (to === "len") r = "len(" + obj + ")"; else if (to === "in") r = args + " in " + obj; else if (to === "[]") r = obj + "[" + (args || "0") + "]"; else if (to === "[:]") r = obj + "[" + args.replace(/\s*,\s*/, ":") + "]"; else if (to === ".length") r = obj + ".length"; else if (!to) return; else r = obj + "." + to + (x[2] == null ? "()" : "(" + args + ")");
        line("habit", "`" + bad + "` is `" + (to || "") + "` here", F, n, t.replace(whole, r), 0);
        if (py && to === "append" && /'set' object/.test(text)) line("habit", "a set takes `add`", F, n, t.replace(whole, obj + ".add(" + args + ")"), 0);
      });
    }

    /* the name a function works towards: its last assigned one */
    function lastAssigned(F, n) { var sc = scopeOf(F, n, lang), v = null; for (var i = sc.a + 1; i <= Math.min(sc.b, F.L.length); i++) { var x = /^\s*(?:let\s+(?:mut\s+)?|const\s+|var\s+|int\s+|double\s+|long\s+|String\s+)?([A-Za-z_]\w*)\s*(?::?=(?!=)|[-+*\/]=)/.exec(mask(F.L[i - 1], lang)); if (x) v = x[1]; } return v; }
    /* a function that gives nothing back: its caller printed None, undefined or nothing, or used it and failed */
    function emptyResult() {
      var none = /\bNone\b/.test(String(got)) || /NoneType/.test(text) || /\bundefined\b|NaN/.test(String(got)) || js && diff && got != null && /^\s*$/.test(got) || js && /of undefined|undefined is not/.test(text) || rb && /nil/.test(text + got) || js && diff && want != null && String(want).split(/\s+/).length > String(got).trim().split(/\s+/).length;
      if (!none || !(py || js)) return;
      prog.forEach(function (F) { F.L.forEach(function (t, i) {
        var q = mask(t, lang);
        if (js) { var a = /=>\s*\{\s*([^{};]+);?\s*\}/.exec(q); if (a && !/\breturn\b|=(?!=)/.test(a[1])) { var body = t.substr(a.index, a[0].length); line("missing-return", "the arrow gives its value back", F, i + 1, t.replace(body, body.replace(/\{\s*/, "{ return ")), 0); } }
        var d = py ? /^(\s*)(?:async\s+)?def\s+(\w+)/.exec(q) : /\bfunction\b\s*(\w*)|=>\s*\{\s*$|^\s*(?:async\s+)?(\w+)\s*\([^)]*\)\s*\{\s*$/.exec(q); if (!d || /^\s*(if|for|while|switch|catch)\b/.test(q) || /^(__init__|main)$/.test(d[2] || d[1])) return;
        var e = blockEnd(F, i + 1), rows = F.L.slice(i, e); if (e <= i + 1 || rows.some(function (z) { return /\breturn\b\s*\S/.test(mask(z, lang)); })) return;
        var last = F.L[e - 1], lm = mask(last, lang), w = step(F, i + 1), sc = lastAssigned(F, i + 2);
        if (ind(last) === w && !/^\s*(?:[\w.\[\], ]+\s*(?:[-+*\/]?=)(?!=)|return\b|if\b|for\b|while\b|print\b|console\b|pass\b|\}|raise\b|throw\b|let\b|const\b|var\b)/.test(lm)) line("missing-return", "`return` before the last value of `" + (d[2] || d[1] || "the function") + "`", F, e, w + "return " + last.trim(), 0);
        if (sc) insert("missing-return", "`return " + sc + "` at the end of `" + (d[2] || d[1] || "the function") + "`", F, e + 1, [w + "return " + sc + (js ? ";" : "")], 0.5);
      }); });
    }

    function words() { var w = []; [want].forEach(function (s) { if (s == null) return; String(s).trim().split(/\s+/).concat([String(s).trim()]).forEach(function (x) { var y = /^-?\d+(\.\d+)?$/.test(x) ? x : JSON.stringify(x); if (x && x.length < 40 && w.indexOf(y) < 0 && String(got).indexOf(x) < 0) w.push(y); }); }); return w.slice(0, 3); }

    /* numbers: joined as text, cut to whole numbers, printed with the wrong format */
    function numbers() {
      if (!diff || want == null || got == null) return;
      var W1 = String(want).trim(), G1 = String(got).trim(), wn = /-?\d+\.\d+/.exec(W1), wantNum = /^-?\d+(\.\d+)?$/.test(W1);
      if (js && wantNum && /^-?[\d.]+$/.test(G1) && G1.length > 1) eachLine(function (F, n, t, q) { var x = /(?<![\w.$"'`)\]])([A-Za-z_$][\w$.]*(?:\[\w+\])?)\s*\+\s*([A-Za-z_$][\w$.]*(?:\[\w+\])?)(?![\w$(.])/.exec(q); if (x) { line("type", "both read as numbers", F, n, t.replace(t.substr(x.index, x[0].length), "Number(" + x[1] + ") + Number(" + x[2] + ")"), 0); } });
      if (js && wantNum) eachLine(function (F, n, t, q) { var x = /^(\s*)([\w$.]+)\s*\+=\s*([\w$.\[\]]+)\s*;?\s*$/.exec(q); if (x) line("type", "`" + x[3] + "` added as a number", F, n, x[1] + x[2] + " += Number(" + x[3] + ");", 1); });
      if (wn) eachLine(function (F, n, t, q) {
        if (py && /\/\//.test(q)) line("operator", "`//` cuts to a whole number, `/` does not", F, n, sub(t, /\/\//, "/"), 0);
        if (py && /\bint\(/.test(q)) line("type", "`int()` cuts the number off", F, n, t.replace(/\bint\(/, "float("), 1);
        var x; if ((c || cpp || java) && (x = /(?<![\w.])([A-Za-z_]\w*(?:\([^()]*\))?)\s*\/\s*([A-Za-z_]\w*(?:\([^()]*\))?|\d+)(?![\w.])/.exec(q))) line("operator", "divided as a decimal number", F, n, t.replace(t.substr(x.index, x[0].length), "(double) " + x[1] + " / " + x[2]), 0);
        if ((c || cpp || java) && (x = /(?<![\w.])(\d+)\s*\/\s*(\d+)(?![\w.])/.exec(q))) line("operator", "divided as a decimal number", F, n, t.replace(x[0], x[1] + ".0 / " + x[2]), 0);
        if (js && /Math\.(floor|round|trunc)\(/.test(q)) line("operator", "not rounded", F, n, t.replace(/Math\.(floor|round|trunc)\(/, "("), 2);
        if (go && (x = /(?<![\w.])([a-z]\w*)\s*\/\s*([a-z]\w*)(?![\w.(])/.exec(q))) line("operator", "divided as a decimal number", F, n, t.replace(x[0], "float64(" + x[1] + ") / float64(" + x[2] + ")"), 0);
        if (rs && (x = /(?<![\w.])([a-z]\w*)\s*\/\s*([a-z]\w*)(?![\w.(])/.exec(q))) line("operator", "divided as a decimal number", F, n, t.replace(x[0], x[1] + " as f64 / " + x[2] + " as f64"), 0);
      });
      if (c || cpp) printfs(wn);
    }
    function printfs(wn) {
      eachLine(function (F, n, t) {
        var x = /\bprintf\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*(.*)\)\s*;/.exec(t); if (!x) return;
        var sp = [], re = /%[-+0 #]*\d*(?:\.\d+)?(?:hh|h|ll|l|z)?[diuxXoscfgeEp]/g, k, args = [], d = 0, a = "", s = x[2]; while ((k = re.exec(x[1]))) sp.push([k.index, k[0]]);
        for (var i = 0; i < s.length; i++) { if (s[i] === "(" || s[i] === "[") d++; if (s[i] === ")" || s[i] === "]") d--; if (s[i] === "," && !d) { args.push(a.trim()); a = ""; } else a += s[i]; } args.push(a.trim());
        var all = F.L.join("\n"), f = x[1], moved = 0, any = false;
        sp.forEach(function (p, j) {
          var nm = /^[A-Za-z_]\w*/.exec(args[j] || ""), ty = !nm ? /^\d+\.\d+/.test(args[j] || "") ? "double" : null : /^(sqrt|pow|fabs|sin|cos|floor|ceil|exp|log)$/.test(nm[0]) ? "double" : (new RegExp("\\b(double|float|long long|long|unsigned long|size_t|unsigned|int|char\\s*\\*|const char\\s*\\*|char)\\s*\\*?\\s*(?:\\w+\\s*(?:=[^,;]*)?,\\s*)*" + nm[0] + "\\s*(\\[|\\(|=|;|,|\\))").exec(all) || [])[1];
          if (/^\(\w+\)/.test(args[j] || "")) ty = /^\((\w+)\)/.exec(args[j])[1]; if (!ty) return;
          var arr = nm && new RegExp("\\bchar\\s+" + nm[0] + "\\s*\\[").test(all) && args[j] === nm[0], isP = /char\s*\*/.test(ty) || nm && new RegExp("\\bchar\\s*\\*\\s*" + nm[0] + "\\b").test(all) && args[j] === nm[0];
          var need = arr || isP ? "%s" : /double|float/.test(ty) ? (wn ? "%." + wn[0].split(".")[1].length + "f" : "%f") : ty === "long long" ? "%lld" : ty === "unsigned long" || ty === "size_t" ? "%zu" : ty === "long" ? "%ld" : ty === "char" ? "%c" : ty === "unsigned" ? "%u" : "%d";
          if (need[need.length - 1] === p[1][p[1].length - 1] && need.indexOf("l") < 0 && !(wn && /f$/.test(need) && p[1] !== need)) return; if (need === p[1]) return;
          f = f.slice(0, p[0] + moved) + need + f.slice(p[0] + moved + p[1].length); moved += need.length - p[1].length; any = true;
        });
        if (any) line("format", "the format fits what is printed", F, n, t.replace(x[1], function () { return f; }), 0);
      });
    }

    /* Python keeps one list or dict as a default for every call */
    function sharedDefault() {
      if (!diff || !py) return;
      eachLine(function (F, n, t, q) { var x = /^(\s*)def\s+\w+\(.*?\b(\w+)\s*=\s*(\[\]|\{\}|set\(\)|list\(\)|dict\(\))/.exec(q); if (!x) return; var L = F.L.slice(), w = step(F, n), e = n - 1; L[e] = t.replace(new RegExp("\\b" + x[2] + "\\s*=\\s*" + esc(x[3])), x[2] + "=None"); L.splice(n, 0, w + "if " + x[2] + " is None:", w + "    " + x[2] + " = " + x[3]); put("shared-default", "`" + x[2] + "` starts new in every call", F, L, 0); });
      if (/lambda/.test(prog.map(function (F) { return F.L.join("\n"); }).join("\n"))) eachLine(function (F, n, t) { var x = /\blambda\s*(\w*)\s*:\s*(.*?)\bi\b/.exec(t); if (x) line("shared-default", "the lambda keeps its own `i`", F, n, t.replace(/\blambda\s*(\w*)\s*:/, function (z, a) { return "lambda " + (a ? a + ", " : "") + "i=i:"; }), 1); });
    }

    /* a loop that never ends: nothing in it changes what it waits for */
    function loops() {
      if (!slow) return;
      eachLine(function (F, n, t, q) {
        var x = py ? /^(\s*)while\s+(.+):\s*$/.exec(q) : /^(\s*)(?:\}\s*)?while\s*[(\[]*\s*(.+?)[)\]]*\s*(?:\{|;\s*do|do)?\s*$/.exec(q); if (!x) return;
        var e = blockEnd(F, n), body = F.L.slice(n, e).map(function (z) { return mask(z, lang); }).join("\n"), ids = (x[2].match(/[A-Za-z_]\w*/g) || []).filter(function (v) { return !/^(and|or|not|len|True|False|lt|gt|le|ge|eq|ne|true|false|length|size)$/.test(v); });
        ids.filter(function (v, i) { return ids.indexOf(v) === i; }).forEach(function (v) {
          var r = new RegExp("(^|[^\\w.])" + v + "\\s*([-+*\\/]?=(?!=)|\\+\\+|--)|\\(\\(\\s*" + v); if (r.test(body)) return;
          var up = new RegExp("\\b" + v + "\\b\\s*(<|-lt|-le|!=)").test(x[2]) || new RegExp("(>|-gt|-ge)\\s*\\$?" + v + "\\b").test(x[2]), w = step(F, n), s1 = sh ? ["((" + v + "++))", "((" + v + "--))"] : py || rb ? [v + " += 1", v + " -= 1"] : [v + "++;", v + "--;"];
          insert("loop-step", "`" + v + "` moves on in every round", F, e + 1, [w + (up ? s1[0] : s1[1])], 0); insert("loop-step", "`" + v + "` moves on in every round", F, e + 1, [w + (up ? s1[1] : s1[0])], 3);
        });
      });
      eachLine(function (F, n, t, q) {
        var x = /\bfor\s*\((.*?);\s*(\w+)\s*(<=?|>=?)\s*(.*?);\s*\2(\+\+|--)\s*\)/.exec(q); if (x && (/</.test(x[3]) && x[5] === "--" || />/.test(x[3]) && x[5] === "++")) line("loop-step", "the loop counts the other way", F, n, t.replace(x[2] + x[5], x[2] + (x[5] === "++" ? "--" : "++")), 0);
        x = /^(\s*)(\w+)\s*([-+])=\s*1\s*;?\s*$/.exec(q); if (x) line("loop-step", "`" + x[2] + "` counts the other way", F, n, t.replace(x[3] + "=", (x[3] === "+" ? "-" : "+") + "="), 1.5);
      });
    }

    /* a = b then b = a + b: the second one already sees the new a */
    function together() {
      if (!diff || !(py || js || rb || go)) return;
      prog.forEach(function (F) { for (var i = 0; i + 1 < F.L.length; i++) {
        var a = /^(\s*)([A-Za-z_]\w*)\s*=\s*([^=].*?);?\s*$/.exec(mask(F.L[i], lang)), b = /^(\s*)([A-Za-z_]\w*)\s*=\s*([^=].*?);?\s*$/.exec(mask(F.L[i + 1], lang));
        if (!a || !b || a[1] !== b[1] || a[2] === b[2] || !new RegExp("\\b" + a[2] + "\\b").test(b[3]) || !new RegExp("\\b" + b[2] + "\\b").test(a[3])) continue;
        var ra = F.L[i].replace(/^\s*\w+\s*=\s*/, "").replace(/;\s*$/, ""), rb1 = F.L[i + 1].replace(/^\s*\w+\s*=\s*/, "").replace(/;\s*$/, ""), L = F.L.slice();
        L.splice(i, 2, a[1] + (js ? "[" + a[2] + ", " + b[2] + "] = [" + ra + ", " + rb1 + "];" : a[2] + ", " + b[2] + " = " + ra + ", " + rb1)); put("together", "`" + a[2] + "` and `" + b[2] + "` change at the same moment", F, L, 0);
      } });
    }

    /* a missing key or value that should print as something: the expected output says what */
    function fallback() {
      if (!py || !/KeyError/.test(text)) return;
      lastPlace(function (F, n, t, q) { var x = /\b(\w+)\[([^\[\]]+)\](?!\s*[-+*\/]?=(?!=))/.exec(q); if (!x) return; var a = t.substr(x.index, x[0].length), k = a.slice(x[1].length + 1, -1); words().concat(["0", '""']).slice(0, 4).forEach(function (w, i) { line("null-guard", "`" + w + "` for a key that is not there", F, n, t.replace(a, x[1] + ".get(" + k + ", " + w + ")"), 2 + i * 0.2); }); });
    }

    /* a sum, a list or a text that is added to before it exists */
    function firstValue() {
      var nm = (/(?:name|local variable) '(\w+)' (?:is not defined|referenced)|cannot access local variable '(\w+)'|(\w+) is not defined|undefined local variable or method [`'](\w+)|undefined: (\w+)/.exec(text) || []).slice(1).filter(Boolean)[0], F0 = null, n0 = 0;
      function tryName(v, F, n) {
        var sc = scopeOf(F, n, lang), use = null, kind = "0"; for (var i = sc.a; i <= Math.min(sc.b, F.L.length) && !use; i++) { var q = mask(F.L[i - 1], lang); if (new RegExp("(?<![\\w.])" + v + "\\s*([-+*\\/]=|\\+\\+|--)|(?<![\\w.])" + v + "\\s*=\\s*" + v + "\\b").test(q)) { use = i; if (new RegExp(v + "\\s*\\*=").test(q)) kind = "1"; if (/\+=\s*["'`\[]/.test(F.L[i - 1])) kind = /\+=\s*\[/.test(F.L[i - 1]) ? "[]" : '""'; } if (new RegExp("(?<![\\w.])" + v + "\\.(append|push|add|extend)\\b|(?<![\\w.])" + v + "\\s*<<").test(q)) { use = i; kind = "[]"; } if (!use && new RegExp("(?<![\\w.])" + v + "\\[[^\\]]+\\]\\s*=").test(q)) { use = i; kind = "{}"; } }
        if (!use || sc.top && use < 2 && false) return; var at = sc.top ? 1 : sc.a + 1; for (var j = at; j < use; j++) if (new RegExp("^\\s*(for|while)\\b|\\.each\\b|\\bforEach\\b").test(F.L[j - 1])) { at = j; break; } if (at > use) at = use;
        var w = ind(F.L[at - 1] || ""), pre = js ? "let " : "", end = js ? ";" : ""; insert("first-value", "`" + v + "` starts at " + kind, F, at, [w + pre + v + (go ? " := " : " = ") + kind + end], 0);
      }
      if (nm) { (py ? lastPlace : here)(function (F, n) { F0 = F; n0 = n; }); if (F0) tryName(nm, F0, n0); }
      if (rb && /undefined method [`']\+' for nil/.test(text)) here(function (F, n, t) { var x = /(\w+)\s*\+=/.exec(t); if (x) tryName(x[1], F, n); });
    }

    /* = where == was meant, in a condition */
    function assignInTest() {
      if (sh || go || rs) return;
      eachLine(function (F, n, t, q) { var x = /\b(if|while|elif|else if|return)\b/.exec(q); if (!x) return; var r = q.slice(x.index), k = /(?<![=!<>+\-*\/%:&|^])=(?![=>])/.exec(r); if (!k || x[1] === "return" && !/\(.*=/.test(r)) return; var body = /\)\s*[^)]*$/.exec(r); var paren = r.indexOf("("), p = x.index + k.index; if (!py && !rb) { var d = 0, end = r.length; for (var i = paren; i >= 0 && i < r.length; i++) { if (r[i] === "(") d++; if (r[i] === ")" && --d === 0) { end = i; break; } } if (k.index > end) return; } line("operator", "`=` changed to `" + (js ? "===" : "==") + "`: it compares", F, n, t.slice(0, p) + (js ? "===" : "==") + t.slice(p + 1), 0.5); });
    }

    /* C and C++: a pointer to nothing, a loop past the end of an array */
    function cRuntime() {
      if (!/Segmentation fault|SIGSEGV|exit 139|core dumped|stack smashing|Aborted|Bus error|heap-buffer|stack-buffer/.test(text) && !diff) return;
      prog.forEach(function (F) {
        var size = {}; F.L.forEach(function (t) { var x = /\b\w+\s+(\w+)\s*\[\s*(\w+)\s*\]/.exec(mask(t, lang)); if (x) size[x[1]] = x[2]; var y = /\b\w+\s+(\w+)\s*\[\s*\]\s*=\s*\{([^}]*)\}/.exec(t); if (y) size[y[1]] = String(y[2].split(",").length); });
        F.L.forEach(function (t, i) {
          var q = mask(t, lang), x = /\bfor\s*\(.*?;\s*(\w+)\s*(<=?)\s*(\w+)\s*;/.exec(q);
          if (x) { var near = F.L.slice(i, i + 6).join("\n"), a = new RegExp("(\\w+)\\s*\\[\\s*" + x[1] + "\\s*\\]").exec(near); if (a && size[a[1]] && !(x[2] === "<" && x[3] === size[a[1]])) line("bounds", "the loop ends where `" + a[1] + "` ends", F, i + 1, t.replace(new RegExp(x[1] + "\\s*" + x[2] + "\\s*" + x[3]), x[1] + " < " + size[a[1]]), 0); }
          x = /^(\s*)((?:struct\s+)?\w+)\s*\*\s*(\w+)\s*(?:=\s*(?:NULL|0|nullptr))?\s*;/.exec(q);
          if (x && F.L.slice(i + 1).some(function (z) { return new RegExp("\\*\\s*" + x[3] + "\\s*=|" + x[3] + "\\s*(->|\\[)").test(z); }) && !F.L.slice(i + 1).some(function (z) { return new RegExp("(^|[^*\\w])" + x[3] + "\\s*=(?!=)").test(z); })) {
            var L = F.L.slice(); L[i] = x[1] + x[2] + " *" + x[3] + " = " + (cpp ? "new " + x[2] + "();" : "malloc(sizeof(" + x[2] + "));"); if (c && !/stdlib\.h/.test(L.join("\n"))) L.splice(importAt(F) - 1, 0, "#include <stdlib.h>"); put("null-pointer", "`" + x[3] + "` points at memory of its own", F, L, 0.5);
          }
          x = /\bscanf\(\s*"[^"]*"\s*,\s*([A-Za-z_]\w*)\s*\)/.exec(t); if (x && !size[x[1]]) line("told", "`scanf` needs `&" + x[1] + "`", F, i + 1, t.replace(/,\s*([A-Za-z_]\w*)\s*\)/, ", &$1)"), 0);
          x = /^(\s*(?:int|long|double|float|unsigned|size_t|long long))\s+(\w+)\s*;\s*$/.exec(q); if (x) line("first-value", "`" + x[2] + "` starts at 0", F, i + 1, x[1] + " " + x[2] + " = 0;", 1.5);
        });
      });
    }

    /* a program that prints nothing because nobody starts it */
    function callMain() {
      prog.forEach(function (F) { var all = F.L.map(function (t) { return mask(t, lang); }).join("\n"), x = py ? /^def\s+(main|run|start)\s*\(\s*\)/m.exec(all) : js ? /^(?:async\s+)?function\s+(main|run|start)\s*\(\s*\)/m.exec(all) : sh ? /^(main|run)\s*\(\)/m.exec(all) : null; if (!x) return; var calls = all.split(new RegExp("\\b" + x[1] + "\\b")).length - 1; if (calls > 1) return; var L = F.L.slice(); while (L.length && blank(L[L.length - 1])) L.pop(); put("not-started", "`" + x[1] + "` is called", F, L.concat(["", x[1] + (sh ? "" : js ? "();" : "()"), ""]), 0); });
    }
  }
  R.firstAid = firstAid;
  if (typeof module !== "undefined" && module.exports) module.exports = firstAid;
})(typeof window !== "undefined" ? window : globalThis);
