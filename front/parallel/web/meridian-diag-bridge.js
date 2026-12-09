/* Meridian Diag bridge: the old error engine as EYES for the model-based engine (meridian-mbd.js is the BRAIN).
   The old engine (meridian-diag.js + meridian-diag-methods.js, 17 families) is good at reading a pasted error: which
   program, which kind of failure, which line, which library or header it names. It was bad at deciding the cause. Here
   its reading becomes OBSERVATIONS (the shared contract), never conclusions:
     {source: "old:<family>", component, kind, ok: false, severity, file, line, col, code, message, evidence, ts}
   - every observation is WEAK: the engine treats sources "old:..." as noisy reports (sd.weakSources). They lean the
     ranking and suggest which check to run; they are never a hard conflict and never confirm a repair.
   - component ids are from the shared vocabulary only (termux.*, pkg.<termux package>, project.*, net.dns, net.reach,
     android.net, net.port.N, proc.X, code.<lang>.*, resource.*, hw.cpu, engine.llama, app.<pkg>.crash). A reading that
     has no component (git, credentials, the Termux link) adds no observation.
   - a library the error names becomes pkg.<owner> only when the owner is KNOWN (the dependency tree read on the phone, or
     the engine's library map). An unknown owner is never guessed from the name.
   RECIPES: the old families' fix texts are kept. recipes(snap, cls) returns, per old cause, the component it is about and
   the old fixes for it; the page shows them, labelled REPAIR, only when the engine itself offers a repair for that same
   component. The mapping old cause -> component is data (CAUSES below).
   The code check (meridian-diag-code.js) is not touched; codeObservations() can add its findings as code.<lang>.* (weak).
   Plain ES2017. Browser: window.MeridianDiagBridge. Node: module.exports (pass MeridianDiag in opts.diag). */
