/* Meridian Diag fix: Diagnose's code-fix step for whole programs (the generator's cases, Code on request).
   window.MeridianDiag.fixCase(caseObj, opts) -> Promise<{ files: [{ path, text }], note, slice, changed, model, cards, reply?, candidates? }>
   window.MeridianDiag.fixCandidates(caseObj, n, opts) -> Promise<[{ files, note, changed, temperature, ... }]>
     opts: candidates n (1-3)  fixCase samples n replies (temperatures 0.2, 0.6, 0.9) and returns the first changed one,
                               all of them in .candidates; the caller verifies each (Agentless: sample, then test).
           feedback { files, error, trace }  self-debug: one earlier attempt and the error it got (one more history entry).
           editable [paths]    only these files may change (Code on request locks its tests; or repairs only the tests).
           goal "<text>"       replaces the default task line (e.g. "the test file is broken, fix only it").
           sample k            use temperature k of 0.2, 0.6, 0.9 for a single reply.
           role "fixer"|"helper"|"judge"   the model line that answers (1, 2, 3; default 1), with that line's task.
   Built on the existing Diagnose engine, which it does not change:
     1. read   MeridianDiag.readError / snapshot / classify (meridian-diag.js) read the real error the Sandbox printed:
               its key line and failure family; every file:line the error names is taken from the text (per language).
     2. slice  for a program over SMALL_LINES, only the error, the lines around each named line, the whole function they
               sit in and the functions those lines call go to the model (about 50-300 lines, numbered with the real
               line numbers). A program of up to 5000 lines is sliced the same way; the Sandbox always runs all of it.
     3. ask    the model answers in the block form (2.6.31), with no JSON around the code:
                 CAUSE: <one sentence>
                 FILE main.py            (a short program: the whole corrected file)   or   REGION 2   (a numbered region)
                 ```python
                 <the code as it is written, nothing escaped>
                 ```
               Why: code inside a JSON string has to be escaped, and a small model loses count of the escapes (\" and
               \n). On the real qwen2.5-coder-1.5b that closed the string early or left the JSON closers in the code
               (`7}]}]}]}`, SyntaxError: unmatched '}'), and the old form, whose example held the current lines, was
               copied back unchanged by almost every sample. A short program comes back whole, so no line numbers are
               needed at all; in a long one Parallel numbers the regions, so the model never has to name lines. A local
               llama-server gets a GBNF grammar of the form, always (2.6.33): a line that thinks may think first, inside
               <think>...</think>, and the grammar then still asks for the CAUSE line and the block.
               Models, in order: a model set with setModel() (Code on request's runner), Chat's engines through Meridian
               Core (prm.engine; one MeridianJobs request per line, job fix, helper or judge; Core picks the server), then
               the online model (3.0.00: Chat's online seat, through Chat; Parallel holds no key).
               Local models need Meridian Core: its work service makes the request to llama-server. Core is woken and
               waited for (CORE_WAIT_MS) before a request counts as refused; a refused start is tried once more.
               Model lines by memory (2.6.31; Core does it since 3.0.37): line(role) has Core start a line, which stops
               the other on-demand lines first only when the phone's free memory cannot hold it next to them, so a phone that holds one model still runs the ladder. There is no model-size
               limit: each line's model is whatever is picked in Chat; only the phone's free memory decides.
     4. apply  regions go back into the whole file, bottom-up, only inside the lines the model was shown.
   The fix ladder, driven by meridian-autofeed.js:  x program, e error, V Sandbox verdict, D debugger view, T failed tries
     f_k = F(x, e, D(x), T)                 line 1, the fixer (the job's first server: Seat 2 with its adapters, 8081): up to 12 small patches;  V(f_k) = 1 -> fixed
     h   = H(x, e, T, D(f*))                line 2, the helper (the main model, the MoE, 8080; 8081 only when it is down): the problem seen anew;   V(h) = 1 -> fixed
     j   = J(x, e, T, D(h))                 line 3, the judge (8082);                         V(j) = 1 -> fixed, else not fixed
   T holds every distinct attempt that failed, from every line, and Core's lessons for the error: a reply that repeats one
   is not run again. fixCase(c, { role: "helper", history, debug, lessons }) asks one line; roles() says which Chat publishes.
   The prompt also carries what the Knowledge engine knows about the error (knowledge.find: proven fixes for this very error, a
   recipe, a learned card, the skill cards of the language and of this kind of error, competencies), or nothing;
   cards = [{ id, version, src }], exactly what was in the prompt: the Sandbox's verdict goes back to them (cardsOutcome).
   The case's faults list is never read here: it is the generator's answer key, and Diagnose must find the fault from the
   error alone. Nothing here says a fix works: only MeridianSandbox.verify can. */
