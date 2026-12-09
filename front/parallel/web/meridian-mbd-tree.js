/* Meridian MBD tree: the REAL dependency tree of a failing program, read on the phone with read-only commands.
   The model-based engine (meridian-mbd.js) needs to know what a program is built from: which package owns the command,
   which shared libraries the binary links, which package owns each library, and what those packages depend on. The
   hand-written maps in the engine know a few dozen programs; this file asks the phone itself, so a package that is not in
   those maps no longer ends the tree at the program (the library-chain gap).
   Commands used (all read-only; the page shows the whole script in a bubble and runs it only on a tap):
     command -v <cmd>                       where the program is
     dpkg -S <path>                         which package owns the program, and each library
     readelf -d <binary> | grep NEEDED      which libraries the binary really links (objdump -p when readelf is absent)
     dpkg -s <pkg>                          Status and Depends: of a package, recursively (breadth-first, depth limit)
     dpkg -V <pkg>                          whether the package's files are intact
   Output is one marker per line ("@@T-<KIND> ..."), so a cut-off answer still parses up to the cut.
   The result (a "tree") is plain data:
     { read: true, cmds: {name: {path, pkg, linker: "readelf"|"objdump"|"", libs: [soname]}},
       libs: {soname: {path, pkg, missing, system}}, pkgs: {name: {installed, version, depends: [name]}},
       verify: {pkg: {intact, broken: [path]}}, depth, notes: [text] }
   MeridianMBD.session({tree}) adds it to the model; MeridianTree.observations(tree) gives the read-only results that are
   check evidence (a package whose files are not intact, a linked library that is not on disk).
   Plain ES2017, no dependencies. Browser: window.MeridianTree. Node: module.exports. */
