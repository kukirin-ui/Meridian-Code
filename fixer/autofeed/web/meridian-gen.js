/* Meridian error generator (window.MeridianGen). Builds a real, deterministic program for one language out of the code
   blocks in gen/<lang>.json, runs it in the Sandbox (its stdout becomes the expected output), then breaks a copy with
   1 to 3 faults from the language's catalogue and keeps the real error the broken copy produces.
   The engine only assembles and mutates; every program, fault and command lives in the data files.

   Data file (gen/<lang>.json), in short:
     names   { main, mod, hdr? }             file names; {x} = b, c for the 2nd and 3rd file
     head    { main:[], mod:[] }             first lines of each file; import: line(s) main adds per module file
     ns/pub  { main, mod }                   how main calls a block's test (prefix) and what a module's test needs (pub/export)
     call, main, tail                        the runner: one call line per block instance, %CALLS% %N% %EXPORTS% markers
     run     { build, cmd } or variants      %SRC% = source files, %MAIN% = main file
     rx      [{ kind, re, to, zone, balanced?, desc? }]   line faults found by pattern (syntax, wrong import)
     blocks  [{ id, p:{A:[lo,hi]}, code:[] }]
     snippets [{ id, size, p:{A:[lo,hi], W:["word", ...]}, code:[] }]   whole programs for the sizes below 100 lines
     minProgram, snippetNote                 languages that need boilerplate (C, C++, Go): the smallest valid program's lines
   In block code: @N@ name suffix of the instance, @T@ its test function, @P@ pub/export prefix, @M@ the file's table
   (Lua), @A@..@D@ constants. A fault site is written inline as §kind§clean text§broken text§ (one line, no § inside).
   Each test prints one line and returns its number of failed checks; main exits 1 when any check failed.

   Sizes below 100 lines (1, 5, 10, 25, 50) use the snippet tier instead: one tiny real program of that tier, no
   self-test harness (it would not fit), always one file. Real bugs are often 1 to 3 lines, and small cases let the
   knowledge cards grow from simple to complex. A snippet prints a computed result, so the clean stdout is the expected
   output. Its line count is at most the size; where a language needs boilerplate (C needs #include and main, Go needs
   package, import and func main) "1 line" means the smallest valid program, given as minProgram in its data file. */