(function (W) {
  "use strict";
  var D = W.MeridianDiag; if (!D) return;

  var SMALL_LINES = 300;     /* a program this short goes to the model whole */
  var MAX_LINES = 300, MIN_LINES = 50, AROUND = 20, CALLEE_LINES = 60, BLOCK_MAX = 150, MAX_PROGRAM = 5000;
  var ERR_CHARS = 4000, ASK_MS = 300000;
  var LABEL = { python: "Python", c: "C", cpp: "C++", javascript: "JavaScript", typescript: "TypeScript", bash: "Bash", go: "Go", rust: "Rust", lua: "Lua", ruby: "Ruby", java: "Java", kotlin: "Kotlin" };
  var KEYWORDS = /^(if|for|while|switch|return|sizeof|catch|function|elif|print|printf|puts|len|range|int|str|float|list|dict|set|tuple|new|typeof|match|defer|go|fn|func|def|end|then|do|and|or|not|in|is|let|const|var|local|require|include|static_cast|reinterpret_cast|const_cast|dynamic_cast)$/;

  /* ---------- where the error points: [{ file, line }] in the order the error names them ---------- */
  var LOC = [
    /File "([^"]+)", line (\d+)/g,                     /* Python traceback and SyntaxError */
    /-->\s*([^\s:]+):(\d+):\d+/g,                      /* rustc */
    /(?:^|[\s(])((?:\.{0,2}\/)?[\w.\/-]+\.[A-Za-z0-9_+-]+):(\d+)(?::\d+)?/gm,   /* gcc/clang/go/node/tsc/lua/ruby */
    /(?<![\w.\/-])([\w.\/-]+\.(?:ts|tsx))\((\d+),\d+\)/g,           /* tsc --pretty false */
    /(?<![\w.\/-])([\w.\/-]+\.(?:sh|bash)): line (\d+)/g            /* bash */
  ];
  /* 3.0.32: what the family status shows (meridian-watch.js) */
  function watchSay(what, level) { try { if (MeridianPage.need("shell.watch")) MeridianPage.need("shell.watch").say(what, level); } catch (e) { /* the status line may be missing: the fix goes on */ } }
  function locations(text, files) {
    var out = [], seen = {};
    LOC.forEach(function (re) {
      re.lastIndex = 0; var m;
      while ((m = re.exec(text))) {
        var f = matchFile(m[1], files), n = Number(m[2]);
        if (!f || !(n >= 1)) continue;
        var k = f.path + ":" + n; if (seen[k]) continue; seen[k] = 1;
        out.push({ file: f.path, line: n, at: m.index });
      }
    });
    out.sort(function (a, b) { return a.at - b.at; });
    /* a Python traceback lists the outermost call first; the line that failed is the last frame */
    if (/Traceback \(most recent call last\)/.test(text)) out.reverse();
    return out;
  }
  function matchFile(p, files) {
    p = String(p || "").replace(/^\.\//, "");
    for (var i = 0; i < files.length; i++) if (files[i].path === p) return files[i];
    var base = p.replace(/^.*\//, "");
    for (i = 0; i < files.length; i++) if (files[i].path.replace(/^.*\//, "") === base) return files[i];
    return null;
  }

  /* ---------- blocks: the function a line sits in, and where a called function is defined ---------- */
  function indentOf(s) { return /^[ \t]*/.exec(s)[0].replace(/\t/g, "    ").length; }
  function blank(s) { return !String(s).trim() || /^\s*(#|\/\/|--)/.test(s); }
  var HEAD = {
    python: /^\s*(async\s+)?(def|class)\s+\w+/, ruby: /^\s*(def|class|module)\s+/, lua: /^\s*(local\s+)?function\b/,
    bash: /^\s*(function\s+\w+|\w+\s*\(\s*\))/,
    brace: /^[A-Za-z_][^;]*\)\s*(const\s*)?(->\s*[^{]+)?\{?\s*$|^[^\S\n]*(pub\s+)?(async\s+)?fn\s+\w+|^func\s+|^[^\S\n]*(export\s+)?(async\s+)?function\b|^[^\S\n]*(public|private|static|async|\w+)(?:\s+\w+)?\s*\([^;]*\)\s*\{\s*$/
  };
  function kind(lang) { return lang === "python" ? "python" : lang === "ruby" || lang === "lua" ? lang : lang === "bash" ? "bash" : "brace"; }
  /* lines [a, b] (1-based) of the block that starts at line s */
  function blockFrom(L, s, lang) {
    var k = kind(lang), i;
    if (k === "python") {
      var ind = indentOf(L[s - 1]);
      for (i = s; i < L.length; i++) if (!blank(L[i]) && indentOf(L[i]) <= ind) break;
      return [s, i];
    }
    if (k === "ruby" || k === "lua") {
      var ind2 = indentOf(L[s - 1]);
      for (i = s; i < L.length; i++) if (/^\s*end\b/.test(L[i]) && indentOf(L[i]) === ind2) return [s, i + 1];
      return [s, Math.min(L.length, s + BLOCK_MAX)];
    }
    /* braces: count { } outside strings and comments, roughly; good enough to find a function's end */
    var depth = 0, opened = false;
    for (i = s - 1; i < L.length && i < s - 1 + 4 * BLOCK_MAX; i++) {
      var t = L[i].replace(/"(\\.|[^"\\])*"|'(\\.|[^'\\])*'|`[^`]*`/g, "\"\"").replace(/\/\/.*$|#.*$/, "");
      for (var c = 0; c < t.length; c++) { if (t[c] === "{") { depth++; opened = true; } else if (t[c] === "}") depth--; }
      if (opened && depth <= 0) return [s, i + 1];
    }
    return [s, Math.min(L.length, s + BLOCK_MAX)];
  }
  /* the block (function) that contains line n, or null */
  function enclosing(L, n, lang) {
    var re = HEAD[kind(lang)], want = indentOf(L[n - 1] || "");
    for (var i = n - 1; i >= 0 && i >= n - 1 - 2 * BLOCK_MAX; i--) {
      if (!re.test(L[i])) continue;
      if (kind(lang) === "python" && i !== n - 1 && indentOf(L[i]) >= want) continue;
      var b = blockFrom(L, i + 1, lang);
      if (b[1] >= n) return b;
      if (kind(lang) !== "python") return null;   /* the nearest header above ended before n: n is at top level */
    }
    return null;
  }
  function defRe(lang, name) {
    var n = name.replace(/[$]/g, "\\$");
    switch (lang) {
      case "python": return new RegExp("^\\s*(async\\s+)?(def|class)\\s+" + n + "\\b");
      case "ruby": return new RegExp("^\\s*def\\s+(self\\.)?" + n + "\\b");
      case "lua": return new RegExp("^\\s*(local\\s+)?function\\s+([\\w.:]*[.:])?" + n + "\\s*\\(");
      case "bash": return new RegExp("^\\s*(function\\s+" + n + "\\b|" + n + "\\s*\\(\\s*\\))");
      case "go": return new RegExp("^func\\s+(\\([^)]*\\)\\s*)?" + n + "\\s*[\\[(]");
      case "rust": return new RegExp("^\\s*(pub(\\([^)]*\\))?\\s+)?(const\\s+)?(async\\s+)?(unsafe\\s+)?fn\\s+" + n + "\\b");
      case "javascript": case "typescript":
        return new RegExp("^\\s*(export\\s+)?(async\\s+)?function\\s*\\*?\\s*" + n + "\\b|^\\s*(export\\s+)?(const|let|var)\\s+" + n + "\\s*=\\s*(async\\s+)?(function|\\(|\\w+\\s*=>)|^\\s*(static\\s+|async\\s+|public\\s+|private\\s+)*" + n + "\\s*\\([^)]*\\)\\s*(:\\s*[^={]+)?\\{\\s*$");
      default: return new RegExp("^[A-Za-z_][\\w\\s\\*&:<>,]*\\b" + n + "\\s*\\([^;]*$");   /* C, C++ */
    }
  }
  function calls(text) {
    var out = {}, re = /\b([A-Za-z_][\w]*)\s*\(/g, m;
    while ((m = re.exec(text))) if (!KEYWORDS.test(m[1])) out[m[1]] = 1;
    return Object.keys(out);
  }

  /* ---------- the slice: segments per file, with a line budget ---------- */
  function addSeg(segs, file, a, b) { segs.push({ file: file, a: Math.max(1, a), b: b }); }
  function merge(segs, files) {
    var by = {}, out = [];
    segs.forEach(function (s) { var f = files.filter(function (x) { return x.path === s.file; })[0]; if (!f) return; s.b = Math.min(s.b, f.L.length); if (s.b >= s.a) (by[s.file] = by[s.file] || []).push(s); });
    files.forEach(function (f) {
      var list = (by[f.path] || []).sort(function (x, y) { return x.a - y.a; }), cur = null;
      list.forEach(function (s) { if (cur && s.a <= cur.b + 3) cur.b = Math.max(cur.b, s.b); else { cur = { file: s.file, a: s.a, b: s.b }; out.push(cur); } });
    });
    return out;
  }
  function count(segs) { return segs.reduce(function (n, s) { return n + s.b - s.a + 1; }, 0); }

  /* the lines the error points at, best first */
  function hitsOf(c, files) {
    var err = String((c.error && c.error.text) || ""), lang = c.lang, hits = locations(err, files);
    /* no file:line in the error (wrong output, a bare exception): names the error mentions, then printed text that differs */
    if (!hits.length) hits = namedLines(err, files, lang);
    if (!hits.length) hits = outputLines(c, files);
    if (!hits.length) files.forEach(function (f) { var m = mainLine(f.L, lang); if (m) hits.push({ file: f.path, line: m }); });
    return hits.slice(0, 6);
  }
  function makeSlice(c, files) {
    var total = files.reduce(function (n, f) { return n + f.L.length; }, 0), hits = hitsOf(c, files);
    /* a short program is shown whole; its hits still pick the regions the model is asked to rewrite */
    if (total <= SMALL_LINES) return { whole: true, segs: files.map(function (f) { return { file: f.path, a: 1, b: f.L.length }; }), total: total, hits: hits };
    var lang = c.lang, segs = [];
    /* 1. each named line: its function (cut to BLOCK_MAX), at least AROUND lines either side */
    hits.forEach(function (h) {
      var f = files.filter(function (x) { return x.path === h.file; })[0];
      var blk = enclosing(f.L, h.line, lang);
      if (blk && blk[1] - blk[0] < BLOCK_MAX) addSeg(segs, h.file, Math.min(blk[0], h.line - AROUND), Math.max(blk[1], h.line + AROUND));
      else addSeg(segs, h.file, h.line - AROUND, h.line + AROUND);
    });
    segs = merge(segs, files);
    /* 2. the functions those lines call, defined anywhere in the program, while the budget lasts */
    var used = {}, called = [];
    segs.forEach(function (s) { var f = files.filter(function (x) { return x.path === s.file; })[0]; calls(f.L.slice(s.a - 1, s.b).join("\n")).forEach(function (n) { if (!used[n]) { used[n] = 1; called.push(n); } }); });
    called.forEach(function (name) {
      if (count(segs) >= MAX_LINES) return;
      files.some(function (f) {
        var re = defRe(lang, name);
        for (var i = 0; i < f.L.length; i++) if (re.test(f.L[i])) {
          if (segs.some(function (s) { return s.file === f.path && s.a <= i + 1 && s.b >= i + 1; })) return true;
          var b = blockFrom(f.L, i + 1, lang), end = Math.min(b[1], i + CALLEE_LINES, i + MAX_LINES - count(segs));
          if (end > i) { segs.push({ file: f.path, a: i + 1, b: end }); segs = merge(segs, files); }
          return true;
        }
        return false;
      });
    });
    /* 3. at least MIN_LINES: widen around the first hit */
    for (var r = MIN_LINES / 2; count(segs) < MIN_LINES && hits.length && r <= MAX_LINES; r += MIN_LINES / 2) {
      segs.push({ file: hits[0].file, a: hits[0].line - r, b: hits[0].line + r }); segs = merge(segs, files);
    }
    /* 4. never over MAX_LINES: cut segments far from the first hit */
    function holdsHit(s) { return hits[0] && s.file === hits[0].file && s.a <= hits[0].line && s.b >= hits[0].line; }
    for (var k = segs.length - 1; k >= 0 && count(segs) > MAX_LINES && segs.length > 1; k--) if (!holdsHit(segs[k])) segs.splice(k, 1);
    if (count(segs) > MAX_LINES) { var s0 = segs.filter(holdsHit)[0] || segs[0], mid = hits[0] ? hits[0].line : s0.a; segs = [s0]; s0.a = Math.max(s0.a, mid - MAX_LINES / 2); s0.b = Math.min(s0.b, s0.a + MAX_LINES - 1); }
    return { whole: false, segs: segs, total: total, hits: hits };
  }
  function namedLines(err, files, lang) {
    var out = [], names = {}, m, re = /(?:name|function|method|variable|identifier|symbol|undefined|undeclared|attribute|field|member)\s+['"`‘]?([A-Za-z_]\w{2,})['"`’]?/gi;
    while ((m = re.exec(err))) names[m[1]] = 1;
    Object.keys(names).slice(0, 4).forEach(function (n) {
      var w = new RegExp("\\b" + n + "\\b");
      files.forEach(function (f) { for (var i = 0; i < f.L.length && out.length < 6; i++) if (w.test(f.L[i])) { out.push({ file: f.path, line: i + 1 }); break; } });
    });
    return out;
  }
  /* wrong output: the first expected line the program did not print; find the print of its longest literal-looking word run */
  function outputLines(c, files) {
    var want = String(c.expect || "").split("\n"), errTxt = String((c.error && c.error.text) || ""), out = [];
    for (var i = 0; i < want.length && out.length < 2; i++) {
      if (!want[i] || errTxt.indexOf(want[i]) >= 0) continue;
      var words = (want[i].match(/[A-Za-z][A-Za-z ]{3,}/g) || []).sort(function (a, b) { return b.length - a.length; });
      if (!words.length) continue;
      var w = words[0].trim();
      files.forEach(function (f) { for (var j = 0; j < f.L.length; j++) if (f.L[j].indexOf(w) >= 0) { out.push({ file: f.path, line: j + 1 }); break; } });
      if (out.length) break;
    }
    return out;
  }
  function mainLine(L, lang) {
    var re = { python: /^if __name__\s*==|^def main\b/, go: /^func main\(/, rust: /^\s*fn main\(/, c: /\bmain\s*\(/, cpp: /\bmain\s*\(/ }[lang] || /\bmain\s*\(/;
    for (var i = 0; i < L.length; i++) if (re.test(L[i])) return i + 1;
    return L.length ? 1 : 0;
  }

  /* ---------- the regions the model is asked to rewrite whole ---------- */
  var MAX_REGIONS = 3, REGION_AROUND = 8, REGION_MAX = 120;
  function fileOf(files, p) { return files.filter(function (x) { return x.path === p; })[0]; }
  function headName(line) {
    var m = /\b(?:def|class|function|fn|func|module)\s+([\w.:]+)/.exec(line || "") || /(?<!\w)([A-Za-z_]\w*)\s*\([^()]*\)?[^()]*$/.exec(line || "");
    return m ? m[1] : "";
  }
  /* where called functions are defined in files that may change */
  function defsOf(names, files, lang, ok) {
    var out = [];
    names.forEach(function (name) {
      files.some(function (f) {
        if (!ok(f.path)) return false;
        var re = defRe(lang, name);
        for (var i = 0; i < f.L.length; i++) if (re.test(f.L[i])) { var b = blockFrom(f.L, i + 1, lang); out.push({ file: f.path, a: i + 1, b: Math.min(b[1], i + REGION_MAX), name: name }); return true; }
        return false;
      });
    });
    return out;
  }
  /* The function (or a few lines) around each hit, then the functions the failing line calls. When the hit is in a file
     that may not change (a locked test), the bug is in what that line calls, so those definitions are the regions. */
  function regionsFor(c, files, sl, ok) {
    var lang = c.lang, out = [];
    sl.hits.forEach(function (h) {
      var f = fileOf(files, h.file); if (!f) return;
      var blk = enclosing(f.L, h.line, lang);
      if (ok(h.file)) {
        if (blk && blk[1] - blk[0] < REGION_MAX) out.push({ file: h.file, a: blk[0], b: blk[1], name: headName(f.L[blk[0] - 1]) });
        else out.push({ file: h.file, a: h.line - REGION_AROUND, b: h.line + REGION_AROUND });
      }
      var names = calls(f.L.slice(Math.max(0, h.line - 2), h.line + 1).join("\n"));
      if (!ok(h.file) && !names.length && blk) names = calls(f.L.slice(blk[0] - 1, blk[1]).join("\n"));
      defsOf(names, files, lang, ok).forEach(function (r) { out.push(r); });
    });
    /* only lines the model is shown; overlapping regions become one */
    var clipped = [];
    out.forEach(function (r) {
      var s = sl.segs.filter(function (x) { return x.file === r.file && x.a <= r.b && x.b >= r.a; })[0]; if (!s) return;
      var a = Math.max(r.a, s.a), b = Math.min(r.b, s.b), f = fileOf(files, r.file);
      while (b > a && !String(f.L[b - 1]).trim()) b--;   /* a Python block ends at the next header: its trailing blank lines are not part of it */
      var same = clipped.filter(function (x) { return x.file === r.file && a <= x.b + 1 && b >= x.a - 1; })[0];
      if (same) { same.a = Math.min(same.a, a); same.b = Math.max(same.b, b); if (same.name !== r.name) same.name = ""; }
      else clipped.push({ file: r.file, a: a, b: b, name: r.name || "" });
    });
    if (!clipped.length) clipped = sl.segs.filter(function (s) { return ok(s.file); }).map(function (s) { return { file: s.file, a: s.a, b: s.b, name: "" }; });
    return clipped.slice(0, MAX_REGIONS + 1);
  }

  /* ---------- the prompt ---------- */
  function numbered(f, s) { var out = []; for (var i = s.a; i <= s.b; i++) out.push(i + "| " + f.L[i - 1]); return out.join("\n"); }
  function errorPart(c) {
    var t = String((c.error && c.error.text) || "").replace(/\r/g, "");
    if (t.length > ERR_CHARS) t = t.slice(0, ERR_CHARS / 4) + "\n[...]\n" + t.slice(-ERR_CHARS * 3 / 4);
    return t;
  }
  /* the first three lines that differ, what was printed and what should stand there */
  function differs(got, want) {
    var g = String(got || "").replace(/\r/g, "").replace(/\s+$/, "").split("\n"), w = String(want || "").replace(/\r/g, "").replace(/\s+$/, "").split("\n"), out = [];
    for (var i = 0; i < Math.max(g.length, w.length) && out.length < 3; i++) if (String(g[i] == null ? "" : g[i]).trimEnd() !== String(w[i] == null ? "" : w[i]).trimEnd())
      out.push("line " + (i + 1) + ": it printed " + (g[i] == null ? "nothing" : JSON.stringify(g[i].slice(0, 160))) + ", expected " + (w[i] == null ? "nothing" : JSON.stringify(w[i].slice(0, 160))));
    return out.join("\n");
  }
  /* self-debug: what an earlier attempt changed (common lines cut from both ends) and the error it got next */
  function attemptPart(files, fb) {
    var out = [];
    (fb.files || []).forEach(function (g) {
      var f = fileOf(files, g.path); if (!f) return;
      var a = f.L, b = String(g.text == null ? "" : g.text).split("\n"), s = 0, ea = a.length, eb = b.length;
      while (s < ea && s < eb && a[s] === b[s]) s++;
      while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
      if (s === ea && s === eb) return;
      var nl = b.slice(s, eb); if (nl.length > 60) nl = nl.slice(0, 60).concat(["[... " + (eb - s - 60) + " more lines]"]);
      out.push(g.path + (ea > s ? " lines " + (s + 1) + "-" + ea + " were replaced with:\n" : " got these lines after line " + s + ":\n") + (nl.join("\n") || "(nothing: the lines were deleted)"));
    });
    var err = String(fb.error || "").replace(/\r/g, ""); if (err.length > 1500) err = err.slice(0, 300) + "\n[...]\n" + err.slice(-1200);
    var tr = String(fb.trace || "").trim(); if (tr.length > 2500) tr = tr.slice(0, 600) + "\n[...]\n" + tr.slice(-1900);
    return "An earlier attempt was tested and failed. " + (out.length ? "It changed:\n" + out.join("\n\n") : "It changed nothing.") +
      "\nThe test run then printed:\n" + (err || "(no output)") +
      (tr ? "\nA trace of that attempt while it ran (line number, then the variables that changed there; read it to see what the program really did):\n" + tr : "") +
      "\nDo not repeat that attempt; fix the real cause.";
  }
  /* the fix ladder (2.6.13): what each step is asked */
  var GOALS = {
    fixer: "",
    helper: "Take an independent second pass. Treat earlier attempts as hypotheses, not facts. Read the original error, code, ICM evidence and debugger values again; identify a plausible alternative root cause, avoid every failed change listed above, and provide a distinct repair when the evidence supports one.",
    judge: "Act as an independent final reviewer. Compare the original failure, every prior candidate and its actual Sandbox result. Do not trust a model's explanation or confidence. Reject unsupported assumptions, identify the best evidence-backed root cause, and provide a repair only when the evidence supports it."
  };
  var SYSTEMS = {
    fixer: "You fix bugs in programs. You answer only in the reply form you are given.",
    helper: "You are an independent second debugger. Earlier attempts are hypotheses, not facts. Find an alternative evidence-backed cause, avoid failed changes, and answer only in the reply form you are given.",
    judge: "You are an independent final reviewer. Compare candidate changes against actual Sandbox evidence; do not trust model confidence or explanations. Reject unsupported fixes and answer only in the reply form you are given."
  };
  /* the names a code block of this language may carry (```python); a block tagged for another language (```json) is not
     code for this program */
  var TAGS = { python: "python|py|python3", c: "c|h", cpp: "cpp|c\\+\\+|cc|cxx|hpp", javascript: "javascript|js|node|mjs", typescript: "typescript|ts",
               bash: "bash|sh|shell", go: "go|golang", rust: "rust|rs", lua: "lua", ruby: "ruby|rb" };
  function tagOk(lang, tag) { tag = String(tag || "").trim().toLowerCase(); return !tag || new RegExp("^(" + (TAGS[lang] || "[a-z0-9+#]+") + ")$").test(tag); }
  function tagOf(lang) { return String(TAGS[lang] || lang || "").split("|")[0]; }
  /* the reply form: whole files for a short program, numbered regions otherwise. It holds no code: an example with the
     current lines in it was copied back unchanged. */
  function replyPart(c, mode, may, regs) {
    var fence = "```" + tagOf(c.lang);
    if (mode === "whole") return "Reply in this form and nothing else:\nCAUSE: <what is wrong, in one sentence>\nFILE <file name>\n" + fence +
      "\n<the whole corrected file: every line, with its indentation, without the line numbers>\n```\nOne FILE block for each file you change (" + may.join(", ") + "); a file you do not change is left out.";
    return "The regions you may rewrite:\n" + regs.map(function (r, i) { return (i + 1) + ". " + r.file + " lines " + r.a + "-" + r.b + (r.name ? " (" + r.name + ")" : ""); }).join("\n") +
      "\nReply in this form and nothing else:\nCAUSE: <what is wrong, in one sentence>\nREGION <its number>\n" + fence +
      "\n<ALL the new lines of that region, with their indentation, without the line numbers>\n```\nOne REGION block for each region you change" + (regs.length > 1 ? " (1 to " + regs.length + ")" : "") + ".";
  }
  /* what failed before: the newest three attempts in full (what changed, what the run printed, the trace), older ones and
     Core's lessons one line each, so no line of the ladder tries them again */
  function triedPart(files, history, lessons) {
    var full = history.slice(-3), out = [];
    full.forEach(function (h, i) { out.push("Attempt " + (history.length - full.length + i + 1) + (h.by ? ", by " + h.by : "") + ", failed in the Sandbox" + ":\n" + attemptPart(files, h)); });
    var rest = history.slice(0, -3).map(function (h) { return h.change; }).concat((lessons || []).map(function (l) { return { wrong: l.wrong, fixed: l.tried, outcome: l.outcome }; }))
      .filter(function (x) { return x && x.fixed != null; }).slice(0, 8)
      .map(function (x) { return "- `" + oneLine(x.wrong) + "` -> `" + oneLine(x.fixed) + "`" + (x.outcome ? " (" + x.outcome + ")" : ""); });
    if (rest.length) out.push("Changes already tried for this error that failed in the Sandbox (do not make them again):\n" + rest.join("\n"));
    return out;
  }
  function oneLine(t) { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > 120 ? t.slice(0, 117) + "..." : t; }
  /* x: { mode, regions, ok, role, goal, history, lessons, debug } (all optional) */
  function modelProfile(name) {
    var n = (name || "").toLowerCase();
    var isReason = /deepcoder|r1|reason|think|o1|qwq/.test(n);
    var isCoder = /coder|code/.test(n) && !isReason;
    var size = 0;
    var m = n.match(/(?<![0-9.])([0-9.]+)b/);
    if (m) size = parseFloat(m[1]);
    var preset = "default";
    if (isReason && size && size <= 2) preset = "reason-small";
    else if (isReason) preset = "reason";
    else if (isCoder) preset = "coder";
    return { isReason: isReason, isCoder: isCoder, size: size, preset: preset };
  }
  /* ---------- model intelligence: model-agnostic orchestration, context budgeting and measured outcomes ----------
     This layer never owns knowledge and never promotes a fix. Core remains authoritative; Sandbox verdicts are the
     only source of success labels. Metrics are advisory and stored locally, with no model prompt or source code. */
  var MODEL_METRICS_KEY = "md-model-calibration-v1";
  function metricRead() {
    try { var x = JSON.parse(localStorage.getItem(MODEL_METRICS_KEY) || "{}"); return x && typeof x === "object" ? x : {}; }
    catch (e) { return {}; }
  }
  function metricWrite(x) { try { localStorage.setItem(MODEL_METRICS_KEY, JSON.stringify(x)); return true; } catch (e) { return false; } }
  function modelName(role, name) {
    var n = String(name || "unknown").trim();
    /* The ladder reports chat:<name>, helper:<name>, and judge:<name>; settings store only <name>. */
    n = n.replace(/^(?:chat|fixer|helper|judge):/i, "");
    return n.toLowerCase().replace(/[^a-z0-9._:+-]/g, "_").slice(0, 100) || "unknown";
  }
  function modelKey(role, name) { return String(role || "fixer") + "|" + modelName(role, name); }
  /* Core keeps the one model record for every app (fixer.recordOutcome / fixer.calibration, CoreModelRecord); this page's
     own record is the fallback when Core cannot be reached. The page's earlier rows go to Core once (known keys stay). */
  function recordCore(method, args) {
    try {
      if (!W.MeridianData || typeof W.MeridianData.call !== "function") return null;
      var o = JSON.parse(W.MeridianData.call(method, JSON.stringify(args || {})) || "null");
      return o && o.ok === true ? o : null;
    } catch (e) { return null; }
  }
  function recordToCoreOnce() {
    try {
      if (localStorage.getItem(MODEL_METRICS_KEY + "-sent") === "1") return;
      var all = metricRead();
      if (!Object.keys(all).length) return;   /* nothing yet; rows kept while Core was away still go later */
      var took = recordCore("fixer.importCalibration", { rows: all });
      if (took && typeof took.added === "number") localStorage.setItem(MODEL_METRICS_KEY + "-sent", "1");   /* Core's real answer says how many it added */
    } catch (e) { /* Core may be away: the rows stay on this page */ }
  }
  function recordModelOutcome(info) {
    recordToCoreOnce();
    var core = recordCore("fixer.recordOutcome", { role: info && info.role, model: info && info.model, passed: !!(info && info.passed === true), changed: !!(info && info.changed === true), tries: info && Number(info.tries) || 1 });
    if (core && core.row) return core.row;
    try { localStorage.removeItem(MODEL_METRICS_KEY + "-sent"); } catch (e) { /* the sent mark may stay: the row is still kept here */ }   /* a row Core has not seen: offer it again */
    return recordLocal(info);
  }
  function recordLocal(info) {
    info = info || {}; var role = /^(fixer|helper|judge)$/.test(String(info.role || "")) ? String(info.role) : "fixer";
    var name = String(info.model || "unknown").slice(0, 120), key = modelKey(role, name), all = metricRead();
    var m = all[key] || { role: role, model: modelName(role, name), attempts: 0, passed: 0, failed: 0, changed: 0, lastAt: 0 };
    m.attempts = Math.max(0, Number(m.attempts) || 0) + 1;
    if (info.passed === true) m.passed = (Number(m.passed) || 0) + 1; else m.failed = (Number(m.failed) || 0) + 1;
    if (info.changed === true) m.changed = (Number(m.changed) || 0) + 1;
    m.lastAt = Date.now(); m.lastOutcome = info.passed === true ? "sandbox-pass" : "sandbox-fail";
    m.lastTries = Math.max(1, Math.min(100, Math.round(Number(info.tries) || 1)));
    all[key] = m;
    /* Keep calibration bounded on long-running phones; evict oldest model-role rows, never Core cards. */
    var keys = Object.keys(all);
    if (keys.length > 64) keys.sort(function (a, b) { return (Number(all[a].lastAt) || 0) - (Number(all[b].lastAt) || 0); }).slice(0, keys.length - 64).forEach(function (k) { delete all[k]; });
    metricWrite(all);
    return calibrationRow(m);
  }
  function calibrationRow(m) {
    var n = Number(m.attempts) || 0, p = Number(m.passed) || 0;
    return { role: m.role, model: m.model, attempts: n, passed: p, failed: Number(m.failed) || 0,
      changed: Number(m.changed) || 0, reliability: (p + 1) / (n + 2), evidence: n >= 5 ? "measured" : "provisional", lastAt: m.lastAt || 0 };
  }
  function calibration() {
    recordToCoreOnce();
    var core = recordCore("fixer.calibration", {});
    if (core && Array.isArray(core.rows)) return core.rows;
    var all = metricRead(); return Object.keys(all).map(function (k) { return calibrationRow(all[k]); }).sort(function (a, b) { return b.reliability - a.reliability || b.attempts - a.attempts; }); }
  function taskComplexity(task) {
    task = task || {}; var files = Array.isArray(task.files) ? task.files : [], lines = 0;
    files.forEach(function (f) { lines += String(f.broken == null ? f.text || "" : f.broken).split("\n").length; });
    var error = String(task.error && task.error.text || task.error || "");
    var score = (files.length > 1 ? 2 : 0) + (lines > 300 ? 2 : lines > 100 ? 1 : 0) + (error.length > 1200 ? 1 : 0) + (task.run && task.run.build ? 1 : 0);
    return { score: score, level: score >= 4 ? "high" : score >= 2 ? "medium" : "low", files: files.length, lines: lines, errorChars: error.length };
  }
  function recommendModels(task) {
    var available = roles(), complexity = taskComplexity(task), rows = calibration(), out = [];
    ["fixer", "helper", "judge"].forEach(function (role) {
      if (!available[role]) return;
      var e = roleEngine(role), name = e && e.name || (role === "fixer" && onlineReady() ? "online" : "custom"), profile = modelProfile(name);
      var row = rows.filter(function (x) { return x.role === role && modelKey(role, x.model) === modelKey(role, name); })[0];
      out.push({ role: role, model: name, preset: profile.preset, context: Number(e && e.ctx) || null,
        measuredReliability: row && row.evidence === "measured" ? row.reliability : null,
        calibration: row ? row.evidence : "unmeasured", recommended: role === "fixer" || (complexity.level !== "low" && role === "helper") || (complexity.level === "high" && role === "judge") });
    });
    return { complexity: complexity, models: out, policy: "The seats' roles are fixed; their order is learned per kind of failure (seatOrder); calibration is advisory only." };
  }
  function fitModelContext(p, eng, role) {
    /* Respect the model's declared context, including small contexts; never silently pretend it has 2K/8K. */
    var declared = Number(eng && eng.ctx), ctx = isFinite(declared) && declared > 0 ? Math.max(256, Math.floor(declared)) : 8192;
    var reserve = Math.min(4096, Math.max(128, Math.floor(ctx * 0.22)));
    var maxInput = ctx - reserve, user = String(p.user || ""), system = String(p.system || "");
    /* Conservative source-code estimate (roughly 3 chars/token) plus message framing. It is a guard, not tokenizer output. */
    var tokens = Math.ceil((user.length + system.length) / 3) + 32;
    /* Trim only optional debugger detail first. ICM knowledge, code, recent failed attempts and reply contract stay intact. */
    if (tokens > maxInput) {
      user = user.replace(/What the debugger saw when it ran the program \(real values, not guesses\):\n([\s\S]*?)(?=\n\n|$)/, function (whole, detail) {
        return "What the debugger saw (compact):\n" + detail.slice(0, 900) + (detail.length > 900 ? "\n[debugger detail compacted to fit model context]" : "");
      });
      tokens = Math.ceil((user.length + system.length) / 3) + 32;
    }
    if (tokens > maxInput) {
      return { ok: false, why: "Context budget exceeded for " + (eng && eng.name || role) + ": prompt needs about " + tokens + " tokens, available input budget is " + maxInput + ". No Core cards or code were silently dropped; reduce the selected code/context or choose a larger-context model.", context: ctx, inputTokens: tokens, maxInput: maxInput };
    }
    var outTokens = Math.max(128, Math.min(Number(p.maxTokens) || 2048, ctx - tokens - 128));
    var out = Object.assign({}, p, { user: user, maxTokens: outTokens });
    return { ok: true, request: out, context: ctx, inputTokens: tokens, maxInput: maxInput, outputTokens: out.maxTokens,
      estimated: true, estimator: "conservative-3-char" };
  }
  function presetOn() { try { return localStorage.getItem("md-preset") !== "off"; } catch (e) { return true; } }
  function prompt(c, files, sl, reading, knowledge, x) {
    x = x || {};
    var lang = LABEL[c.lang] || c.lang, parts = [], ok = x.ok || function () { return true; };
    parts.push("Language: " + lang + ". Build: " + ((c.run && c.run.build) || "(none)") + ". Run: " + ((c.run && c.run.cmd) || "") + ".");
    parts.push("The program fails. What the real run printed (exit " + (c.error && c.error.exit != null ? c.error.exit : "?") + ", from " + ((c.error && c.error.tool) || "the run") + "):\n" + errorPart(c));
    if (reading) parts.push("Diagnose's reading of the error: " + reading);
    /* the expected output is the test it failed, as a user's test would show; a crash has one too, and it often says what the
       case that crashed should give. Then the lines that differ, side by side: a small model does not find them by itself */
    if (c.expect) {
      var ran = c.error && Number(c.error.exit) === 0;
      parts.push((ran ? "It runs, but its output is wrong. " : "") + "The expected output starts:\n" + String(c.expect).split("\n").slice(0, 15).join("\n"));
      var df = ran ? differs(c.error.text, c.expect) : ""; if (df) parts.push("Where it goes wrong first:\n" + df);
    }
    var code = sl.segs.map(function (s) { var f = fileOf(files, s.file); return "=== " + s.file + " lines " + s.a + "-" + s.b + " of " + f.L.length + " ===\n" + numbered(f, s); }).join("\n\n");
    parts.push((sl.whole ? "The whole program" : "The parts of the program that matter (" + sl.total + " lines in all; lines not shown are correct and stay as they are)") +
      ". Each line starts with its line number and \"| \", which are not part of the code:\n" + code);
    /* the library's cards go before the reply rules, so the last thing the model reads is still the reply form */
    if (knowledge) parts.push("Knowledge for this error (from Meridian's library: guidance, not part of the program; a PROVEN fix passed in the Sandbox and wins over the rest):\n" + knowledge);
    triedPart(files, x.history || [], x.lessons).forEach(function (t) { parts.push(t); });
    if (x.debug) parts.push("What the debugger saw when it ran the program (real values, not guesses):\n" + String(x.debug).slice(0, 3000));
    var may = files.map(function (f) { return f.path; }).filter(ok), regs = x.regions || [];
    parts.push((x.goal || "Fix the cause of the failure.") +
      (may.length < files.length ? " Only " + may.join(", ") + " may change; the other files are shown for reference and stay as they are." : ""));
    parts.push(replyPart(c, x.mode, may, regs));   /* last, so the last thing the model reads is the form */
    var prof = modelProfile(x.model);
    var usePreset = presetOn();
    var sys = (usePreset && prof.isReason) ? "" : (SYSTEMS[x.role] || SYSTEMS.fixer);
    var user = parts.join("\n\n");
    if (usePreset && prof.isReason) {
      user = "Start your reply with <think>\\n. Reason about the bug. Close with </think>. Then put the corrected code in one ``` block and stop.\n\n" + user;
    }
    return { system: sys, user: user, isReason: prof.isReason, preset: usePreset ? prof.preset : "default" };
  }
  /* the reply form as a GBNF grammar for llama-server: a CAUSE line, then 1..n blocks, each a header naming one of the
     targets and one fenced block that cannot hold ``` (so the block ends where the model means it to) */
  function gbnf(s) { return "\"" + String(s).replace(/["\\]/g, "\\$&") + "\""; }
  function grammarFor(lang, mode, targets, think) {
    var heads = mode === "whole" ? targets.map(function (p) { return gbnf("FILE " + p); }) : targets.map(function (r, i) { return gbnf("REGION " + (i + 1)); });
    var more = ""; for (var i = 1; i < targets.length; i++) more += " (\"\\n\" blk";
    for (i = 1; i < targets.length; i++) more += ")?";
    return "root ::= " + (think ? "thought? " : "") + "\"CAUSE: \" [^\\n]+ \"\\n\" blk" + more + "\n" +
      (think ? "thought ::= \"<think>\" ( [^<] | \"<\" [^/] | \"</\" [^t] )* \"</think>\" [ \\n]*\n" : "") +
      "blk ::= (" + heads.join(" | ") + ") \"\\n```" + tagOf(lang).replace(/[^a-z0-9+#]/gi, "") + "\\n\" body \"```\"\n" +
      "body ::= ( [^`] | \"`\" [^`] | \"``\" [^`] )*\n";
  }
  function snapOf(c) { return D.snapshot({ cmd: (c.run && c.run.cmd) || "", out: String((c.error && c.error.text) || "") + "\nexit " + ((c.error && c.error.exit) != null ? c.error.exit : 1), exitKnown: true }); }
  function readingOf(c) {
    try {
      var snap = snapOf(c);
      var cls = D.classify ? D.classify(snap) : null;
      return (snap.keyLine || "") + (cls && cls.primary ? " (failure family: " + cls.primary + ")" : "");
    } catch (e) { return ""; }
  }

  /* ---------- the reply -> edits [{ file, a, b, lines }] ---------- */
  
  /* 2.6.39: reject replies that are instructions or placeholders, not real code */
  
  /* the audit chain of every fix attempt is fixer/audit's (MeridianFixAudit) */
  function audit(ev) { return W.MeridianFixAudit ? W.MeridianFixAudit.record(ev) : Promise.resolve({ ok: false, error: "The repair audit service is unavailable." }); }
  function isGarbage(reply) {
    var t = String(reply || "");
    if (/<the corrected|<what is wrong|<one sentence>|<file name>|<its number>/i.test(t)) return true;
    if (/\b(the corrected code|insert the fixed|replace with the)\b/i.test(t) && t.indexOf("```") < 0) return true;
    return false;
  }
  function stripThink(t) { return String(t || "").replace(/\r/g, "").replace(/<think>[\s\S]*?(<\/think>|$)/g, ""); }
  /* the block's lines; line numbers a model copied from the prompt ("12| x = 1") come off when every line has one */
  function unnumber(body) {
    var lines = String(body).replace(/\n$/, "").split("\n");
    var code = lines.filter(function (l) { return l.trim(); });
    return code.length && code.every(function (l) { return /^\s*\d+\| ?/.test(l); }) ? lines.map(function (l) { return l.replace(/^\s*\d+\| ?/, ""); }) : lines;
  }
  /* The block form: "FILE <path>" or "REGION <n>" over a fenced block of this program's language. A lone block with no header
     is the one target there is, when there is only one (a model that leaves the header out still means it). Returns
     { edits, cause, why } with why set when nothing could be read. */
  function parseReply(raw, ctx) {
    var t = stripThink(raw), cause = ((/^[ \t]*CAUSE:[ \t]*(.+)$/m.exec(t) || [])[1] || "").trim(), lang = ctx.lang, tg = targets(ctx), edits = [], seen = {};
    function put(target, tag, body) {
      if (!target || !tagOk(lang, tag) || seen[target.file + ":" + target.a]) return;
      seen[target.file + ":" + target.a] = 1;
      edits.push({ file: target.file, a: target.a, b: target.b, lines: unnumber(body) });
    }
    function byPath(p) { var f = fileOf(ctx.files, String(p).replace(/^[`"']|[`"':]$/g, "").replace(/^\.\//, "")) || matchFile(String(p).replace(/^[`"']|[`"':]$/g, ""), ctx.files); return f && ctx.ok(f.path) && tg.indexOf(f.path) >= 0 ? { file: f.path, a: 1, b: f.L.length } : null; }
    var re = /^[ \t]*(?:\*\*)?(FILE|REGION)\b[ \t:#]*([^\s*`]+)[^\n]*\n+[ \t]*```([^\n`]*)\n([\s\S]*?)\n?[ \t]*```/gm, m, headed = 0;
    while ((m = re.exec(t))) {
      headed++;
      if (m[1] === "FILE" && ctx.mode === "whole") put(byPath(m[2]), m[3], m[4]);
      else if (m[1] === "REGION" && ctx.mode !== "whole") put(ctx.regs[Number(m[2]) - 1], m[3], m[4]);
    }
    if (!headed && tg.length === 1) {
      var fences = t.match(/```[^\n`]*\n[\s\S]*?\n?```/g) || [];
      if (fences.length === 1) { var f = /```([^\n`]*)\n([\s\S]*?)\n?```/.exec(fences[0]); put(ctx.mode === "whole" ? byPath(tg[0]) : ctx.regs[0], f[1], f[2]); }
    }
    return { edits: edits, cause: cause.slice(0, 300), why: edits.length ? "" : unusable(raw, headed) };
  }
  /* small models often drop a region's leading indentation, or repeat the line just outside the region */
  function tidy(e, f) {
    if (e.a < 1 || e.b > f.L.length) return e;
    var orig = f.L.slice(e.a - 1, e.b), lines = e.lines.slice();
    var o = orig.filter(function (l) { return l.trim(); })[0], n = lines.filter(function (l) { return l.trim(); })[0];
    if (o != null && n != null) {
      var oi = /^[ \t]*/.exec(o)[0], ni = /^[ \t]*/.exec(n)[0];
      if (ni.length < oi.length && oi.indexOf(ni) === 0) { var add = oi.slice(ni.length); lines = lines.map(function (l) { return l.trim() ? add + l : l; }); }
    }
    var above = f.L[e.a - 2], below = f.L[e.b];
    if (lines.length > 1 && above != null && above.trim() && lines[0].trim() === above.trim() && (orig[0] || "").trim() !== above.trim()) lines.shift();
    if (lines.length > 1 && below != null && below.trim() && lines[lines.length - 1].trim() === below.trim() && (orig[orig.length - 1] || "").trim() !== below.trim()) lines.pop();
    return { file: e.file, a: e.a, b: e.b, lines: lines };
  }
  /* a whole file keeps the file's own ending: the fence takes the last line break, which is not a change */
  function wholeEnd(e, f) {
    var lines = e.lines.slice();
    if (f.L[f.L.length - 1] === "" && lines[lines.length - 1] !== "") lines.push("");
    return { file: e.file, a: e.a, b: e.b, lines: lines };
  }
  function applyEdits(files, edits, sl, ok) {
    var applied = [], refused = [];
    ok = ok || function () { return true; };
    function shown(e) { return sl.segs.some(function (s) { return s.file === e.file && e.a >= s.a - 2 && e.b <= s.b + 2; }); }
    files.forEach(function (f) {
      var mine = edits.filter(function (e) { return e.file === f.path; }).sort(function (x, y) { return y.a - x.a; }), lastA = Infinity;
      mine.forEach(function (e) {
        if (!ok(e.file) || e.a < 1 || e.b < e.a - 1 || e.b > f.L.length || e.b >= lastA || !shown(e)) { refused.push(e.file + " " + e.a + "-" + e.b); return; }
        f.L.splice.apply(f.L, [e.a - 1, e.b - e.a + 1].concat(e.lines));   /* bottom-up, so earlier line numbers still hold */
        lastA = e.a; applied.push(e.file + " " + e.a + "-" + e.b);
      });
    });
    return { applied: applied, refused: refused };
  }
  function unusable(raw, headed) {
    var t = stripThink(raw).trim();
    if (!String(raw || "").trim()) return "The model returned nothing.";
    if (!t) return "The model returned only its thinking and no answer (" + String(raw).length + " characters).";
    if (/^[ \t]*```[^\n`]*\n/m.test(t) && (t.match(/^[ \t]*```/gm) || []).length % 2) return "The model's reply was cut off inside its code block (its token or time limit ended it).";
    return "The model's reply had no usable block (" + (headed ? "its FILE or REGION headers name nothing it may change, or the block is in another language" : "no FILE or REGION block") +
      "). It returned: \"" + t.slice(0, 200).replace(/\s+/g, " ") + (t.length > 200 ? "…" : "") + "\"";
  }

  /* ---------- the model ---------- */
  var custom = null;
  function setModel(fn) { custom = typeof fn === "function" ? fn : null; }
  function engine() { try { var e = W.MeridianBus && W.MeridianBus.read("prm.engine"); return e && e.data && e.data.url ? e.data : null; } catch (e) { return null; } }
  /* ---------- Meridian Core: the local models' only way out of the WebView ----------
     Installed and allowed (MeridianWork.available) is not the same as running: a Core that is not running yet takes a
     ping (MeridianData.available: one call to its provider, which starts it), then the request. coreWait() pings until
     Core answers or CORE_WAIT_MS pass; a start() that is refused once is tried again after the next ping. The first
     request after the phone woke used to fail with "Meridian Core did not take the request" while Core was starting. */
  var CORE_WAIT_MS = 15000, CORE_NEED = "Meridian Core is needed for the local models: Core's work service sends each request to llama-server in Termux.";
  function coreInstalled() { try { return !!(W.MeridianWork && W.MeridianData && W.MeridianWork.available() === "1"); } catch (e) { return false; } }
  function corePing() { try { return W.MeridianData.available() === "1"; } catch (e) { return false; } }
  function coreWait(ms) {
    if (!coreInstalled()) return Promise.reject(new Error(CORE_NEED + " It is not installed here, or Parallel may not use it yet (open Core once)."));
    var until = Date.now() + (ms || CORE_WAIT_MS);
    return new Promise(function (resolve, reject) {
      (function again() {
        if (corePing()) { resolve(); return; }
        if (Date.now() > until) { reject(new Error(CORE_NEED + " It did not answer within " + Math.round((ms || CORE_WAIT_MS) / 1000) + " s; open Meridian Core once, then try again.")); return; }
        setTimeout(again, 700);
      })();
    });
  }
  /* one Core job through MeridianJobs, after the same wake ping and one retry a direct start used to do.
     o.timeoutMs may be a function: it is read after the ping, so the wait for Core is not the model's time.
     Resolves MeridianJobs' record, or rejects with the old words when Core will not take the request. */
  function coreJob(kind, req, o) {
    o = o || {};
    var J = W.MeridianJobs;
    if (!J || typeof J.run !== "function") return Promise.reject(new Error(CORE_NEED + " This page has no MeridianJobs."));
    function once() {
      var ms = typeof o.timeoutMs === "function" ? o.timeoutMs() : o.timeoutMs;
      return J.run(kind, req, { prefix: o.prefix, timeoutMs: ms });
    }
    return coreWait().then(once).then(function (r) {
      if (r && r.err === "Meridian Core did not take the request.") return coreWait().then(once);
      return r;
    }).then(function (r) {
      if (r && r.err === "Meridian Core did not take the request.") throw new Error(CORE_NEED + " Core answered but did not take the request twice; open Meridian Core once, then try again.");
      return r;
    });
  }
  /* Chat's engine through Core: MeridianJobs sends the OpenAI-style body; Core's ModelGate picks the server for the job.
     p.grammar makes llama-server decode under the reply form's grammar.
     Thinking is switched off unless the line thinks: a small thinking model otherwise spends the whole token budget thinking
     and never reaches the answer. */
  /* a request's deadline: ASK_MS, or less when the case's own deadline (p.deadline, the ladder's time budget) is nearer */
  function until(p) { return Math.min(Date.now() + ASK_MS, p.deadline || Infinity); }
  /* 3.0.30: each line is a job of Core's routing table (engine/router/conf/jobs.json and ports/): 1 fix, 2 helper, 3 judge. Core picks the
     server; this file never names a port in a request (the line management below still starts and stops Chat's servers) */
  var LINE_JOB = { fixer: "fix", helper: "helper", judge: "judge" };
  /* the model's text, or the same rejection the old poll raised (down, late, dropped, a cut-off HTTP answer) */
  function answerFrom(r, who) {
    if (!r) throw new Error(who + " did not answer.");
    var err = String(r.err || "");
    if (/^No answer in \d+ s\.$/.test(err)) { var t = new Error(who + " did not answer in time."); t.late = true; throw t; }
    if (/^no-model:/.test(err)) { var dn = new Error(who + " is not running (" + err.slice(10, 160) + ")"); dn.down = true; throw dn; }
    if (!r.ok) {
      if (Number(r.code) >= 400 && err === "HTTP " + r.code) throw new Error(who + " answered HTTP " + r.code + ".");
      throw dropped(err) ? dropErr(who, err) : new Error(err || (who + " did not answer."));
    }
    try {
      var m = (((JSON.parse(r.text || "{}").choices || [])[0] || {}).message) || {};
      /* thinking that came back apart from the answer is kept wrapped, so an answer-less reply can be told apart */
      return String(m.content || "") || (m.reasoning_content ? "<think>" + m.reasoning_content + "</think>" : "");
    } catch (e3) { throw new Error(who + " sent something that is not an answer."); }
  }
  /* a GET through Core (empty body) on a line's server, for the adapter list; resolves { ok, text }, never rejects */
  function coreGetFx(job) { return function () {
    return coreJob("http", { job: job, path: "/lora-adapters", body: "" }, { timeoutMs: 10000, prefix: "fg" }).then(function (r) {
      return { ok: !!(r && r.ok), text: r ? String(r.text || "") : "" };
    }, function () { return { ok: false, text: "" }; });
  }; }
  function askCore(p, eng, role) {
    var job = LINE_JOB[role || "fixer"] || "fix";
    var who = p.label || "Chat's model";
    var body = { model: eng.name || "local", stream: false, temperature: p.temperature != null ? p.temperature : (p.preset === "reason-small" || p.preset === "reason" ? 0.6 : p.preset === "coder" ? 0.2 : 0.2), max_tokens: p.maxTokens || 2048,
      /* 2.6.21: llama-server stops writing by itself before our deadline. A request we give up on otherwise keeps the
         model's only slot busy until max_tokens, and every request behind it times out too. llama-server applies the
         limit to the writing phase once the answer has a line break. */
      t_max_predict_ms: Math.max(15000, until(p) - Date.now() - 8000),
      cache_prompt: true, chat_template_kwargs: { enable_thinking: !!p.think }, messages: [{ role: "system", content: p.system }, { role: "user", content: p.user }] };
    if (p.grammar) body.grammar = p.grammar;
    /* 3.0.00: the fixer adapter on Chat's server when there is one; none = the plain base (eng.url only keys its list) */
    var lora = MeridianEngines.ask("models", "adapter", { url: String(eng.url), slot: MeridianSlots.code(p.lang) || MeridianSlots.code(p.file) || "fixer-shell", get: coreGetFx(job) }, { from: "fixer" });
    return lora.then(function (a) { if (a.output && a.output.lora) body.lora = a.output.lora; }).then(function () {
      return coreJob("http", { job: job, path: "/v1/chat/completions", body: JSON.stringify(body) }, {
        prefix: "fx",
        /* the case's deadline, measured after Core has answered; under a second left still fails as late, not as a 15 min wait */
        timeoutMs: function () { var left = until(p) - Date.now(); return left < 1000 ? 1000 : left; }
      });
    }).then(function (r) { if (r && r.route && p.answered) p.answered(r.route); return answerFrom(r, who); });
  }
  /* 3.0.00: the online model is Chat's online seat, asked through Chat (meridian-cloud.js): the system and user parts go as
     they are, the text comes back as it is. Parallel holds no key. No grammar here. */
  function onlineReady() { try { return !!(MeridianPage.need("parallel.cloud") && MeridianPage.need("parallel.cloud").seat().ok); } catch (e) { return false; } }
  function askOnline(p) {
    return MeridianPage.need("parallel.cloud").chat([{ role: "system", content: p.system }, { role: "user", content: p.user }], { temperature: 0.2, timeoutMs: 120000 }).then(function (r) {
      if (!r.ok) throw new Error(r.err || "The online model did not answer.");
      return stripThink(r.text);
    });
  }
  /* ---------- the model lines (3.0.37: the Framework) ----------
     Chat runs each line on its own llama-server (1 fixer: 8081 with its adapters, 2 helper: the main model 8080, 3 judge 8082) and writes how it starts each
     one to ~/.meridian/ports/<port>/start.sh. Core starts a line: a job that finds its server down gets it started by Core
     (engine/router/conf/jobs.json and ports/, keep and idle), and line(role) asks Core for it at once (a "wake" job). Core keeps this line
     if it already answers; else, only when the phone lacks the real RAM its model needs, it stops the other on-demand
     servers first, then starts it with Chat's script. Nothing is kept here: every call looks at what really runs. done()
     puts line 1 back when the ladder moved past it, so Chat's own model answers again. A line that cannot load (Chat never
     started it, no file, no memory) is skipped with its reason. */
  var LINE_MS = 240000, LINE_PAUSE_MS = 120000, lineBusy = {}, lineFail = {}, lineMoved = false;
  var ROLE_N = { fixer: 1, helper: 2, judge: 3 };
  function portOf(url) { var m = /:(\d+)(?:\/|$)/.exec(String(url || "")); return m ? Number(m[1]) : 0; }
  function roleEngine(role) { var e = engine(); return role === "fixer" || !role ? e : e && e[role] && e[role].url ? e[role] : null; }
  /* this line's port started by the Models engine (models.serve: Core's wake job, its memory check and the owner's choice);
     resolves { out, why }: the start's own words (READY, UP, STOPPED), and why it did not start, in one sentence */
  function coreWake(role, asRole) {
    var e = roleEngine(asRole || role), port = e ? portOf(e.url) : 0;
    if (!port) return Promise.resolve({ out: "NOWAKE" });
    return MeridianEngines.ask("models", "serve", { port: port }, { from: "fixer", seconds: LINE_MS / 1000 }).then(function (r) {
      var o = r.output || {}, why = o.why || r.why;
      if (r.verdict === "pass") return { out: o.said || "READY" };
      return { out: "", why: /^no answer in \d+ s\.?$/i.test(why) ? "line " + ROLE_N[role] + " was still starting after " + (LINE_MS / 1000) + " s" : why || "line " + ROLE_N[role] + " did not start" };
    });
  }
  function line(role) {
    role = ROLE_N[role] ? role : "fixer";
    var eng = roleEngine(role), online = role === "fixer" && onlineReady();
    if (custom) return Promise.resolve({ ok: true });
    if (!eng) return Promise.resolve(online ? { ok: true, online: true } : { ok: false, why: role === "fixer" ? "Chat has not shared a model yet, and no online model is set up in Chat" : "no model is picked for line " + ROLE_N[role] + " in Chat › Tweaks › Ports (its port 8081 or 8082)" });
    if (!coreInstalled()) return Promise.resolve(online ? { ok: true, online: true } : { ok: false, why: CORE_NEED + " It is not installed, or Parallel may not use it yet (open Core once)" });
    if (lineBusy[role]) return lineBusy[role];
    if (lineFail[role] && Date.now() - lineFail[role].at < LINE_PAUSE_MS) return Promise.resolve({ ok: false, why: lineFail[role].why });
    /* 3.0.39 line 2 is the main model first (the router's helper job: 8080, else Seat 2): wake Chat's main engine, and Chat's helper only
       when the main one cannot start (online or custom engine, no file, no memory) */
    var wakeIt = role !== "helper" ? coreWake(role) : coreWake(role, "fixer").then(function (r) { return /READY/.test(String(r.out || "")) ? r : coreWake(role); });
    var pr = wakeIt.then(function (r) {
      var out = String(r.out || "");
      if (/READY/.test(out)) {
        var rp = /RAMPLUS (\d+) (\d+) (\d+)/.exec(out);
        if (!/\bUP\b/.test(out)) watchSay("Line " + ROLE_N[role] + " (" + (eng.name || "its model") + ") started" + (rp ? ": background apps moved to RAM Plus to make room, the model stays in real RAM" : ""), rp ? "warn" : "info");
        return { ok: true, loaded: !/\bUP\b/.test(out), stopped: (out.match(/STOPPED \d+/g) || []).length };
      }
      var why = String(r.why || "line " + ROLE_N[role] + " did not start").replace(/\.$/, "");
      return { ok: false, why: why };
    }, function (e) { return { ok: false, why: String(e && e.message || e) }; }).then(function (r) {
      delete lineBusy[role];
      if (r.ok) { delete lineFail[role]; if (role !== "fixer" && r.stopped) lineMoved = true; } else { if (!lineFail[role]) watchSay("Line " + ROLE_N[role] + " is off: " + r.why, "error"); lineFail[role] = { at: Date.now(), why: r.why }; }
      return r;
    });
    lineBusy[role] = pr; return pr;
  }
  /* the ladder is over: line 1 back in memory if a later line took its place (Chat answers with it) */
  function lineDone() { if (!lineMoved) return Promise.resolve({ ok: true }); lineMoved = false; return line("fixer"); }
  /* the line's server is not there or went away mid-answer: refused, or the stream cut (okhttp "unexpected end of
     stream", a reset) when Android killed llama-server for memory or another line's load stopped it */
  function dropped(e) { return /Failed to connect|ConnectException|ECONNREFUSED|Connection refused|connect timed out|unexpected end of stream|Connection reset|ECONNRESET|EOFException|Broken pipe|[Ss]ocket closed|stream closed/i.test(String(e && e.message || e)); }
  function dropErr(who, raw) { var x = new Error(who + " stopped before it finished answering: its server was stopped or killed for memory (" + String(raw).replace(/com\.android\.okhttp\.Address@\w+/g, "the model server").slice(0, 120) + ")."); x.dropped = true; return x; }
  /* ask once; a server that is not running or went away mid-answer is loaded and asked once more */
  function askLine(p, eng, role) {
    var fit = fitModelContext(p, eng, role);
    if (!fit.ok) return Promise.reject(new Error(fit.why));
    p = fit.request;
    return askCore(p, eng, role).catch(function (e) {
      if (!(dropped(e) || (e && e.down)) || Date.now() > until(p) - 15000) throw e;
      return line(role).then(function (w) {
        if (!w.ok) { var x = new Error(String(e && e.message || e) + " (loading line " + ROLE_N[role] + ": " + w.why + ")"); x.wake = w.why; throw x; }
        return askCore(p, eng, role);
      });
    });
  }
  /* p: { system, user, grammar, temperature, maxTokens }; a custom model gets all of it and uses what its endpoint takes.
     A helper or judge whose thinking is on in its llama.cpp settings may think: the grammar lets it think first
     (grammarFor's thought), it gets more tokens, and the parser reads the blocks after the thinking. Lines 2 and 3 exist only through Core. */
  /* which seats have a model: seat 1 through Chat's engine (with Core), the online platform or a custom model; 2 and 3 only through Core */
  function roles() { var c = coreInstalled(); return { fixer: !!custom || !!(roleEngine("fixer") && c) || onlineReady(), helper: !!(roleEngine("helper") && c), judge: !!(roleEngine("judge") && c) }; }
  /* 3.0.00 why no seat has a model, as one exact cause (Diagnose used to say only "No model is set up"):
     no Core bridge in this app / Core not installed or not allowed / Chat never shared its engine through Core /
     Chat shared it with local models off / Chat shared a model but Core does not answer */
  function seatsWhy() {
    var raw = null; try { raw = W.MeridianBus ? W.MeridianBus.read("prm.engine") : null; } catch (e) { raw = null; }
    if (!W.MeridianData || !W.MeridianBus) return "this Parallel has no link to Meridian Core (update Parallel and Core to the same version)";
    if (!coreInstalled()) return "Meridian Core is not installed, or Parallel is not allowed to use it yet: open Core once and allow Parallel";
    if (!raw) return "Chat has never shared its model through Core: open Chat once with its local model on (Meridian Core running), then try again";
    if (!(raw.data && raw.data.url)) return "Chat shares no local model: Chat › Models has local models off or none is ticked";
    if (!corePing()) return "Chat's model is " + (raw.data.name || "set") + ", but Meridian Core does not answer: open Core once";
    return "";
  }
  function ask(p, role) {
    role = role || "fixer";
    if (custom) return Promise.resolve(custom(p)).then(function (r) { return { text: String(r || ""), model: "custom" }; });
    var eng = roleEngine(role), route = null;
    /* Core decides which running model takes a line's job, so the one that answered is the one Core names in the answer's
       route, not the one this page has picked for the line: a verdict counts for the model that wrote the patch */
    p = Object.assign({}, p, { answered: function (x) { route = x; } });
    function by(prefix, name) { return function (text) { return { text: text, model: prefix + ":" + (route && route.model || name || "local"), route: route }; }; }
    if (role !== "fixer") {
      if (!eng) return Promise.reject(new Error("No model is picked for line " + ROLE_N[role] + " in Chat › Tweaks › Ports (its port 8081 or 8082)."));
      if (!coreInstalled()) return Promise.reject(new Error(CORE_NEED));
      p = Object.assign({}, p, { label: "Line " + ROLE_N[role] + " (" + (eng.name || role) + ")" });
      if (eng.think) {
        var base = p.maxTokens || 2048;
        var ctxLeft = Math.max(1024, (eng.ctx || 8192) - 1500);
        p = Object.assign(p, { grammar: p.think_grammar || p.grammar, think: true, maxTokens: Math.min(base + 3000, ctxLeft) });
      }   /* 2.6.21: was +6000, longer than a 2B model can think in the time it has */
      return askLine(p, eng, role).then(by(role, eng.name));
    }
    if (eng && coreInstalled()) return askLine(Object.assign({}, p, { label: "Line 1 (" + (eng.name || "Chat's model") + ")" }), eng, "fixer").then(by("chat", eng.name));
    if (onlineReady()) return askOnline(Object.assign({}, p, { grammar: null })).then(function (r) { return { text: r, model: "online" }; });
    return Promise.reject(new Error("No model: " + (eng ? CORE_NEED + " Install or open Meridian Core," : "start Chat's model (with Meridian Core),") + " or set up an online model in Chat."));
  }

  /* ---------- what the library knows about this error: one question to the Knowledge engine (knowledge.find). Its answer is
     already in the order of trust and inside the room there is; nothing when nothing fits. A slow library never holds the
     repair back. ---------- */
  var FIND_S = 2.5;
  /* the room for it, in characters: a quarter of the model's context at 3 characters a token (fitModelContext's count), at most
     the 1600 tokens a small line had before, 3000 for the helper and the judge */
  function roomFor(role) {
    var e = roleEngine(role), ctx = Number(e && e.ctx) > 0 ? Number(e.ctx) : 8192;
    return Math.min(role === "fixer" ? 6400 : 12000, Math.floor(ctx * 0.75));
  }
  function knowledgeFor(c, files, sl, role) {
    var shown = sl.segs.map(function (s) { var f = fileOf(files, s.file); return f ? f.L.slice(s.a - 1, s.b).join("\n") : ""; }).join("\n");
    var err = c.error || {}, MR = W.MeridianRepair, key = "", skills = [];
    try { key = snapOf(c).keyLine || ""; } catch (e) { /* no key line: the error text is used */ }
    /* the skill cards of the language and of this kind of error (MeridianRepair's one map) */
    if (MR && MR.skillsFor) skills = [MR.skillsFor(c.lang, "")[0], MR.skillsFor(c.lang, MR.errClass(err))[0]].filter(function (x, i, l) { return x && l.indexOf(x) === i; });
    return MeridianEngines.ask("knowledge", "find", { q: ((LABEL[c.lang] || c.lang) + " " + (err.signature || key || String(err.text || "").trim().split("\n").pop())).slice(0, 600), task: true, app: "parallel", room: "small",
      chars: roomFor(role), methods: true, career: c.careerContext === "off" ? 0 : 3, skills: skills,
      proven: { lang: c.lang, error: { text: err.text, signature: err.signature }, slice: shown, max: role === "fixer" ? 3 : 5 } }, { from: "fixer", seconds: FIND_S }).then(function (r) {
      return r.output ? { text: r.output.text, used: r.output.cards.map(function (k) { return { id: k.id, version: k.version, src: k.from }; }), sure: !!(r.output.fixes || []).length } : { text: "", used: [] };
    }).then(function (kn) {
      var q = kn.sure || c.benchmark ? "" : googleQuestion(c.lang, err.text); if (!q) return kn;
      return MeridianEngines.ask("knowledge", "google", { q: q, chars: Math.min(1500, Math.max(0, roomFor(role) - kn.text.length)) }, { from: "fixer", seconds: GOOGLE_S }).then(function (g) {
        if (g.output && g.verdict === "answered" && g.output.text) { kn.text = (kn.text ? kn.text + "\n\n" : "") + "From Google's manuals (to read, not an order):\n" + g.output.text; kn.google = g.output.from; }
        return kn;
      });
    });
  }
  /* what the Fixer asks Google's manuals when the library has no proven fix: the language and the public names an error is made
     of (android.os.NetworkOnMainThreadException, android.permission.CAMERA, NotAllowedError). Never the program, a path, a value,
     or a name the owner made himself; "" when the error has no such name or Google's manuals do not cover the language. Google's
     rule in Core decides, and with the internet off in Core nothing is asked. */
  var GOOGLE_S = 3, GOOGLE_KNOWS = { java: "Android Java", kotlin: "Android Kotlin", javascript: "web JavaScript", typescript: "web TypeScript" };
  var PUBLIC = { jvm: /\b(?:java|javax|android|androidx|kotlin|kotlinx)\.(?:[a-z]\w*\.)*([A-Z]\w+(?:\.[a-zA-Z]\w+)?)/g,
    web: /\b(NotAllowedError|SecurityError|QuotaExceededError|NotSupportedError|AbortError|InvalidStateError|NotFoundError|NetworkError|DataCloneError|InvalidAccessError|NotReadableError|ConstraintError|TransactionInactiveError)\b/g };
  var EVERYWHERE = /^(RuntimeException|Exception|Thread|ZygoteInit|ActivityThread|Looper|Handler|Method|Object|String)\b/;
  function googleQuestion(lang, error) {
    var l = GOOGLE_KNOWS[lang], names = [], m, re; if (!l) return "";
    re = new RegExp(/^web/.test(l) ? PUBLIC.web : PUBLIC.jvm); while ((m = re.exec(String(error || "")))) { if (!EVERYWHERE.test(m[1]) && names.indexOf(m[1]) < 0) names.push(m[1]); }
    return names.length ? l + " " + names.slice(0, 4).join(" ") : "";
  }

  /* ---------- fixCase, fixCandidates ---------- */
  var TEMPS = [0.2, 0.6, 0.9];   /* one per candidate: the first stays close to the likeliest patch, the others spread out */
  var WHOLE_LINES = 150;         /* a program up to this many changeable lines comes back whole: no line numbers to get wrong */
  function textsOf(files) { return files.map(function (f) { return { path: f.path, text: f.L.join("\n") }; }); }
  function unchanged(files, note, slice) { return { files: textsOf(files), note: note, slice: slice || null, changed: false, model: "" }; }
  /* the key of what a patch changes (MeridianRepair.changeKey of its first changed hunk), or "" */
  function keyOf(before, after) { var MR = W.MeridianRepair, ch = MR && MR.change ? MR.change(before, after) : null; return ch ? MR.changeKey(ch.wrong, ch.fixed) : ""; }
  /* what every sample of one case shares: the slice, the regions, the library's cards, the prompt (asked once) and the
     changes already known to fail (every earlier attempt on this case and Core's lessons), which are never run again */
  function prepare(c, o) {
    c = c || {};
    var files = (c.files || []).map(function (f) { return { path: String(f.path), L: String(f.broken == null ? "" : f.broken).split("\n") }; });
    var only = Array.isArray(o.editable) && o.editable.length ? o.editable.map(String) : null;
    function ok(p) { return !only || only.indexOf(p) >= 0; }
    if (!files.length) return Promise.resolve({ done: unchanged(files, "The case has no files.") });
    var total = files.reduce(function (n, f) { return n + f.L.length; }, 0);
    if (total > MAX_PROGRAM + 50) return Promise.resolve({ done: unchanged(files, "The program has " + total + " lines; Diagnose takes up to " + MAX_PROGRAM + ".") });
    var sl = makeSlice(c, files);
    function sliceInfo(x) { return { whole: x.whole, lines: count(x.segs), total: x.total, segments: x.segs.map(function (s) { return { file: s.file, from: s.a, to: s.b }; }), hits: x.hits }; }
    if (!files.some(function (f) { return ok(f.path); })) return Promise.resolve({ done: unchanged(files, "None of the files may change.", sliceInfo(sl)) });
    var role = o.role === "helper" || o.role === "judge" ? o.role : "fixer", base = textsOf(files);
    var mayLines = files.filter(function (f) { return ok(f.path); }).reduce(function (n, f) { return n + f.L.length; }, 0);
    var mode = sl.whole && mayLines <= WHOLE_LINES ? "whole" : "region", regs = mode === "whole" ? [] : regionsFor(c, files, sl, ok);
    /* every attempt that failed, with what it changed; o.feedback (one attempt, MeridianCodegen's fix loop) is one of them */
    var MR = W.MeridianRepair, tried = {}, history = (o.history || []).concat(o.feedback ? [o.feedback] : []).map(function (h) {
      var ch = MR && MR.change ? MR.change(base, h.files || []) : null;
      if (ch) tried[MR.changeKey(ch.wrong, ch.fixed)] = 1;
      return Object.assign({}, h, { change: ch });
    });
    if (MR && MR.lessonKeys) Object.assign(tried, MR.lessonKeys(o.lessons, c.lang));
    /* tokens for the reply: the lines it rewrites (about 12 tokens a line, nothing escaped) plus the cause */
    var lines = mode === "whole" ? mayLines : regs.reduce(function (n, r) { return n + r.b - r.a + 1; }, 0);
    return knowledgeFor(c, files, sl, role).then(function (kn) {
      var ctx = { files: files, sl: sl, slice: sliceInfo(sl), ok: ok, regs: regs, mode: mode, lang: c.lang, cards: kn.used, role: role, tried: tried, base: base, benchmark: !!c.benchmark };
      ctx.p = prompt(c, files, sl, readingOf(c), kn.text, { mode: mode, regions: regs, ok: ok, role: role, goal: o.goal || GOALS[role], history: history, lessons: o.lessons, debug: o.debug });
      ctx.p.grammar = grammarFor(c.lang, mode, targets(ctx));
      ctx.p.think_grammar = grammarFor(c.lang, mode, targets(ctx), true);
      if (o.deadline) ctx.p.deadline = o.deadline;
      ctx.p.maxTokens = Math.max(512, W.MeridianJobs && W.MeridianJobs.cap ? W.MeridianJobs.cap(lines * 12 + 300) : Math.min(65536, lines * 12 + 300));   /* up to the family ceiling (meridian-jobs.js); fitModelContext still keeps it inside the model's context */
      /* the same request without what was tried: a fresh try. Which of the two finds the fix depends on the model */
      if (history.length) ctx.fresh = prompt(c, files, sl, readingOf(c), kn.text, { mode: mode, regions: regs, ok: ok, role: role, goal: o.goal || GOALS[role], history: [], lessons: [], debug: o.debug }).user;
      if (o.minimal) ctx.minimal = "\n\nChange as little as possible: the bug is almost always one line or one expression (an operator, a comparison, a number, a name, the order of arguments). Leave every other line exactly as it is.";
      if (ctx.minimal) { ctx.p.user += ctx.minimal; if (ctx.fresh) ctx.fresh += ctx.minimal; }
      ctx.model = modelKey(role, custom ? "custom" : (roleEngine(role) || {}).name).slice(0, 64); ctx.learn = !c.benchmark;
      /* cards: [{ id, version, src }] of the cards the model got; AutoFeed keeps them in case.json and the library card */
      return ctx;
    });
  }
  /* the files or regions the reply may name: paths (whole) or the numbered regions */
  function targets(ctx) { return ctx.mode === "whole" ? ctx.files.filter(function (f) { return ctx.ok(f.path); }).map(function (f) { return f.path; }) : ctx.regs; }
  /* the ways to ask for a patch: a temperature, and with what was tried before in the request ("again") or without it ("fresh") */
  function ways(ctx) { var l = TEMPS.map(function (t) { return t + " again"; }); return ctx.fresh ? l.concat(TEMPS.map(function (t) { return t + " fresh"; })) : l; }
  /* their order: learned on this phone for this model (knowledge.choose); a benchmark always asks the same way */
  function order(ctx) {
    var d = ways(ctx); if (!ctx.learn) return Promise.resolve(d);
    return chosen("patch", d, ctx.model).then(function (r) { return r.order; });
  }
  /* the one way this file learns an order: knowledge.choose, and the verdicts told back as "<what>:<option>" (judged) */
  function chosen(what, options, ctx) {
    return MeridianEngines.ask("knowledge", "choose", { what: what, options: options, ctx: ctx }, { from: "fixer" }).then(function (r) { return r.output || { order: options, rows: {} }; });
  }
  function judged(what, option, ctx, pass) {
    MeridianEngines.ask("knowledge", "outcome", { action: what + ":" + option, ctx: ctx, reward: pass ? 1 : 0, evidence: "the Sandbox ran it" }, { from: "fixer" });
  }
  /* ---------- the order of the model seats ----------
     Templates, model-based diagnosis, the debugger and the Reasoner always come first: they are cheap and decide nothing by
     chance. Only the seats are ordered here, for one kind of failure and the models that sit there now: the given order
     (fixer, helper, judge) until 6 results are in, then what fixed it more often first. A seat that fixes under 10 % of it is
     left out, unless it was drawn first, so one seat always tries and a weak one still gets its turn now and then. A lone seat
     has no order to learn. */
  var SEAT_RUNS = 6, SEAT_MIN = 0.1;
  function seatsKey(family, seats) {
    var h = 0; seats.map(function (r) { return modelKey(r, (roleEngine(r) || {}).name); }).join(",").split("").forEach(function (x) { h = (h * 31 + x.charCodeAt(0)) >>> 0; });
    return String(family).slice(0, 52) + "|" + h.toString(36);
  }
  function seatOrder(family, seats) {
    var key = seatsKey(family, seats); if (seats.length < 2) return Promise.resolve({ key: key, order: seats, skip: {} });
    return chosen("seat", seats, key).then(function (c) {
      var skip = {};
      c.order.forEach(function (r, i) { var x = (c.rows || {})[r]; if (i && x && x.n >= SEAT_RUNS && x.mean < SEAT_MIN) skip[r] = "it rarely fixes " + family + " on this phone (" + Math.round(x.mean * 100) + "%); tried again now and then"; });
      return { key: key, order: c.order, skip: skip };
    });
  }
  function seatOutcome(key, role, pass) { judged("seat", role, key, pass); }
  /* did the cards in a seat's prompt help: told once per seat and case, for exactly the cards that were in it */
  function cardsOutcome(cards, lang, pass) {
    if (cards && cards.length) MeridianEngines.ask("knowledge", "outcome", { cards: cards.map(function (c) { return c.id; }), ctx: lang, reward: pass ? 1 : 0, evidence: pass ? "the Sandbox passed a fix made with it" : "the Sandbox refused every fix made with it" }, { from: "fixer" });
  }
  /* the Sandbox's verdict on a patch goes back to the way that asked for it; no verdict (an error, no answer in time) says nothing */
  function wayOutcome(fx, v) {
    if (!fx || !fx.way || !v || v.error || /in time|timeout|stopped before it finished/i.test(String(fx.note || ""))) return;
    judged("patch", fx.way, fx.wayModel, v.pass === true);
  }
  function sampleWay(ctx, way, more) {
    var x = way.split(" "), at = Object.assign({}, ctx, x[1] === "fresh" && ctx.fresh ? { p: Object.assign({}, ctx.p, { user: ctx.fresh }) } : {});
    return sample(at, Math.min(1.2, Number(x[0]) + (more || 0))).then(function (r) { if (ctx.learn && !more) { r.way = way; r.wayModel = ctx.model; } return r; });
  }
  /* one reply at one temperature, applied to a fresh copy of the files */
  function sample(ctx, temp) {
    var files = ctx.files.map(function (f) { return { path: f.path, L: f.L.slice() }; });
    var attemptId = "repair-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9), finalized = false, rawText = "";
    function tag(res) {
      res.cards = ctx.cards; res.temperature = temp; res.role = ctx.role;
      /* 3.0.00: the owner's opt-in training trace (meridian-trace.js): the exact prompt and the raw reply, verdict added later */
      try { if (!ctx.benchmark && W.MeridianTrace && W.MeridianTrace.on()) res.trace = W.MeridianTrace.capture(ctx.p, rawText, { temperature: temp, form: ctx.mode, lang: ctx.lang, cards: ctx.cards }); } catch (e) { /* the trace may not be kept: the attempt stands */ }
      if (finalized) return Promise.resolve(res);
      finalized = true;
      return audit({ kind: "attempt-finish", attemptId: attemptId, role: ctx.role, model: res.model || "", changed: !!res.changed, repeat: !!res.repeat, outcome: res.changed ? "candidate-produced" : "no-candidate" })
        .then(function (saved) { if (!saved.ok) res.auditWarning = "Repair result was produced, but its audit finish event could not be persisted."; return res; });
    }
    return audit({ kind: "attempt-start", attemptId: attemptId, role: ctx.role, language: ctx.lang || "", temperature: temp, fileCount: files.length })
      .then(function (saved) {
        if (!saved.ok) { finalized = true; return unchanged(files, "Repair was not sent because the audit start event could not be persisted.", ctx.slice); }
        return ask(Object.assign({}, ctx.p, { temperature: temp }), ctx.role);
      }).then(function (r) {
      rawText = r && typeof r.text === "string" ? r.text : "";
      if (!r || typeof r.text !== "string") { var empty = unchanged(files, "Model returned no usable response.", ctx.slice); return tag(empty); }
      var raw = String(r.text || "");
      if (isGarbage(raw)) { var g = unchanged(files, "Model returned a placeholder, not code.", ctx.slice); g.model = r.model; audit({ kind: "reject", reason: "garbage", model: r.model }); return tag(g); }
      var thinkEnd = raw.indexOf("</think>");
      if (thinkEnd >= 0) { raw = raw.slice(thinkEnd + 8); }
      if (!/```/.test(raw)) {
        var m = raw.match(/```[\s\S]*?```/);
        if (m) { raw = m[0]; }
        else {
          var codeish = raw.split(/\n/).filter(function(l){ return /[{};=]|function |def |class |int |void |return /.test(l); }).join("\n");
          if (codeish.length > 40) { raw = "```\n" + codeish + "\n```"; }
          else { var t = unchanged(files, "Model returned only thinking, no code.", ctx.slice); t.model = r.model; t.thinking = raw.slice(0, 800); audit({ kind: "thinking-only", model: r.model, len: raw.length });
          try { var c = JSON.parse(localStorage.getItem("md-measure") || "{}"); c.thinkingOnly = (c.thinkingOnly||0)+1; localStorage.setItem("md-measure", JSON.stringify(c)); } catch (e) { /* the thinking count may not be stored */ }
          return tag(t); }
        }
      }
      var parsed = parseReply(raw, ctx);
      if (parsed.edits.length && parsed.edits.every(function (e) { return !e.lines || !e.lines.some(function (l) { return l.trim() && !/^\s*\/\//.test(l) && !/^\s*#/.test(l); }); })) {
        var cmt = unchanged(files, "Model returned only comments.", ctx.slice); cmt.model = r.model; audit({ kind: "reject", reason: "comments", model: r.model }); return tag(cmt);
      }
      if (!parsed.edits.length) { var u = unchanged(files, parsed.why, ctx.slice); u.model = r.model; u.reply = raw.slice(0, 2000); return tag(u); }
      var res = applyEdits(files, parsed.edits.map(function (e) { var f = fileOf(files, e.file); return !f ? e : ctx.mode === "whole" ? wholeEnd(e, f) : tidy(e, f); }), ctx.sl, ctx.ok);
      var out = textsOf(files), key = res.applied.length ? keyOf(ctx.base, out) : "";
      if (res.applied.length && !key) { var same = unchanged(files, "The model wrote the program back unchanged.", ctx.slice); same.model = r.model; return tag(same); }
      if (key && ctx.tried[key]) { var rep = unchanged(files, "The model repeated a change that already failed in the Sandbox; not run again.", ctx.slice); rep.model = r.model; rep.repeat = true; return tag(rep); }
      var note = "Edited " + (res.applied.join(", ") || "nothing") + (res.refused.length ? "; refused (outside the lines shown, overlapping, or in a file that may not change) " + res.refused.join(", ") : "") +
        "." + (ctx.role !== "fixer" ? " By line " + ROLE_N[ctx.role] + "." : "") +
        (parsed.cause ? " The model's reading: " + parsed.cause.replace(/([^.!?])$/, "$1.") : "") + " Not verified yet.";
      try { var c = JSON.parse(localStorage.getItem("md-measure") || "{}"); c.modelReturned = (c.modelReturned||0)+1; if (res.applied.length) c.modelApplied = (c.modelApplied||0)+1; localStorage.setItem("md-measure", JSON.stringify(c)); } catch (e) { /* the return count may not be stored */ }
      return tag({ files: out, note: note, slice: ctx.slice, changed: res.applied.length > 0, model: r.model, route: r.route || null, format: ctx.mode, key: key });
    }, function (e) { var failed = unchanged(files, String(e && e.message || e), ctx.slice); audit({ kind: "attempt-error", attemptId: attemptId, role: ctx.role, error: String(e && e.message || e).slice(0, 240) }); return tag(failed); });
  }
  function clampN(n) { return Math.max(1, Math.min(TEMPS.length, Math.round(Number(n)) || 1)); }
  /* n samples, one after the other (one phone, one model: asking at once would only queue); an identical patch is kept once.
     2.6.23, the wide search: o.wide asks for up to 16 samples (temperatures rise past the list), o.minimal tells the model
     to change one line or one expression, o.maxLines drops a patch that changes more lines, o.onEach(r) -> Promise<true to
     stop> checks each kept patch as it arrives (the Sandbox stops the search at a pass). A repeat of a failed change is
     passed on (changed: false, repeat: true) so the caller can count it, and is never run. */
  function changedLines(ctx, r) {
    var n = 0;
    r.files.forEach(function (f) {
      var a = ((ctx.files.filter(function (g) { return g.path === f.path; })[0] || {}).L || []), b = String(f.text).split("\n");
      if (a.length !== b.length) { n += Math.abs(a.length - b.length) + 1; return; }
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
    });
    return n;
  }
  /* a fix is one run in the family's steps sheet (MeridianSteps); its model calls join it through MeridianJobs */
  function caseName(c) { var f = (c && c.files || [])[0]; return String((c && (c.title || c.name)) || (f && f.path) || "a case").slice(0, 120); }
  function tracked(c, p) {
    var st = null; try { st = W.MeridianPage && MeridianPage.need("steps.sheet") ? MeridianPage.need("steps.sheet").begin("Fixer", "Fix " + caseName(c)) : null; } catch (e) { st = null; }
    if (!st) return p(null);
    return p(st).then(function (r) {
      var list = Array.isArray(r) ? r : [r], hit = list.filter(function (x) { return x && x.changed; })[0];
      st.end(!!hit, hit ? "A change is ready" + (list.length > 1 ? " (" + list.length + " candidates)" : "") + ". The tests judge it." : String((list[0] && (list[0].note || list[0].why)) || "No change was found."));
      return r;
    }, function (e) { st.end(false, String(e && e.message || e)); throw e; });
  }
  function candNote(st, k, t, r) { if (st) { try { st.note("Candidate " + (k + 1) + " at temperature " + t.toFixed(2) + ": " + (r.changed ? "a change" : "no change"), r.note || r.why || "", r.changed !== false, "model"); } catch (e) { /* a note must not stop the next candidate */ } } }
  function fixCandidates(c, n, o) { return tracked(c, function (st) { return candidates(c, n, o, st); }); }
  function candidates(c, n, o, st) {
    o = o || {}; n = o.wide ? Math.max(1, Math.min(16, Math.round(Number(n)) || 1)) : clampN(n);
    return prepare(c, o).then(function (ctx) {
      if (ctx.done) return [ctx.done];
      var list = [], seen = {};
      return order(ctx).then(function (way) {
      function next(k) {
        if (k >= n) return list;
        return sampleWay(ctx, way[k % way.length], 0.15 * Math.floor(k / way.length)).then(function (r) {
          candNote(st, k, r.temperature, r);
          if (r.key && seen[r.key]) return next(k + 1);
          if (r.key) seen[r.key] = 1;
          if (r.changed && o.maxLines && changedLines(ctx, r) > o.maxLines) return next(k + 1);   /* a rewrite, not a fix */
          list.push(r);
          if (typeof o.onEach !== "function") return next(k + 1);
          return Promise.resolve(o.onEach(r)).then(function (stop) { return stop ? list : next(k + 1); });
        });
      }
      return next(0);
      });
    });
  }
  function fixCase(c, o) {
    o = o || {};
    if (o.careerContext === "off" || o.careerContext === "on") c = Object.assign({}, c, { careerContext: o.careerContext });
    if (clampN(o.candidates) > 1) return fixCandidates(c, o.candidates, o).then(function (list) {
      var first = Object.assign({}, list.filter(function (x) { return x.changed; })[0] || list[0]);
      first.candidates = list; return first;
    });
    return tracked(c, function (st) { return prepare(c, o).then(function (ctx) {
      if (ctx.done) return ctx.done;
      /* a caller that names its sample gets that temperature; else the way that worked best with this model */
      return (o.sample != null ? Promise.resolve([TEMPS[Math.max(0, Math.min(TEMPS.length - 1, Math.round(Number(o.sample)) || 0))] + " again"]) : order(ctx))
        .then(function (way) { return sampleWay(ctx, way[0]); }).then(function (r) { candNote(st, 0, r.temperature, r); return r; });
    }); });
  }

  D.fixCase = fixCase;
  D.fixCandidates = fixCandidates;
  D.fix = { setModel: setModel, googleQuestion: googleQuestion, slice: function (c) { var f = (c.files || []).map(function (x) { return { path: String(x.path), L: String(x.broken || "").split("\n") }; }); return makeSlice(c, f); },
            parse: function (raw, ctx) { return parseReply(raw, ctx); }, prepare: function (c, o) { return prepare(c, o || {}); }, prompt: prompt, grammar: grammarFor, temps: TEMPS.slice(),
            roles: roles, seatsWhy: seatsWhy, line: line, lineDone: lineDone, ask: ask, coreWait: coreWait, coreNeed: CORE_NEED,
            modelIntelligence: { recommend: recommendModels, complexity: taskComplexity, calibration: calibration, recordOutcome: recordModelOutcome, wayOutcome: wayOutcome,
              seatOrder: seatOrder, seatOutcome: seatOutcome, cardsOutcome: cardsOutcome,
              contextBudget: function (p, role) { var e = roleEngine(role || "fixer"); return fitModelContext(p || {}, e, role || "fixer"); } },
            /* file:line places an error names, innermost first for a Python traceback; files: [{ path }] */
            locate: function (text, files) { return locations(String(text || ""), (files || []).map(function (f) { return { path: String(f.path) }; })); } };
})(typeof window !== "undefined" ? window : globalThis);
