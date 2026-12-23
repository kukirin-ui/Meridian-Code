/* meridian-look.js: build.look, what a project folder says about itself, without a model (agent/look). The reader is native/scan
   (Rust, by the Grok agent), carried by Core and run in Termux, where the project is; it reads every file and keeps an index there.
     { op, root, .. }   without root: the project that is open in the Coder
       map     { focus: [files], budget }     the files most used first, with their definitions
       find    { words, k }                   files and definitions these words point at, each with the reason
       search  { pattern, regex, path, max }  lines that hold it
       uses    { name }                       where a name is defined and used; near: the closest names when nobody defines it
       impact  { files }                      what depends on these files, tests apart
       around  { places: [{ path, line }], budget }   the whole functions there, who calls them and what they use
     edges   { level: file | folder, focus, max, tests }   who leans on whom; tests false leaves them out
     error   { error }                      what the project says about an error: the places it names, and for each name in it who
                                              defines it, or the nearest name there is. -> places, names, files, text (for a person or a model)
   verdict found, nothing, or not-here (this Core carries no reader): the asker goes on with what it has. */
(function (W) {
  "use strict";
  var MAX = 60000;
  function b64(s) { var u = unescape(encodeURIComponent(s)); return btoa(u); }
  /* only a folder inside Termux's home or the shared storage, as the Coder's own hands do it (agent/coder root_of) */
  function script(asks, root, key) {
    return '[ -x "$MERIDIAN_SCAN" ] || { echo ' + key + 'NOSCAN; exit 0; }\n'
      + "R=$(printf %s '" + b64(root) + "' | base64 -d); case \"$R\" in '~'|'$HOME') R=$HOME;; '~/'*) R=\"$HOME/${R#??}\";; '$HOME/'*) R=\"$HOME/${R#??????}\";; esac\n"
      + 'R=$(realpath "$R" 2>/dev/null); H=$(realpath "$HOME"); S=$(realpath /storage/emulated/0 2>/dev/null || echo /storage/emulated/0)\n'
      + 'case "$R/" in "$H/"|"$S/"|//) echo "' + key + 'WHY choose the project folder itself"; exit 0;; "$H/"*|"$S/"*) ;; *) echo "' + key + 'WHY the project folder must be inside your home or shared storage"; exit 0;; esac\n'
      + 'cd "$R" 2>/dev/null || { echo "' + key + 'WHY no such folder"; exit 0; }\n'   /* the folder that was checked is the one that is read */
      + asks.map(function (a) { return "echo; echo " + key + "A; printf %s '" + b64(JSON.stringify(a.q)) + "' | base64 -d | \"$MERIDIAN_SCAN\" " + a.op + " | head -c " + MAX; }).join("\n") + "\necho; echo " + key + "END\n";
  }
  /* asks: [{ op, q }] in one Termux job -> the answers in their order */
  function run(root, asks, ctx) {
    var key = "__LOOK" + Math.random().toString(36).slice(2, 8) + "_";
    asks.forEach(function (a) { a.q = Object.assign({}, a.q, { root: "." }); });
    return ctx.ask("run", "script", { script: script(asks, root, key), quiet: true }).then(function (r) {
      var o = r.output || {}, out = String(o.out || ""), why;
      if (o.state !== "ran") throw new Error(o.why || r.why || "Termux did not run it");
      if (out.indexOf(key + "NOSCAN") >= 0) return null;
      why = new RegExp(key + "WHY (.*)").exec(out); if (why) throw new Error(why[1]);
      return out.split(key + "A\n").slice(1).map(function (t) {
        var s = t.split("\n" + key)[0].trim(); try { return JSON.parse(s); } catch (e) { return { ok: false, why: s.length >= MAX - 2 ? "the answer is too long; ask for less" : "the reader gave no answer" }; }
      });
    });
  }

  /* ---------- error: from its own words to the project's facts ---------- */
  var PLACE = /(?:File "([^"\n]+)", line (\d+))|((?:[\w.@+-]+\/)*[\w.@+-]+\.[A-Za-z]{1,5}):(\d+)(?::\d+)?|\(([\w$.-]+\.(?:java|kt)):(\d+)\)/g;
  var NAME = [/name '(\w+)' is not defined/, /(\w+) is not defined/, /cannot find symbol[\s\S]{0,120}?symbol:\s+(?:class|variable|method)\s+(\w+)/, /unresolved reference:? '?(\w+)/i, /undefined(?: reference to|:) [`'"]?(\w+)/, /cannot find (?:value|function|type|name|macro)[^`'"\n]*[`'"](\w+)/i,
    /use of undeclared identifier '(\w+)'/, /'(\w+)' (?:undeclared|was not declared)/, /has no (?:attribute|member|exported member)[^`'"\n]*[`'"](\w+)/, /cannot import name '(\w+)'/, /implicit declaration of function '(\w+)'/, /undefined (?:local variable or )?method [`'"](\w+)/, /attempt to call a nil value \((?:global|field) '(\w+)'\)/];
  function places(t) {
    var out = [], seen = {}, m; PLACE.lastIndex = 0;
    while ((m = PLACE.exec(t)) && out.length < 12) { var f = m[1] || m[3] || m[5], l = Number(m[2] || m[4] || m[6]); if (!seen[f + l]) { seen[f + l] = 1; out.push({ file: f.replace(/^\.\//, ""), line: l }); } }
    return out;
  }
  function names(t) { var out = []; NAME.forEach(function (rx) { var g = new RegExp(rx.source, rx.flags.replace("g", "") + "g"), m; while ((m = g.exec(t)) && out.length < 4) if (out.indexOf(m[1]) < 0) out.push(m[1]); }); return out; }
  function fromError(root, i, ctx) {
    var t = String(i.error && i.error.text || i.error || "").slice(-20000), P = places(t), N = names(t);
    if (!P.length && !N.length) return Promise.resolve({ verdict: "nothing", places: [], names: [], files: [], text: "" });
    var asks = []; N.forEach(function (n) { asks.push({ op: "uses", q: { name: n, max: 60 } }); });
    var base = P.map(function (p) { return p.file.split("/").pop(); }).filter(function (f, k, a) { return a.indexOf(f) === k; }).slice(0, 6);
    base.forEach(function (f) { asks.push({ op: "find", q: { words: f, k: 6 } }); });
    return run(root, asks, ctx).then(function (a) {
      if (!a) return { verdict: "not-here", places: P, names: [], files: [], text: "" };
      var lines = [], files = [], list = [];
      function file(f) { if (f && files.indexOf(f) < 0) files.push(f); }
      base.forEach(function (f, k) {   /* the error names a file its own way (a full path, only its name): the project's path for it */
        var hit = ((a[N.length + k] || {}).results || []).filter(function (x) { return x.path.split("/").pop() === f; })[0];
        P.forEach(function (p) { if (p.file.split("/").pop() === f && hit) { p.path = hit.path; file(hit.path); } });
      });
      N.forEach(function (n, k) {
        var u = a[k] || {}, d = u.definitions || [], one = { name: n, defined: d.slice(0, 5).map(function (x) { return { file: x.file, line: x.line, kind: x.kind, sig: x.sig || "" }; }), uses: u.total || 0, near: [] };
        if (d.length) { one.defined.forEach(function (x) { file(x.file); }); lines.push(n + " is defined in " + one.defined.map(function (x) { return x.file + ":" + x.line; }).join(", ") + " (" + one.defined[0].sig.trim().slice(0, 140) + "): the failing file does not see it there. Check the import, the include or the scope."); }
        else {
          one.near = (u.near || []).slice(0, 3).map(function (x) { return { name: x.name, file: x.file, line: x.line }; });
          one.near.forEach(function (x) { file(x.file); });
          lines.push("Nothing in the project defines " + n + (one.near.length ? "; the nearest name is " + one.near.map(function (x) { return x.name + " (" + x.file + ":" + x.line + ")"; }).join(", ") : "") + ".");
        }
        list.push(one);
      });
      return { verdict: "found", places: P, names: list, files: files, text: lines.join("\n"), evidence: "the project's own files, read now" };
    });
  }
  W.MeridianEngines.answer("build", "look", function (i, ctx) {
    var op = String(i.op || ""), root = String(i.root || "").trim();
    if (!root) try { root = String((JSON.parse(W.localStorage.getItem("m-coder") || "{}")).root || "").trim(); } catch (e) { }
    if (!root) { if (op === "error") return { verdict: "nothing", places: [], names: [], files: [], text: "" }; throw new Error("Say which project folder (root)"); }
    if (op === "error") return fromError(root, i, ctx);
    if (["index", "map", "find", "search", "uses", "impact", "around", "edges"].indexOf(op) < 0) throw new Error("build.look has no " + op);
    var q = {}; Object.keys(i).forEach(function (k) { if (["op", "root"].indexOf(k) < 0) q[k] = i[k]; });
    if (Array.isArray(q.words)) q.words = q.words.join(" ");
    return run(root, [{ op: op, q: q }], ctx).then(function (a) {
      if (!a) return { verdict: "not-here" };
      if (!a[0].ok) throw new Error(a[0].why);
      var n = a[0].results || a[0].matches || a[0].definitions || a[0].map || a[0].direct || a[0].places || a[0].nodes || a[0].files;
      return Object.assign({ verdict: n && (n.length || n > 0) ? "found" : "nothing" }, a[0]);
    });
  });
  W.MeridianLook = { _places: places, _names: names };
})(typeof window !== "undefined" ? window : globalThis);