(function (root) {
  "use strict";

  var NAME_OK = /^[A-Za-z0-9._+-]{1,80}$/;
  var LIB_OK = /^lib[A-Za-z0-9._+-]*\.so(\.[0-9.]+)?$/, PATH_OK = /^\/[A-Za-z0-9._+\/-]{1,200}\/lib[A-Za-z0-9._+-]*\.so(\.[0-9.]+)?$/;
  var DEPTH = 4, MAX_PKGS = 60, MAX_LIBS = 80;

  /* ------------------------------------------------------------------ the read-only script */
  /* cmds: program names (validated: nothing else reaches the shell). One script reads all of them. */
  function script(cmds, opt) {
    opt = opt || {};
    var depth = opt.depth > 0 ? Math.min(6, opt.depth | 0) : DEPTH, max = opt.maxPkgs > 0 ? Math.min(200, opt.maxPkgs | 0) : MAX_PKGS;
    var maxLibs = opt.maxLibs > 0 ? Math.min(200, opt.maxLibs | 0) : MAX_LIBS;
    var list = [].concat(cmds || []).map(String).filter(function (c) { return NAME_OK.test(c); });
    /* opt.libs: libraries the error names: a soname (libicuuc.so.76) or an absolute path in Termux's lib folder */
    var named = [].concat(opt.libs || []).map(String).filter(function (x) { return LIB_OK.test(x) || PATH_OK.test(x); }).slice(0, 12);
    if (!list.length && !named.length) return "";
    return [
      "# READ: how " + (list.concat(named.map(function (x) { return x.replace(/^.*\//, ""); }))).join(", ") + (list.length + named.length > 1 ? " are" : " is") + " built on this phone: the package that owns it, the libraries",
      "# it links, what those packages depend on (" + depth + " levels) and whether their files are intact. Read-only: nothing is changed.",
      "L=\"${PREFIX:-/usr}/lib\"",
      "W=\"\"   # packages to read, one per line",
      "own() { dpkg -S \"$1\" 2>/dev/null | grep -v '^diversion' | head -n 3; }",
      "pk() { sed -n 's/^\\([^:]*\\):.*/\\1/p' | tr ',' '\\n' | sed 's/^ *//;s/ *$//;s/:[a-z0-9_]*$//' | grep -v '^$'; }",
      "need() { if command -v readelf >/dev/null 2>&1; then readelf -d \"$1\" 2>/dev/null | sed -n 's/.*(NEEDED).*\\[\\(.*\\)\\].*/\\1/p'; elif command -v objdump >/dev/null 2>&1; then objdump -p \"$1\" 2>/dev/null | awk '$1==\"NEEDED\"{print $2}'; fi; }",
      "if command -v readelf >/dev/null 2>&1; then echo '@@T-LINKER readelf'; elif command -v objdump >/dev/null 2>&1; then echo '@@T-LINKER objdump'; else echo '@@T-LINKER none'; fi",
      "for c in " + list.join(" ") + "; do",
      "  p=$(command -v \"$c\" 2>/dev/null)",
      "  # helpers that are not on PATH (git-remote-https lives in libexec/git-core)",
      "  case \"$p\" in /*) ;; *) for x in \"${PREFIX:-/usr}\"/libexec/*/\"$c\" \"${PREFIX:-/usr}\"/libexec/\"$c\"; do [ -x \"$x\" ] && { p=\"$x\"; break; }; done ;; esac",
      "  case \"$p\" in /*) ;; *) echo \"@@T-NOCMD $c\"; continue ;; esac",
      "  r=$(readlink -f \"$p\" 2>/dev/null); [ -n \"$r\" ] || r=\"$p\"",
      "  echo \"@@T-CMD $c $r\"",
      "  o=$(own \"$r\"); [ -n \"$o\" ] || o=$(own \"$p\")",
      "  [ -n \"$o\" ] && { printf '%s\\n' \"$o\" | sed \"s|^|@@T-OWN $c |\"; W=\"$W",
      "$(printf '%s\\n' \"$o\" | pk)\"; }",
      "  if [ \"$(head -c 2 \"$r\" 2>/dev/null)\" = '#!' ]; then",
      "    set -- $(head -n 1 \"$r\" | sed 's/^#! *//'); i=\"$1\"; case \"$i\" in */env) i=$(command -v \"$2\" 2>/dev/null) ;; esac",
      "    echo \"@@T-INTERP $c $i\"; [ -n \"$i\" ] && { r=$(readlink -f \"$i\" 2>/dev/null); [ -n \"$r\" ] || r=\"$i\"; }",
      "  fi",
      "  # the libraries it links, then the libraries those link (what the loader really loads), each once, at most " + maxLibs,
      "  todo=\"$r\"; done_l=' '; nl=0",
      "  while [ -n \"$todo\" ]; do",
      "    set -- $todo; cur=\"$1\"; shift; todo=\"$*\"",
      "    for so in $(need \"$cur\"); do",
      "      case \"$done_l\" in *\" $so \"*) continue ;; esac; done_l=\"$done_l$so \"; nl=$((nl+1)); [ \"$nl\" -gt " + maxLibs + " ] && { echo \"@@T-LIBCUT $c\"; todo=''; break; }",
      "      f=\"\"; for d in \"$L\" /system/lib64 /system/lib /apex/com.android.runtime/lib64/bionic /usr/lib /lib /usr/lib/x86_64-linux-gnu /lib/x86_64-linux-gnu /usr/lib/aarch64-linux-gnu; do [ -e \"$d/$so\" ] && { f=\"$d/$so\"; break; }; done",
      "      [ \"$cur\" = \"$r\" ] || echo \"@@T-VIA $so ${cur##*/}\"",
      "      if [ -n \"$f\" ]; then echo \"@@T-LIB $c $so $f\"; o=$(own \"$f\"); case \"$f\" in /system/*|/apex/*) ;; *) todo=\"$todo $f\" ;; esac",
      "      else echo \"@@T-LIB $c $so MISSING\"; o=$(own \"*/$so\"); fi",
      "      [ -n \"$o\" ] && { printf '%s\\n' \"$o\" | sed \"s|^|@@T-LOWN $so |\"; W=\"$W",
      "$(printf '%s\\n' \"$o\" | pk)\"; }",
      "    done",
      "  done",
      "done",
      "# the libraries the error itself names (a library that is not found, the library that needed it)",
      "for so in " + (named.length ? named.join(" ") : "") + "; do",
      "  f=\"\"; case \"$so\" in /*) [ -e \"$so\" ] && f=\"$so\"; b=\"${so##*/}\" ;; *) b=\"$so\"; for d in \"$L\" /system/lib64 /system/lib /usr/lib /lib /usr/lib/x86_64-linux-gnu /lib/x86_64-linux-gnu /usr/lib/aarch64-linux-gnu; do [ -e \"$d/$so\" ] && { f=\"$d/$so\"; break; }; done ;; esac",
      "  if [ -n \"$f\" ]; then echo \"@@T-NAMED $b $f\"; o=$(own \"$f\"); else echo \"@@T-NAMED $b MISSING\"; o=$(own \"*/$b\"); fi",
      "  [ -n \"$o\" ] && { printf '%s\\n' \"$o\" | sed \"s|^|@@T-LOWN $b |\"; W=\"$W",
      "$(printf '%s\\n' \"$o\" | pk)\"; }",
      "done",
      "# the owners above, then what they depend on (Depends: and Pre-Depends:), breadth-first, each package once",
      "seen=' '; n=0; lvl=0",
      "while [ \"$lvl\" -le " + depth + " ] && [ -n \"$(printf '%s' \"$W\" | tr -d '\\n ')\" ]; do",
      "  N=\"\"",
      "  for k in $(printf '%s\\n' \"$W\" | sort -u); do",
      "    case \"$seen\" in *\" $k \"*) continue ;; esac",
      "    seen=\"$seen$k \"; n=$((n+1)); [ \"$n\" -gt " + max + " ] && { echo '@@T-CUT'; break 2; }",
      "    s=$(dpkg -s \"$k\" 2>/dev/null)",
      "    if [ -z \"$s\" ]; then echo \"@@T-PKG $k $lvl NOTINSTALLED\"; continue; fi",
      "    echo \"@@T-PKG $k $lvl\"",
      "    printf '%s\\n' \"$s\" | grep -E '^(Status|Version|Depends|Pre-Depends):' | sed \"s|^|@@T-F $k |\"",
      "    v=$(dpkg -V \"$k\" 2>/dev/null)",
      "    if [ -n \"$v\" ]; then printf '%s\\n' \"$v\" | head -n 20 | sed \"s|^|@@T-V $k |\"; fi",
      "    echo \"@@T-VDONE $k\"",
      "    N=\"$N",
      "$(printf '%s\\n' \"$s\" | sed -n 's/^\\(Pre-\\)\\{0,1\\}Depends: //p' | tr ',' '\\n' | sed 's/|.*//;s/(.*//;s/:[a-z0-9_]*//;s/^ *//;s/ *$//' | grep -v '^$')\"",
      "  done",
      "  W=\"$N\"; lvl=$((lvl+1))",
      "done",
      "echo '@@T-END'"
    ].join("\n");
  }

  /* ------------------------------------------------------------------ parsing */
  function pkgNames(s) { /* "a, b:arm64" or "libc6:amd64" -> ["a","b"] */
    return String(s || "").split(",").map(function (x) { return x.trim().replace(/:[a-z0-9_]+$/i, ""); }).filter(function (x) { return NAME_OK.test(x); });
  }
  /* a dpkg -S line: "pkg[, pkg2]: /path" (Debian adds ":arch" to the names) */
  function ownLine(rest) {
    var i = rest.indexOf(": ");
    if (i <= 0) return null;
    return { pkgs: pkgNames(rest.slice(0, i)), path: rest.slice(i + 2).trim() };
  }
  /* "Depends: a (>= 1), b | c, d:any" -> ["a","b","d"] (the first of alternatives) */
  function depList(v) {
    return String(v || "").split(",").map(function (x) { return x.split("|")[0].replace(/\(.*?\)/g, "").replace(/:[a-z0-9_]+/i, "").trim(); })
      .filter(function (x) { return NAME_OK.test(x); });
  }
  /* a dpkg -V line counts against the package only for files that matter: not a changed config file (c), not docs */
  function verifyBreaks(line) {
    var m = /^(\S+)\s+(?:(c)\s+)?(\/\S.*)$/.exec(String(line).trim());
    if (!m) return null;
    if (m[2] === "c") return null;
    var path = m[3];
    if (/\/share\/(doc|man|info|locale|licenses)\//.test(path)) return null;
    return path;
  }
  function soBase(so) { return String(so).replace(/^.*\//, "").replace(/\.so(\.[0-9.]+)?$/, ""); }

  function parse(text) {
    var t = { read: false, cmds: {}, libs: {}, pkgs: {}, verify: {}, depth: null, linker: "", cut: false, ended: false, notes: [] };
    String(text || "").replace(/\r/g, "").split("\n").forEach(function (raw) {
      var line = raw.replace(/\s+$/, ""), m = /^@@T-([A-Z]+)(?: (.*))?$/.exec(line);
      if (!m) return;
      var k = m[1], rest = m[2] || "", parts = rest.split(" ");
      t.read = true;
      if (k === "LINKER") t.linker = parts[0] === "none" ? "" : parts[0];
      else if (k === "NOCMD") { if (NAME_OK.test(parts[0])) t.cmds[parts[0]] = { path: "", pkg: "", libs: [], missing: true }; }
      else if (k === "CMD") { if (NAME_OK.test(parts[0])) t.cmds[parts[0]] = { path: parts.slice(1).join(" "), pkg: "", libs: [], interp: "" }; }
      else if (k === "OWN") {
        var c = t.cmds[parts[0]], o = ownLine(parts.slice(1).join(" "));
        if (c && o && o.pkgs.length && !c.pkg) c.pkg = o.pkgs[0];
      } else if (k === "INTERP") { var ci = t.cmds[parts[0]]; if (ci) ci.interp = parts.slice(1).join(" "); }
      else if (k === "LIB") {
        var cl = t.cmds[parts[0]], so = parts[1], where = parts.slice(2).join(" ");
        if (!cl || !so) return;
        if (cl.libs.indexOf(so) < 0) cl.libs.push(so);
        if (!t.libs[so]) t.libs[so] = { path: where === "MISSING" ? "" : where, pkg: "", missing: where === "MISSING", system: false, via: (t.pendingVia || {})[so] || "" };
      } else if (k === "LOWN") {
        var lo = t.libs[parts[0]], ol = ownLine(parts.slice(1).join(" "));
        if (lo && ol && ol.pkgs.length && !lo.pkg) lo.pkg = ol.pkgs[0];
      } else if (k === "NAMED") {
        var nso = parts[0], nw = parts.slice(1).join(" ");
        if (!nso) return;
        if (!t.libs[nso]) t.libs[nso] = { path: nw === "MISSING" ? "" : nw, pkg: "", missing: nw === "MISSING", system: false, via: "" };
        t.libs[nso].named = true;
      } else if (k === "VIA") { var lv = t.libs[parts[0]]; if (lv) lv.via = parts[1] || ""; else t.pendingVia = (t.pendingVia || {}), t.pendingVia[parts[0]] = parts[1] || ""; }
      else if (k === "LIBCUT") t.notes.push("the library walk of " + parts[0] + " stopped at its limit");
      else if (k === "DEPTH") t.depth = Number(parts[0]) || null;
      else if (k === "PKG") {
        var name = parts[0];
        if (!NAME_OK.test(name)) return;
        t.pkgs[name] = t.pkgs[name] || { installed: parts[2] !== "NOTINSTALLED", version: "", depends: [], level: Number(parts[1]) || 0 };
        if (parts[2] === "NOTINSTALLED") t.pkgs[name].installed = false;
      } else if (k === "F") {
        var pf = t.pkgs[parts[0]], field = parts.slice(1).join(" "), fm = /^([A-Za-z-]+): (.*)$/.exec(field);
        if (!pf || !fm) return;
        if (fm[1] === "Status") pf.installed = /\binstalled$/.test(fm[2]) && !/\b(not-installed|config-files|half-installed|unpacked)\b/.test(fm[2]);
        else if (fm[1] === "Version") pf.version = fm[2];
        else if (fm[1] === "Depends" || fm[1] === "Pre-Depends") depList(fm[2]).forEach(function (d) { if (pf.depends.indexOf(d) < 0) pf.depends.push(d); });
      } else if (k === "V") {
        var pv = parts[0], bad = verifyBreaks(parts.slice(1).join(" "));
        t.verify[pv] = t.verify[pv] || { intact: true, broken: [] };
        if (bad) { t.verify[pv].intact = false; t.verify[pv].broken.push(bad); }
      } else if (k === "VDONE") { t.verify[parts[0]] = t.verify[parts[0]] || { intact: true, broken: [] }; t.verify[parts[0]].done = true; }
      else if (k === "CUT") t.cut = true;
      else if (k === "END") t.ended = true;
    });
    delete t.pendingVia;
    /* a library no package owns, found in Android's own folders, is a system library (libc.so, liblog.so ...) */
    Object.keys(t.libs).forEach(function (so) { var l = t.libs[so]; if (!l.pkg && !l.missing) l.system = true; });
    if (t.read && !t.linker) t.notes.push("neither readelf nor objdump is installed (package binutils), so the libraries each program links were not read");
    if (t.read && !t.ended) t.notes.push("the answer was cut off before the end; what came back is used");
    if (t.cut) t.notes.push("the package walk stopped at its limit");
    var virt = Object.keys(t.pkgs).filter(function (p) { return t.pkgs[p].installed === false; });
    if (virt.length) t.notes.push(virt.length + " dependency name(s) are not installed packages (virtual names another package provides, or optional): " + virt.slice(0, 6).join(", ") + (virt.length > 6 ? " ..." : "") + "; they are left out of the tree");
    return t;
  }
  /* what a package really depends on: installed packages only (virtual or optional names dropped) */
  function dependsOf(tree, p) {
    var pk = tree && tree.pkgs && tree.pkgs[p];
    if (!pk) return [];
    return pk.depends.filter(function (d) { var x = tree.pkgs[d]; return !x || x.installed !== false; });
  }

  /* ------------------------------------------------------------------ what the tree says as evidence */
  /* Read-only tool results, so the engine takes them as check evidence (source "tree:..."):
       - dpkg -V found changed or missing files (not docs, not config): pkg.<name> not intact (ok:false);
         a package that was verified with nothing found: intact (ok:true, it does not clear what it depends on);
       - a library the program links is not on disk: the package that owns it is broken (ok:false). */
  function observations(tree) {
    var out = [];
    if (!tree || !tree.read) return out;
    Object.keys(tree.verify || {}).sort().forEach(function (p) {
      var v = tree.verify[p], inst = tree.pkgs && tree.pkgs[p];
      if (inst && inst.installed === false) return;
      if (!v.done && v.intact) return;
      out.push({ source: "tree:dpkg-verify", component: "pkg." + p, kind: "probe", ok: !!v.intact, severity: v.intact ? "info" : "error",
                 file: v.intact ? null : v.broken[0] || null, line: null, col: null, code: "dpkg-V",
                 message: v.intact ? "" : "dpkg -V " + p + ": " + v.broken.length + " file(s) changed or missing (" + v.broken.slice(0, 3).join(", ") + ")",
                 evidence: { integrityOnly: true }, ts: null });
    });
    /* a dependency name that dpkg -s does not know is not evidence: it is usually a virtual name that another installed
       package provides (Debian: libgnutls30 -> libgnutls30t64), so it is dropped, not reported (see dependsOf) */
    Object.keys(tree.libs || {}).sort().forEach(function (so) {
      var l = tree.libs[so];
      if (l.missing && l.pkg) out.push({ source: "tree:ldpath", component: "pkg." + l.pkg, kind: "probe", ok: false, severity: "error", file: null, line: null, col: null,
        code: "lib-missing", message: so + " is linked but not on disk (owned by " + l.pkg + ")", evidence: { integrityOnly: true, soname: so }, ts: null });
    });
    return out;
  }

  /* one line per program, for the page */
  function summary(tree) {
    if (!tree || !tree.read) return [];
    return Object.keys(tree.cmds).sort().map(function (c) {
      var x = tree.cmds[c];
      if (x.missing) return c + ": not on PATH";
      var libs = x.libs.map(function (so) { var l = tree.libs[so] || {}; return so + (l.missing ? " (MISSING" + (l.pkg ? ", from " + l.pkg : "") + (l.via ? ", needed by " + l.via : "") + ")" : l.pkg ? " (" + l.pkg + ")" : l.system ? " (system)" : ""); });
      var deps = x.pkg ? dependsOf(tree, x.pkg) : [];
      return c + ": package " + (x.pkg || "unknown") + (x.interp ? ", runs " + x.interp : "") + (libs.length ? "; links " + libs.join(", ") : "") + (deps.length ? "; depends on " + deps.join(", ") : "");
    });
  }

  var MeridianTree = { version: "1.0.0", script: script, parse: parse, observations: observations, summary: summary, dependsOf: dependsOf,
                       util: { depList: depList, ownLine: ownLine, verifyBreaks: verifyBreaks, soBase: soBase, NAME_OK: NAME_OK, LIB_OK: LIB_OK, PATH_OK: PATH_OK } };
  if (typeof module === "object" && module && module.exports) module.exports = MeridianTree;
  if (root && typeof root === "object") root.MeridianTree = MeridianTree;
})(typeof window !== "undefined" ? window : null);