(function (W) {
  "use strict";
  var LANGS = ["python", "c", "cpp", "javascript", "typescript", "bash", "go", "rust", "lua", "ruby"];
  var SIZES = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000], MAX_LINES = 5000;
  var MULTI_MIN = 100;   /* the harness (and so project mode) starts here; below it the snippet tier is used */
  var LABEL = {
    syntax: "syntax error", undefined_name: "undefined name", wrong_import: "wrong import", type_mismatch: "type mismatch",
    off_by_one: "off-by-one", null_deref: "null dereference", inverted_condition: "inverted condition",
    wrong_operator: "wrong operator", wrong_return: "wrong return value", resource_leak: "resource not closed",
    overflow: "integer overflow"
  };
  var data = {}, tsMode = null, installed = null;

  /* ---------- seeded randomness: same seed, same program, same faults ---------- */
  function rngOf(seed) {
    var s = typeof seed === "number" ? seed >>> 0 : 0;
    if (typeof seed === "string") for (var i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 2654435761) >>> 0;
    var r = function () {   /* mulberry32 */
      s = (s + 0x6D2B79F5) >>> 0; var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.int = function (lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); };
    r.pick = function (a) { return a[Math.floor(r() * a.length)]; };
    return r;
  }

  /* ---------- data: preloaded (window.MERIDIAN_GEN, e.g. inlined by the build) or read from gen/<lang>.json ---------- */
  function load(lang) {
    if (data[lang]) return Promise.resolve(data[lang]);
    if (W.MERIDIAN_GEN && W.MERIDIAN_GEN[lang]) return Promise.resolve(data[lang] = W.MERIDIAN_GEN[lang]);
    return new Promise(function (ok, bad) {
      /* XHR, not fetch: a WebView page on file:// can read its own files with XHR when file access allows it */
      var x = new XMLHttpRequest();
      x.open("GET", "gen/" + lang + ".json");
      x.onload = function () {
        try { ok(data[lang] = JSON.parse(x.responseText)); } catch (e) { bad(new Error("gen/" + lang + ".json is not valid JSON: " + e.message)); }
      };
      x.onerror = function () { bad(new Error("gen/" + lang + ".json could not be read")); };
      x.send();
    });
  }

  /* ---------- program assembly ---------- */
  function fill(s, map) { return s.replace(/\{(\w+)\}/g, function (m, k) { return k in map ? map[k] : m; }); }
  var SITE = /§(\w+)§([^§]*)§([^§]*)§/g;

  /* one block instance: lines with sites resolved to clean text, and every site as its own one-line fault candidate */
  function instance(L, blk, idx, rng, role) {
    var suf = "_" + String.fromCharCode(97 + rng.int(0, 25), 97 + rng.int(0, 25)) + idx.toString(36);
    var vals = { N: suf, T: "t_" + blk.id + suf, P: L.pub[role] || "", M: "T" };
    Object.keys(blk.p || {}).forEach(function (k) {   /* [lo, hi] is a number range, a list of strings is a choice */
      var r = blk.p[k]; vals[k] = typeof r[0] === "string" ? rng.pick(r) : String(rng.int(r[0], r[1]));
    });
    var lines = [], sites = [];
    blk.code.forEach(function (raw) {
      var t = raw.replace(/@(\w)@/g, function (m, k) { return k in vals ? vals[k] : m; });
      var found = [], m; SITE.lastIndex = 0;
      while ((m = SITE.exec(t))) found.push(m);
      var clean = t.replace(SITE, "$2");
      found.forEach(function (f, i) {
        var j = 0, broken = t.replace(SITE, function (all, k, c, b) { return j++ === i ? b : c; });
        sites.push({ at: lines.length, kind: f[1], to: broken });
      });
      lines.push(clean);
    });
    return { test: vals.T, suffix: suf, lines: lines, sites: sites };
  }

  function srcName(L, i) { return i === 0 ? L.names.main : fill(L.names.mod, { x: "bc"[i - 1] }); }
  function modName(L, i) { return srcName(L, i).replace(/\.\w+$/, ""); }

  /* below MULTI_MIN lines: one snippet of exactly this size tier, as a one-file program */
  function snippet(L, size, rng) {
    var tier = (L.snippets || []).filter(function (s) { return s.size === size; });
    if (!tier.length) throw new Error("no " + size + "-line snippets for " + L.lang);
    var blk = rng.pick(tier), it = instance(L, blk, 0, rng, "main"), path = L.names.main;
    if (it.lines.length > Math.max(size, L.minProgram || 1)) throw new Error("generator bug: snippet " + blk.id + " has " + it.lines.length + " lines, more than " + size);
    return {
      files: [{ path: path, lines: it.lines, zone: it.lines.map(function () { return "block"; }) }],
      sites: it.sites.map(function (s) { return { file: path, line: s.at + 1, kind: s.kind, to: s.to }; }),
      tests: 0, suffixes: {}   /* no generated names: undefined-name faults are the snippet's own inline sites */
    };
  }

  function build(L, size, nfiles, rng) {
    if (size < MULTI_MIN) return snippet(L, size, rng);
    var target = Math.min(size, MAX_LINES), files = [], idx = 0;
    /* lines that do not depend on the blocks (heads, imports, runner, tails, headers): measured on an empty program */
    var empty = [], fixed = 0;
    for (var e = 0; e < nfiles; e++) empty.push([]);
    assemble(L, empty).files.forEach(function (F) { fixed += F.lines.length; });
    var budget = Math.max(20, target - fixed), per = budget / nfiles, used = 0;
    var bySize = L.blocks.slice().sort(function (a, b) { return a.code.length - b.code.length; });
    for (var f = 0; f < nfiles; f++) {
      var insts = [], lines = 0, room = f === nfiles - 1 ? budget - used : per;
      for (;;) {
        var cost = function (b) { return b.code.length + 2 + (L.hdr && f > 0 ? 1 : 0); };   /* + blank line, call line (+ prototype) */
        var fits = L.blocks.filter(function (b) { return lines + cost(b) <= room; });
        if (!fits.length) { if (!insts.length) fits = [bySize[0]]; else break; }
        var b = rng.pick(fits), inst = instance(L, b, idx++, rng, f ? "mod" : "main");
        insts.push(inst); lines += cost(b);
      }
      used += lines; files.push(insts);
    }
    return assemble(L, files);
  }

  /* lines of every file with a zone per line: head (imports), block, run (runner); sites carry absolute line numbers */
  function assemble(L, files) {
    var out = [], sites = [], n = 0, calls = [];
    files.forEach(function (insts, f) {
      var role = f ? "mod" : "main", mod = modName(L, f), ns = fill(L.ns[role], { mod: mod });
      insts.forEach(function (it) { n++; calls.push(fill(L.call, { ns: ns, fn: it.test })); });
    });
    files.forEach(function (insts, f) {
      var role = f ? "mod" : "main", lines = [], zone = [], path = srcName(L, f);
      var push = function (t, z) { lines.push(t); zone.push(z); };
      L.head[role].forEach(function (t) { push(fill(t, { mod: modName(L, f), hdr: L.hdr ? fill(L.hdr.name, { x: "bc"[f - 1] }) : "" }), "head"); });
      if (!f) for (var m = 1; m < files.length; m++) (L.import || []).forEach(function (t) {
        push(fill(t, { mod: modName(L, m), hdr: L.hdr ? fill(L.hdr.name, { x: "bc"[m - 1] }) : "" }), "head");
      });
      insts.forEach(function (it) {
        push("", "run");
        var base = lines.length;
        it.lines.forEach(function (t) { push(t, "block"); });
        it.sites.forEach(function (s) { sites.push({ file: path, line: base + s.at + 1, kind: s.kind, to: s.to }); });
      });
      var exp = insts.map(function (it) { return fill(L.export || "{fn}", { fn: it.test }); }).join(L.exportSep || ", ");
      var tail = (f ? L.tail.mod : L.main.concat(L.tail.main));
      tail.forEach(function (t) {
        if (t === "%CALLS%") return calls.forEach(function (c) { push(c, "run"); });
        push(t.replace("%N%", String(n)).replace("%EXPORTS%", exp), "run");
      });
      out.push({ path: path, lines: lines, zone: zone });
    });
    if (L.hdr) files.forEach(function (insts, f) {   /* C/C++: a header with the module's test prototypes */
      if (!f) return;
      var name = fill(L.hdr.name, { x: "bc"[f - 1] }), guard = name.toUpperCase().replace(/\W/g, "_"), lines = [];
      L.hdr.lines.forEach(function (t) {
        if (t === "%PROTOS%") insts.forEach(function (it) { lines.push(fill(L.hdr.proto, { fn: it.test })); });
        else lines.push(fill(t, { guard: guard }));
      });
      out.push({ path: name, lines: lines, zone: lines.map(function () { return "head"; }), header: true });
    });
    var suffixes = {};
    files.forEach(function (insts) { insts.forEach(function (it) { suffixes[it.suffix] = 1; }); });
    return { files: out, sites: sites, tests: n, suffixes: suffixes };
  }

  /* ---------- fault candidates ---------- */
  function balanced(t) { return (t.match(/\(/g) || []).length === (t.match(/\)/g) || []).length; }

  function candidates(L, prog) {
    var all = prog.sites.slice();
    (L.rx || []).forEach(function (r) {
      var re = new RegExp(r.re);
      prog.files.forEach(function (F) {
        F.lines.forEach(function (t, i) {
          if (F.zone[i] !== (r.zone || "block") || !re.test(t) || (r.balanced && !balanced(t))) return;
          var to = t.replace(re, r.to);
          if (to !== t) all.push({ file: F.path, line: i + 1, kind: r.kind, to: to, desc: r.desc });
        });
      });
    });
    /* undefined name: a later use of an instance's own name (function, type) misspelled, so it names nothing.
       Module files are read first so that a definition is seen before main's call to it; text inside quotes is skipped. */
    var names = {}, order = [], suf = prog.suffixes;
    prog.files.filter(function (F) { return F.path !== prog.files[0].path; }).concat([prog.files[0]]).forEach(function (F) {
      F.lines.forEach(function (t, i) {
        if (F.zone[i] === "head") return;
        var re = /[A-Za-z_]\w*/g, m;
        while ((m = re.exec(t))) {
          var u = m[0].lastIndexOf("_");
          if (u < 1 || !suf[m[0].slice(u)] || (t.slice(0, m.index).match(/["']/g) || []).length % 2) continue;
          if (!names[m[0]]) { names[m[0]] = 1; continue; }   /* first sight is the definition */
          order.push({ F: F, i: i, at: m.index, name: m[0] });
        }
      });
    });
    order.forEach(function (o) {
      var bad = typo(o.name, names); if (!bad) return;
      var t = o.F.lines[o.i];
      all.push({ file: o.F.path, line: o.i + 1, kind: "undefined_name", to: t.slice(0, o.at) + bad + t.slice(o.at + o.name.length),
        desc: "`" + bad + "` is used but never defined (typo of `" + o.name + "`)" });
    });
    return all;
  }

  function typo(name, names) {
    var cut = name.lastIndexOf("_"), base = name.slice(0, cut), suf = name.slice(cut);
    for (var i = Math.floor(base.length / 2); i < base.length - 1; i++) {
      if (base[i] !== base[i + 1] && /[A-Za-z]/.test(base[i]) && /[A-Za-z]/.test(base[i + 1])) {
        var t = base.slice(0, i) + base[i + 1] + base[i] + base.slice(i + 2) + suf;
        if (!names[t]) return t;
      }
    }
    return names[base + "s" + suf] ? null : base + "s" + suf;
  }

  function describe(c, from) {
    if (c.desc) return c.desc;
    var a = from, b = c.to, p = 0, s = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    /* show whole words and operators: `-gt` to `-lt`, `!==` to `===`, not `g` to `l` or `!` to `=` */
    while (p > 0 && /\w/.test(a[p - 1]) && /\w/.test(a[p] || "")) p--;
    while (s > 0 && /\w/.test(a[a.length - s]) && /\w/.test(a[a.length - s - 1] || "")) s--;
    var op = /[=!<>&|+\-*\/%]/;
    while (p > 0 && op.test(a[p - 1])) p--;
    while (s > 0 && op.test(a[a.length - s])) s--;
    var x = a.slice(p, a.length - s).trim(), y = b.slice(p, b.length - s).trim();
    var what = !y ? "`" + x + "` removed" : !x ? "`" + y + "` added" : "`" + x + "` changed to `" + y + "`";
    return (LABEL[c.kind] || c.kind) + ": " + what;
  }

  /* ---------- running ---------- */
  function texts(prog, faults) {
    return prog.files.map(function (F) {
      var lines = F.lines.slice();
      faults.forEach(function (c) { if (c.file === F.path) lines[c.line - 1] = c.to; });
      return { path: F.path, text: lines.join("\n") + "\n" };
    });
  }

  function runSpec(L, prog) {
    var r = L.run, note = "";
    if (L.lang === "typescript") { r = L.run[tsMode.via]; note = tsMode.note; }
    var src = prog.files.filter(function (F) { return !F.header; }).map(function (F) { return F.path; });
    if (r.single && src.length === 1) r = r.single;
    var map = function (s) { return s.replace(/%SRC%/g, src.join(" ")).replace(/%MAIN%/g, src[0]); };
    var o = { build: map(r.build || ""), cmd: map(r.cmd) };
    if (note) o.note = note;
    return o;
  }

  function sandboxRun(o) {
    return W.MeridianEngines.code({ lang: o.lang, files: o.files, build: o.build, cmd: o.cmd, limit: o.timeoutS, buildLimit: o.buildTimeoutS, memMB: o.memMB }, { from: "fixer" });
  }

  /* TypeScript: tsc when installed (type errors are real build errors), else node's own type stripping (22.6+) */
  function probeTs() {
    if (tsMode) return Promise.resolve(tsMode);
    var cmd = "if command -v tsc >/dev/null 2>&1; then echo \"tsc $(tsc --version 2>&1)\"; fi; echo \"node $(node --version 2>&1)\"";
    return sandboxRun({ lang: "typescript", files: [], build: "", cmd: cmd, timeoutS: 30, memMB: 512 }).then(function (r) {
      var out = r.out || "", t = out.match(/^tsc .*?(\d+\.\d+(\.\d+)?)/m), n = out.match(/^node v(\d+)\.(\d+)/m);
      if (t) return (tsMode = { via: "tsc", note: "TypeScript compiled with tsc " + t[1] + ", run with node" });
      if (n && (+n[1] > 22 || (+n[1] === 22 && +n[2] >= 6)))
        return (tsMode = { via: "strip", note: "tsc not installed: node v" + n[1] + "." + n[2] + " runs the .ts files with --experimental-strip-types (types are not checked)" });
      throw new Error("TypeScript needs tsc (npm install -g typescript) or node 22.6 or newer");
    });
  }

  function checkTools(lang) {
    return (installed ? Promise.resolve(installed) : W.MeridianEngines.ask("run", "tools", {}, { from: "fixer" }).then(function (r) { return r.output ? (installed = r.output.langs) : {}; })).then(function (m) {
      if (m[lang] === false) throw new Error("The " + lang + " tools are not installed in Termux");
    });
  }

  function fails(r, expect) { return !r.ok || r.timedOut || r.out !== expect; }

  /* the broken copy's real result: the tool's own error text, or for a run that only printed something else, where it differs */
  function errorOf(L, r, expect) {
    var a = expect.split("\n"), b = (r.out || "").split("\n"), i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    var diff = "stdout differs from the expected output at line " + (i + 1) + "\nexpected: " + (a[i] === undefined ? "(end of output)" : a[i]) +
      "\ngot:      " + (b[i] === undefined ? "(end of output)" : b[i]);
    if (r.timedOut) return { tool: r.phase === "build" ? L.tools.build : L.tools.run, exit: r.exit, text: ("timed out\n" + (r.err || "")).slice(-4000) };
    if (r.ok) return { tool: "diff", exit: r.exit, text: "exit 0, but " + diff };
    var tool = r.phase === "build" ? L.tools.build : L.tools.run;
    if (r.phase === "build") return { tool: tool, exit: r.exit, phase: "build", text: ((r.err || "") + (r.out || "")).slice(-4000) };   /* tsc reports on stdout */
    if (r.err && r.err.trim()) return { tool: tool, exit: r.exit, text: r.err.slice(-4000) };
    /* no stderr: the program's own self-tests failed and it exited non-zero */
    return { tool: tool, exit: r.exit, text: ("exit " + r.exit + ", " + diff + "\n--- stdout (end) ---\n" + (r.out || "").slice(-3000)) };
  }

  /* ---------- make ---------- */
  function make(opts) {
    opts = opts || {};
    var lang = opts.lang, size = +opts.size || 100, nfiles = Math.max(1, Math.min(3, +opts.files || 1));
    if (size < MULTI_MIN) nfiles = 1;   /* multi-file only from 100 lines up */
    var nf = Math.max(1, Math.min(3, +opts.faults || 1)), seed = opts.seed == null ? 1 : opts.seed;
    if (LANGS.indexOf(lang) < 0) return Promise.reject(new Error("no blocks for language " + lang));
    if (SIZES.indexOf(size) < 0) return Promise.reject(new Error("size must be one of " + SIZES.join(", ")));
    var L, prog, run, expect, rng = rngOf(lang + ":" + size + ":" + nfiles + ":" + nf + ":" + seed);
    var limits = function () {
      var base = 30 + Math.ceil(size / 40);
      if (["c","cpp","rust","go"].indexOf(lang) >= 0) base += 45;   /* compile on phone */
      return { timeoutS: base, memMB: L.memMB || 512 };
    };
    var exec = function (faults) {
      var o = limits();
      return sandboxRun({ lang: lang, files: texts(prog, faults), build: run.build, cmd: run.cmd, timeoutS: o.timeoutS, memMB: o.memMB });
    };
    return checkTools(lang).then(function () { return load(lang); }).then(function (d) {
      L = d; return lang === "typescript" ? probeTs() : null;
    }).then(function () {
      prog = build(L, size, nfiles, rng); run = runSpec(L, prog);
      return exec([]);
    }).then(function (r) {
      if (!r.ok || r.timedOut) {
        return exec([]).then(function (r2) {
          if (!r2.ok || r2.timedOut) throw new Error("generator bug: the clean " + lang + " program did not run (" + r2.phase + ", exit " + r2.exit + "): " + String(r2.err || r2.out).slice(-1500));
          return r2;
        });
      }
      return r;
    }).then(function (clean) {
      /* The clean run is the baseline for fault verification; do not return it before selecting faults. */
      expect = String(clean.out || "");
      /* the Sandbox keeps at most 22,000 bytes of stdout: a program that prints more could never be verified */
      if (expect.length > 16000) throw new Error("generator bug: the clean " + lang + " program printed " + expect.length + " bytes (limit 16000)");
      return pickFaults();
    }).then(function (res) {
      var byPath = {}; prog.files.forEach(function (F) { byPath[F.path] = F; });
      var bt = texts(prog, res.faults), ct = texts(prog, []);
      return {
        id: "gen-" + lang + "-" + size + "-" + nfiles + "f-" + nf + "x-" + String(seed).replace(/\W/g, ""),
        lang: lang, size: size,
        files: ct.map(function (c, i) { return { path: c.path, clean: c.text, broken: bt[i].text }; }),
        run: run, expect: expect,
        faults: res.faults.map(function (c) {
          return { kind: c.kind, file: c.file, line: c.line, desc: describe(c, byPath[c.file].lines[c.line - 1]) };
        }),
        error: errorOf(L, res.run, expect),
        created: new Date().toISOString()
      };
    });

    /* pick faults of different kinds; a fault that leaves the output identical is dropped and another is picked */
    function pickFaults() {
      var pool = candidates(L, prog), certain = L.certain || [], tries = 0;
      if (lang === "typescript" && tsMode.via !== "tsc") certain = ["syntax"];
      function choose(chosen) {
        var lines = {}; chosen.forEach(function (c) { lines[c.file + ":" + c.line] = 1; });
        var free = pool.filter(function (c) { return !lines[c.file + ":" + c.line]; });
        var used = {}; chosen.forEach(function (c) { used[c.kind] = 1; });
        var kinds = {}; free.forEach(function (c) { kinds[c.kind] = 1; });
        var ks = Object.keys(kinds).sort(), fresh = ks.filter(function (k) { return !used[k]; });
        if (!ks.length) return null;
        var k = pickKind(fresh.length ? fresh : ks), of = free.filter(function (c) { return c.kind === k; });
        return rng.pick(of);
      }
      /* opts.weights { kind: w } (Auto feed's steering: kinds the ladder finds hard weigh more); none: every kind alike.
         Still drawn with the case's own rng, so a seed gives the same case for the same weights. */
      function pickKind(ks) {
        var w = opts.weights || {}, t = 0, i;
        for (i = 0; i < ks.length; i++) t += w[ks[i]] > 0 ? w[ks[i]] : 0.65;
        var u = rng() * t;
        for (i = 0; i < ks.length; i++) { u -= w[ks[i]] > 0 ? w[ks[i]] : 0.65; if (u < 0) return ks[i]; }
        return ks[ks.length - 1];
      }
      function drop(c) { pool = pool.filter(function (x) { return x !== c; }); }
      function next(chosen) {
        if (++tries > 12) throw new Error("no fault changed the " + lang + " program's result after 12 tries");
        if (chosen.length === nf) {
          return exec(chosen).then(function (r) {
            if (fails(r, expect)) return { faults: chosen, run: r };
            chosen.forEach(drop); return next([]);
          });
        }
        var c = choose(chosen);
        if (!c && chosen.length) { nf = chosen.length; return next(chosen); }   /* a 1-line program holds one fault, whatever was asked */
        if (!c) throw new Error("not enough fault sites in this " + lang + " program");
        /* with several faults, each one must matter on its own; faults that cannot compile or parse always do */
        if (nf === 1 || certain.indexOf(c.kind) >= 0) return next(chosen.concat([c]));
        return exec([c]).then(function (r) {
          if (fails(r, expect)) return next(chosen.concat([c]));
          drop(c); return next(chosen);
        });
      }
      return next([]);
    }
  }

  var Gen = {
    make: make,
    langs: function () { return LANGS.slice(); },
    sizes: function () { return SIZES.slice(); },
    /* for the build or a test page: give a language's data directly instead of reading gen/<lang>.json */
    load: function (lang, obj) { data[lang] = obj; },
    _build: function (L, size, files, seed) { return build(L, size, files, rngOf(seed)); }
  };
  W.MeridianGen = Gen;
  if (typeof module !== "undefined" && module.exports) module.exports = Gen;
})(typeof window !== "undefined" ? window : globalThis);
