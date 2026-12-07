// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 69-84 (locations)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 85-91 (matchFile)
  function matchFile(p, files) {
    p = String(p || "").replace(/^\.\//, "");
    for (var i = 0; i < files.length; i++) if (files[i].path === p) return files[i];
    var base = p.replace(/^.*\//, "");
    for (i = 0; i < files.length; i++) if (files[i].path.replace(/^.*\//, "") === base) return files[i];
    return null;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 93-94 (indentOf)
  /* ---------- blocks: the function a line sits in, and where a called function is defined ---------- */
  function indentOf(s) { return /^[ \t]*/.exec(s)[0].replace(/\t/g, "    ").length; }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 95-95 (blank)
  function blank(s) { return !String(s).trim() || /^\s*(#|\/\/|--)/.test(s); }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 101-101 (kind)
  function kind(lang) { return lang === "python" ? "python" : lang === "ruby" || lang === "lua" ? lang : lang === "bash" ? "bash" : "brace"; }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 102-123 (blockFrom)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 124-135 (enclosing)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 136-149 (defRe)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 150-154 (calls)
  function calls(text) {
    var out = {}, re = /\b([A-Za-z_][\w]*)\s*\(/g, m;
    while ((m = re.exec(text))) if (!KEYWORDS.test(m[1])) out[m[1]] = 1;
    return Object.keys(out);
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 156-157 (addSeg)
  /* ---------- the slice: segments per file, with a line budget ---------- */
  function addSeg(segs, file, a, b) { segs.push({ file: file, a: Math.max(1, a), b: b }); }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 158-166 (merge)
  function merge(segs, files) {
    var by = {}, out = [];
    segs.forEach(function (s) { var f = files.filter(function (x) { return x.path === s.file; })[0]; if (!f) return; s.b = Math.min(s.b, f.L.length); if (s.b >= s.a) (by[s.file] = by[s.file] || []).push(s); });
    files.forEach(function (f) {
      var list = (by[f.path] || []).sort(function (x, y) { return x.a - y.a; }), cur = null;
      list.forEach(function (s) { if (cur && s.a <= cur.b + 3) cur.b = Math.max(cur.b, s.b); else { cur = { file: s.file, a: s.a, b: s.b }; out.push(cur); } });
    });
    return out;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 167-167 (count)
  function count(segs) { return segs.reduce(function (n, s) { return n + s.b - s.a + 1; }, 0); }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 169-177 (hitsOf)
  /* the lines the error points at, best first */
  function hitsOf(c, files) {
    var err = String((c.error && c.error.text) || ""), lang = c.lang, hits = locations(err, files);
    /* no file:line in the error (wrong output, a bare exception): names the error mentions, then printed text that differs */
    if (!hits.length) hits = namedLines(err, files, lang);
    if (!hits.length) hits = outputLines(c, files);
    if (!hits.length) files.forEach(function (f) { var m = mainLine(f.L, lang); if (m) hits.push({ file: f.path, line: m }); });
    return hits.slice(0, 6);
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 178-216 (makeSlice)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 217-225 (namedLines)
  function namedLines(err, files, lang) {
    var out = [], names = {}, m, re = /(?:name|function|method|variable|identifier|symbol|undefined|undeclared|attribute|field|member)\s+['"`‘]?([A-Za-z_]\w{2,})['"`’]?/gi;
    while ((m = re.exec(err))) names[m[1]] = 1;
    Object.keys(names).slice(0, 4).forEach(function (n) {
      var w = new RegExp("\\b" + n + "\\b");
      files.forEach(function (f) { for (var i = 0; i < f.L.length && out.length < 6; i++) if (w.test(f.L[i])) { out.push({ file: f.path, line: i + 1 }); break; } });
    });
    return out;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 226-238 (outputLines)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 239-243 (mainLine)
  function mainLine(L, lang) {
    var re = { python: /^if __name__\s*==|^def main\b/, go: /^func main\(/, rust: /^\s*fn main\(/, c: /\bmain\s*\(/, cpp: /\bmain\s*\(/ }[lang] || /\bmain\s*\(/;
    for (var i = 0; i < L.length; i++) if (re.test(L[i])) return i + 1;
    return L.length ? 1 : 0;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 247-247 (fileOf)
  function fileOf(files, p) { return files.filter(function (x) { return x.path === p; })[0]; }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 248-251 (headName)
  function headName(line) {
    var m = /\b(?:def|class|function|fn|func|module)\s+([\w.:]+)/.exec(line || "") || /([A-Za-z_]\w*)\s*\([^()]*\)?[^()]*$/.exec(line || "");
    return m ? m[1] : "";
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 252-264 (defsOf)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 265-292 (regionsFor)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 294-295 (numbered)
  /* ---------- the prompt ---------- */
  function numbered(f, s) { var out = []; for (var i = s.a; i <= s.b; i++) out.push(i + "| " + f.L[i - 1]); return out.join("\n"); }
