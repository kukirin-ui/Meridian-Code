// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 453-480 (prompt)
  function prompt(c, files, sl, reading, knowledge, x) {
    x = x || {};
    var lang = LABEL[c.lang] || c.lang, parts = [], ok = x.ok || function () { return true; };
    parts.push("Language: " + lang + ". Build: " + ((c.run && c.run.build) || "(none)") + ". Run: " + ((c.run && c.run.cmd) || "") + ".");
    parts.push("The program fails. What the real run printed (exit " + (c.error && c.error.exit != null ? c.error.exit : "?") + ", from " + ((c.error && c.error.tool) || "the run") + "):\n" + errorPart(c));
    if (reading) parts.push("Diagnose's reading of the error: " + reading);
    /* it ran to the end but printed the wrong thing: the expected output is the test it failed, as a user's test would show */
    if (c.error && Number(c.error.exit) === 0 && c.expect) parts.push("It runs, but its output is wrong. The expected output starts:\n" + String(c.expect).split("\n").slice(0, 15).join("\n"));
    var code = sl.segs.map(function (s) { var f = fileOf(files, s.file); return "=== " + s.file + " lines " + s.a + "-" + s.b + " of " + f.L.length + " ===\n" + numbered(f, s); }).join("\n\n");
    parts.push((sl.whole ? "The whole program" : "The parts of the program that matter (" + sl.total + " lines in all; lines not shown are correct and stay as they are)") +
      ". Each line starts with its line number and \"| \", which are not part of the code:\n" + code);
    /* the ICM router's cards go before the reply rules, so the last thing the model reads is still the reply form */
    if (knowledge) parts.push("Knowledge for this error (picked by the ICM router; it is guidance, not part of the program):\n" + knowledge);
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 481-483 (gbnf)
  /* the reply form as a GBNF grammar for llama-server: a CAUSE line, then 1..n blocks, each a header naming one of the
     targets and one fenced block that cannot hold ``` (so the block ends where the model means it to) */
  function gbnf(s) { return "\"" + String(s).replace(/["\\]/g, "\\$&") + "\""; }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 484-492 (grammarFor)
  function grammarFor(lang, mode, targets, think) {
    var heads = mode === "whole" ? targets.map(function (p) { return gbnf("FILE " + p); }) : targets.map(function (r, i) { return gbnf("REGION " + (i + 1)); });
    var more = ""; for (var i = 1; i < targets.length; i++) more += " (\"\\n\" blk";
    for (i = 1; i < targets.length; i++) more += ")?";
    return "root ::= " + (think ? "thought? " : "") + "\"CAUSE: \" [^\\n]+ \"\\n\" blk" + more + "\n" +
      (think ? "thought ::= \"<think>\" ( [^<] | \"<\" [^/] | \"</\" [^t] )* \"</think>\" [ \\n]*\n" : "") +
      "blk ::= (" + heads.join(" | ") + ") \"\\n```" + tagOf(lang).replace(/[^a-z0-9+#]/gi, "") + "\\n\" body \"```\"\n" +
      "body ::= ( [^`] | \"`\" [^`] | \"``\" [^`] )*\n";
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 575-580 (isGarbage)
  function isGarbage(reply) {
    var t = String(reply || "");
    if (/<the corrected|<what is wrong|<one sentence>|<file name>|<its number>/i.test(t)) return true;
    if (/\b(the corrected code|insert the fixed|replace with the)\b/i.test(t) && t.indexOf("```") < 0) return true;
    return false;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 581-581 (stripThink)
  function stripThink(t) { return String(t || "").replace(/\r/g, "").replace(/<think>[\s\S]*?(<\/think>|$)/g, ""); }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 582-587 (unnumber)
  /* the block's lines; line numbers a model copied from the prompt ("12| x = 1") come off when every line has one */
  function unnumber(body) {
    var lines = String(body).replace(/\n$/, "").split("\n");
    var code = lines.filter(function (l) { return l.trim(); });
    return code.length && code.every(function (l) { return /^\s*\d+\| ?/.test(l); }) ? lines.map(function (l) { return l.replace(/^\s*\d+\| ?/, ""); }) : lines;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 588-610 (parseReply)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 611-624 (tidy)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 625-630 (wholeEnd)
  /* a whole file keeps the file's own ending: the fence takes the last line break, which is not a change */
  function wholeEnd(e, f) {
    var lines = e.lines.slice();
    if (f.L[f.L.length - 1] === "" && lines[lines.length - 1] !== "") lines.push("");
    return { file: e.file, a: e.a, b: e.b, lines: lines };
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 631-644 (applyEdits)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 645-652 (unusable)
  function unusable(raw, headed) {
    var t = stripThink(raw).trim();
    if (!String(raw || "").trim()) return "The model returned nothing.";
    if (!t) return "The model returned only its thinking and no answer (" + String(raw).length + " characters).";
    if (/^[ \t]*```[^\n`]*\n/m.test(t) && (t.match(/^[ \t]*```/gm) || []).length % 2) return "The model's reply was cut off inside its code block (its token or time limit ended it).";
    return "The model's reply had no usable block (" + (headed ? "its FILE or REGION headers name nothing it may change, or the block is in another language" : "no FILE or REGION block") +
      "). It returned: \"" + t.slice(0, 200).replace(/\s+/g, " ") + (t.length > 200 ? "…" : "") + "\"";
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 1004-1023 (fixCandidates)
  function fixCandidates(c, n, o) {
    o = o || {}; n = o.wide ? Math.max(1, Math.min(16, Math.round(Number(n)) || 1)) : clampN(n);
    return prepare(c, o).then(function (ctx) {
      if (ctx.done) return [ctx.done];
      var list = [], seen = {};
      function next(k) {
        if (k >= n) return list;
        var t = Math.min(1.2, TEMPS[k % TEMPS.length] + 0.15 * Math.floor(k / TEMPS.length));
        return sample(ctx, t).then(function (r) {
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
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 1024-1032 (fixCase)
  function fixCase(c, o) {
    o = o || {};
    if (clampN(o.candidates) > 1) return fixCandidates(c, o.candidates, o).then(function (list) {
      var first = Object.assign({}, list.filter(function (x) { return x.changed; })[0] || list[0]);
      first.candidates = list; return first;
    });
    var t = TEMPS[Math.max(0, Math.min(TEMPS.length - 1, Math.round(Number(o.sample)) || 0))];
    return prepare(c, o).then(function (ctx) { return ctx.done || sample(ctx, t); });
  }