(function (root) {
  "use strict";

  var SO = /^lib[\w.+-]*\.so(\.[0-9.]+)?$/;
  function firstCap(m) { if (!m) return ""; for (var i = 1; i < m.length; i++) if (m[i]) return String(m[i]); return ""; }
  function clean(name) { return String(name || "").replace(/[^A-Za-z0-9._+-]/g, "").slice(0, 80); }
  function hasPort(s) { var m = /\b(?:port|:)\s*(\d{2,5})\b/.exec(String(s || "")); var n = m ? Number(m[1]) : 0; return n > 0 && n < 65536 ? String(n) : ""; }
  var EXT_LANG = { c: "c", h: "c", cc: "cpp", cpp: "cpp", cxx: "cpp", hpp: "cpp", rs: "rust", go: "go", java: "java", kt: "java", py: "python", js: "js", mjs: "js", ts: "ts" };

  /* ------------------------------------------------------------------ old sign -> component (data)
     Each rule: family, kind, and comp(capture, line, ctx) -> component id or "" (no observation). ctx: { tool, lib(soname),
     body }. kind "*" matches every sign of that family. Only families and kinds listed here produce evidence. */
  var SIGNS = [
    ["missing", "termuxmissing", function (m) { return m && m[2] ? "pkg." + clean(String(m[2]).trim().split(/\s+/)[0]) : ""; }],
    ["missing", "command", function (m) { var c = clean(firstCap(m)); return c ? "pkg." + c : ""; }],
    ["missing", "linuxpath", function () { return "project.runsh"; }],
    ["missing", "pymodule", function () { return "code.python.import"; }],
    ["missing", "nodemodule", function () { return "code.js.import"; }],
    ["missing", "header", function () { return "code.c.import"; }],
    ["missing", "library", function (m, line, ctx) { return libComp(firstCap(m), ctx); }],
    ["missing", "file", function () { return "project.folder"; }],
    ["permission", "denied", function (m, line) { return /\/sdcard|\/storage\/|storage\/shared/.test(line) ? "termux.storage" : "project.folder"; }],
    ["permission", "eperm", function (m, line) { return /\/sdcard|\/storage\/|storage\/shared/.test(line) ? "termux.storage" : ""; }],
    ["space", "full", function () { return "resource.storage"; }],
    ["memory", "oom", function () { return "resource.memory"; }],
    ["memory", "killed", function () { return "resource.memory"; }],
    ["network", "dns", function () { return "net.dns"; }],
    ["network", "route", function () { return "net.reach"; }],
    ["network", "timeout", function () { return "net.reach"; }],
    ["network", "mirror", function () { return "net.reach"; }],
    ["network", "pyssl", function () { return "pkg.openssl"; }],
    ["version", "llama", function () { return "engine.llama"; }],
    ["version", "deps", function () { return "project.deps"; }],
    ["locked", "port", function (m, line) { var p = clean(firstCap(m)) || hasPort(line); return /^\d{1,5}$/.test(p) ? "net.port." + p : ""; }],
    ["android", "storage", function () { return "termux.storage"; }],
    ["android", "sigkill", function () { return "termux.app"; }],
    ["compile", "source", function (m) { var f = m && m[1] ? String(m[1]) : "", e = (f.match(/\.([A-Za-z0-9]+)$/) || [])[1]; var l = EXT_LANG[String(e || "").toLowerCase()]; return l ? "code." + l + ".syntax" : ""; }],
    ["compile", "tool", function () { return "pkg.clang"; }],
    ["crash", "ill", function (m, line, ctx) { return /^llama/.test(ctx.tool) ? "engine.llama" : ""; }],
    ["model", "load", function () { return "engine.llama"; }],
    ["model", "ctx", function () { return "engine.llama"; }],
    ["model", "gpu", function () { return "engine.llama"; }]
  ];
  /* a library the error names -> the package that owns it, only when that is known (tree or engine map) */
  function libComp(cap, ctx) {
    var s = String(cap || "").trim();
    if (/^[\w.+-]+$/.test(s) && !SO.test(s) && !/\.so/.test(s)) s = "lib" + s + ".so";   /* -lfoo */
    s = s.replace(/^.*\//, "");
    if (!SO.test(s)) return "";
    var p = ctx.lib ? ctx.lib(s) : null;
    return p || "";
  }

  /* ------------------------------------------------------------------ old cause -> component (data, for the recipes) */
  var CAUSES = {
    "cmd-not-installed": function (c) { return c.tool ? "pkg." + c.tool : ""; },
    "lib-missing": function (c) { return c.libComp || ""; },
    "hdr-missing": function () { return "code.c.import"; },
    "node-not-installed": function () { return "project.deps"; }, "node-wrong-folder": function () { return "project.folder"; }, "node-stack-folder": function () { return "project.folder"; },
    "file-missing": function () { return "project.folder"; }, "file-other-folder": function () { return "project.folder"; },
    "perm-android": function () { return "termux.storage"; }, "perm-noexec-bit": function () { return "project.runsh"; }, "perm-noexec": function () { return "project.folder"; },
    "space-full": function () { return "resource.storage"; },
    "mem-short": function () { return "resource.memory"; }, "mem-killed": function () { return "resource.memory"; }, "mem-phantom": function () { return "termux.app"; },
    "net-dns": function () { return "net.dns"; }, "net-dns-unsure": function () { return "net.dns"; }, "net-offline": function () { return "android.net"; },
    "net-timeout": function () { return "net.reach"; }, "net-mirror": function () { return "net.reach"; }, "net-pyssl": function () { return "pkg.openssl"; },
    "ver-llama": function () { return "engine.llama"; },
    "lock-port": function (c) { return c.port ? "net.port." + c.port : ""; },
    "and-storage": function () { return "termux.storage"; }, "and-battery": function () { return "termux.app"; },
    "crash-ill": function (c) { return /^llama/.test(c.tool) ? "engine.llama" : ""; },
    "model-toobig": function () { return "resource.memory"; }, "model-ctx": function () { return "engine.llama"; }, "model-gpu": function () { return "engine.llama"; },
    "model-nofile": function () { return "engine.llama"; }, "model-notgguf": function () { return "engine.llama"; }, "model-nobin": function () { return "pkg.llama-cpp"; },
    "arch-shebang": function () { return "project.runsh"; }
  };

  function diagOf(opts) { return (opts && opts.diag) || (root && root.MeridianDiag) || null; }

  /* ------------------------------------------------------------------ eyes: observations from the old reading */
  /* snap: MeridianDiag.snapshot(); cls: MeridianDiag.classify(snap) (computed when not given).
     opts.lib(soname) -> "pkg.<owner>" | null (tree first, then the engine map); opts.ts */
  function observations(snap, cls, opts) {
    opts = opts || {};
    var D = diagOf(opts), out = [], seen = {};
    if (!snap) return out;
    if (!cls && D) cls = D.classify(snap);
    if (!cls || !cls.hits) return out;
    var tool = D && D.util ? clean(D.util.first(snap.cmd)) : "";
    var ctx = { tool: tool, lib: opts.lib || null, body: String(snap.out || "") };
    cls.hits.forEach(function (h) {
      (h.found || []).forEach(function (f) {
        SIGNS.forEach(function (r) {
          if (r[0] !== h.id || (r[1] !== "*" && r[1] !== f.kind)) return;
          var comp = "";
          try { comp = r[2](f.m, f.line || "", ctx) || ""; } catch (e) { comp = ""; }
          if (!comp || seen[comp]) return;
          seen[comp] = true;
          var fileLine = sourcePos(h.id, f);
          out.push({ source: "old:" + h.id, component: comp, kind: "log", ok: false, severity: "error",
                     file: fileLine.file, line: fileLine.line, col: null, code: "sign:" + f.kind,
                     message: String(f.line || "").slice(0, 200), evidence: { weak: true, family: h.id, sign: f.kind, layer: h.layer }, ts: opts.ts || null });
        });
      });
    });
    return out;
  }
  function sourcePos(fam, f) {
    if (fam === "compile" && f.kind === "source" && f.m) return { file: f.m[1] || null, line: f.m[2] ? Number(f.m[2]) : null };
    return { file: null, line: null };
  }

  /* the libraries the error names (sonames), for the tree reader and the explanation */
  function libsNamed(snap, cls, opts) {
    var D = diagOf(opts), out = [];
    if (!snap) return out;
    if (!cls && D) cls = D.classify(snap);
    ((cls && cls.hits) || []).forEach(function (h) {
      if (h.id !== "missing") return;
      (h.found || []).forEach(function (f) {
        if (f.kind !== "library") return;
        var s = firstCap(f.m).replace(/^.*\//, "");
        if (/^[\w.+-]+$/.test(s) && !/\.so/.test(s)) s = "lib" + s + ".so";
        if (SO.test(s) && out.indexOf(s) < 0) out.push(s);
      });
    });
    return out;
  }

  /* ------------------------------------------------------------------ recipes: the old fix texts per component */
  /* Returns [{family, cause, component, text (the old explanation), fixes: [{level, title, changes, why, risk, perms, cmd,
     verify, undo}]}]. Read-only rungs ("inspect") are left out: under REPAIR only steps that change something. */
  function recipes(snap, cls, opts) {
    opts = opts || {};
    var D = diagOf(opts), out = [];
    if (!D || !snap) return out;
    if (!cls) cls = D.classify(snap);
    var res = null;
    try { res = D.analyse(snap, cls, [], opts.extra || null); } catch (e) { res = null; }
    if (!res) return out;
    var tool = D.util ? clean(D.util.first(snap.cmd)) : "";
    var libs = libsNamed(snap, cls, opts), libComp1 = libs.length && opts.lib ? opts.lib(libs[0]) || "" : "";
    var port = "";
    ((cls.hits || []).filter(function (h) { return h.id === "locked"; })[0] || { found: [] }).found.forEach(function (f) { if (f.kind === "port") port = clean(firstCap(f.m)) || hasPort(f.line); });
    var ctxc = { tool: tool, libComp: libComp1, port: /^\d{1,5}$/.test(port) ? port : "" };
    (res.finding.causes || []).forEach(function (c) {
      var map = CAUSES[c.id]; if (!map) return;
      var comp = ""; try { comp = map(ctxc) || ""; } catch (e) { comp = ""; }
      if (!comp) return;
      var fam = D.family(c.family), fixes = [];
      try {
        var ctx = { snap: snap, cmd: snap.cmd, body: D.util.bodyOf(snap.out), tool: D.util.first(snap.cmd), facts: snap.facts, cls: cls, found: {}, maps: {} };
        cls.hits.forEach(function (h) { ctx.found[h.id] = h.found; });
        ctx.kind = function (f, k) { var a = ctx.found[f] || []; for (var i = 0; i < a.length; i++) if (a[i].kind === k) return a[i]; return null; };
        ctx.cap = function (f, k) { var x = ctx.kind(f, k); if (!x) return ""; for (var i = 1; i < x.m.length; i++) if (x.m[i]) return String(x.m[i]); return ""; };
        ctx.check = function () { return { result: "unknown", out: "", note: "not run" }; };
        ctx.is = function () { return false; };
        fixes = fam && fam.fixes ? (fam.fixes(ctx, c) || []) : [];
      } catch (e) { fixes = []; }
      fixes = fixes.filter(function (f) { return f && f.title && f.level && f.level !== "inspect"; }).map(function (f) {
        return { level: f.level, title: f.title, changes: f.changes || "", why: f.why || "", risk: f.risk || "", perms: f.perms || "", cmd: f.cmd || "", verify: f.verify || "", undo: f.undo || "", manual: !!f.manual };
      });
      /* the explanation is kept even when the old family has no step that changes something (its rungs were read-only) */
      out.push({ family: c.family, cause: c.id, component: comp, text: c.text || "", fixes: fixes });
    });
    return out;
  }

  /* ------------------------------------------------------------------ the code check's findings (optional, weak) */
  /* report: MeridianDiag.code report ({lang, findings: [{line, severity, kind, source, message}]}); lang ids as code.<lang> */
  function codeObservations(report) {
    var out = [];
    if (!report || !Array.isArray(report.findings)) return out;
    var lang = String(report.lang || report.language || "").toLowerCase().replace(/^javascript$/, "js").replace(/^typescript$/, "ts").replace(/^c\+\+$/, "cpp");
    if (!/^[a-z0-9+#]+$/.test(lang)) return out;
    report.findings.forEach(function (f) {
      var t = String(f.kind || f.category || f.type || "").toLowerCase(), cat = /syntax/.test(t) ? "syntax" : /import|module/.test(t) ? "import" : /undefined|type|name/.test(t) ? "type" : /lint|unused|style/.test(t) ? "lint" : "";
      if (!cat) return;
      out.push({ source: "old:code", component: "code." + lang + "." + cat, kind: "diagnostic", ok: false, severity: f.severity === "warning" ? "warning" : "error",
                 file: f.file || null, line: f.line != null ? Number(f.line) : null, col: null, code: f.source || null, message: String(f.message || "").slice(0, 200),
                 evidence: { weak: true }, ts: null });
    });
    return out;
  }

  var MeridianDiagBridge = { version: "1.0.0", observations: observations, recipes: recipes, libsNamed: libsNamed, codeObservations: codeObservations,
                             SIGNS: SIGNS, CAUSES: CAUSES };
  if (typeof module === "object" && module && module.exports) module.exports = MeridianDiagBridge;
  if (root && typeof root === "object") root.MeridianDiagBridge = MeridianDiagBridge;
})(typeof window !== "undefined" ? window : null);
