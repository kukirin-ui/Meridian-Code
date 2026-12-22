/* Meridian Diagnostics: the diagnostic methods. One entry per family of failure, each registered with the engine:
     signs   - how the family is recognised (several may match; the engine keeps them all)
     checks  - ordered read-only checks; each says what a pass and a fail mean
     causes  - ranked causes built from the checks: "high" only when a check confirmed it
     fixes   - the rungs this family adds to the fix ladder
   layer "surface" = the kind of failure the user saw (build, crash, config, git, model);
   layer "root"    = what lies under it (something missing, permission, space, memory, network, version, architecture ...).
   A new method is a new MeridianDiag.register({...}) here or in its own file; nothing else changes. */
(function (W) {
  "use strict";
  /* each tool named in the command itself (Core's read-only guard judges a program by its name: a loop variable as the
     program would be any program), each asked only for its version; java answers -version */
  var VERSIONS = ["python", "node", "java", "cmake", "clang", "llama-server"].map(function (t) {
    return "command -v " + t + " >/dev/null && { printf '%s: ' " + t + "; (" + t + (t === "java" ? " -version" : " --version") + " 2>&1) | head -n 1; }";
  }).join("; ") + "; true";
  /* ./gradlew runs the project's own build script (and Gradle may download): not a read-only check, so the owner sees it */
  var GRADLE_RUNS = "It runs the project's Gradle build script (Gradle may download what the build needs); it changes no source file.";
  var D = W.MeridianDiag; if (!D) return;
  var q = D.util.q, mb = D.util.mb, toolOk = D.util.toolOk, safePath = D.util.safePath;
  function ck(id, label, cmd, judge) { return { id: id, label: label, cmd: cmd, judge: judge }; }
  function has(o, rc) { return rc === 0 && String(o).trim() ? "pass" : "fail"; }
  function fact(id, label, fn) { return { id: id, label: label, cmd: "", fact: fn }; }
  function line(ctx, fam, kind) { var k = ctx.kind(fam, kind); return k ? "error line: " + k.line : ""; }
  function chk(ctx, id) { var c = ctx.check(id); return c.label ? "check: " + c.label + " -> " + c.result + (c.note ? " (" + c.note + ")" : "") : ""; }
  function again(ctx) { return ctx.cmd ? "\n" + ctx.cmd : ""; }
  function base(p) { return String(p).replace(/\/+$/, "").split("/").pop(); }
  function nodeStackDir(body) { var m = String(body || "").match(/Require stack:\s*\n-\s*(\S+)/); if (!m) return ""; var f = m[1].replace(/\r/g, ""); return f.lastIndexOf("/") > 0 ? f.slice(0, f.lastIndexOf("/")) : ""; }
  var STORAGE = fact("f.storage", "Free storage is sufficient", function (s) { var k = s.facts.storageHomeKb; return k == null ? { result: "unknown", note: "not collected" } : { result: k >= 512000 ? "pass" : "fail", note: mb(k) + " free" }; });
  var MEMORY = fact("f.memory", "Free memory is sufficient", function (s) { var k = s.facts.memAvailKb; return k == null ? { result: "unknown", note: "not collected" } : { result: k >= 800000 ? "pass" : "fail", note: mb(k) + " available" }; });
  var HDR = { "openssl/ssl.h": "openssl", "openssl/evp.h": "openssl", "zlib.h": "zlib", "curl/curl.h": "libcurl", "sqlite3.h": "sqlite", "ffi.h": "libffi", "png.h": "libpng", "jpeglib.h": "libjpeg-turbo",
    "ncurses.h": "ncurses", "curses.h": "ncurses", "readline/readline.h": "readline", "Python.h": "python", "vulkan/vulkan.h": "vulkan-headers", "libxml/parser.h": "libxml2", "yaml.h": "libyaml", "lzma.h": "liblzma",
    "bzlib.h": "libbz2", "uuid/uuid.h": "libuuid", "event2/event.h": "libevent", "gmp.h": "libgmp", "expat.h": "libexpat", "iconv.h": "libiconv", "SDL2/SDL.h": "sdl2", "omp.h": "libomp" };
  var CMD_PKG = { gcc: "clang", "g++": "clang", cc: "clang", "c++": "clang", python3: "python", pip: "python-pip", pip3: "python-pip", node: "nodejs", npm: "nodejs", vim: "vim", ssh: "openssh", scp: "openssh", sshd: "openssh",
    make: "make", cmake: "cmake", ninja: "ninja", git: "git", wget: "wget", curl: "curl", java: "openjdk-21", javac: "openjdk-21", cargo: "rust", rustc: "rust", go: "golang", unzip: "unzip", zip: "zip", jq: "jq",
    ffmpeg: "ffmpeg", "llama-server": "llama-cpp", "llama-cli": "llama-cpp", nano: "nano", htop: "htop", rsync: "rsync", tmux: "tmux", "pkg-config": "pkg-config", file: "file", strace: "strace", lldb: "lldb", gh: "gh", adb: "android-tools", php: "php", ruby: "ruby", perl: "perl", lua: "lua54" };

  /* ============ root families ============ */
  D.register({ id: "missing", name: "Something is missing", layer: "root",
    signs: [
      { kind: "termuxmissing", w: 5, re: /The program ([A-Za-z0-9_.+-]+) is not installed\. Install it by executing:\s*\n\s*pkg install(?:\s+-y)?\s+([^\n]+)/i },
      { kind: "command", w: 3, re: /(?:^|\n)(?:[\w.\/-]+: )?(?:line \d+: )?([^\s:]+): command not found|(?:^|\n)(?:sh|bash): \d+: ([^\s:]+): not found|No command '?([\w.+-]+)'? found|not found: (git)\b[\s\S]{0,40}ENOGIT/ },
      { kind: "linuxpath", w: 4, re: /(?:^|\n)[^\n]*?(\/bin\/(?:ba)?sh|\/usr\/bin\/(?:env|python3?|perl|node))\b[^\n]*?(?:[Cc]ommand not found|No such file or directory|bad interpreter|cannot find)|cannot find "(\/bin\/(?:ba)?sh)"/ },
      { kind: "package", w: 3, re: /Unable to locate package ([^\s]+)|Package '([^']+)' has no installation candidate/ },
      { kind: "pymodule", w: 3, re: /ModuleNotFoundError: No module named '([^'.]+)|ImportError: No module named '?([\w]+)/ },
      { kind: "nodemodule", w: 3, re: /Cannot find module '([^'\/.][^']*)'|ERR_MODULE_NOT_FOUND.*'([^']+)'/ },
      { kind: "header", w: 3, re: /fatal error: '?([\w\/.+-]+\.h(?:pp)?)'? file not found|fatal error: ([\w\/.+-]+\.h(?:pp)?): No such file|(?:^|\n)error: ([\w\/.+-]+\.h(?:pp)?): No such file/ },
      { kind: "library", w: 3, re: /cannot find -l([\w.+-]+)|unable to find library -l([\w.+-]+)|error while loading shared libraries: ([^\s:]+)|library "([^"]+)" not found|Could NOT find ([\w-]+)|package configuration file provided by "([\w-]+)"|Package '?([\w.+-]+)'? was not found in the pkg-config|(zlib) not available|No module named '_?(ssl|zlib|ctypes|sqlite3|bz2|lzma)'/ },
      { kind: "file", w: 2, re: /(?<![^\s:'"])([^\s:'"]+): No such file or directory|can't open file '([^']+)'|ENOENT: no such file or directory, \w+ '([^']+)'/, when: function (s, m) { return !/\.h(pp)?$/.test(m[1] || ""); } }
    ],
    checks: function (c) {
      var L = [], n;
      if (c.kind("missing", "termuxmissing")) { var tm = c.kind("missing", "termuxmissing").m, prog = String(tm[1] || "").replace(/[^A-Za-z0-9_.+-]/g, ""), pkg = String(tm[2] || "").trim().split(/\s+/).filter(function (x) { return /^[A-Za-z0-9_.+:-]+$/.test(x); }).join(" "); if (prog && pkg) L.push(ck("mi.termux.path", prog + " is installed now", "command -v " + prog, has)); }
      if ((n = c.cap("missing", "command")) && toolOk(n)) { L.push(ck("mi.cmd.path", "'" + n + "' is on PATH", "command -v " + n, has));
        L.push(ck("mi.cmd.pkg", "The Termux catalog has a package named '" + (CMD_PKG[n] || n) + "'", "apt-cache show " + q(CMD_PKG[n] || n) + " 2>/dev/null | grep -m1 '^Package:'", has)); }
      if ((n = c.cap("missing", "package")) && toolOk(n)) { L.push(ck("mi.pkg.lists", "The package lists are downloaded", "ls \"$PREFIX\"/var/lib/apt/lists/*Packages* 2>/dev/null | head -n 1", has));
        L.push(ck("mi.pkg.similar", "A package with a similar name exists", "apt-cache search --names-only " + q(n.replace(/^lib|-dev$|\d+$/g, "")) + " 2>/dev/null | head -n 5", has)); }
      if ((n = c.cap("missing", "pymodule")) && toolOk(n)) { L.push(ck("mi.py.python", "Python is installed", "command -v python", has));
        L.push(ck("mi.py.import", "Python can import '" + n + "' from here", "python -c " + q("import " + n)));
        L.push(ck("mi.py.venv", "A virtual environment is active", "python -c " + q("import sys; print(sys.prefix); raise SystemExit(0 if sys.prefix != sys.base_prefix else 1)"), function (o, rc) { return { result: rc === 0 ? "pass" : "fail", note: rc === 0 ? "packages come from " + String(o).trim().split("\n")[0] : "system Python" }; }));
        L.push(ck("mi.py.pip", "pip is installed", "python -m pip --version", has)); }
      if ((n = c.cap("missing", "nodemodule")) && safePath(n)) { L.push(ck("mi.node.node", "Node.js is installed", "command -v node", has));
        L.push(ck("mi.node.local", "'" + n + "' is in this folder's node_modules", "ls -d node_modules/" + q(n), has));
        L.push(ck("mi.node.pkgjson", "This folder has a package.json", "ls package.json", has));
        var nd = nodeStackDir(c.body); if (nd && safePath(nd)) L.push(ck("mi.node.stackpkg", "The folder from the Node require stack has a package.json", "[ -f " + q(nd + "/package.json") + " ] && echo yes", has)); }
      if ((n = c.cap("missing", "header"))) { L.push(ck("mi.hdr.found", "The header " + n + " exists in Termux", "find \"$PREFIX/include\" -path " + q("*/" + n) + " 2>/dev/null | head -n 1", has));
        var p = (c.maps.hdr && c.maps.hdr[n]) || HDR[n] || (/^openssl\//.test(n) ? "openssl" : "");
        if (p) L.push(ck("mi.hdr.pkg", "The package '" + p + "' (it carries " + n + ") is installed", "dpkg -s " + q(p) + " 2>/dev/null | grep -m1 'Status: install ok'", has)); }
      if ((n = c.cap("missing", "library")) && toolOk(n.replace(/^lib|\.so.*$/g, ""))) { var lib = n.replace(/^lib|\.so.*$/g, "");
        L.push(ck("mi.lib.found", "The library " + lib + " exists in Termux", "ls \"$PREFIX\"/lib/lib" + lib + ".so* \"$PREFIX\"/lib/lib" + lib + ".a 2>/dev/null | head -n 1", has));
        L.push(ck("mi.lib.pkg", "The catalog has a package for it", "apt-cache search --names-only " + q(lib.toLowerCase()) + " 2>/dev/null | head -n 5", has)); }
      if ((n = c.cap("missing", "file")) && safePath(n)) { L.push(ck("mi.file.here", "'" + n + "' exists from the folder the command ran in", "ls -ld " + q(n), has));
        L.push(ck("mi.file.else", "A file named '" + base(n) + "' exists elsewhere under home", "find \"$HOME\" -maxdepth 5 -name " + q(base(n)) + " -print 2>/dev/null | head -n 3", has)); }
      return L;
    },
    causes: function (c) {
      var R = [], n;
      if (c.kind("missing", "termuxmissing")) { var tm = c.kind("missing", "termuxmissing").m, prog = String(tm[1] || "").replace(/[^A-Za-z0-9_.+-]/g, ""), pkg = String(tm[2] || "").trim().split(/\s+/).filter(function (x) { return /^[A-Za-z0-9_.+:-]+$/.test(x); }).join(" ");
        if (c.is("mi.termux.path", "pass")) R.push({ id: "termux-now-installed", confidence: "high", text: prog + " is installed now; this message is from before or another shell.", evidence: [line(c, "missing", "termuxmissing"), chk(c, "mi.termux.path")] });
        else if (prog && pkg) R.push({ id: "termux-not-installed", confidence: c.is("mi.termux.path", "fail") ? "high" : "medium", text: prog + " is not installed. Termux's message names the package " + pkg + ".", evidence: [line(c, "missing", "termuxmissing"), chk(c, "mi.termux.path")] });
      }
      if ((n = c.cap("missing", "command"))) {
        if (c.is("mi.cmd.path", "pass")) R.push({ id: "cmd-other-shell", confidence: "medium", text: "'" + n + "' is installed, but the shell that ran your command did not find it (a different PATH, or a script with its own environment).", evidence: [line(c, "missing", "command"), chk(c, "mi.cmd.path")] });
        else if (c.is("mi.cmd.path", "fail") && c.is("mi.cmd.pkg", "pass")) R.push({ id: "cmd-not-installed", confidence: "high", text: "'" + n + "' is not installed. The package '" + (CMD_PKG[n] || n) + "' provides it.", evidence: [line(c, "missing", "command"), chk(c, "mi.cmd.path"), chk(c, "mi.cmd.pkg")] });
        else if (c.is("mi.cmd.path", "fail")) R.push({ id: "cmd-unknown", confidence: "high", text: "'" + n + "' is not on this phone, and no package with that exact name is in the downloaded catalog. It may be a typo, a function you have not loaded, or a tool that Termux names differently.", evidence: [line(c, "missing", "command"), chk(c, "mi.cmd.path"), chk(c, "mi.cmd.pkg")] });
        else R.push({ id: "cmd-not-installed", confidence: "medium", text: "'" + n + "' was not found when the command ran.", evidence: [line(c, "missing", "command")] });
      }
      if ((n = c.cap("missing", "package"))) {
        if (c.is("mi.pkg.lists", "fail")) R.push({ id: "pkg-no-lists", confidence: "high", text: "The package lists were never downloaded (or were cleaned), so apt knows no package at all yet.", evidence: [line(c, "missing", "package"), chk(c, "mi.pkg.lists")] });
        else R.push({ id: "pkg-name", confidence: c.is("mi.pkg.similar", "pass") ? "high" : "medium", text: "Termux has no package named '" + n + "'." + (c.is("mi.pkg.similar", "pass") ? " A similar name exists: " + c.check("mi.pkg.similar").out.split("\n")[0].split(" - ")[0] + "." : " Names differ from Debian and Ubuntu (no -dev packages, for example)."), evidence: [line(c, "missing", "package"), chk(c, "mi.pkg.similar")] });
      }
      if ((n = c.cap("missing", "pymodule"))) {
        if (c.is("mi.py.import", "pass")) R.push({ id: "py-other-env", confidence: "high", text: "Python can import '" + n + "' now, so your command ran with a different Python or outside this virtual environment.", evidence: [line(c, "missing", "pymodule"), chk(c, "mi.py.import"), chk(c, "mi.py.venv")] });
        else if (c.is("mi.py.import", "fail")) R.push({ id: "py-not-installed", confidence: "high", text: "The Python module '" + n + "' is not installed for " + (c.is("mi.py.venv", "pass") ? "this virtual environment" : "the system Python") + ".", evidence: [line(c, "missing", "pymodule"), chk(c, "mi.py.import"), chk(c, "mi.py.venv")] });
        else R.push({ id: "py-not-installed", confidence: "medium", text: "Python could not find the module '" + n + "'.", evidence: [line(c, "missing", "pymodule")] });
        if (c.is("mi.py.pip", "fail")) R.push({ id: "py-no-pip", confidence: "high", text: "pip itself is missing, so nothing can be installed for Python yet.", evidence: [chk(c, "mi.py.pip")] });
      }
      if ((n = c.cap("missing", "nodemodule"))) {
        if (c.is("mi.node.pkgjson", "fail") && c.is("mi.node.stackpkg", "pass")) R.push({ id: "node-stack-folder", confidence: "high", text: "The current folder has no package.json, but the file in Node's require stack belongs to a project folder that does. Install from that project folder.", evidence: [line(c, "missing", "nodemodule"), chk(c, "mi.node.pkgjson"), chk(c, "mi.node.stackpkg")] });
        else if (c.is("mi.node.pkgjson", "fail")) R.push({ id: "node-wrong-folder", confidence: "medium", text: "This folder has no package.json: the command probably ran outside the project folder.", evidence: [line(c, "missing", "nodemodule"), chk(c, "mi.node.pkgjson"), chk(c, "mi.node.stackpkg")] });
        R.push({ id: "node-not-installed", confidence: c.is("mi.node.local", "fail") ? "high" : "medium", text: "The Node module '" + n + "' is not installed in this project.", evidence: [line(c, "missing", "nodemodule"), chk(c, "mi.node.local")] });
      }
      if ((n = c.cap("missing", "header"))) {
        var p = (c.maps.hdr && c.maps.hdr[n]) || HDR[n] || (/^openssl\//.test(n) ? "openssl" : "");
        if (c.is("mi.hdr.found", "pass")) R.push({ id: "hdr-path", confidence: "high", text: "The header " + n + " exists (" + c.check("mi.hdr.found").out.split("\n")[0] + "), but the compiler was not told where to look. An include path is wrong.", evidence: [line(c, "missing", "header"), chk(c, "mi.hdr.found")] });
        else if (c.is("mi.hdr.found", "fail")) R.push({ id: "hdr-missing", confidence: "high", text: "The development header " + n + " is not on this phone." + (p ? " The package '" + p + "' carries it." : ""), evidence: [line(c, "missing", "header"), chk(c, "mi.hdr.found"), p ? chk(c, "mi.hdr.pkg") : ""] });
        else R.push({ id: "hdr-missing", confidence: "medium", text: "The compiler could not find the header " + n + "." + (p ? " The package '" + p + "' carries it." : ""), evidence: [line(c, "missing", "header")] });
      }
      if ((n = c.cap("missing", "library"))) {
        if (c.is("mi.lib.found", "pass")) R.push({ id: "lib-path", confidence: "high", text: "The library exists (" + c.check("mi.lib.found").out.split("\n")[0] + "), but the linker or loader did not look there. A library path is wrong.", evidence: [line(c, "missing", "library"), chk(c, "mi.lib.found")] });
        else R.push({ id: "lib-missing", confidence: c.is("mi.lib.found", "fail") ? "high" : "medium", text: "The library '" + n + "' is not installed.", evidence: [line(c, "missing", "library"), chk(c, "mi.lib.found"), chk(c, "mi.lib.pkg")] });
      }
      if ((n = c.cap("missing", "file"))) {
        if (c.is("mi.file.here", "pass")) R.push({ id: "file-now-exists", confidence: "medium", text: "'" + n + "' exists now, so it was missing only at that moment, or the command ran from another folder.", evidence: [line(c, "missing", "file"), chk(c, "mi.file.here")] });
        else if (c.is("mi.file.else", "pass")) R.push({ id: "file-other-folder", confidence: "high", text: "'" + n + "' is not in the folder the command ran in. A file with that name is at " + c.check("mi.file.else").out.split("\n")[0] + ".", evidence: [line(c, "missing", "file"), chk(c, "mi.file.here"), chk(c, "mi.file.else")] });
        else R.push({ id: "file-missing", confidence: c.is("mi.file.here", "fail") ? "high" : "medium", text: "The file or folder '" + n + "' does not exist" + (c.is("mi.file.else", "fail") ? ", and nothing with that name is under your home folder (5 levels deep)." : "."), evidence: [line(c, "missing", "file"), chk(c, "mi.file.here"), chk(c, "mi.file.else")] });
      }
      return R;
    },
    fixes: function (c, cause) {
      var n, F = [];
      switch (cause.id) {
        case "termux-not-installed":
          var tm = c.kind("missing", "termuxmissing").m, tpkg = String(tm[2] || "").trim().split(/\s+/).filter(function (x) { return /^[A-Za-z0-9_.+:-]+$/.test(x); }).join(" ");
          if (tpkg) F.push({ level: "repair", title: "Install " + tpkg, changes: "Adds the package named by Termux's own message.", why: "Termux reported that the program is not installed.", risk: "low", perms: "internet", cmd: "pkg install " + tpkg, verify: "command -v " + String(tm[1] || "").replace(/[^A-Za-z0-9_.+-]/g, ""), undo: "pkg uninstall -y " + tpkg });
          break;
        case "cmd-not-installed": n = c.cap("missing", "command"); var p = CMD_PKG[n] || n;
          F.push({ level: "repair", title: "Install " + p, changes: "Adds the package '" + p + "' to Termux.", why: "It provides '" + n + "'.", risk: "low", perms: "internet", cmd: "pkg install -y " + p + again(c), undo: "pkg uninstall -y " + p }); break;
        case "cmd-unknown": n = c.cap("missing", "command");
          F.push({ level: "inspect", title: "Search for " + n, changes: "Nothing. It only searches.", why: "To see whether it is a package under another name, or a function or alias in your shell files.", risk: "none", perms: "none", cmd: "pkg search " + q(n) + " 2>/dev/null | head -n 20\ntype " + q(n) + " 2>&1 | head -n 3\ngrep -n " + q(n) + " ~/.bashrc ~/.profile 2>/dev/null | head -n 5", undo: "" }); break;
        case "cmd-other-shell": F.push({ level: "inspect", title: "Compare PATH", changes: "Nothing. It only prints.", why: "To see where the tool is and which folders the shell searches.", risk: "none", perms: "none", cmd: "command -v " + c.cap("missing", "command") + "\necho \"$PATH\" | tr ':' '\\n'", undo: "" }); break;
        case "pkg-no-lists": F.push({ level: "repair", title: "Download the package lists", changes: "Refreshes Termux's catalog. No package is installed or removed.", why: "apt cannot find any package without them.", risk: "low", perms: "internet", cmd: "pkg update -y" + again(c), undo: "" }); break;
        case "pkg-name": n = c.cap("missing", "package");
          F.push({ level: "inspect", title: "Search the catalog", changes: "Nothing. It only searches.", why: "To find the name Termux uses for '" + n + "'.", risk: "none", perms: "none", cmd: "pkg search " + q(n.replace(/^lib|-dev$/g, "")) + " 2>/dev/null | head -n 20", undo: "" });
          F.push({ level: "repair", title: "Refresh the catalog", changes: "Refreshes Termux's catalog. No package is installed or removed.", why: "A package added recently is not in an old catalog.", risk: "low", perms: "internet", cmd: "pkg update -y", verify: "", undo: "" }); break;
        case "py-not-installed": n = c.cap("missing", "pymodule");
          F.push({ level: "repair", title: "pip install " + n, changes: "Adds the Python module '" + n + "' " + (c.is("mi.py.venv", "pass") ? "to the active virtual environment." : "to the system Python."), why: "Python cannot import it.", risk: "low", perms: "internet", cmd: "python -m pip install " + n + again(c), undo: "python -m pip uninstall -y " + n });
          if (!c.is("mi.py.venv", "pass")) F.push({ level: "reconfigure", title: "Use a virtual environment", changes: "Creates ~/.venv and installs the module there, leaving the system Python untouched.", why: "Termux manages the system Python; a virtual environment keeps project modules apart.", risk: "low", perms: "internet", cmd: "python -m venv ~/.venv\n. ~/.venv/bin/activate\npython -m pip install " + n + again(c), undo: "rm -r ~/.venv" }); break;
        case "py-other-env": F.push({ level: "inspect", title: "Show which Python runs", changes: "Nothing. It only prints.", why: "To see which Python and which environment your command uses.", risk: "none", perms: "none", cmd: "command -v python python3\npython -c 'import sys; print(sys.executable); print(sys.prefix)'\necho \"VIRTUAL_ENV=${VIRTUAL_ENV:-none}\"", undo: "" }); break;
        case "py-no-pip": F.push({ level: "repair", title: "Install pip", changes: "Adds the package 'python-pip'.", why: "Python modules are installed with it.", risk: "low", perms: "internet", cmd: "pkg install -y python-pip", verify: "python -m pip --version", undo: "pkg uninstall -y python-pip" }); break;
        case "node-not-installed": n = c.cap("missing", "nodemodule"); var nd = nodeStackDir(c.body), where = c.is("mi.node.pkgjson", "pass") ? (c.snap.cwd || "") : c.is("mi.node.stackpkg", "pass") && safePath(nd) ? nd : "";
          if (where) { var pre = "cd " + q(where) + " && "; F.push({ level: "repair", title: "npm install " + n, changes: "Adds '" + n + "' to the existing project's node_modules and package.json.", why: "Node cannot find it in this project.", risk: "low", perms: "internet", cmd: pre + "npm install " + n + again(c), verify: pre + "node -e " + q("require.resolve(" + JSON.stringify(n) + ")"), undo: pre + "npm uninstall " + n }); }
          else {
            F.push({ level: "inspect", id: "node-find-project", title: "Find the project folder", changes: "Nothing. It searches for existing package.json files under your home folder.", why: "npm install must run inside the project folder; this step does not create project files.", risk: "none", perms: "none", cmd: "find \"$HOME\" -maxdepth 4 -name package.json -not -path '*/node_modules/*' -type f -print 2>/dev/null | head -n 20", undo: "" });
            F.push({ level: "repair", id: "node-install-selected", title: "Install " + n + " in the selected project", changes: "Adds the missing dependency to the existing project manifest and node_modules.", why: "Choose a folder returned by the search above. This step stays locked until a project folder is selected.", risk: "low", perms: "internet", cmd: "", blocked: true, blockedReason: "Run step 1 to find the project folder, then choose one of its results.", packageName: n, verify: "", undo: "" });
          }
          break;
        case "node-wrong-folder": break;
        case "hdr-missing": n = c.cap("missing", "header"); var hp = (c.maps.hdr && c.maps.hdr[n]) || HDR[n] || (/^openssl\//.test(n) ? "openssl" : "");
          if (hp) F.push({ level: "repair", title: "Install " + hp, changes: "Adds the package '" + hp + "' (library and headers) to Termux.", why: "It carries " + n + ".", risk: "low", perms: "internet", cmd: "pkg install -y " + hp + again(c), undo: "pkg uninstall -y " + hp });
          else F.push({ level: "inspect", title: "Search for the header's package", changes: "Nothing. It only searches.", why: "No package is known for " + n + " yet.", risk: "none", perms: "none", cmd: "pkg search " + q(base(n).replace(/\.h(pp)?$/, "")) + " 2>/dev/null | head -n 15", undo: "" }); break;
        case "hdr-path": F.push({ level: "inspect", title: "Show where the header is", changes: "Nothing. It only prints.", why: "The folder to add with -I (or CPATH) is the one above this path.", risk: "none", perms: "none", cmd: "find \"$PREFIX/include\" -path " + q("*/" + c.cap("missing", "header")) + " | head -n 3\necho \"CPATH=${CPATH:-not set}\"", undo: "" }); break;
        case "lib-missing": n = c.cap("missing", "library").replace(/^lib|\.so.*$/g, "");
          F.push({ level: "inspect", title: "Search for the library's package", changes: "Nothing. It only searches.", why: "To find which package carries lib" + n + ".", risk: "none", perms: "none", cmd: "pkg search " + q(n) + " 2>/dev/null | head -n 15", undo: "" }); break;
        case "lib-path": F.push({ level: "inspect", title: "Show the library paths", changes: "Nothing. It only prints.", why: "To compare where the library is with where the linker and loader look.", risk: "none", perms: "none", cmd: "echo \"LD_LIBRARY_PATH=${LD_LIBRARY_PATH:-not set}\"\necho \"LDFLAGS=${LDFLAGS:-not set}\"\nls \"$PREFIX/lib\" | head -n 30", undo: "" }); break;
        case "file-other-folder": case "file-missing": case "file-now-exists": n = c.cap("missing", "file");
          F.push({ level: "inspect", title: "Look for " + base(n), changes: "Nothing. It only lists.", why: "To see the folder the command ran in and where the file really is.", risk: "none", perms: "none", cmd: "pwd\nls -la | head -n 30\nfind \"$HOME\" -maxdepth 5 -name " + q(base(n)) + " 2>/dev/null | head -n 5", undo: "" }); break;
      }
      return F;
    } });

  D.register({ id: "permission", name: "Permission denied", layer: "root",
    signs: [{ kind: "denied", w: 3, re: /(?<![^\s:'"])['"]?([^\s:'"]+)['"]?: Permission denied|EACCES: permission denied, \w+ '([^']+)'|PermissionError: \[Errno 13\][^']*'([^']+)'|Cannot run program "([^"]+)"[^\n]*error=13|permission denied \(os error 13\)|[Ss]torage permission (?:denied|not granted)/i, when: function (s, m) { var a = String(s).lastIndexOf("\n", m.index) + 1, b = String(s).indexOf("\n", m.index); return !/publickey|RUN_COMMAND/.test(String(s).slice(a, b < 0 ? undefined : b)); } },
      { kind: "eperm", w: 2, re: /Operation not permitted|EPERM/ }],
    checks: function (c) {
      var p = c.cap("permission", "denied"), L = [];
      if (p && safePath(p)) { L.push(ck("pe.exists", "'" + p + "' exists", "ls -ld " + q(p), has));
        L.push(ck("pe.exec", "It is marked as a program (execute bit)", "[ -x " + q(p) + " ]"));
        L.push(ck("pe.write", "You may write to it", "[ -w " + q(p) + " ]"));
        L.push(fact("pe.shared", "It is outside Android's shared storage", function () { var sh = /^(\/sdcard|\/storage\/|~\/storage|\$HOME\/storage|storage\/)/.test(p) || /\/storage\/(shared|downloads|dcim)/.test(p + " " + c.snap.cwd); return { result: sh ? "fail" : "pass", note: sh ? "shared storage cannot run programs" : "" }; })); }
      L.push(ck("pe.id", "You are the normal Termux user (not root)", "id -u", function (o) { return { result: String(o).trim() === "0" ? "fail" : "pass", note: "uid " + String(o).trim() }; }));
      return L;
    },
    causes: function (c) {
      var p = c.cap("permission", "denied"), R = [], runs = p && (c.cmd.indexOf(p) === 0 || /^(\.\/|bash |sh )/.test(c.cmd));
      if (p && c.is("pe.exists", "fail")) R.push({ id: "perm-file-missing", confidence: "high", text: "There is no " + base(p) + " in " + (c.snap.cwd || "the current folder") + ": the command ran in another folder.", evidence: [line(c, "permission", "denied"), chk(c, "pe.exists")] });
      if (p && c.is("pe.shared", "fail") && c.is("pe.exists", "pass") && runs) R.push({ id: "perm-noexec", confidence: "high", text: "Android does not allow running programs from shared storage (/sdcard). The file has to run from Termux's home.", evidence: [line(c, "permission", "denied"), chk(c, "pe.shared")] });
      if (p && c.is("pe.exists", "pass") && c.is("pe.exec", "fail") && runs && !c.is("pe.shared", "fail")) R.push({ id: "perm-noexec-bit", confidence: "high", text: "'" + p + "' is not marked as a program: its execute bit is not set.", evidence: [line(c, "permission", "denied"), chk(c, "pe.exec")] });
      if (p && c.is("pe.exists", "pass") && c.is("pe.write", "fail") && !runs) R.push({ id: "perm-readonly", confidence: "high", text: "You are not allowed to write to '" + p + "'. It belongs to Android or to another app, or it is read-only.", evidence: [line(c, "permission", "denied"), chk(c, "pe.write"), "permissions: " + c.check("pe.exists").out.split("\n")[0]] });
      if (/^\/(data(?!\/data\/com\.termux)|system|vendor|proc|sys|dev)\b/.test(p || "")) R.push({ id: "perm-android", confidence: "medium", text: "'" + p + "' is an Android system location. Termux cannot touch it without elevated access (Meridian Core).", evidence: [line(c, "permission", "denied")] });
      if (!R.length) R.push({ id: "perm-generic", confidence: "medium", text: "The system refused access" + (p ? " to '" + p + "'" : "") + ". The checks could not show why.", evidence: [line(c, "permission", "denied") || line(c, "permission", "eperm"), chk(c, "pe.exists")] });
      return R;
    },
    fixes: function (c, cause) {
      var p = c.cap("permission", "denied"), F = [];
      if (cause.id === "perm-file-missing") F.push({ level: "inspect", title: "Find " + base(p) + " under your home folder", changes: "Nothing. It searches at most four folders deep.", why: "The file is not in the current folder, so changing its permissions here cannot work.", risk: "none", perms: "none", cmd: "find \"$HOME\" -maxdepth 4 -name " + q(base(p)) + " -type f -print 2>/dev/null | head -n 10", undo: "" });
      if (cause.id === "perm-noexec-bit") F.push({ level: "repair", title: "Mark it as a program", changes: "Sets the execute bit on '" + p + "'. The file's content does not change.", why: "Without it the shell refuses to run the file.", risk: "low", perms: "none", cmd: "chmod +x " + q(p) + again(c), verify: "[ -x " + q(p) + " ]", undo: "chmod -x " + q(p) });
      if (cause.id === "perm-noexec") F.push({ level: "repair", title: "Run it through bash", changes: "Does not change the file or its permissions.", why: "Android shared storage is mounted noexec; bash can read the script without setting an execute bit.", risk: "low", perms: "none", cmd: "bash " + q(p), verify: "", undo: "Not needed: no file was changed." });
      if (cause.id === "perm-readonly" || cause.id === "perm-generic" || cause.id === "perm-android") F.push({ level: "inspect", title: "Show owner and permissions", changes: "Nothing. It only prints.", why: "To see who owns the path and what you may do with it.", risk: "none", perms: "none", cmd: (p ? "ls -ld " + q(p) + "\n" : "") + "id\nls -ld ~/storage 2>/dev/null || echo 'Shared storage is not linked (termux-setup-storage).'", undo: "" });
      if (cause.id === "perm-generic" && /storage|sdcard/.test((p || "") + c.body)) F.push({ level: "reconfigure", title: "Link shared storage", changes: "Asks Android for the storage permission and creates ~/storage.", why: "Without the permission Termux cannot read or write shared storage.", risk: "low", perms: "Android storage permission (you confirm it)", cmd: "termux-setup-storage\nsleep 2\nls ~/storage", verify: "ls ~/storage/shared", undo: "Remove the permission in Android settings." });
      return F;
    } });

  D.register({ id: "space", name: "No space left", layer: "root",
    signs: [{ kind: "full", w: 4, re: /No space left on device|ENOSPC|Disk quota exceeded|not enough (?:free )?(?:disk )?space|INSUFFICIENT_STORAGE/i, when: function (s) { return !/file watchers|inotify/i.test(s.out || ""); } },
      { kind: "watchers", w: 4, re: /System limit for number of file watchers reached|inotify watch limit|ENOSPC[^\n]*watch/i }],
    checks: function () { return [STORAGE, ck("sp.inodes", "File slots (inodes) are not used up", "df -i \"$HOME\" | tail -n 1", function (o) { var m = String(o).match(/(?<!\d)(\d+)%/); return !m ? "unknown" : { result: Number(m[1]) < 98 ? "pass" : "fail", note: m[1] + "% used" }; }),
      ck("sp.aptcache", "Installer cache is small", "du -sk \"$PREFIX/var/cache/apt/archives\" 2>/dev/null | cut -f1", function (o) { var k = parseInt(o, 10); return isNaN(k) ? "unknown" : { result: k < 200000 ? "pass" : "fail", note: mb(k) + " of downloaded installers" }; }),
      ck("sp.tmp", "Temporary files are small", "du -sk \"${TMPDIR:-$PREFIX/tmp}\" 2>/dev/null | cut -f1", function (o) { var k = parseInt(o, 10); return isNaN(k) ? "unknown" : { result: k < 200000 ? "pass" : "fail", note: mb(k) + " of temporary files" }; })]; },
    causes: function (c) {
      var R = [];
      if (c.kind("space", "watchers")) { R.push({ id: "space-watchers", confidence: "high", stated: true, text: "This is not a full disk: the program watches more files than the system allows (the inotify limit). Android does not let apps raise that limit without root.", evidence: [line(c, "space", "watchers")] }); return R; }
      if (c.is("f.storage", "fail")) R.push({ id: "space-full", confidence: "high", text: "The phone's storage is almost full (" + c.check("f.storage").note + ").", evidence: [line(c, "space", "full"), chk(c, "f.storage")] });
      else if (c.is("sp.inodes", "fail")) R.push({ id: "space-inodes", confidence: "high", text: "There is space, but no file slots are left: too many small files.", evidence: [line(c, "space", "full"), chk(c, "sp.inodes")] });
      else if (c.is("f.storage", "pass")) R.push({ id: "space-elsewhere", confidence: "medium", text: "Home has space now (" + c.check("f.storage").note + "), so the write that failed went to another place (a temporary folder, shared storage), or space was freed since.", evidence: [line(c, "space", "full"), chk(c, "f.storage")] });
      else R.push({ id: "space-full", confidence: "medium", text: "A write failed because no space was left.", evidence: [line(c, "space", "full")] });
      return R;
    },
    fixes: function (c) {
      var F = [{ level: "inspect", title: "Show what takes the space", changes: "Nothing. It only measures.", why: "To see the biggest folders before deleting anything.", risk: "none", perms: "none", cmd: "df -h \"$HOME\" | tail -n 1\ndu -sh ~/* ~/.cache 2>/dev/null | sort -h | tail -n 10", undo: "" }];
      F.push({ level: "repair", title: "Delete downloaded installers", changes: "Empties apt's download cache" + (c.is("sp.aptcache", "fail") ? " (" + c.check("sp.aptcache").note + ")" : "") + ". Installed tools stay.", why: "They are only needed during installation and can be downloaded again.", risk: "low", perms: "none", cmd: "apt-get clean\ndf -h \"$HOME\" | tail -n 1", verify: c.cmd || "", undo: "Not needed: apt downloads them again when asked." });
      F.push({ level: "repair", title: "Delete build and pip caches", changes: "Empties ~/.cache (pip, build tools) and Termux's temporary folder.", why: "Caches are rebuilt on demand.", risk: "low", perms: "none", cmd: "rm -rf ~/.cache/pip ~/.cache/ccache 2>/dev/null\nfind \"${TMPDIR:-$PREFIX/tmp}\" -mindepth 1 -mmin +60 -delete 2>/dev/null\ndf -h \"$HOME\" | tail -n 1", verify: c.cmd || "", undo: "Not possible; caches are rebuilt on demand." });
      return F;
    } });

  D.register({ id: "memory", name: "Out of memory or killed", layer: "root",
    signs: [{ kind: "oom", w: 4, re: /Out of memory|std::bad_alloc|Cannot allocate memory|ENOMEM|MemoryError|failed to allocate|ErrorOutOfDeviceMemory|JavaScript heap out of memory|not enough memory|OutOfMemory|Insufficient Memory|[Uu]nable to allocate\b/i }, { kind: "killed", w: 4, re: /(?:^|\n)Killed\b|\[Process completed \(signal 9\)|signal 9|exit (?:code )?137\b/ }],
    also: function (s) { return s.signal === "SIGKILL" && !/Killed/.test(s.out) ? { w: 3, kind: "killed", line: "exit " + s.exit + " (SIGKILL)" } : null; },
    checks: function () { return [MEMORY, fact("me.swap", "Swap is available", function (s) { var k = s.facts.swapFreeKb; return k == null ? { result: "unknown", note: "not collected" } : { result: k > 100000 ? "pass" : "fail", note: mb(k) + " swap free" }; }),
      fact("me.exit", "The process left an exit status", function (s) { return { result: s.exit == null ? "fail" : "pass", note: s.exit == null ? "none: it was ended from outside" : "exit " + s.exit + (s.signal ? " (" + s.signal + ")" : "") }; }),
      ck("me.top", "No other process holds most of the memory", "ps -eo rss,comm --sort=-rss 2>/dev/null | head -n 4", function (o) { var m = String(o).split("\n")[1]; var k = m ? parseInt(m, 10) : NaN; return isNaN(k) ? "unknown" : { result: k < 3000000 ? "pass" : "fail", note: "largest: " + m.trim().split(/\s+/).slice(1).join(" ") + " " + mb(k) }; }),
      ck("me.children", "Termux runs few background processes", "ps -e 2>/dev/null | wc -l", function (o) { var n = parseInt(o, 10); return isNaN(n) ? "unknown" : { result: n <= 32 ? "pass" : "fail", note: n + " processes (Android ends apps that keep more than 32)" }; })]; },
    causes: function (c) {
      var R = [], llama = /llama-|\.gguf/.test(c.cmd);
      if (c.kind("memory", "oom") || c.is("f.memory", "fail")) R.push({ id: "mem-short", confidence: c.is("f.memory", "fail") || c.kind("memory", "oom") ? (c.is("f.memory", "fail") ? "high" : "medium") : "low", text: (llama ? "The model and its context do not fit in memory" : "The program asked for more memory than the phone could give") + (c.check("f.memory").note ? " (" + c.check("f.memory").note + " now)." : "."), evidence: [line(c, "memory", "oom") || line(c, "memory", "killed"), chk(c, "f.memory"), chk(c, "me.top")] });
      if (c.kind("memory", "killed") && c.is("me.children", "fail")) R.push({ id: "mem-phantom", confidence: "high", text: "Android's phantom process killer ended it: Termux had more background processes than Android allows.", evidence: [line(c, "memory", "killed"), chk(c, "me.children")] });
      else if (c.kind("memory", "killed")) R.push({ id: "mem-killed", confidence: c.is("f.memory", "fail") ? "medium" : "low", text: "The process was ended from outside (SIGKILL). On Android that is the low-memory killer or the phantom process killer; which one cannot be read from Termux.", evidence: [line(c, "memory", "killed"), chk(c, "me.exit"), chk(c, "f.memory")] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [{ level: "inspect", title: "Show memory use", changes: "Nothing. It only prints.", why: "To see free memory and which processes hold the most.", risk: "none", perms: "none", cmd: "free -h 2>/dev/null || grep -E 'MemTotal|MemAvailable|SwapFree' /proc/meminfo\nps -eo pid,rss,comm --sort=-rss 2>/dev/null | head -n 8", undo: "" }];
      var m;
      if (/llama-/.test(c.cmd)) { var ctxN = (c.cmd.match(/\s(?:-c|--ctx-size)\s+(\d+)/) || [])[1], smaller = ctxN ? Math.max(1024, Math.floor(Number(ctxN) / 2)) : 4096;
        F.push({ level: "repair", title: "Run with a smaller context", changes: "Nothing on the phone. It runs the same command with context " + smaller + (/-ctk/.test(c.cmd) ? "" : " and a q8_0 KV cache") + ".", why: "Context memory grows with its size; halving it is the smallest change that frees memory.", risk: "low", perms: "none", cmd: (ctxN ? c.cmd.replace(/(\s(?:-c|--ctx-size)\s+)\d+/, "$1" + smaller) : c.cmd + " -c " + smaller) + (/-ctk/.test(c.cmd) ? "" : " -ctk q8_0 -ctv q8_0 -fa on"), verify: "", undo: "Not needed: nothing was changed." }); }
      else if ((m = c.cmd.match(/\b(?:make|ninja|cmake --build[^\n]*?)\s[^\n]*?-j\s*(\d+)/)) && Number(m[1]) > 2) F.push({ level: "repair", title: "Build with fewer jobs", changes: "Nothing on the phone. It runs the same build with -j2.", why: "Every parallel compile job needs its own memory.", risk: "low", perms: "none", cmd: c.cmd.replace(/-j\s*\d+/, "-j2"), verify: "", undo: "Not needed: nothing was changed." });
      if (cause.id === "mem-phantom" || cause.id === "mem-killed") F.push({ level: "reconfigure", title: "Lift Android's process limit", changes: "Tells Android not to end apps that keep many background processes. It needs ADB access, which Termux alone does not have.", why: "Android 12 and later end child processes above the limit, with no message.", risk: "medium", perms: "ADB shell through Wireless debugging or Shizuku", cmd: "", manual: "This needs an ADB shell through Wireless debugging, or Shizuku. From an authorized ADB shell run: device_config put activity_manager max_phantom_processes 2147483647. Termux alone cannot run this command.", verify: c.cmd || "", undo: "device_config delete activity_manager max_phantom_processes" });
      return F;
    } });

  D.register({ id: "network", name: "Network", layer: "root",
    signs: [{ kind: "dns", w: 3, re: /Could not resolve host:? ?([^\s;]+)?|Temporary failure in name resolution|getaddrinfo (?:ENOTFOUND|EAI_AGAIN) ?(\S+)?|Name or service not known|unable to resolve host/ },
      { kind: "tls", w: 3, re: /SSL certificate problem|certificate verify failed|CERTIFICATE_VERIFY_FAILED|unable to get local issuer certificate|certificate has expired|SSL_ERROR|tlsv1 alert|CERT_UNTRUSTED|UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED_CERT_IN_CHAIN|problem confirming the ssl certificate/ },
      { kind: "pyssl", w: 5, re: /ssl module (?:in Python )?is not available|SSL module is not available|No module named '_ssl'/ },
      { kind: "fetch", w: 2, re: /Could not fetch URL|Max retries exceeded with url/ },
      { kind: "route", w: 3, re: /Network is unreachable|No route to host|ENETUNREACH|EHOSTUNREACH/ },
      { kind: "refused", w: 2, re: /Connection refused|ECONNREFUSED/ }, { kind: "timeout", w: 2, re: /Connection timed out|Operation timed out|ETIMEDOUT|timed out after \d+|Read timed out|ConnectTimeoutError|Connection to \S+ timed out/ },
      { kind: "nossl", w: 4, re: /HTTPS is not supported|built without (?:SSL|OpenSSL|TLS)|SSL support (?:is )?not (?:available|compiled|enabled)|Protocol "?https"? not supported/i },
      { kind: "http", w: 2, re: /\b(?:HTTP(?:\/[\d.]+)?|error:?|ERROR) (4\d\d|5\d\d)\b|returned error: (\d{3})|(\d{3}) (?:Forbidden|Too Many Requests|Not Found|Service Unavailable|Bad Gateway)/ },
      { kind: "mirror", w: 3, re: /Failed to fetch|Release file .* is not valid yet|does not have a Release file|Hash Sum mismatch|Some index files failed to download|is not signed|Clearsigned file isn't valid/ }],
    checks: function (c) {
      var host = (c.cap("network", "dns") || (c.body.match(/https?:\/\/([A-Za-z0-9.-]+)/) || [])[1] || "").replace(/[^A-Za-z0-9.-]/g, "");
      var L = [fact("ne.link", "The phone has a network address", function () { return { result: "unknown", note: "Android does not let Termux read network interfaces on newer releases" }; }),
        ck("ne.ip", "The internet answers by address (1.1.1.1)", "ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1"),
        ck("ne.dns", "Names resolve (DNS)", "ping -c 1 -W 2 example.com >/dev/null 2>&1 || getent hosts example.com")];
      if (host && host.length < 120 && host !== "example.com") L.push(ck("ne.host", "'" + host + "' resolves", "getent hosts " + q(host) + " || ping -c 1 -W 2 " + q(host) + " >/dev/null 2>&1"));
      if (c.kind("network", "tls")) { L.push(ck("ne.clock", "The phone's clock is plausible", "date +%Y", function (o) { var y = parseInt(o, 10); return isNaN(y) ? "unknown" : { result: y >= 2025 && y <= 2040 ? "pass" : "fail", note: "year " + y }; }));
        L.push(ck("ne.ca", "The certificate store exists", "[ -s \"$PREFIX/etc/tls/cert.pem\" ]")); }
      if (c.kind("network", "mirror")) L.push(ck("ne.mirror", "A package mirror is configured", "grep -h '^deb' \"$PREFIX/etc/apt/sources.list\" \"$PREFIX\"/etc/apt/sources.list.d/*.list 2>/dev/null | head -n 3", has));
      return L;
    },
    causes: function (c) {
      var R = [];
      if (c.is("ne.ip", "fail") && c.is("ne.dns", "fail")) R.push({ id: "net-offline", confidence: "high", requiresChecks: [{ id: "ne.ip", result: "fail" }, { id: "ne.dns", result: "fail" }], contradictsChecks: ["ne.ip", "ne.dns", "ne.host"], text: "The internet did not answer by address or by name in these checks. The network may be offline or blocking both tests.", evidence: [chk(c, "ne.ip"), chk(c, "ne.dns")] });
      else if (c.is("ne.ip", "pass") && c.is("ne.dns", "pass") && c.is("ne.host", "pass") && c.kind("network", "dns")) R.push({ id: "net-transient", confidence: "high", text: "The network works now and " + c.cap("network", "dns") + " resolves. The failure was temporary (a short drop, VPN change or Wi-Fi switch). Run the command again.", evidence: [line(c, "network", "dns"), chk(c, "ne.ip"), chk(c, "ne.dns"), chk(c, "ne.host")] });
      else if (c.is("ne.ip", "pass") && c.is("ne.dns", "fail")) R.push({ id: "net-dns", confidence: "high", requiresChecks: [{ id: "ne.ip", result: "pass" }, { id: "ne.dns", result: "fail" }], contradictsChecks: ["ne.dns"], text: "The internet is reachable, but names do not resolve: the DNS server does not answer (a VPN, private DNS or the hotspot).", evidence: [line(c, "network", "dns"), chk(c, "ne.ip"), chk(c, "ne.dns")] });
      else if (c.kind("network", "dns") && c.is("ne.dns", "pass") && c.is("ne.host", "fail")) R.push({ id: "net-host", confidence: "high", requiresChecks: ["ne.dns", "ne.host"], contradictsChecks: ["ne.host"], text: "The network works, but the name '" + c.cap("network", "dns") + "' does not exist or is misspelled.", evidence: [line(c, "network", "dns"), chk(c, "ne.dns"), chk(c, "ne.host")] });
      if (c.kind("network", "dns") && !R.length) R.push({ id: "net-dns-unsure", confidence: "medium", text: "A server name could not be resolved" + (c.cap("network", "dns") ? " (" + c.cap("network", "dns") + ")" : "") + ". Whether the phone is offline, DNS is down or the name is wrong could not be checked.", evidence: [line(c, "network", "dns"), chk(c, "ne.ip"), chk(c, "ne.dns")] });
      if (c.kind("network", "tls")) {
        if (c.is("ne.clock", "fail")) R.push({ id: "net-clock", confidence: "high", text: "The phone's date is wrong (" + c.check("ne.clock").note + "), so every certificate looks invalid.", evidence: [line(c, "network", "tls"), chk(c, "ne.clock")] });
        else if (c.is("ne.ca", "fail")) R.push({ id: "net-ca", confidence: "high", text: "Termux has no certificate store, so no secure connection can be verified.", evidence: [line(c, "network", "tls"), chk(c, "ne.ca")] });
        else R.push({ id: "net-tls", confidence: "medium", text: "The server's certificate was not accepted. With a correct clock and certificate store, that points to an old certificate bundle or to something between you and the server (a captive portal, a filtering network).", evidence: [line(c, "network", "tls"), chk(c, "ne.clock"), chk(c, "ne.ca")] });
      }
      if (c.kind("network", "mirror") && !R.length) R.push({ id: "net-mirror", confidence: c.is("ne.ip", "pass") ? "medium" : "low", text: "The package mirror did not deliver valid files. The internet works, so the mirror is out of date or down.", evidence: [line(c, "network", "mirror"), chk(c, "ne.ip"), chk(c, "ne.mirror")] });
      if (c.kind("network", "refused") && !R.length) R.push({ id: "net-refused", confidence: "medium", text: "The other side is reachable but nothing listens on that port: the server is not running, or the port is wrong.", evidence: [line(c, "network", "refused")] });
      if (c.kind("network", "timeout") && !R.length) R.push({ id: "net-timeout", confidence: c.is("ne.ip", "pass") ? "medium" : "low", text: "The other side did not answer in time" + (c.is("ne.ip", "pass") ? ", although the internet works: the server is slow, down, or blocked on this network." : "."), evidence: [line(c, "network", "timeout"), chk(c, "ne.ip")] });
      if (c.kind("network", "http") && !R.length) { var code = c.cap("network", "http"); R.push({ id: "net-http", confidence: "medium", text: "The server answered with HTTP " + code + ": " + ({ "401": "it wants a login or token", "403": "it refuses this client or this account", "404": "the address does not exist (any more)", "429": "too many requests, it asks you to wait" }[code] || "the fault is on the server's side") + ".", evidence: [line(c, "network", "http")] }); }
      if (c.kind("network", "route") && !R.length) R.push({ id: "net-offline", confidence: "medium", text: "No route to the network.", evidence: [line(c, "network", "route"), chk(c, "ne.link")] });
      if (c.kind("network", "pyssl")) R.unshift({ id: "net-pyssl", confidence: "high", stated: true, text: "Python cannot make secure connections: its ssl module is missing or does not match the installed OpenSSL. In Termux that almost always follows a partial upgrade (some packages updated, others not).", evidence: [line(c, "network", "pyssl")] });
      if (c.kind("network", "nossl")) R.unshift({ id: "net-nossl", confidence: "high", stated: true, text: "This program was built without HTTPS support, so it cannot download anything over https. The network itself is not the problem.", evidence: [line(c, "network", "nossl")] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [{ level: "inspect", title: "Test the connection", changes: "Nothing. It only tests.", why: "To see which step fails: address, internet, or names.", risk: "none", perms: "none", cmd: "ip -4 -br addr 2>/dev/null | grep -v '^lo'\nping -c 2 -W 3 1.1.1.1\nping -c 2 -W 3 example.com", undo: "" }];
      if (cause.id === "net-transient") { F.length = 0; F.push({ level: "inspect", title: "Retry the original command", changes: "Nothing on the phone. It runs the original command again.", why: "The network and requested host resolve now; the earlier failure is no longer present.", risk: "none", perms: "internet", cmd: c.cmd, verify: "", undo: "" }); }
      if (cause.id === "net-pyssl") { F.length = 0; F.push({ level: "repair", title: "Finish the upgrade", changes: "Upgrades every installed package, so Python and OpenSSL match again.", why: "Termux packages are built against each other; Python's ssl module needs the OpenSSL it was built with.", risk: "medium", perms: "internet", cmd: "pkg upgrade -y" + again(c), undo: "Not possible: packages are not downgraded." }); }
      if (cause.id === "net-nossl") { F.length = 0; F.push({ level: "reconfigure", title: "Use a build with HTTPS", changes: "Which copy of the program you run.", why: "HTTPS is decided when the program is built; no setting turns it on later.", risk: "low", perms: "internet", cmd: "", manual: "Install the program from Termux's packages (pkg install NAME) instead of a hand-made build, or rebuild it with the SSL option the message names (for llama.cpp: -DLLAMA_OPENSSL=ON, after pkg install openssl).", verify: c.cmd || "", undo: "" }); }
      if (cause.id === "net-ca") F.push({ level: "repair", title: "Install the certificate store", changes: "Adds the packages 'ca-certificates' and 'openssl'.", why: "Secure connections are checked against it.", risk: "low", perms: "internet", cmd: "pkg install -y ca-certificates openssl" + again(c), undo: "" });
      if (cause.id === "net-tls") F.push({ level: "repair", title: "Update the certificate store", changes: "Upgrades the package 'ca-certificates'.", why: "An old bundle does not know newer certificate authorities.", risk: "low", perms: "internet", cmd: "pkg install -y ca-certificates" + again(c), undo: "" });
      if (cause.id === "net-clock") F.push({ level: "reconfigure", title: "Set the date and time", changes: "The phone's clock, in Android settings. Termux cannot set it.", why: "Certificates are valid only between two dates.", risk: "low", perms: "Android settings", cmd: "", manual: "Android Settings > General management > Date and time > Automatic date and time.", verify: c.cmd || "", undo: "" });
      if (cause.id === "net-mirror") F.push({ level: "reconfigure", title: "Choose another mirror", changes: "The server Termux downloads packages from.", why: "Mirrors go out of date or offline; another one usually works at once.", risk: "low", perms: "internet", cmd: "", manual: "Run termux-change-repo in Termux, pick 'Mirror group', then run pkg update.", verify: "pkg update -y", undo: "Run termux-change-repo again." });
      if (cause.id === "net-http" && /\b(curl|wget)\b/.test(c.cmd) && c.cap("network", "http") === "403") F.push({ level: "repair", title: "Retry as a browser", changes: "Nothing on the phone. It repeats the request with a browser's User-Agent.", why: "Some sites refuse command-line clients.", risk: "low", perms: "internet", cmd: /\bcurl\b/.test(c.cmd) ? c.cmd.replace(/\bcurl\b/, "curl -A 'Mozilla/5.0 (Linux; Android 16)'") : c.cmd.replace(/\bwget\b/, "wget -U 'Mozilla/5.0 (Linux; Android 16)'"), verify: "", undo: "Not needed." });
      if (cause.id === "net-timeout" || cause.id === "net-http") F.push({ level: "repair", title: "Wait a minute, then retry", changes: "Nothing. It waits and runs your command again.", why: "A busy or rate-limited server often answers on the next try.", risk: "none", perms: "internet", cmd: "sleep 60" + again(c), verify: "", undo: "Not needed." });
      return F;
    } });

  D.register({ id: "version", name: "Version mismatch", layer: "root",
    signs: [{ kind: "python", w: 3, re: /requires[- ](?:a different )?[Pp]ython ?:?([<>=!~ \d.,]*)|Requires-Python ([<>=!~ \d.,]+)|No matching distribution found for (\S+)|Could not find a version that satisfies the requirement (\S+)/ },
      { kind: "java", w: 3, re: /UnsupportedClassVersionError|class file (?:major )?version (\d+)|invalid source release: (\d+)|release version (\d+) not supported|Inconsistent JVM-target compatibility/ },
      { kind: "deps", w: 4, re: /ResolutionImpossible|The conflict is caused by|code ERESOLVE|ERESOLVE (?:unable to resolve|could not resolve)|code ETARGET|No matching version found for (\S+)|Could not resolve all dependencies/ },
      { kind: "tooling", w: 3, re: /adb server is out of date|which is not supported by gyp|is not supported by gyp/ },
      { kind: "oldruntime", w: 4, re: /(?:node_modules|site-packages|dist-packages)\/[^\n]*\n(?:[^\n]*\n){0,4}?SyntaxError[^\n]*/ },
      { kind: "node", w: 3, re: /engine "?node"? is incompatible|Unsupported engine|requires Node(?:\.js)? ?(?:version )?([\d.>=^~ ]+)|Node(?:\.js)? (?:version )?v?([\d.]+) is not supported/i },
      { kind: "cmake", w: 3, re: /CMake ([\d.]+) or higher is required/ },
      { kind: "llama", w: 3, re: /unknown model architecture: '([^']+)'|unknown (?:pre-)?tokenizer type|GGUF version (\d+)/ },
      { kind: "generic", w: 2, re: /version `([^']+)' not found|requires? (?:at least )?version ([\d.]+)|is too old|unsupported version|minimum required|incompatible version/i }],
    checks: function (c) {
      var L = [], t = { python: "python", java: "java", node: "node", cmake: "cmake", llama: "llama-server" }, k;
      for (k in t) if (c.kind("version", k)) L.push(ck("ve." + k, t[k] + " is installed, and its version is known", "(" + t[k] + " --version 2>&1 || " + t[k] + " -version 2>&1) | head -n 2", function (o, rc) { var v = (String(o).match(/(?<!\d)\d+\.\d+(?:\.\d+)?/) || [])[0]; return { result: rc === 0 && v ? "pass" : "fail", note: v ? "version " + v : "not installed" }; }));
      L.push(ck("ve.upgradable", "Installed packages are up to date", "apt list --upgradable 2>/dev/null | grep -c upgradable", function (o) { var n = parseInt(o, 10); return isNaN(n) ? "unknown" : { result: n === 0 ? "pass" : "fail", note: n + " packages have a newer version" }; }));
      return L;
    },
    causes: function (c) {
      var R = [], n;
      if (c.kind("version", "python")) { n = c.cap("version", "python"); var pv = c.check("ve.python").note;
        if (/^[\w.-]+/.test(n) && !/^[<>=!~ \d.,]+$/.test(n)) R.push({ id: "ver-pip-nowheel", confidence: "medium", text: "pip found no build of '" + n + "' for this phone (Android, " + (c.facts.arch || "aarch64") + ", Python " + (pv.replace("version ", "") || "?") + "). Such packages have to be built here, or Termux carries them as a system package (python-numpy, for example).", evidence: [line(c, "version", "python"), chk(c, "ve.python")] });
        else R.push({ id: "ver-python", confidence: c.is("ve.python", "pass") ? "medium" : "low", text: "This needs Python " + (n || "of another version").trim() + "; the phone has " + (pv || "an unknown version") + ".", evidence: [line(c, "version", "python"), chk(c, "ve.python")] }); }
      if (c.kind("version", "java")) R.push({ id: "ver-java", confidence: c.is("ve.java", "fail") ? "high" : "medium", text: c.is("ve.java", "fail") ? "Java is not installed." : "The program was built for a newer Java than the one installed (" + c.check("ve.java").note + ").", evidence: [line(c, "version", "java"), chk(c, "ve.java")] });
      if (c.kind("version", "node")) R.push({ id: "ver-node", confidence: "medium", text: "The project asks for another Node.js version than the one installed (" + (c.check("ve.node").note || "unknown") + ").", evidence: [line(c, "version", "node"), chk(c, "ve.node")] });
      if (c.kind("version", "cmake")) R.push({ id: "ver-cmake", confidence: "medium", text: "The project needs CMake " + c.cap("version", "cmake") + " or newer; the phone has " + (c.check("ve.cmake").note || "an unknown version") + ".", evidence: [line(c, "version", "cmake"), chk(c, "ve.cmake")] });
      if (c.kind("version", "llama")) R.push({ id: "ver-llama", confidence: "medium", text: "The model is newer than this llama.cpp (" + (c.check("ve.llama").note || "version unknown") + "): it does not know '" + (c.cap("version", "llama") || "this format") + "'.", evidence: [line(c, "version", "llama"), chk(c, "ve.llama")] });
      if (c.kind("version", "generic") && !R.length) R.push({ id: "ver-generic", confidence: c.is("ve.upgradable", "fail") ? "medium" : "low", text: "Two parts do not match in version" + (c.is("ve.upgradable", "fail") ? "; " + c.check("ve.upgradable").note + ", so a half-finished upgrade is likely." : "."), evidence: [line(c, "version", "generic"), chk(c, "ve.upgradable")] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [{ level: "inspect", title: "Show the installed versions", changes: "Nothing. It only prints.", why: "To compare what is installed with what is required.", risk: "none", perms: "none", cmd: VERSIONS, undo: "" }];
      var pk = { "ver-java": "openjdk-21", "ver-node": "nodejs", "ver-cmake": "cmake", "ver-llama": "llama-cpp", "ver-python": "python" }[cause.id];
      if (pk) F.push({ level: "reconfigure", title: "Upgrade " + pk, changes: "Replaces the installed '" + pk + "' with the newest one Termux has. Programs that depend on the old version may need a rebuild.", why: "The installed version is older than what is required.", risk: "medium", perms: "internet", cmd: "pkg install -y " + pk + again(c), undo: "Termux keeps no old versions; a downgrade is not possible from the catalog." });
      if (cause.id === "ver-pip-nowheel") { var n = (c.cap("version", "python") || "").replace(/[<>=!~].*$/, "");
        F.push({ level: "inspect", title: "Look for a Termux build", changes: "Nothing. It only searches.", why: "Termux carries the heavy Python packages prebuilt, as python-<name>.", risk: "none", perms: "none", cmd: "pkg search " + q("python-" + n) + " 2>/dev/null | head -n 10", undo: "" });
        F.push({ level: "repair", title: "Install the build tools, then retry", changes: "Adds a compiler and build helpers, so pip can build the package on the phone.", why: "Without a prebuilt package, pip builds from source.", risk: "low", perms: "internet", cmd: "pkg install -y clang make cmake ninja rust binutils pkg-config" + again(c), undo: "" }); }
      if (cause.id === "ver-generic") F.push({ level: "reconfigure", title: "Finish the upgrade", changes: "Upgrades every installed package to the catalog's version.", why: "Termux packages are built against each other; half-upgraded sets break.", risk: "medium", perms: "internet", cmd: "pkg upgrade -y" + again(c), undo: "Not possible from the catalog." });
      return F;
    } });

  D.register({ id: "arch", name: "Wrong architecture", layer: "root",
    signs: [{ kind: "exec", w: 4, re: /[Ee]xec format error|cannot execute binary file|cannot execute: required file not found/ }, { kind: "elf", w: 4, re: /wrong ELF class|is not a valid ELF|has unexpected e_machine|not an ELF|bad ELF magic|incompatible with (?:aarch64|elf)|is for EM_(\w+)|file in wrong format|EM_X86_64|EM_386|is (?:64|32)-bit instead of (?:32|64)-bit/ },
      { kind: "glibc", w: 4, re: /version `GLIBC_[\d.]+' not found|ld-linux[\w.-]*\.so|libc\.so\.6|__libc_start_main/ }, { kind: "pie", w: 3, re: /only position independent executables|has text relocations|unsupported flags DT_FLAGS_1/ }],
    checks: function (c) {
      var p = (c.cmd.match(/^\s*(\.{0,2}\/[^\s]+|~\/[^\s]+)/) || [])[1] || (c.body.match(/(?:^|\n)(?:bash: )?([^\s:]+): (?:cannot execute|Exec format)/) || [])[1] || "";
      var L = [fact("ar.cpu", "The phone's CPU type is known", function (s) { return s.facts.arch ? { result: "pass", note: s.facts.arch } : { result: "unknown", note: "not collected" }; })];
      if (p && safePath(p)) { L.push(ck("ar.file", "The file is built for this CPU", "file -L " + q(p) + " 2>/dev/null || (head -c 20 " + q(p) + " | od -An -tx1)", function (o) { o = String(o); if (/x86[-_]64|80386|Intel|ARM, EABI|MIPS|RISC-V/.test(o)) return { result: "fail", note: (o.match(/x86-64|x86_64|80386|ARM, EABI\d?|MIPS|RISC-V/) || [""])[0] }; if (/aarch64|ARM aarch64/.test(o)) return { result: "pass", note: "aarch64" }; if (/text|script/.test(o)) return { result: "pass", note: "a script, not a binary" }; return "unknown"; }));
        L.push(ck("ar.interp", "It is built for Android (not for desktop Linux)", "file -L " + q(p) + " 2>/dev/null | grep -c 'ld-linux\\|GNU/Linux'", function (o) { var n = parseInt(o, 10); return isNaN(n) ? "unknown" : n > 0 ? { result: "fail", note: "linked against glibc" } : "pass"; }));
        L.push(ck("ar.shebang", "A script names its interpreter correctly", "head -n 1 " + q(p) + " | cut -c1-80", function (o) { o = String(o); if (!/^#!/.test(o)) return "unknown"; return /^#!\s*\/(?:usr\/)?bin\//.test(o) ? { result: "fail", note: o.trim() + " (that path does not exist in Termux)" } : { result: "pass", note: o.trim() }; })); }
      return L;
    },
    causes: function (c) {
      var R = [];
      if (c.is("ar.file", "fail")) R.push({ id: "arch-cpu", confidence: "high", text: "The program is built for another processor (" + c.check("ar.file").note + "); this phone is " + (c.facts.arch || "aarch64") + ". It cannot run here in any way but emulation.", evidence: [line(c, "arch", "exec") || line(c, "arch", "elf"), chk(c, "ar.file"), chk(c, "ar.cpu")] });
      if (c.is("ar.interp", "fail") || c.kind("arch", "glibc")) R.push({ id: "arch-glibc", confidence: c.is("ar.interp", "fail") ? "high" : "medium", text: "The program is built for desktop Linux (glibc). Android uses another C library, so it cannot start in plain Termux.", evidence: [line(c, "arch", "glibc") || line(c, "arch", "exec"), chk(c, "ar.interp")] });
      if (c.is("ar.shebang", "fail")) R.push({ id: "arch-shebang", confidence: "high", text: "The script's first line points to an interpreter path that Termux does not have (" + c.check("ar.shebang").note.split(" (")[0] + ").", evidence: [line(c, "arch", "exec"), chk(c, "ar.shebang")] });
      if (c.kind("arch", "pie") && !R.length) R.push({ id: "arch-pie", confidence: "medium", text: "The binary was built in a way Android refuses to load (not position independent, or with text relocations). It needs a rebuild.", evidence: [line(c, "arch", "pie")] });
      if (!R.length) R.push({ id: "arch-unknown", confidence: "medium", text: "The system could not start this file as a program; the checks could not read what it is.", evidence: [line(c, "arch", "exec") || line(c, "arch", "elf"), chk(c, "ar.file")] });
      return R;
    },
    fixes: function (c, cause) {
      var p = (c.cmd.match(/^\s*(\.{0,2}\/[^\s]+|~\/[^\s]+)/) || [])[1] || "";
      var F = [{ level: "inspect", title: "Show what the file is", changes: "Nothing. It only prints.", why: "To read the processor and system the file was built for.", risk: "none", perms: "none", cmd: "uname -m\n" + (p ? "file -L " + q(p) + " 2>/dev/null || echo \"install 'file' to read it: pkg install file\"\nhead -n 1 " + q(p) + " | cut -c1-80" : "getprop ro.product.cpu.abilist"), undo: "" }];
      if (cause.id === "arch-shebang" && p) F.push({ level: "repair", title: "Fix the script's first line", changes: "Rewrites the interpreter path in '" + p + "' to Termux's path. A copy is kept as " + base(p) + ".bak.", why: "Termux has no /bin or /usr/bin.", risk: "low", perms: "none", cmd: "cp " + q(p) + " " + q(p + ".bak") + " && termux-fix-shebang " + q(p) + "\n" + c.cmd, verify: "", undo: "mv " + q(p + ".bak") + " " + q(p) });
      if (cause.id === "arch-glibc") F.push({ level: "reconfigure", title: "Run it inside a Linux distribution", changes: "Installs proot-distro and Debian (about 300 MB) next to Termux. The program then runs inside Debian.", why: "A glibc program needs a glibc system around it.", risk: "low", perms: "internet, storage", cmd: "pkg install -y proot-distro\nproot-distro install debian\necho 'Log in with: proot-distro login debian'", verify: "", undo: "proot-distro remove debian" });
      if (cause.id === "arch-cpu" || cause.id === "arch-pie") F.push({ level: "inspect", title: "Look for a build for this phone", changes: "Nothing. It only searches.", why: "The fix is another download (aarch64 / arm64, Android) or a build from source.", risk: "none", perms: "none", cmd: p ? "pkg search " + q(base(p).replace(/[-_.](linux|x86|amd64|x64).*$/i, "")) + " 2>/dev/null | head -n 10" : "getprop ro.product.cpu.abilist", undo: "" });
      return F;
    } });

  D.register({ id: "locked", name: "Locked or in use", layer: "root",
    signs: [{ kind: "apt", w: 4, re: /Could not get lock|Unable to acquire the dpkg|dpkg was interrupted|lock-frontend|is another process using it/ }, { kind: "port", w: 4, re: /Address already in use|EADDRINUSE|Errno 98|couldn't bind|bind\(\) failed|port (\d+) is already/ },
      { kind: "busy", w: 2, re: /Text file busy|Device or resource busy|Resource temporarily unavailable|index\.lock|database is locked|another git process|cannot lock ref|Unable to create '[^']+\.lock': File exists/ }],
    checks: function (c) {
      var L = [], port = (c.body.match(/(?:port |:)(\d{2,5})\b/) || c.cmd.match(/(?:--port|-p)\s*=?\s*(\d{2,5})/) || [])[1];
      if (c.kind("locked", "apt")) { L.push(ck("lo.apt", "No other install is running", "pgrep -a 'apt|dpkg' | grep -v pgrep | head -n 3", function (o, rc) { return String(o).trim() ? { result: "fail", note: String(o).split("\n")[0].slice(0, 60) } : "pass"; }));
        L.push(ck("lo.audit", "No package was left half-installed", "dpkg --audit 2>&1 | head -n 5", function (o) { return String(o).trim() ? { result: "fail", note: "dpkg reports unfinished packages" } : "pass"; })); }
      if (c.kind("locked", "port")) L.push(ck("lo.port", "Port " + (port || "?") + " is free", "(ss -ltnp 2>/dev/null || netstat -ltnp 2>/dev/null) | grep " + q(":" + (port || "0") + "\\b") + " | head -n 2", function (o) { return String(o).trim() ? { result: "fail", note: (String(o).match(/users:\(\("([^"]+)",pid=(\d+)/) || []).slice(1, 3).join(" pid ") || "something listens there" } : "pass"; }));
      if (c.kind("locked", "busy") && /index\.lock|git process/.test(c.body)) { L.push(ck("lo.git", "No git command is running", "pgrep -a git | grep -v pgrep | head -n 2", function (o) { return String(o).trim() ? { result: "fail", note: String(o).split("\n")[0].slice(0, 60) } : "pass"; }));
        L.push(ck("lo.gitlock", "No leftover git lock file", "ls .git/index.lock 2>/dev/null", function (o, rc) { return rc === 0 && String(o).trim() ? "fail" : "pass"; })); }
      return L;
    },
    causes: function (c) {
      var R = [];
      if (c.kind("locked", "apt")) {
        if (c.is("lo.apt", "fail")) R.push({ id: "lock-apt-running", confidence: "high", text: "Another install or upgrade is still running (" + c.check("lo.apt").note + "). Two cannot run at once.", evidence: [line(c, "locked", "apt"), chk(c, "lo.apt")] });
        else if (c.is("lo.audit", "fail")) R.push({ id: "lock-apt-broken", confidence: "high", text: "An earlier install was interrupted and left packages half-configured.", evidence: [line(c, "locked", "apt"), chk(c, "lo.audit")] });
        else if (c.is("lo.apt", "pass")) R.push({ id: "lock-apt-stale", confidence: "medium", text: "No install is running, so the lock is a leftover from one that was interrupted.", evidence: [line(c, "locked", "apt"), chk(c, "lo.apt")] });
        else R.push({ id: "lock-apt-running", confidence: "medium", text: "The package system is locked by another install, or by one that was interrupted.", evidence: [line(c, "locked", "apt")] });
      }
      if (c.kind("locked", "port")) R.push({ id: "lock-port", confidence: c.is("lo.port", "fail") ? "high" : "medium", text: c.is("lo.port", "fail") ? "The port is taken by " + c.check("lo.port").note + "." : c.is("lo.port", "pass") ? "The port is free now, so whatever held it has stopped since." : "Another program already uses that port.", evidence: [line(c, "locked", "port"), chk(c, "lo.port")] });
      if (c.kind("locked", "busy")) {
        if (c.is("lo.gitlock", "fail") && c.is("lo.git", "pass")) R.push({ id: "lock-git-stale", confidence: "high", text: "A git command was interrupted and left its lock file (.git/index.lock). No git command is running now.", evidence: [line(c, "locked", "busy"), chk(c, "lo.git"), chk(c, "lo.gitlock")] });
        else if (!R.length) R.push({ id: "lock-busy", confidence: "medium", text: "The file or resource is in use by another process right now.", evidence: [line(c, "locked", "busy"), chk(c, "lo.git")] });
      }
      return R;
    },
    fixes: function (c, cause) {
      var F = [], port = (c.body.match(/(?:port |:)(\d{2,5})\b/) || c.cmd.match(/(?:--port|-p)\s*=?\s*(\d{2,5})/) || [])[1];
      if (cause.id === "lock-apt-running") F.push({ level: "inspect", title: "Wait for the other install", changes: "Nothing. It waits up to two minutes for the other install to end.", why: "Interrupting an install is what breaks packages.", risk: "none", perms: "none", cmd: "i=0; while pgrep -x apt >/dev/null || pgrep -x dpkg >/dev/null; do i=$((i+1)); [ $i -gt 60 ] && { echo 'still running'; exit 1; }; sleep 2; done; echo 'no install is running now'", verify: c.cmd || "", undo: "" });
      if (cause.id === "lock-apt-broken" || cause.id === "lock-apt-stale") F.push({ level: "repair", title: "Finish the interrupted install", changes: "Configures the packages that were unpacked but not finished. Nothing new is downloaded.", why: "dpkg refuses any new work until that is done.", risk: "low", perms: "none", cmd: "dpkg --configure -a" + again(c), undo: "Not needed: it completes what was already started." });
      if (cause.id === "lock-apt-stale") F.push({ level: "advanced", title: "Remove the leftover lock files", changes: "Deletes apt's and dpkg's lock files. If an install were running after all, its packages could break.", why: "Only when no install runs and 'Finish the interrupted install' did not help.", risk: "high", perms: "none", cmd: "pgrep -x apt >/dev/null || pgrep -x dpkg >/dev/null && { echo 'An install is running. Nothing was removed.'; exit 1; }\nrm -f \"$PREFIX/var/lib/dpkg/lock\" \"$PREFIX/var/lib/dpkg/lock-frontend\" \"$PREFIX/var/lib/apt/lists/lock\" \"$PREFIX/var/cache/apt/archives/lock\"\ndpkg --configure -a", verify: c.cmd || "", undo: "Not possible. The lock files are created again by the next install." });
      if (cause.id === "lock-port") { F.push({ level: "inspect", title: "Show who uses the port", changes: "Nothing. It only lists.", why: "To see the program and its process number before stopping anything.", risk: "none", perms: "none", cmd: "(ss -ltnp 2>/dev/null || netstat -ltnp 2>/dev/null) | head -n 15", undo: "" });
        var who = (c.check("lo.port").note.match(/^([\w.+-]+) pid (\d+)/) || []);
        if (who[2]) F.push({ level: "reconfigure", title: "Stop " + who[1] + " (pid " + who[2] + ")", changes: "Ends that one process. Whatever it was serving stops.", why: "Your program needs port " + (port || "") + ", which it holds.", risk: "medium", perms: "none", cmd: "kill " + who[2] + "; sleep 1" + again(c), undo: "Start " + who[1] + " again." }); }
      if (cause.id === "lock-git-stale") F.push({ level: "repair", title: "Remove git's leftover lock", changes: "Deletes .git/index.lock in this repository. Your files and commits are not touched.", why: "Git refuses to work while the lock exists, and no git command is running.", risk: "low", perms: "none", cmd: "pgrep -x git >/dev/null && { echo 'git is running. Nothing was removed.'; exit 1; }\nrm -f .git/index.lock" + again(c), undo: "Not needed." });
      return F;
    } });

  D.register({ id: "android", name: "Android limits", layer: "root",
    signs: [{ kind: "ro", w: 3, re: /Read-only file system|EROFS/ }, { kind: "storage", w: 3, re: /(?:\/sdcard|\/storage\/emulated\/0|storage\/shared)[^\s:]*: (?:Permission denied|Operation not permitted)|termux-setup-storage/ },
      { kind: "selinux", w: 3, re: /avc: +denied|SecurityException|not allowed to (?:start|bind)|Permission Denial/ }, { kind: "blocked", w: 2, re: /Termux blocked|Termux was asleep|battery optimi[sz]ation/i },
      { kind: "sigkill", w: 2, re: /\[Process completed \(signal 9\)|signal 9|(?:^|\n)Killed\b|exit (?:code )?137\b/ },
      { kind: "install", w: 5, re: /INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match (?:the )?previously installed|INSTALL_FAILED_INSUFFICIENT_STORAGE|App not installed/ }],
    checks: function (c) { return [ck("an.storage", "Shared storage is linked into Termux", "ls -d ~/storage/shared", has), ck("an.homew", "Termux's home is writable", "touch ~/.md-w && rm ~/.md-w"),
      fact("an.sdk", "The Android version is known", function (s) { return s.facts.os ? { result: "pass", note: "Android " + s.facts.os + " (API " + (s.facts.sdk || "?") + ")" } : { result: "unknown", note: "not collected" }; })]; },
    causes: function (c) {
      var R = [];
      if (c.kind("android", "storage")) R.push({ id: "and-storage", confidence: c.is("an.storage", "fail") ? "high" : "medium", text: c.is("an.storage", "fail") ? "Termux has no access to shared storage yet: the storage permission was never granted." : "Android restricts this part of shared storage: programs cannot run from it, and other apps' folders (Android/data) are closed.", evidence: [line(c, "android", "storage"), chk(c, "an.storage")] });
      if (c.kind("android", "ro")) R.push({ id: "and-readonly", confidence: c.is("an.homew", "pass") ? "high" : "medium", text: "That location is read-only on Android. Termux's home is writable" + (c.is("an.homew", "pass") ? " (checked)" : "") + ", so the target path is the problem.", evidence: [line(c, "android", "ro"), chk(c, "an.homew")] });
      if (c.kind("android", "selinux")) R.push({ id: "and-selinux", confidence: "medium", text: "Android's security policy blocked the action. Termux alone cannot change that; it needs elevated access (Meridian Core) or another way to do it.", evidence: [line(c, "android", "selinux"), chk(c, "an.sdk")] });
      if (c.kind("android", "install")) R.push(/INSUFFICIENT_STORAGE/.test(c.body) ? { id: "and-install-space", confidence: "high", stated: true, text: "Android has no room to install the app.", evidence: [line(c, "android", "install")] }
        : { id: "and-install-sign", confidence: "high", stated: true, text: "The app on the phone was signed with a different key than this APK. Android installs an update only when both come from the same signer.", evidence: [line(c, "android", "install")] });
      if (c.kind("android", "sigkill") && !c.kind("android", "blocked")) R.push({ id: "and-battery", confidence: "low", text: "Android may have stopped Termux in the background: Battery Saver, the maker's app limits, or the phantom process killer all end processes this way, without a message.", evidence: [line(c, "android", "sigkill")] });
      if (c.kind("android", "blocked")) R.push({ id: "and-battery", confidence: "medium", text: "Android put Termux to sleep or blocked it in the background. Battery restrictions cannot be read from Termux, so this is not confirmed.", evidence: [line(c, "android", "blocked")] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [];
      if (cause.id === "and-storage" && c.is("an.storage", "fail")) F.push({ level: "reconfigure", title: "Link shared storage", changes: "Asks Android for the storage permission and creates ~/storage.", why: "Termux cannot reach shared storage without it.", risk: "low", perms: "Android storage permission (you confirm it)", cmd: "termux-setup-storage\nsleep 2\nls ~/storage", verify: "ls -d ~/storage/shared", undo: "Remove the permission in Android settings." });
      if (cause.id === "and-readonly" || cause.id === "and-storage") F.push({ level: "inspect", title: "Show where Termux may write", changes: "Nothing. It only prints.", why: "To pick a folder that works: home, or ~/storage/downloads for shared files.", risk: "none", perms: "none", cmd: "echo \"HOME=$HOME\"\nls -la ~/storage 2>/dev/null || echo 'Shared storage is not linked.'\nmount 2>/dev/null | grep -E ' ro,' | head -n 5", undo: "" });
      if (cause.id === "and-install-sign") F.push({ level: "reconfigure", title: "Install from the same source", changes: "Which copy of the app you install.", why: "Updates must be signed by the same key as the installed app.", risk: "high", perms: "Android settings", cmd: "", manual: "Install the build from the source you installed it from before. If you must switch sources, uninstall the old app first: its data is deleted with it, so back it up.", verify: "", undo: "" });
      if (cause.id === "and-install-space") F.push({ level: "inspect", title: "Free storage first", changes: "Nothing yet.", why: "Android needs room for the APK and its unpacked files.", risk: "none", perms: "none", cmd: "df -h /data 2>/dev/null | tail -n 1", undo: "" });
      if (cause.id === "and-battery") F.push({ level: "reconfigure", title: "Let Termux run in the background", changes: "Android's battery setting for Termux. It is changed in Android settings, not by a command.", why: "A restricted app is stopped when the screen is off.", risk: "low", perms: "Android settings", cmd: "", manual: "Android Settings > Apps > Termux > Battery > Unrestricted. Then run termux-wake-lock before long jobs.", verify: "", undo: "Set it back to Optimised." });
      if (cause.id === "and-selinux") F.push({ level: "inspect", title: "Show what Android denied", changes: "Nothing. It only reads the log Termux may see.", why: "The denial names the action and the rule.", risk: "none", perms: "none", cmd: "logcat -d -t 300 2>/dev/null | grep -iE 'avc: +denied|SecurityException' | tail -n 5 || echo 'Termux may not read the system log on this phone.'", undo: "" });
      return F;
    } });

  D.register({ id: "fscorrupt", name: "Damaged file or download", layer: "root",
    signs: [{ kind: "archive", w: 4, re: /unexpected end of (?:file|archive|data)|not in gzip format|Error is not recoverable|Unexpected EOF in archive|End-of-central-directory signature not found|invalid compressed data|corrupt(?:ed)?\b|truncated|CRC (?:error|failed)|bad zip file|Hash Sum mismatch|checksum (?:mismatch|failed|error)|sha256.*(?:mismatch|do not match)|do not match the hashes/i, when: function (s) { return !/syntax error/.test(s.out || ""); } },
      { kind: "io", w: 4, re: /Input\/output error|EIO|Structure needs cleaning|Stale file handle|database disk image is malformed/ }, { kind: "dpkg", w: 3, re: /dpkg: error processing (?:archive|package)|Sub-process \S+ returned an error code|dpkg-deb: error/ }],
    checks: function (c) {
      var p = (c.cmd.match(/(?<!\S)(\S+\.(?:tar\.gz|tgz|tar\.xz|tar\.bz2|tar|zip|gz|xz|deb|gguf|whl))\b/) || [])[1] || "", L = [STORAGE];
      if (p && safePath(p)) { L.push(ck("fs.size", "The file is not empty", "ls -l " + q(p) + " | awk '{print $5}'", function (o) { var n = parseInt(o, 10); return isNaN(n) ? "unknown" : { result: n > 1024 ? "pass" : "fail", note: n + " bytes" }; }));
        L.push(ck("fs.type", "Its content matches its name", "file -b " + q(p) + " 2>/dev/null | cut -c1-80", function (o) { o = String(o); if (!o.trim()) return "unknown"; return /HTML|ASCII text|JSON|empty/.test(o) && !/\.(txt|json|html)$/.test(p) ? { result: "fail", note: o.trim() } : { result: "pass", note: o.trim() }; })); }
      L.push(ck("fs.dpkg", "The package database is consistent", "dpkg --audit 2>&1 | head -n 5", function (o) { return String(o).trim() ? { result: "fail", note: "dpkg reports unfinished packages" } : "pass"; }));
      return L;
    },
    causes: function (c) {
      var R = [];
      if (c.is("fs.type", "fail")) R.push({ id: "fs-notarchive", confidence: "high", text: "The download is not what its name says: it contains '" + c.check("fs.type").note + "'. The server sent an error page or a login page instead of the file.", evidence: [line(c, "fscorrupt", "archive"), chk(c, "fs.type")] });
      else if (c.is("fs.size", "fail")) R.push({ id: "fs-empty", confidence: "high", text: "The file is empty or nearly empty (" + c.check("fs.size").note + "): the download did not happen.", evidence: [line(c, "fscorrupt", "archive"), chk(c, "fs.size")] });
      else if (c.kind("fscorrupt", "archive")) R.push({ id: "fs-truncated", confidence: c.is("f.storage", "fail") ? "high" : "medium", text: "The file is incomplete or damaged: the download was cut off" + (c.is("f.storage", "fail") ? ", and storage is nearly full (" + c.check("f.storage").note + ")." : ". This cannot be told apart from a damaged source without downloading it again."), evidence: [line(c, "fscorrupt", "archive"), chk(c, "f.storage"), chk(c, "fs.size")] });
      if (c.kind("fscorrupt", "dpkg") || c.is("fs.dpkg", "fail")) R.push({ id: "fs-dpkg", confidence: c.is("fs.dpkg", "fail") ? "high" : "medium", text: "A package did not install cleanly" + (c.is("fs.dpkg", "fail") ? " and is left half-configured." : "."), evidence: [line(c, "fscorrupt", "dpkg"), chk(c, "fs.dpkg")] });
      if (c.kind("fscorrupt", "io")) R.push({ id: "fs-io", confidence: "low", text: "The storage itself reported an error. That can be a failing SD card or a damaged filesystem; it cannot be confirmed from Termux.", evidence: [line(c, "fscorrupt", "io")] });
      return R;
    },
    fixes: function (c, cause) {
      var p = (c.cmd.match(/(?<!\S)(\S+\.(?:tar\.gz|tgz|tar\.xz|tar\.bz2|tar|zip|gz|xz|deb|gguf|whl))\b/) || [])[1] || "", F = [];
      if (p) F.push({ level: "inspect", title: "Look at the file", changes: "Nothing. It only prints.", why: "Size and first bytes show whether it is the real file.", risk: "none", perms: "none", cmd: "ls -l " + q(p) + "\nfile -b " + q(p) + " 2>/dev/null\nhead -c 200 " + q(p) + " | strings | head -n 5", undo: "" });
      if (cause.id === "fs-dpkg") { F.push({ level: "repair", title: "Finish the interrupted install", changes: "Configures packages that were unpacked but not finished.", why: "dpkg refuses new work until that is done.", risk: "low", perms: "none", cmd: "dpkg --configure -a" + again(c), undo: "Not needed." });
        F.push({ level: "reconfigure", title: "Download the packages again", changes: "Empties the installer cache, refreshes the catalog and repairs broken dependencies.", why: "A damaged download in the cache fails the same way every time.", risk: "low", perms: "internet", cmd: "apt-get clean\npkg update -y\napt-get install -f -y" + again(c), undo: "Not needed." }); }
      if (cause.id === "fs-truncated" || cause.id === "fs-empty" || cause.id === "fs-notarchive") F.push({ level: "repair", title: "Download it again", changes: "The damaged file is replaced by a fresh download. Which address to use is yours to give.", why: "A cut-off download cannot be repaired, only repeated.", risk: "low", perms: "internet", cmd: "", manual: "Delete " + (p || "the file") + " and download it again. For big files use: curl -L -C - -o FILE URL (it resumes if cut off).", verify: c.cmd || "", undo: "" });
      if (cause.id === "fs-io") F.push({ level: "inspect", title: "Read the kernel's storage messages", changes: "Nothing. It only reads.", why: "Repeated I/O errors point to the storage device.", risk: "none", perms: "none", cmd: "dmesg 2>/dev/null | grep -iE 'I/O error|EXT4-fs error|f2fs' | tail -n 5 || echo 'Termux may not read the kernel log on this phone.'\ndf -h \"$HOME\" | tail -n 1", undo: "" });
      return F;
    } });

  D.register({ id: "auth", name: "Login or credentials", layer: "root",
    signs: [{ kind: "ssh", w: 4, re: /Permission denied \(publickey|Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED|Too many authentication failures/ },
      { kind: "token", w: 3, re: /401 Unauthorized|invalid[_ ]api[_ ]key|Invalid API key|API key not valid|Bad credentials|token (?:is )?(?:expired|invalid|revoked)|Incorrect API key|authentication_error|Unauthenticated|code E401|Unable to authenticate|authentication token seems to be invalid|Incorrect or missing password|token expired or revoked/i },
      { kind: "adb", w: 4, re: /(?:^|\n)\S+\s+unauthorized\s*(?:\n|$)|device unauthorized/ },
      { kind: "gitauth", w: 4, re: /Authentication failed for|could not read Username|Password authentication is not supported|Support for password authentication was removed|remote: Permission to \S+ denied|Repository not found/ }],
    checks: function (c) {
      var L = [];
      if (c.kind("auth", "ssh") || /git@|ssh:/.test(c.cmd + c.body)) { L.push(ck("au.key", "An SSH key exists on this phone", "ls ~/.ssh/id_*.pub 2>/dev/null | head -n 2", has)); L.push(ck("au.ssh", "The SSH client is installed", "command -v ssh", has)); }
      if (c.kind("auth", "gitauth")) { L.push(ck("au.remote", "The repository has a remote address", "git remote get-url origin 2>/dev/null | sed 's#://[^@/]*@#://[redacted]@#'", has)); L.push(ck("au.helper", "Git has a way to remember a login", "git config --get credential.helper || command -v gh", has)); }
      if (c.kind("auth", "token")) L.push(fact("au.env", "A key or token is set in the environment", function (s) { var n = s.facts.secretNames || []; return { result: n.length ? "pass" : "fail", note: n.length ? "set: " + n.slice(0, 5).join(", ") + " (values are never read)" : "no variable named like a key or token is set" }; }));
      return L;
    },
    causes: function (c) {
      var R = [];
      if (c.kind("auth", "ssh")) {
        if (/Host key verification failed|IDENTIFICATION HAS CHANGED/.test(c.body)) R.push({ id: "auth-hostkey", stated: true, confidence: "high", text: "The server's identity key differs from the one saved on this phone. After a server reinstall that is expected; otherwise treat it as a warning that something sits in between.", evidence: [line(c, "auth", "ssh")] });
        else if (c.is("au.key", "fail")) R.push({ id: "auth-nokey", confidence: "high", text: "This phone has no SSH key, so it has nothing to prove its identity with.", evidence: [line(c, "auth", "ssh"), chk(c, "au.key")] });
        else R.push({ id: "auth-keyunknown", confidence: "medium", text: "The server did not accept this phone's SSH key: the public key is not registered there (or another key is being offered). Whether it is registered cannot be checked from here.", evidence: [line(c, "auth", "ssh"), chk(c, "au.key")] });
      }
      if (c.kind("auth", "gitauth")) {
        var https = /^https:/.test(c.check("au.remote").out || "");
        if (/password authentication/i.test(c.body) || (https && c.is("au.helper", "fail"))) R.push({ id: "auth-git-token", stated: /password authentication/i.test(c.body), confidence: "high", text: "The server no longer accepts an account password over HTTPS. It wants a personal access token, or an SSH address.", evidence: [line(c, "auth", "gitauth"), chk(c, "au.remote"), chk(c, "au.helper")] });
        else R.push({ id: "auth-git-denied", confidence: "medium", text: "The server refused this login for that repository: wrong account, no access to the repository, or the name is misspelled (a private repository answers 'not found').", evidence: [line(c, "auth", "gitauth"), chk(c, "au.remote")] });
      }
      if (c.kind("auth", "token")) R.push({ id: "auth-token", confidence: c.is("au.env", "fail") ? "high" : "medium", text: c.is("au.env", "fail") ? "The service wants a key or token and none is set in this shell." : "The service refused the key or token it was given: it is wrong, expired or revoked. Its value is never read here, so this cannot be confirmed.", evidence: [line(c, "auth", "token"), chk(c, "au.env")] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [];
      if (cause.id === "auth-nokey") F.push({ level: "repair", title: "Create an SSH key", changes: "Creates a new key pair in ~/.ssh (id_ed25519). Nothing is sent anywhere.", why: "The server identifies this phone by its public key.", risk: "low", perms: "none", cmd: "pkg install -y openssh\n[ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519\necho 'Add this public key on the server (GitHub: Settings > SSH keys):'\ncat ~/.ssh/id_ed25519.pub", verify: "ls ~/.ssh/id_ed25519.pub", undo: "rm ~/.ssh/id_ed25519 ~/.ssh/id_ed25519.pub" });
      if (cause.id === "auth-keyunknown") F.push({ level: "inspect", title: "Show this phone's public key", changes: "Nothing. It prints the public half only; the private key is never shown.", why: "This is the line to register on the server.", risk: "none", perms: "none", cmd: "cat ~/.ssh/id_*.pub\nssh -o BatchMode=yes -T git@github.com 2>&1 | head -n 2", undo: "" });
      if (cause.id === "auth-hostkey") { var h = (c.cmd.match(/@([\w.-]+)/) || c.cmd.match(/ssh\s+(?:-\S+\s+\S+\s+)*([\w.-]+)/) || [])[1];
        if (h) F.push({ level: "reconfigure", title: "Forget the old server key", changes: "Removes the saved key for " + h + " from ~/.ssh/known_hosts. At the next connection SSH asks you to accept the new one.", why: "Only if you know the server was reinstalled. If not, do not continue.", risk: "medium", perms: "none", cmd: "ssh-keygen -R " + q(h), verify: "", undo: "A copy is kept as ~/.ssh/known_hosts.old." }); }
      if (cause.id === "auth-git-token" || cause.id === "auth-git-denied") { F.push({ level: "inspect", title: "Show how git logs in", changes: "Nothing. It only prints (a login in the address is hidden).", why: "To see the address, the account and whether a login helper exists.", risk: "none", perms: "none", cmd: "git remote -v | sed 's#://[^@/]*@#://[redacted]@#'\ngit config --get user.name; git config --get credential.helper || echo 'no credential helper'\ncommand -v gh >/dev/null && gh auth status 2>&1 | head -n 4", undo: "" });
        F.push({ level: "reconfigure", title: "Log in with the GitHub tool", changes: "Installs 'gh' and stores a login for github.com in Termux. You sign in yourself, in the browser.", why: "It replaces the password with a token that git then uses.", risk: "low", perms: "internet, your GitHub login", cmd: "", manual: "In Termux run: pkg install gh, then gh auth login (choose HTTPS and 'Login with a web browser').", verify: c.cmd || "", undo: "gh auth logout" }); }
      if (cause.id === "auth-token") F.push({ level: "inspect", title: "Show which keys are set", changes: "Nothing. It prints variable names only, never their values.", why: "To see whether the variable this tool reads exists at all.", risk: "none", perms: "none", cmd: "env | cut -d= -f1 | grep -iE 'KEY|TOKEN|SECRET' || echo 'No key or token variable is set in this shell.'", undo: "" });
      return F;
    } });

  D.register({ id: "link", name: "Link to Termux", layer: "root",
    signs: [{ kind: "perm", w: 6, re: /without permission com\.termux\.permission\.RUN_COMMAND|Not allowed to start service Intent[^\n]*com\.termux|Unable to start service Intent[^\n]*RUN_COMMAND/ }, { kind: "refused", w: 5, re: /Termux did not take the (?:job|command)|Meridian Core did not take the command|RunCommandService/ },
      { kind: "external", w: 5, re: /allow-external-apps|RUN_COMMAND_SERVICE.*not allowed|Permission denied:? RUN_COMMAND|not allowed to run commands in Termux/i }, { kind: "absent", w: 5, re: /Termux is not installed/ }],
    checks: function (c) { return [fact("li.who", "Which app was refused is named in the message", function () { var m = c.body.match(/Allow (Meridian \w+) to run Termux commands/); return m ? { result: "pass", note: m[1] } : { result: "unknown", note: "not named" }; })]; },
    causes: function (c) {
      var who = c.check("li.who").note && c.is("li.who", "pass") ? c.check("li.who").note : "the Meridian app";
      if (c.kind("link", "perm")) return [{ id: "link-perm", stated: true, confidence: "high", text: "Android refused to let " + who + " start a command in Termux: " + who + " does not hold Termux's permission 'Run commands in Termux environment'. Android drops it when Termux is installed after the app, or reinstalled.", evidence: [line(c, "link", "perm"), chk(c, "li.who")] }];
      if (c.kind("link", "absent")) return [{ id: "link-absent", stated: true, confidence: "high", text: "Termux is not installed on this phone.", evidence: [line(c, "link", "absent")] }];
      if (c.kind("link", "external")) return [{ id: "link-external", stated: true, confidence: "high", text: "Termux is set to refuse commands from other apps (allow-external-apps is off).", evidence: [line(c, "link", "external")] }];
      return [{ id: "link-refused", confidence: "medium", text: "Termux did not accept the command from " + who + ". The usual reasons are a missing permission, or Termux being asleep.", evidence: [line(c, "link", "refused")] }];
    },
    fixes: function (c, cause) {
      var who = c.is("li.who", "pass") ? c.check("li.who").note : "the Meridian app", F = [];
      if (cause.id === "link-perm" || cause.id === "link-refused") F.push({ level: "reconfigure", title: "Give " + who + " the Termux permission", changes: "One Android permission for " + who + ". Nothing in Termux changes.", why: "Without it Android blocks every command " + who + " sends to Termux.", risk: "low", perms: "Android settings", cmd: "", manual: "Android Settings > Apps > " + who + " > Permissions > Additional permissions > 'Run commands in Termux environment' > Allow. Then run the command again.", verify: c.cmd || "", undo: "Set the permission back to Deny." });
      if (cause.id === "link-external" || cause.id === "link-refused") F.push({ level: "reconfigure", title: "Let Termux accept commands from apps", changes: "Adds allow-external-apps=true to ~/.termux/termux.properties and reloads Termux's settings.", why: "Termux ignores commands from other apps until this is on.", risk: "low", perms: "none", cmd: "", manual: "Tap Connect Termux (in Core: System \u203a Termux; without Core: the Termux badge in the app's header). It copies the one line and opens Termux: tap, Paste, Enter, and Termux brings you back.", verify: c.cmd || "", undo: "Remove that line from ~/.termux/termux.properties." });
      if (cause.id === "link-absent") F.push({ level: "reconfigure", title: "Install Termux", changes: "Installs the Termux app.", why: "Every command runs in it.", risk: "low", perms: "you install it", cmd: "", manual: "Install Termux from GitHub (Core › Setup installs it for you) or F-Droid, not the Play Store, open it once, then come back.", verify: "", undo: "Uninstall Termux." });
      return F;
    } });

  /* ============ surface families ============ */
  D.register({ id: "compile", name: "Compilation failed", layer: "surface",
    signs: [{ kind: "source", w: 3, re: /(?:^|\n)([^\s:]+\.(?:c|cc|cpp|cxx|h|hpp|m|rs|go|java|kt|swift)):(\d+):(?:\d+:)? (?:fatal )?error:? ([^\n]+)/ }, { kind: "link", w: 3, re: /undefined reference to [`']([^']+)'|undefined symbol: (\S+)|ld(?:\.lld)?: error: ([^\n]+)|linker command failed|collect2: error/ },
      { kind: "tool", w: 3, re: /No CMAKE_(?:C|CXX)_COMPILER could be found|C compiler cannot create executables|CMAKE_MAKE_PROGRAM is not set|Could not create named generator|configure: error: no acceptable C compiler|Microsoft Visual C\+\+ [\d.]+ or greater is required|Could not find any Visual Studio installation/ },
      { kind: "android", w: 3, re: /Duplicate class \S+ found in modules|Manifest merger failed/ },
      { kind: "build", w: 2, re: /make(?:\[\d+\])?: \*\*\* |ninja: build stopped|CMake Error|error: could not compile|BUILD FAILED|FAILED: |error: command '[^']+' failed|Failed building wheel|subprocess-exited-with-error|gyp ERR! (?:build|configure) error/ }],
    also: function (s, body) { return /^\s*(?:make|ninja|cmake|clang|clang\+\+|gcc|g\+\+|cc|cargo|go build|gradle|\.\/gradlew|meson|\.\/configure)\b/.test(s.cmd) && /error/i.test(body) ? { w: 2, kind: "context", line: "the command is a build" } : null; },
    checks: function (c) {
      var L = [ck("co.cc", "A C/C++ compiler is installed", "command -v clang", has), ck("co.ccv", "The compiler runs", "clang --version 2>&1 | head -n 1", function (o, rc) { return { result: rc === 0 && /clang/.test(o) ? "pass" : "fail", note: String(o).split("\n")[0].slice(0, 60) }; })];
      var t = c.tool; if (/^(make|ninja|cmake|cargo|go|meson|gradle|pkg-config)$/.test(t)) L.push(ck("co.tool", "The build tool '" + t + "' is installed", "command -v " + t, has));
      L.push(STORAGE); L.push(MEMORY);
      var src = c.kind("compile", "source"); if (src && safePath(src.m[1])) L.push(ck("co.src", "The source file named in the error exists", "ls " + q(src.m[1]) + " 2>/dev/null || find . -name " + q(base(src.m[1])) + " 2>/dev/null | head -n 1", has));
      return L;
    },
    causes: function (c) {
      var R = [], k;
      if (c.is("co.cc", "fail") || c.kind("compile", "tool")) R.push({ id: "comp-notool", confidence: c.is("co.cc", "fail") || c.is("co.tool", "fail") ? "high" : "medium", text: c.is("co.cc", "fail") ? "No C/C++ compiler is installed. Termux uses clang." : "The build system could not find its compiler or its make tool.", evidence: [line(c, "compile", "tool"), chk(c, "co.cc"), chk(c, "co.tool")] });
      if ((k = c.kind("compile", "link"))) { var sym = k.m[1] || k.m[2] || "";
        var flag = /^(sin|cos|tan|pow|sqrt|exp|log|floor|ceil|fmod|round)f?$/.test(sym) ? "-lm" : /^dl(open|sym|close)$/.test(sym) ? "-ldl" : /^pthread_/.test(sym) ? "-pthread" : /^__android_log_/.test(sym) ? "-llog" : /^(SSL_|EVP_|CRYPTO_)/.test(sym) ? "-lssl -lcrypto" : /^(inflate|deflate|gz)/.test(sym) ? "-lz" : /^curl_/.test(sym) ? "-lcurl" : "";
        R.push({ id: "comp-link", flag: flag, stated: !!flag, confidence: flag ? "high" : "medium", text: "Compiling worked; linking failed. " + (sym ? "The function '" + sym + "' is used but its library was not given to the linker" + (flag ? " (it lives in " + flag + ")." : ".") : "A library or object file is missing from the link step."), evidence: [line(c, "compile", "link")] }); }
      if ((k = c.kind("compile", "source")) && !c.kind("missing", "header")) R.push({ id: "comp-source", confidence: "medium", text: "The code itself does not compile: " + k.m[1] + ", line " + k.m[2] + ": " + String(k.m[3]).slice(0, 140) + ". The toolchain is fine" + (c.is("co.cc", "pass") ? " (checked)" : "") + "; this needs a change in the source, or an older or newer compiler than the code expects.", evidence: [line(c, "compile", "source"), chk(c, "co.ccv"), chk(c, "co.src")] });
      if (!R.length && c.kind("compile", "build") && !c.cls.contributing.length) R.push({ id: "comp-unknown", confidence: "low", text: "The build stopped, but the line shown is the build tool reporting it, not the cause. The first real error is further up in the output.", evidence: [line(c, "compile", "build"), c.snap.firstLine ? "earliest error line: " + c.snap.firstLine : ""] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [], k = c.kind("compile", "source");
      if (cause.id === "comp-notool") F.push({ level: "repair", title: "Install the build tools", changes: "Adds clang, make, cmake, ninja, pkg-config and binutils to Termux.", why: "A build needs a compiler and a build tool.", risk: "low", perms: "internet", cmd: "pkg install -y clang make cmake ninja pkg-config binutils" + again(c), undo: "pkg uninstall -y clang make cmake ninja" });
      if (cause.id === "comp-link") { if (cause.flag && /^\s*(clang|clang\+\+|gcc|g\+\+|cc|c\+\+)\b/.test(c.cmd)) F.push({ level: "repair", title: "Link with " + cause.flag, changes: "Nothing on the phone. It runs the same compile line with " + cause.flag + " added.", why: "The missing function lives in that library.", risk: "low", perms: "none", cmd: c.cmd + " " + cause.flag, verify: "", undo: "Not needed." });
        else F.push({ level: "inspect", title: "Find which library has the symbol", changes: "Nothing. It only searches.", why: "The library that defines it is the one to add to the link step" + (cause.flag ? " (" + cause.flag + ", through LDFLAGS or target_link_libraries)." : "."), risk: "none", perms: "none", cmd: "for f in \"$PREFIX\"/lib/*.so; do nm -D --defined-only \"$f\" 2>/dev/null | grep -q " + q(" " + ((c.kind("compile", "link").m[1] || c.kind("compile", "link").m[2] || "main")) + "$") + " && echo \"$f\"; done | head -n 5", undo: "" }); }
      if (cause.id === "comp-source" && k) F.push({ level: "inspect", title: "Show the failing lines", changes: "Nothing. It only prints.", why: "To read the code around line " + k.m[2] + ".", risk: "none", perms: "none", cmd: "f=" + q(k.m[1]) + "; [ -f \"$f\" ] || f=$(find . -name " + q(base(k.m[1])) + " | head -n 1); awk -v n=" + Number(k.m[2]) + " -- 'NR>=n-4 && NR<=n+4 { printf \"%s%5d  %s\\n\", (NR==n ? \">\" : \" \"), NR, $0 }' \"$f\"", undo: "" });
      if (cause.id === "comp-unknown") F.push({ level: "inspect", title: "Build again, one job, full output", changes: "Nothing but build files. It repeats the build without parallel jobs and keeps the first error.", why: "With parallel jobs the real error scrolls away above the summary.", risk: "none", perms: "none", cmd: (/\bninja\b|cmake --build/.test(c.cmd) ? c.cmd.replace(/-j\s*\d+/, "") + " -j1 -v" : /\bmake\b/.test(c.cmd) ? c.cmd.replace(/-j\s*\d+/, "") + " -j1 V=1" : c.cmd) + " 2>&1 | grep -n -m 5 -iE 'error|fatal' ", undo: "" });
      return F;
    } });

  D.register({ id: "config", name: "Syntax or option error", layer: "surface",
    signs: [{ kind: "shell", w: 3, re: /syntax error near unexpected token|unexpected EOF while looking for matching|syntax error: unexpected|unterminated quoted string/ },
      { kind: "option", w: 3, re: /(?:unrecognized|unknown|invalid|illegal) (?:command line )?(?:option|argument|flag)s?:? ['"`]?(-{0,2}[\w=-]+)|unknown (?:sub)?command:? ['"]?([\w-]+)|error: (?:unknown|invalid) argument: (\S+)|is not a \w+ command/ },
      { kind: "file", w: 3, re: /(?:^|\n)[^\S\n]*File "([^"]+)", line (\d+)[^\n]*\n(?:[^\n]*\n){0,3}?(SyntaxError|IndentationError|TabError)[^\n]*|JSONDecodeError[^\n]*line (\d+)|YAMLError|YAMLException|yaml\.[\w.]+Error|parse error[^\n]*line (\d+)|SyntaxError: [^\n]+|is not valid JSON|failed to parse dotenv|Unknown escape character|TOMLDecodeError|Invalid TOML/, when: function (s) { return !/(?:node_modules|site-packages|dist-packages)\/[^\n]*\n(?:[^\n]*\n){0,4}?SyntaxError/.test(s.out || ""); } },
      { kind: "managed", w: 4, re: /externally-managed-environment|This environment is externally managed/ },
      { kind: "sdk", w: 3, re: /License for package [^\n]* not accepted|You have not accepted the license agreements/ }],
    checks: function (c) {
      var L = [], t = c.tool; if (toolOk(t)) L.push(ck("cf.tool", "'" + t + "' is installed", "command -v " + t, has));
      var o = c.cap("config", "option"); if (o && toolOk(t)) L.push(ck("cf.help", "The tool's help mentions '" + o + "'", "(" + t + " --help 2>&1 || " + t + " -h 2>&1) | grep -c -- " + q(o.replace(/=.*$/, "")), function (out) { var n = parseInt(out, 10); return isNaN(n) ? "unknown" : n > 0 ? "pass" : "fail"; }));
      var f = c.kind("config", "file"); if (f && f.m[1] && safePath(f.m[1])) L.push(ck("cf.file", "The file named in the error exists", "ls " + q(f.m[1]), has));
      if (c.kind("config", "shell")) L.push(fact("cf.quotes", "Quotes in the command are balanced", function (s) { var q1 = (s.cmd.replace(/\\./g, "").match(/'/g) || []).length, q2 = (s.cmd.replace(/\\./g, "").replace(/'[^']*'/g, "").match(/"/g) || []).length; return !s.cmd ? { result: "unknown", note: "command not given" } : { result: q1 % 2 || q2 % 2 ? "fail" : "pass", note: q1 % 2 ? "an odd number of ' quotes" : q2 % 2 ? "an odd number of \" quotes" : "" }; }));
      return L;
    },
    causes: function (c) {
      var R = [], k;
      if (c.kind("config", "shell")) R.push({ id: "cfg-shell", confidence: c.is("cf.quotes", "fail") ? "high" : "medium", text: c.is("cf.quotes", "fail") ? "The command has an unclosed quote (" + c.check("cf.quotes").note + ")." : "The shell could not read the line: a quote, bracket or keyword (fi, done, }) is out of place.", evidence: [line(c, "config", "shell"), chk(c, "cf.quotes")] });
      if ((k = c.kind("config", "option")) && toolOk(c.tool)) { var o = c.cap("config", "option");
        R.push({ id: "cfg-option", confidence: c.is("cf.help", "fail") ? "high" : "medium", text: "'" + c.tool + "' does not know '" + o + "'" + (c.is("cf.help", "fail") ? ": its help does not list it. It is a typo, or it belongs to another version of the tool." : c.is("cf.help", "pass") ? ", although its help mentions it: the option is probably in the wrong place or misses its value." : "."), evidence: [line(c, "config", "option"), chk(c, "cf.help")] }); }
      if ((k = c.kind("config", "file"))) R.push({ id: "cfg-file", confidence: "medium", text: "A file has a syntax error" + (k.m[1] ? ": " + k.m[1] + ", line " + k.m[2] : k.m[4] || k.m[5] ? " at line " + (k.m[4] || k.m[5]) : "") + ". The tool is fine; the file needs a correction.", evidence: [line(c, "config", "file"), "error: " + c.snap.keyLine] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [], k;
      if (cause.id === "cfg-shell") F.push({ level: "inspect", title: "Show the line as the shell reads it", changes: "Nothing. It only prints.", why: "Seen in full, the unclosed quote or bracket stands out.", risk: "none", perms: "none", cmd: "printf '%s\\n' " + q(c.cmd), undo: "" });
      if (cause.id === "cfg-option") F.push({ level: "inspect", title: "Show the tool's options", changes: "Nothing. It only prints.", why: "To find the option's real name in this version.", risk: "none", perms: "none", cmd: "(" + c.tool + " --help 2>&1 || " + c.tool + " -h 2>&1) | head -n 40", undo: "" });
      if (cause.id === "cfg-file" && (k = c.kind("config", "file")) && k.m[1]) F.push({ level: "inspect", title: "Show the failing lines", changes: "Nothing. It only prints.", why: "To read the file around line " + k.m[2] + ".", risk: "none", perms: "none", cmd: "awk -v n=" + Number(k.m[2]) + " 'NR>=n-4 && NR<=n+4 { printf \"%s%5d  %s\\n\", (NR==n ? \">\" : \" \"), NR, $0 }' " + q(k.m[1]), undo: "" });
      return F;
    } });

  D.register({ id: "git", name: "Git and repository", layer: "surface",
    also: function (s) { return /^\s*git\b/.test(s.cmd) && s.exit ? { w: 1, kind: "context", line: "the command is git" } : null; },
    signs: [{ kind: "norepo", w: 4, re: /not a git repository/ }, { kind: "identity", w: 4, re: /Please tell me who you are|unable to auto-detect email address|empty ident name/ }, { kind: "rejected", w: 4, re: /\[rejected\]|non-fast-forward|Updates were rejected|failed to push some refs|fetch first/ },
      { kind: "conflict", w: 4, re: /CONFLICT \(|Automatic merge failed|you have unmerged|needs merge|unmerged files/ }, { kind: "dubious", w: 4, re: /detected dubious ownership|safe\.directory/ }, { kind: "unrelated", w: 3, re: /refusing to merge unrelated histories/ },
      { kind: "dirty", w: 3, re: /Your local changes to the following files would be overwritten|Please commit your changes or stash them|untracked working tree files would be overwritten/ }, { kind: "ref", w: 2, re: /pathspec '([^']+)' did not match|couldn't find remote ref (\S+)|unknown revision|src refspec (\S+) does not match/ }],
    checks: function (c) { return [ck("gi.git", "git is installed", "command -v git", has), ck("gi.repo", "This folder is inside a repository", "git rev-parse --is-inside-work-tree 2>/dev/null", has),
      ck("gi.ident", "Your name and email are set for commits", "git config --get user.name && git config --get user.email", has),
      ck("gi.clean", "No uncommitted changes", "git status --porcelain 2>/dev/null | head -n 5", function (o, rc) { return rc !== 0 ? "unknown" : String(o).trim() ? { result: "fail", note: String(o).trim().split("\n").length + "+ changed files" } : "pass"; }),
      ck("gi.conflict", "No file is in a merge conflict", "git diff --name-only --diff-filter=U 2>/dev/null | head -n 5", function (o, rc) { return rc !== 0 ? "unknown" : String(o).trim() ? { result: "fail", note: String(o).trim().split("\n").join(", ") } : "pass"; }),
      ck("gi.branch", "The current branch is known", "git rev-parse --abbrev-ref HEAD 2>/dev/null", function (o, rc) { return rc === 0 && String(o).trim() ? { result: "pass", note: String(o).trim() } : "unknown"; }),
      ck("gi.behind", "The branch is not behind its remote copy", "git rev-list --count HEAD..@{u} 2>/dev/null", function (o, rc) { var n = parseInt(o, 10); return rc !== 0 || isNaN(n) ? "unknown" : { result: n === 0 ? "pass" : "fail", note: n + " commits behind (as of the last fetch)" }; })]; },
    causes: function (c) {
      var R = [];
      if (c.kind("git", "norepo")) R.push({ id: "git-norepo", confidence: c.is("gi.repo", "fail") ? "high" : "medium", text: c.is("gi.repo", "pass") ? "This folder is a repository now, so the command ran from another folder." : "The folder the command ran in is not a git repository (and none of the folders above it is).", evidence: [line(c, "git", "norepo"), chk(c, "gi.repo")] });
      if (c.kind("git", "identity")) R.push({ id: "git-identity", confidence: c.is("gi.ident", "fail") ? "high" : "medium", text: "Git does not know your name and email yet, and it will not commit without them.", evidence: [line(c, "git", "identity"), chk(c, "gi.ident")] });
      if (c.kind("git", "conflict")) R.push({ id: "git-conflict", confidence: c.is("gi.conflict", "fail") ? "high" : "medium", text: "Two versions changed the same lines and git cannot choose" + (c.is("gi.conflict", "fail") ? ": " + c.check("gi.conflict").note + "." : "."), evidence: [line(c, "git", "conflict"), chk(c, "gi.conflict")] });
      if (c.kind("git", "rejected")) R.push({ id: "git-rejected", confidence: c.is("gi.behind", "fail") ? "high" : "medium", text: "The remote has commits that this phone does not have, so the push was refused to protect them" + (c.is("gi.behind", "fail") ? " (" + c.check("gi.behind").note + ")." : "."), evidence: [line(c, "git", "rejected"), chk(c, "gi.behind"), chk(c, "gi.branch")] });
      if (c.kind("git", "dirty")) R.push({ id: "git-dirty", confidence: c.is("gi.clean", "fail") ? "high" : "medium", text: "You have changes that are not committed, and the operation would overwrite them. Git stopped to protect them.", evidence: [line(c, "git", "dirty"), chk(c, "gi.clean")] });
      if (c.kind("git", "dubious")) R.push({ id: "git-dubious", stated: true, confidence: "high", text: "The repository's folder belongs to another user (typical on shared storage), and git refuses to trust it until told to.", evidence: [line(c, "git", "dubious")] });
      if (c.kind("git", "unrelated")) R.push({ id: "git-unrelated", stated: true, confidence: "high", text: "The two repositories share no history (each was created on its own, for example with a README on the server).", evidence: [line(c, "git", "unrelated")] });
      if (c.kind("git", "ref") && !R.length) R.push({ id: "git-ref", confidence: "medium", text: "Git does not know the branch, file or version '" + c.cap("git", "ref") + "' (misspelled, not fetched yet, or the branch has no commit).", evidence: [line(c, "git", "ref"), chk(c, "gi.branch")] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [{ level: "inspect", title: "Show the repository's state", changes: "Nothing. It only prints.", why: "Branch, remote and changed files in one view.", risk: "none", perms: "none", cmd: "pwd\ngit status -sb 2>&1 | head -n 15\ngit remote -v 2>/dev/null | sed 's#://[^@/]*@#://[redacted]@#'\ngit log --oneline -n 3 2>/dev/null", undo: "" }];
      var br = c.check("gi.branch").note || "main";
      if (cause.id === "git-norepo" && c.is("gi.repo", "fail")) F.push({ level: "repair", title: "Find your repositories", changes: "Nothing. It only searches.", why: "The command belongs in the repository's folder.", risk: "none", perms: "none", cmd: "find \"$HOME\" -maxdepth 4 -name .git -type d 2>/dev/null | sed 's#/.git$##' | head -n 10", verify: "", undo: "" });
      if (cause.id === "git-identity") F.push({ level: "reconfigure", title: "Set your name and email", changes: "Writes user.name and user.email to ~/.gitconfig. They appear in your commits.", why: "Git records who made each commit.", risk: "low", perms: "none", cmd: "", manual: "In Termux run: git config --global user.name \"Your Name\" and git config --global user.email \"you@example.com\"", verify: "git config --get user.email", undo: "git config --global --unset user.name; git config --global --unset user.email" });
      if (cause.id === "git-conflict") F.push({ level: "inspect", title: "List the conflicting files", changes: "Nothing. It only lists.", why: "Each has <<<<<<< and >>>>>>> markers around the lines to decide. Edit, then git add the file.", risk: "none", perms: "none", cmd: "git diff --name-only --diff-filter=U\ngit diff --diff-filter=U | grep -n -m 10 -E '^[+ ]*(<<<<<<<|>>>>>>>)'", undo: "" }, { level: "reconfigure", title: "Abort the merge", changes: "Returns the repository to the state before the merge or rebase began. Conflict edits made since are lost.", why: "To start over, or to leave things as they were.", risk: "medium", perms: "none", cmd: "git merge --abort 2>/dev/null || git rebase --abort", verify: "git diff --name-only --diff-filter=U | grep -c . | grep -qx 0", undo: "Not possible. Run the merge again." });
      if (cause.id === "git-rejected") F.push({ level: "reconfigure", title: "Take the remote's commits, then push", changes: "Fetches the remote's commits and replays yours on top of them. Your commits get new IDs.", why: "The remote accepts a push only when it continues its own history.", risk: "medium", perms: "internet", cmd: "git pull --rebase origin " + br + again(c), undo: "git reset --hard ORIG_HEAD (right after, before anything else)" }, { level: "advanced", title: "Overwrite the remote", changes: "Replaces the remote branch with yours. Commits that exist only on the remote are deleted for everyone.", why: "Only when you are sure the remote's commits are not wanted (a fresh repository with only a README, for example).", risk: "high", perms: "internet", cmd: "git push --force-with-lease origin " + br, verify: "", undo: "Not possible from this phone." });
      if (cause.id === "git-dirty") F.push({ level: "repair", title: "Set your changes aside", changes: "Stores your uncommitted changes in git's stash and cleans the working files. Nothing is lost.", why: "The operation can then run; the changes come back with one command.", risk: "low", perms: "none", cmd: "git stash push -u -m 'before: " + (c.cmd || "operation").replace(/'/g, "").slice(0, 40) + "'" + again(c), undo: "git stash pop" });
      if (cause.id === "git-dubious") F.push({ level: "reconfigure", title: "Trust this repository folder", changes: "Adds this folder to git's list of safe folders in ~/.gitconfig.", why: "Git refuses repositories owned by another user unless listed.", risk: "low", perms: "none", cmd: "git config --global --add safe.directory \"$(pwd)\"" + again(c), undo: "git config --global --unset-all safe.directory" });
      if (cause.id === "git-unrelated") F.push({ level: "reconfigure", title: "Join the two histories", changes: "Merges the remote's history into yours with one merge commit.", why: "Git needs explicit permission to join histories that do not share a start.", risk: "medium", perms: "internet", cmd: "git pull origin " + br + " --allow-unrelated-histories --no-edit", undo: "git reset --hard ORIG_HEAD (right after)" });
      if (cause.id === "git-ref") F.push({ level: "inspect", title: "List branches and remotes", changes: "Nothing. It only lists.", why: "To find the real name.", risk: "none", perms: "none", cmd: "git branch -a 2>&1 | head -n 20\ngit log --oneline -n 1 2>&1", undo: "" });
      return F;
    } });

  D.register({ id: "crash", name: "Crash", layer: "surface",
    signs: [{ kind: "segv", w: 4, re: /Segmentation fault|SIGSEGV|signal 11/ }, { kind: "ill", w: 4, re: /Illegal instruction|SIGILL/ }, { kind: "abort", w: 3, re: /(?:^|\n)Aborted|SIGABRT|died of signal (?:6|11)\b|terminate called|core dumped|stack smashing detected|double free|free\(\): invalid|Assertion [^\n]* failed|panicked at|Fatal Python error|fatal signal/i }, { kind: "bus", w: 4, re: /Bus error|SIGBUS/ },
      { kind: "link", w: 4, re: /CANNOT LINK EXECUTABLE|cannot locate symbol "([^"]+)"|dlopen failed/ },
      { kind: "exception", w: 3, re: /Traceback \(most recent call last\)|Uncaught \w*(?:Error|Exception)|UnhandledPromiseRejection|Exception in thread "|\n[^\S\n]+at [\w.$<>]+ \([^)\n]*:\d+:\d+\)/,
        when: function (s) { return !/ModuleNotFoundError|ImportError|PermissionError|FileNotFoundError|MemoryError|ConnectionError|TimeoutError|SSLError|OSError|IOError|Errno \d+|WinError|SyntaxError|IndentationError|TabError|JSONDecodeError|YAMLError|yaml\.|Cannot find module|ENOENT|EACCES|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|UnsupportedClassVersionError|No space left|YAML|yaml|TOML|toml|gguf|GGUF|tokenizer|llama|ggml|ERESOLVE|ResolutionImpossible|externally-managed|ENOSPC|no space left|ENOMEM/.test(s.out || ""); } }],
    also: function (s) { return /SIG(SEGV|ILL|ABRT|BUS)/.test(s.signal || "") && !/Segmentation|Illegal|Aborted|Bus error/.test(s.out) ? { w: 3, kind: s.signal === "SIGILL" ? "ill" : s.signal === "SIGSEGV" ? "segv" : "abort", line: "exit " + s.exit + " (" + s.signal + ")" } : null; },
    checks: function (c) {
      var t = c.tool, L = [];
      if (toolOk(t)) { L.push(ck("cr.path", "The program '" + t + "' is found", "command -v " + t + " || ls " + q(c.cmd.split(/\s+/)[0]), has));
        L.push(ck("cr.libs", "All libraries it needs are present", "p=$(command -v " + t + " || echo " + q(c.cmd.split(/\s+/)[0]) + "); ldd \"$p\" 2>&1 | grep -c 'not found'", function (o) { var n = parseInt(o, 10); return isNaN(n) ? "unknown" : { result: n === 0 ? "pass" : "fail", note: n ? n + " libraries not found" : "" }; }));
        L.push(ck("cr.pkg", "It comes from a Termux package", "p=$(command -v " + t + "); [ -n \"$p\" ] && dpkg -S \"$p\" 2>/dev/null | head -n 1", function (o, rc) { return rc === 0 && String(o).trim() ? { result: "pass", note: String(o).split(":")[0] } : { result: "fail", note: "built or downloaded by hand" }; })); }
      L.push(ck("cr.upg", "Installed packages are up to date", "apt list --upgradable 2>/dev/null | grep -c upgradable", function (o) { var n = parseInt(o, 10); return isNaN(n) ? "unknown" : { result: n === 0 ? "pass" : "fail", note: n + " packages have a newer version" }; }));
      L.push(MEMORY);
      if (c.kind("crash", "ill")) L.push(ck("cr.cpu", "The CPU's features are readable", "grep -m1 -i 'Features' /proc/cpuinfo | cut -c1-200", has));
      return L;
    },
    causes: function (c) {
      var R = [];
      if (c.kind("crash", "link") || c.is("cr.libs", "fail")) R.push({ id: "crash-libs", confidence: c.is("cr.libs", "fail") ? "high" : "medium", text: "The program cannot be loaded: a library it was built against is missing or has changed" + (c.is("cr.upg", "fail") ? ". " + c.check("cr.upg").note + ", which points to a half-finished upgrade." : "."), evidence: [line(c, "crash", "link"), chk(c, "cr.libs"), chk(c, "cr.upg")] });
      if (c.kind("crash", "ill")) R.push({ id: "crash-ill", confidence: "medium", text: "The program used a processor instruction this phone's CPU does not have. It was built for a different or newer CPU (for example with -march=native on another machine).", evidence: [line(c, "crash", "ill"), chk(c, "cr.cpu"), chk(c, "cr.pkg")] });
      if (c.kind("crash", "exception") && !R.length) {
        var ex = (c.body.match(/(?:^|\n)[^\S\n]*((?:\w+\.)*\w*(?:Error|Exception)\b[^\n]*)\s*(?:\nexit -?\d+)?\s*$/) || c.body.match(/(?:^|\n)[^\S\n]*((?:\w+\.)*\w*(?:Error|Exception):[^\n]*)/) || [])[1] || "";
        var at = c.body.match(/File "([^"]+)", line (\d+)(?![\s\S]*File ")/) || c.body.match(/\(([^\s()]+\.(?:js|mjs|ts)):(\d+):\d+\)/);
        R.push({ id: "crash-exception", confidence: "high", stated: true, text: "The program stopped on an error in its own code" + (ex ? ": " + ex.trim().slice(0, 160) : "") + (at ? " (" + at[1] + ", line " + at[2] + ")" : "") + ". Nothing on the phone is broken; the code or its input needs a fix.", evidence: [line(c, "crash", "exception")] });
      }
      if ((c.kind("crash", "segv") || c.kind("crash", "abort") || c.kind("crash", "bus")) && !R.length) {
        if (c.is("f.memory", "fail")) R.push({ id: "crash-mem", confidence: "medium", text: "The program crashed while memory was very low (" + c.check("f.memory").note + "); many programs crash instead of reporting that.", evidence: [line(c, "crash", "segv") || line(c, "crash", "abort"), chk(c, "f.memory")] });
        if (c.is("cr.upg", "fail") && c.is("cr.pkg", "pass")) R.push({ id: "crash-upgrade", confidence: "medium", text: "The program is a Termux package and " + c.check("cr.upg").note + ": it may be running against libraries of another version.", evidence: [line(c, "crash", "segv") || line(c, "crash", "abort"), chk(c, "cr.pkg"), chk(c, "cr.upg")] });
        R.push({ id: "crash-bug", confidence: "low", text: "The program crashed in its own code. The checks found nothing wrong around it, so this is most likely a bug in the program or in its input; it cannot be confirmed without a debugger trace.", evidence: [line(c, "crash", "segv") || line(c, "crash", "abort") || line(c, "crash", "bus"), chk(c, "cr.libs")] });
      }
      return R;
    },
    fixes: function (c, cause) {
      var t = c.tool, F = [];
      if (cause.id === "crash-libs") { F.push({ level: "inspect", title: "List the libraries it asks for", changes: "Nothing. It only reads the program file.", why: "The names tell which package to install or upgrade (readelf reads the file; ldd would start the program's loader).", risk: "none", perms: "none", cmd: "p=$(command -v " + t + " || echo " + q(c.cmd.split(/\s+/)[0]) + "); readelf -d -- \"$p\" 2>&1 | grep -E 'NEEDED|RUNPATH|RPATH' | head -n 20", undo: "" });
        F.push({ level: "reconfigure", title: "Finish the upgrade", changes: "Upgrades every installed package to the catalog's version.", why: "Termux packages are built against each other; a partial upgrade leaves programs without their libraries.", risk: "medium", perms: "internet", cmd: "pkg upgrade -y" + again(c), undo: "Not possible from the catalog." }); }
      if (cause.id === "crash-upgrade") F.push({ level: "reconfigure", title: "Finish the upgrade", changes: "Upgrades every installed package to the catalog's version.", why: "A program and its libraries must come from the same package set.", risk: "medium", perms: "internet", cmd: "pkg upgrade -y" + again(c), undo: "Not possible from the catalog." });
      if (cause.id === "crash-ill") F.push({ level: "inspect", title: "Show the CPU and where the program came from", changes: "Nothing. It only prints.", why: "A Termux package fits this CPU; a hand-made or downloaded build may not.", risk: "none", perms: "none", cmd: "grep -m1 -i 'Features' /proc/cpuinfo\np=$(command -v " + t + "); dpkg -S -- \"$p\" 2>/dev/null || echo \"$p is not from a Termux package: rebuild it on this phone without -march=native\"", undo: "" });
      if (cause.id === "crash-exception") {
        var at2 = c.body.match(/File "([^"]+)", line (\d+)(?![\s\S]*File ")/) || c.body.match(/\(([^\s()]+\.(?:js|mjs|ts)):(\d+):\d+\)/);
        if (at2 && !/^<|^\/usr\/lib|site-packages|node_modules|\$PREFIX/.test(at2[1])) F.push({ level: "inspect", title: "Show the line that failed", changes: "Nothing. It only prints.", why: "The last line of the trace in your own file is where to look first.", risk: "none", perms: "none", cmd: "n=" + Number(at2[2]) + "; f=" + q(at2[1]) + "; sed -n \"$((n>3?n-3:1)),$((n+3))p\" -- \"$f\" | cat -n", undo: "" });
        F.push({ level: "inspect", title: "Check the code", changes: "Nothing. Paste the file into Diagnose; it is checked as code, not run.", why: "The code check names known mistakes with their line, using the real tools when they are installed.", risk: "none", perms: "none", cmd: "", manual: "Open Diagnose, paste the file's code, and read the findings.", verify: "", undo: "" });
      }
      if (cause.id === "crash-bug" || cause.id === "crash-mem") F.push({ level: "inspect", title: "Run it under the debugger", changes: "Nothing on the phone. It runs your command once more under lldb and prints where it crashed.", why: "The backtrace names the function that crashed; that is what a bug report needs.", risk: "none", perms: "none", cmd: "command -v lldb >/dev/null || { echo \"The debugger is not installed: pkg install lldb\"; exit 0; }\nlldb -b -o run -o bt -- " + c.cmd + " 2>&1 | tail -n 25", undo: "" });
      return F;
    } });

  D.register({ id: "model", name: "Model loading", layer: "surface",
    signs: [{ kind: "load", w: 4, re: /failed to load model|error loading model|unable to load model|llama_model_load|failed to open GGUF|invalid magic|not a valid GGUF|unknown model architecture|invalid gguf type|unsupported model format|pre-tokenizer was not recognized|hf-to-gguf|convert_hf_to_gguf/i }, { kind: "ctx", w: 3, re: /context size|n_ctx|exceeds? (?:the )?context|requires flash_attn|KV cache/ },
      { kind: "gpu", w: 4, re: /ggml_vulkan: No devices found|ErrorIncompatibleDriver|failed to initialize Vulkan|vkCreateInstance failed|ErrorOutOfDeviceMemory|ggml_vulkan.*(?:failed|error)/i }],
    also: function (s, body) { return /llama-(?:server|cli|bench)/.test(s.cmd) && s.exit ? { w: 2, kind: "context", line: "the command runs llama.cpp" } : null; },
    checks: function (c) {
      var m = (c.cmd.match(/(?:-m|--model)\s+("[^"]+"|'[^']+'|\S+)/) || [])[1] || (c.body.match(/(?<![^\s'"])([^\s'"]+\.gguf)/) || [])[1] || ""; m = m.replace(/^["']|["']$/g, "");
      var L = [ck("mo.bin", "llama.cpp is installed", "command -v llama-server || command -v llama-cli", has)];
      if (m && safePath(m)) { L.push(ck("mo.file", "The model file exists", "ls -L " + q(m), has));
        L.push(ck("mo.magic", "It is a GGUF file", "head -c 4 " + q(m), function (o, rc) { return rc !== 0 ? "unknown" : { result: /^GGUF/.test(o) ? "pass" : "fail", note: /^GGUF/.test(o) ? "" : "it starts with '" + String(o).replace(/[^\x20-\x7e]/g, "?").slice(0, 8) + "'" }; }));
        L.push(ck("mo.fits", "The model fits in free memory", "stat -L -c %s " + q(m) + " 2>/dev/null || ls -lL " + q(m) + " | awk '{print $5}'", function (o, rc, s) { var b = parseInt(o, 10), a = s.facts.memAvailKb; if (isNaN(b) || a == null) return "unknown"; var kb = Math.round(b / 1024); return { result: kb * 1.1 < a ? "pass" : "fail", note: "model " + mb(kb) + ", free memory " + mb(a) }; })); }
      L.push(MEMORY);
      if (c.kind("model", "gpu")) L.push(ck("mo.vk", "A Vulkan driver answers", "command -v vulkaninfo >/dev/null && vulkaninfo --summary 2>&1 | grep -m1 -i 'deviceName'", has));
      return L;
    },
    causes: function (c) {
      var R = [];
      if (c.is("mo.bin", "fail")) R.push({ id: "model-nobin", confidence: "high", text: "llama.cpp is not installed.", evidence: [chk(c, "mo.bin")] });
      if (c.is("mo.file", "fail")) R.push({ id: "model-nofile", confidence: "high", text: "The model file is not at the path given.", evidence: [line(c, "model", "load"), chk(c, "mo.file")] });
      else if (c.is("mo.magic", "fail")) R.push({ id: "model-notgguf", confidence: "high", text: "The file is not a GGUF model (" + c.check("mo.magic").note + "): the download is incomplete, or it is another format or an error page.", evidence: [line(c, "model", "load"), chk(c, "mo.magic")] });
      else if (c.is("mo.fits", "fail")) R.push({ id: "model-toobig", confidence: "high", text: "The model does not fit in free memory (" + c.check("mo.fits").note + ").", evidence: [line(c, "model", "load") || line(c, "model", "ctx"), chk(c, "mo.fits")] });
      if (c.kind("model", "gpu")) R.push({ id: "model-gpu", confidence: c.is("mo.vk", "fail") ? "high" : "medium", text: /OutOfDeviceMemory/.test(c.body) ? "The GPU ran out of memory for the layers given to it." : "llama.cpp cannot use the GPU through Vulkan" + (c.is("mo.vk", "fail") ? ": no Vulkan driver answers in Termux." : "."), evidence: [line(c, "model", "gpu"), chk(c, "mo.vk")] });
      if (c.kind("model", "ctx") && !R.length) R.push({ id: "model-ctx", confidence: "medium", text: /flash_attn/.test(c.body) ? "A quantized KV cache needs flash attention switched on." : "The context size asked for does not fit the model or the memory.", evidence: [line(c, "model", "ctx"), chk(c, "f.memory")] });
      if (!R.length && c.kind("model", "load")) R.push({ id: "model-unknown", confidence: "low", text: "The model did not load; the file exists, is a GGUF and fits in memory, so the reason is in llama.cpp's own message above the last line.", evidence: [line(c, "model", "load"), chk(c, "mo.file"), chk(c, "mo.magic"), chk(c, "mo.fits")] });
      return R;
    },
    fixes: function (c, cause) {
      var F = [];
      if (cause.id === "model-nobin") F.push({ level: "repair", title: "Install llama.cpp", changes: "Adds the package 'llama-cpp' to Termux.", why: "It is the program that runs GGUF models.", risk: "low", perms: "internet", cmd: "pkg install -y llama-cpp" + again(c), undo: "pkg uninstall -y llama-cpp" });
      if (cause.id === "model-nofile" || cause.id === "model-notgguf" || cause.id === "model-unknown") F.push({ level: "inspect", title: "List the models on this phone", changes: "Nothing. It only lists.", why: "To see the real paths and sizes.", risk: "none", perms: "none", cmd: "ls -lh ~/models 2>/dev/null || echo 'No ~/models folder.'\nfind \"$HOME\" -maxdepth 4 -name '*.gguf' -size +1M 2>/dev/null | head -n 20", undo: "" });
      if (cause.id === "model-toobig" || cause.id === "model-ctx") { var ctxN = (c.cmd.match(/\s(?:-c|--ctx-size)\s+(\d+)/) || [])[1], smaller = ctxN ? Math.max(1024, Math.floor(Number(ctxN) / 2)) : 4096;
        if (/flash_attn/.test(c.body)) F.push({ level: "repair", title: "Turn on flash attention", changes: "Nothing on the phone. It runs the same command with -fa on.", why: "A q8_0 or q4_0 KV cache works only with flash attention.", risk: "low", perms: "none", cmd: c.cmd.replace(/\s(-fa|--flash-attn)\s+\S+/, "") + " -fa on", verify: "", undo: "Not needed." });
        else if (c.cmd) F.push({ level: "repair", title: "Run with a smaller context", changes: "Nothing on the phone. It runs the same command with context " + smaller + (/-ctk/.test(c.cmd) ? "" : " and a q8_0 KV cache") + ".", why: "It is the smallest change that lowers memory use. If the model file itself is bigger than free memory, only a smaller quantisation helps.", risk: "low", perms: "none", cmd: (ctxN ? c.cmd.replace(/(\s(?:-c|--ctx-size)\s+)\d+/, "$1" + smaller) : c.cmd + " -c " + smaller) + (/-ctk/.test(c.cmd) ? "" : " -ctk q8_0 -ctv q8_0 -fa on"), verify: "", undo: "Not needed." }); }
      if (cause.id === "model-gpu") { F.push({ level: "inspect", title: "Show what the GPU reports", changes: "Nothing. It only prints.", why: "To see whether Vulkan works in Termux at all.", risk: "none", perms: "none", cmd: "command -v vulkaninfo >/dev/null && vulkaninfo --summary 2>&1 | head -n 20 || echo \"vulkaninfo is not installed: pkg install vulkan-tools\"", undo: "" });
        if (c.cmd) F.push({ level: "repair", title: "Run on the CPU", changes: "Nothing on the phone. It runs the same command with no layers on the GPU (-ngl 0).", why: "The CPU path does not depend on the GPU driver.", risk: "low", perms: "none", cmd: (/\s(?:-ngl|--n-gpu-layers)\s+\d+/.test(c.cmd) ? c.cmd.replace(/(\s(?:-ngl|--n-gpu-layers)\s+)\d+/, "$10") : c.cmd + " -ngl 0"), verify: "", undo: "Not needed." });
        F.push({ level: "reconfigure", title: "Install the Android Vulkan loader", changes: "Adds 'vulkan-loader-android' and 'vulkan-tools' to Termux.", why: "llama.cpp reaches the phone's GPU driver through it.", risk: "low", perms: "internet", cmd: "pkg install -y vulkan-loader-android vulkan-tools\nvulkaninfo --summary 2>&1 | head -n 12", verify: "vulkaninfo --summary 2>&1 | grep -qi deviceName", undo: "pkg uninstall -y vulkan-loader-android" }); }
      return F;
    } });

  /* ---------- causes added after testing against four independently collected sets of real failures (2026-11-15) ----------
     Each extension adds causes to a method; its fixes either replace the method's own (for its new causes) or are added to them. */
  function extend(id, more) {
    var f = D.family(id); if (!f) return; var c0 = f.causes, x0 = f.fixes;
    f.causes = function (c) { return (more.causes(c) || []).concat(c0 ? (c0(c) || []) : []); };
    f.fixes = function (c, cause) { var own = more.fixes ? more.fixes(c, cause) : null, base = x0 ? (x0(c, cause) || []) : [];
      return own && own.only ? own.list : base.concat(own || []); };
  }
  var only = function (list) { return { only: true, list: list }; };

  extend("missing", {
    causes: function (c) { var k = c.kind("missing", "linuxpath"); if (!k) return [];
      if (/\bproot\b|proot-distro|\bpd\s+(?:sh|login)/.test(c.cmd + "\n" + c.body)) return [{ id: "mi-proot-preload", confidence: "medium", text: "Inside proot, Termux's helper for Linux paths (termux-exec, loaded through LD_PRELOAD) gets in the way of proot's own path translation.", evidence: [line(c, "missing", "linuxpath")] }];
      var p = c.cap("missing", "linuxpath") || "/bin/sh";
      return [{ id: "mi-linuxpath", confidence: "high", stated: true, text: "The command calls " + p + ", which does not exist in Termux. Termux keeps its programs under $PREFIX/bin, not in /bin or /usr/bin, so scripts and Makefiles written for Linux name a path that is not there.", evidence: [line(c, "missing", "linuxpath")] }]; },
    fixes: function (c, cause) {
      if (cause.id === "mi-proot-preload") return only([{ level: "repair", title: "Run proot without termux-exec", changes: "Nothing on the phone. It runs your command with LD_PRELOAD unset for that one run.", why: "proot translates paths itself; termux-exec doing it as well confuses it.", risk: "low", perms: "none", cmd: "env -u LD_PRELOAD " + (c.cmd || "proot-distro login ubuntu"), verify: "", undo: "Not needed: nothing was changed." }]);
      if (cause.id !== "mi-linuxpath") return null;
      var F = [], script = (c.cmd.match(/^\s*(?:bash\s+|sh\s+)?(\.{0,2}\/[^\s]+|[\w.\/-]+\.(?:sh|py|pl))\b/) || [])[1];
      if (/^\s*make\b/.test(c.cmd)) F.push({ level: "repair", title: "Tell make which shell to use", changes: "Nothing on the phone. It runs make with Termux's bash.", why: "The Makefile names /bin/bash; this points it to the one Termux has.", risk: "low", perms: "none", cmd: c.cmd.replace(/^\s*make\b/, "make SHELL=$PREFIX/bin/bash"), verify: "", undo: "Not needed: nothing was changed." });
      if (script) { F.push({ level: "inspect", title: "Show the script's first line", changes: "Nothing. It only prints.", why: "The first line (#!) names the program that runs the script.", risk: "none", perms: "none", cmd: "head -n 1 " + q(script), undo: "" });
        F.push({ level: "repair", title: "Point the script to Termux's programs", changes: "Rewrites the first line of " + script + " to Termux's path.", why: "termux-fix-shebang does exactly this, for /bin/sh, /bin/bash and /usr/bin/env.", risk: "low", perms: "none", cmd: "termux-fix-shebang " + q(script) + again(c), undo: "Change the first line back by hand." }); }
      F.push({ level: "reconfigure", title: "Install termux-exec", changes: "Adds the package 'termux-exec', which lets programs find /bin/sh and /usr/bin/env.", why: "It maps those Linux paths to Termux's for every program started afterwards.", risk: "low", perms: "internet", cmd: "pkg install -y termux-exec" + again(c), undo: "pkg uninstall termux-exec" });
      return only(F); }
  });
  extend("version", {
    causes: function (c) { var R = [];
      if (c.kind("version", "oldruntime")) R.push({ id: "ver-oldruntime", confidence: "high", stated: true, text: "The error is inside an installed tool's own code, not in your files: that tool uses syntax the installed " + (/site-packages|dist-packages/.test(c.body) ? "Python" : "Node.js") + " is too old for.", evidence: [line(c, "version", "oldruntime")] });
      if (c.kind("version", "deps")) R.push({ id: "ver-deps", confidence: "high", stated: true, text: "Two parts of the project ask for versions of a package that cannot both be met. Nothing on the phone is broken: the versions written in the project have to be brought together.", evidence: [line(c, "version", "deps")] });
      if (c.kind("version", "tooling")) R.push(/adb/.test(c.body) ? { id: "ver-adb", confidence: "high", stated: true, text: "Two different copies of adb are installed; each one stops the other's server.", evidence: [line(c, "version", "tooling")] }
        : { id: "ver-gyp-python", confidence: "high", stated: true, text: "node-gyp found a Python version it does not support.", evidence: [line(c, "version", "tooling")] });
      return R; },
    fixes: function (c, cause) {
      if (cause.id === "ver-deps") { var npm = /\bnpm\b|ERESOLVE|ETARGET/.test(c.cmd + c.body), pip = /\bpip\b|ResolutionImpossible/.test(c.cmd + c.body);
        return only([npm || pip ? { level: "inspect", title: "Show which packages disagree", changes: "Nothing. It only prints.", why: "The conflict names two requirements; one of them has to give way.", risk: "none", perms: "none", cmd: npm ? "npm ls --all 2>&1 | grep -iE 'invalid|peer|ERESOLVE|UNMET' | head -n 20" : "pip check", undo: "" }
          : { level: "advanced", title: "Show which packages disagree", changes: GRADLE_RUNS, why: "The conflict names two requirements; one of them has to give way.", risk: "low", perms: "none", cmd: "./gradlew dependencies 2>&1 | grep -iE 'FAILED|->' | head -n 30", undo: "" },
          { level: "reconfigure", title: "Loosen one of the pins", changes: "The version written in your project file (package.json, requirements.txt or build.gradle).", why: "A pinned version that another package cannot use is the usual cause.", risk: "low", perms: "none", cmd: "", manual: npm ? "Change the version named in the conflict in package.json to one the other package accepts, then run npm install. --legacy-peer-deps only hides the conflict." : "Change the pinned version named in the conflict to one the other package accepts, then install again.", verify: c.cmd || "", undo: "Put the old version back." }]); }
      if (cause.id === "ver-oldruntime") { var py = /site-packages|dist-packages/.test(c.body);
        return only([{ level: "inspect", title: "Show the installed version", changes: "Nothing. It only prints.", why: "Compare it with the version the tool requires.", risk: "none", perms: "none", cmd: py ? "python --version" : "node --version; npm --version", undo: "" },
          { level: "repair", title: "Upgrade " + (py ? "Python" : "Node.js"), changes: "Installs the current " + (py ? "python" : "nodejs") + " package.", why: "The tool was written for a newer version.", risk: "medium", perms: "internet", cmd: "pkg install -y " + (py ? "python" : "nodejs") + again(c), undo: "Not possible: packages are not downgraded." }]); }
      if (cause.id === "ver-adb") return only([{ level: "inspect", title: "List every adb on this phone", changes: "Nothing. It only prints.", why: "The one that is not Termux's should be removed from PATH.", risk: "none", perms: "none", cmd: "which -a adb; adb version", undo: "" }]);
      if (cause.id === "ver-gyp-python") return only([{ level: "reconfigure", title: "Tell npm which Python to use", changes: "npm's setting 'python'.", why: "node-gyp uses the Python npm names.", risk: "low", perms: "none", cmd: "npm config set python \"$(command -v python3 || command -v python)\"" + again(c), undo: "npm config delete python" }]);
      return null; }
  });
  extend("config", {
    causes: function (c) { var R = [];
      if (c.kind("config", "managed")) R.push({ id: "cfg-managed", confidence: "high", stated: true, text: "This Python is managed by the system's package manager, so pip refuses to change it (that protects the system's own packages).", evidence: [line(c, "config", "managed")] });
      if (c.kind("config", "sdk")) R.push({ id: "cfg-sdk-license", confidence: "high", stated: true, text: "The Android SDK licences were not accepted in the SDK folder this build uses.", evidence: [line(c, "config", "sdk")] });
      return R; },
    fixes: function (c, cause) {
      if (cause.id === "cfg-managed") return only([{ level: "repair", title: "Use a virtual environment", changes: "Creates ~/.venv and installs into it; the system's Python stays as it is.", why: "A virtual environment belongs to you, so pip may change it.", risk: "low", perms: "internet", cmd: "python -m venv ~/.venv && . ~/.venv/bin/activate" + (c.cmd ? "\n" + c.cmd : ""), undo: "rm -rf ~/.venv" }]);
      if (cause.id === "cfg-sdk-license") return only([{ level: "reconfigure", title: "Accept the SDK licences", changes: "Writes the licence files into the SDK folder.", why: "Gradle downloads SDK parts only after the licences are accepted.", risk: "low", perms: "none", cmd: "yes | sdkmanager --licenses", verify: c.cmd || "", undo: "" }]);
      return null; }
  });
  extend("auth", {
    causes: function (c) { return c.kind("auth", "adb") ? [{ id: "auth-adb", confidence: "high", stated: true, text: "The phone has not approved this debugging connection yet (or the approval was revoked).", evidence: [line(c, "auth", "adb")] }] : []; },
    fixes: function (c, cause) { return cause.id === "auth-adb" ? only([{ level: "reconfigure", title: "Approve debugging again", changes: "Restarts adb and asks the phone for approval.", why: "adb works only after the phone accepts its key.", risk: "low", perms: "Android prompt (you confirm it)", cmd: "adb kill-server && adb start-server && adb devices", manual: "If no prompt appears: Developer options > Revoke USB debugging authorisations, reconnect, and accept the prompt.", undo: "" }]) : null; }
  });
  extend("compile", {
    causes: function (c) { return c.kind("compile", "android") ? [{ id: "comp-android-deps", confidence: "high", stated: true, text: "Two libraries bring the same classes or conflicting manifest values into the app. Their versions have to be aligned.", evidence: [line(c, "compile", "android")] }] : []; },
    fixes: function (c, cause) { return cause.id === "comp-android-deps" ? only([{ level: "advanced", title: "Show the dependency tree", changes: GRADLE_RUNS, why: "It shows which two dependencies bring the same thing.", risk: "low", perms: "none", cmd: "./gradlew app:dependencies 2>&1 | head -n 80", undo: "" }]) : null; }
  });
  extend("space", {
    causes: function () { return []; },
    fixes: function (c, cause) {
      if (cause.id === "space-watchers") return only([{ level: "inspect", title: "Show the watcher limit", changes: "Nothing. It only prints.", why: "Android sets the limit; apps cannot raise it without root.", risk: "none", perms: "none", cmd: "cat /proc/sys/fs/inotify/max_user_watches", undo: "" },
        { level: "repair", title: "Watch by polling instead", changes: "Nothing on the phone. It runs your command with polling instead of file watchers.", why: "Polling needs no watcher slots; most dev servers support it.", risk: "low", perms: "none", cmd: "CHOKIDAR_USEPOLLING=1 WATCHPACK_POLLING=true " + (c.cmd || ""), verify: "", undo: "Not needed: nothing was changed." }]);
      if (/\bpip3?\b|\bnpm\b/.test(c.cmd)) return [{ level: "repair", title: "Unpack in a folder with room", changes: "Nothing on the phone. It runs your command with its temporary folder in home.", why: "Large installs unpack in the temporary folder first; when that one is small, the install fails although home has space.", risk: "low", perms: "none", cmd: "mkdir -p ~/tmp && TMPDIR=~/tmp " + c.cmd, verify: "", undo: "rm -rf ~/tmp" }];
      return null; }
  });
})(typeof window !== "undefined" ? window : globalThis);
