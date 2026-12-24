/* Meridian Error Facts — structured traceback and stack-trace parser for Diagnose / MBD.
   Owns parsing pasted Python 3.11+ tracebacks (including caret lines and chained exceptions)
   and Node.js / V8 stack traces (including ESM file:// URLs and node:internal frames) into
   the structured observation fields MBD requires: file, line, col, exception, traceback,
   inProject, and projectRoot. Pure and deterministic: no clock, no randomness, no DOM. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (root && typeof root === "object") root.MeridianErrorFacts = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var RUNTIME_PARTS = [
    "/usr/lib/",
    "/files/usr/",
    "site-packages/",
    "dist-packages/",
    "node_modules/",
    "node:",
    "<"
  ];
  var SYSTEM_PATHS = ["/system/", "/apex/", "/proc/", "/vendor/", "/etc/"];

  function normSlashes(p) {
    return String(p || "").replace(/\\/g, "/");
  }

  function normalizeFileUrl(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    if ((s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') ||
        (s.charAt(0) === "'" && s.charAt(s.length - 1) === "'")) {
      s = s.slice(1, -1).trim();
    }
    if (/^file:\/\//i.test(s)) {
      s = s.replace(/^file:\/\/(?:localhost)?/i, "");
      if (/^\/[A-Za-z]:\//.test(s)) s = s.slice(1);
      try { s = decodeURIComponent(s); } catch (e) { }
    }
    return s;
  }

  function isAbsolutePath(f) {
    return /^\//.test(f) || /^[A-Za-z]:[\\/]/.test(f);
  }

  function isProjectPath(file, projectRoot) {
    if (typeof file !== "string" || !file) return false;
    var f = normSlashes(file.trim());
    if (!f || f === "native" || f === "unknown") return false;
    if (/^internal\//.test(f)) return false;
    for (var i = 0; i < RUNTIME_PARTS.length; i++) {
      if (f.indexOf(RUNTIME_PARTS[i]) >= 0) return false;
    }
    if (/(^|\/)\.\.(\/|$)/.test(f)) return false;
    for (var j = 0; j < SYSTEM_PATHS.length; j++) {
      if (f.indexOf(SYSTEM_PATHS[j]) === 0) return false;   /* a project may well have an etc/ or a vendor/ of its own */
    }
    if (typeof projectRoot === "string" && projectRoot.trim()) {
      var nr = normSlashes(projectRoot.trim()).replace(/\/+$/, "");
      if (nr && isAbsolutePath(f)) {
        if (f !== nr && f.indexOf(nr + "/") !== 0) return false;
      }
    }
    return true;
  }

  function pickFrame(framesDeepestFirst, projectRoot) {
    if (!framesDeepestFirst.length) return null;
    var mapped = framesDeepestFirst.map(function (fr) {
      return {
        file: fr.file,
        line: fr.line,
        col: fr.col == null ? null : fr.col,
        fn: fr.fn || "",
        inProject: isProjectPath(fr.file, projectRoot)
      };
    });
    for (var i = 0; i < mapped.length; i++) {
      if (mapped[i].inProject) return { chosen: mapped[i], frames: mapped };
    }
    return { chosen: mapped[0], frames: mapped };
  }

  var PY_HEADER = /^\s*Traceback \(most recent call last\):\s*$/;
  var PY_CHAIN = /^\s*(?:During handling of the above exception, another exception occurred:|The above exception was the direct cause of the following exception:)\s*$/;
  var PY_FRAME = /^\s*File "([^"]+)", line (\d+)(?:, in (.+?))?\s*$/;
  var PY_EX = /^([A-Za-z_][\w.]*(?:Error|Exception|Warning|Exit|Interrupt|Iteration))(?::\s*(.*))?$/;
  var PY_BARE_EX = /^(KeyboardInterrupt|SystemExit|StopIteration|StopAsyncIteration|GeneratorExit|BaseException|Exception)(?::\s*(.*))?$/;

  function matchPyException(line) {
    var trimmed = line.trim();
    if (!trimmed || /^\s/.test(line)) return null;
    var m = PY_EX.exec(trimmed) || PY_BARE_EX.exec(trimmed);
    if (!m) return null;
    return { exception: m[1], message: m[2] ? m[2].trim() : "" };
  }

  function parsePythonTraceback(text, projectRoot) {
    var lines = String(text || "").replace(/\r/g, "").split("\n");
    var blocks = [];
    var cur = null;

    function flush() {
      if (cur && cur.frames.length && (cur.hasHeader || cur.exception)) {
        blocks.push(cur);
      }
      cur = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (PY_HEADER.test(line)) {
        flush();
        cur = { hasHeader: true, frames: [], exception: "", message: "" };
        continue;
      }
      if (PY_CHAIN.test(line)) {
        flush();
        continue;
      }
      var fm = PY_FRAME.exec(line);
      if (fm) {
        var ln = Number(fm[2]);
        if (isFinite(ln) && ln >= 1 && Math.floor(ln) === ln) {
          if (!cur) cur = { hasHeader: false, frames: [], exception: "", message: "" };
          cur.frames.push({ file: normalizeFileUrl(fm[1]), line: ln, col: null, fn: fm[3] ? fm[3].trim() : "" });
        }
        continue;
      }
      if (cur && cur.frames.length) {
        var ex = matchPyException(line);
        if (ex) {
          cur.exception = ex.exception;
          cur.message = ex.message;
          flush();
          continue;
        }
      }
    }
    flush();

    if (!blocks.length) return null;
    var last = blocks[blocks.length - 1];
    if (!last.frames.length) return null;
    var picked = pickFrame(last.frames.slice().reverse(), projectRoot);
    if (!picked) return null;
    return {
      lang: "python",
      file: picked.chosen.file,
      line: picked.chosen.line,
      col: null,
      exception: last.exception || "",
      message: last.message || "",
      traceback: true,
      inProject: picked.chosen.inProject,
      projectRoot: projectRoot || null,
      frames: picked.frames
    };
  }

  var NODE_EX = /^(?:Uncaught\s+)?([A-Za-z_$][\w$]*(?:Error|Exception)|Error)(?:\s+\[[^\]]+\])?(?::\s*(.*))?$/;

  function parseNodeLocation(loc) {
    var s = String(loc || "").trim();
    if (!s || s === "native" || s === "<anonymous>") return null;
    var m = /^(.+?):(\d+):(\d+)$/.exec(s) || /^(.+?):(\d+)$/.exec(s);
    if (!m) return null;
    var ln = Number(m[2]);
    var col = m[3] != null ? Number(m[3]) : null;
    if (!(isFinite(ln) && ln >= 1 && Math.floor(ln) === ln)) return null;
    if (col != null && !(isFinite(col) && col >= 1 && Math.floor(col) === col)) col = null;
    var file = normalizeFileUrl(m[1]);
    if (!file) return null;
    return { file: file, line: ln, col: col };
  }

  function parseNodeFrame(line) {
    var m = /^\s+at\s+(?:async\s+)?(.+?)\s*$/.exec(line);
    if (!m) return null;
    var body = m[1];
    var evalMatch = /eval at\s+[^(]+\(([^()]+)\)/.exec(body);
    if (evalMatch) {
      var evLoc = parseNodeLocation(evalMatch[1]);
      if (evLoc) return { file: evLoc.file, line: evLoc.line, col: evLoc.col, fn: "eval" };
    }
    var parenMatch = /^(.*?\S)\s+\(([^()]+)\)$/.exec(body);
    if (parenMatch) {
      var pLoc = parseNodeLocation(parenMatch[2]);
      if (pLoc) return { file: pLoc.file, line: pLoc.line, col: pLoc.col, fn: parenMatch[1].trim() };
      return null;
    }
    var bareLoc = parseNodeLocation(body);
    if (bareLoc) return { file: bareLoc.file, line: bareLoc.line, col: bareLoc.col, fn: "" };
    return null;
  }

  function parseNodeStack(text, projectRoot) {
    var lines = String(text || "").replace(/\r/g, "").split("\n");
    var blocks = [];
    var cur = null;

    function flush() {
      if (cur && cur.frames.length) blocks.push(cur);
      cur = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^\s+at\s+/.test(line)) {
        var fr = parseNodeFrame(line);
        if (fr && cur) cur.frames.push(fr);
        continue;
      }
      if (cur && cur.frames.length) flush();
      var trimmed = line.trim();
      if (!trimmed || /^\s/.test(line)) continue;
      var em = NODE_EX.exec(trimmed);
      if (em) {
        cur = { exception: em[1], message: em[2] ? em[2].trim() : "", frames: [] };
      } else if (cur && !cur.frames.length) {
        cur = null;
      }
    }
    flush();

    if (!blocks.length) return null;
    var last = blocks[blocks.length - 1];
    var picked = pickFrame(last.frames, projectRoot);
    if (!picked) return null;
    return {
      lang: "js",
      file: picked.chosen.file,
      line: picked.chosen.line,
      col: picked.chosen.col,
      exception: last.exception,
      message: last.message,
      traceback: true,
      inProject: picked.chosen.inProject,
      projectRoot: projectRoot || null,
      frames: picked.frames
    };
  }

  function parseTraceback(text, opts) {
    if (typeof text !== "string" || !text.trim()) return null;
    opts = opts && typeof opts === "object" ? opts : {};
    var root = typeof opts.projectRoot === "string" && opts.projectRoot.trim() ? opts.projectRoot.trim() : null;
    var py = parsePythonTraceback(text, root);
    if (py) return py;
    return parseNodeStack(text, root);
  }

  return {
    parseTraceback: parseTraceback,
    parsePythonTraceback: parsePythonTraceback,
    parseNodeStack: parseNodeStack,
    isProjectPath: isProjectPath,
    normalizeFileUrl: normalizeFileUrl
  };
});
