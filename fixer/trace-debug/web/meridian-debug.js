/* Meridian Debug: the debugger engine of Parallel. No DOM, no bridges, and it runs nothing itself.
   It builds the exact shell scripts a debug session runs in Termux and reads what the real tools print:
   pdb (Python), node inspect (JavaScript), lldb or gdb (C and C++). The page shows every script before it becomes a job.

   A live session (needs Meridian Core, because it takes more than one job at a time):
     session   one long job (sessionScript). It checks the tools, makes a private folder under Termux's home
               ($HOME/.meridian-debug/<id>, mode 700), creates a named pipe "in" and a log "out" there, and starts the
               debugger in its own process group, reading the pipe and writing the log. Its own output is only a few
               control lines (tool found, ready, why it ended). It ends the debugger and removes the folder when it ends
               for any reason: Stop, cancel, an idle timeout, too much output, or the debugger exiting.
     action    one short job per thing the user does (actionScript). It writes debugger commands into the pipe, waits for
               the debugger's answer in the log, and prints only that answer, cut to under 30 000 bytes with its end
               kept. Core keeps only the last 40 000 characters of a job's output, so the answer is never read from the
               session job, and what must not be lost (where to resume, the stack, the variables) is at the two ends.
     markers   each answer is cut into parts by lines the debugger itself echoes (__MD<key>:<n>:<part>__). The key is
               random per session, so text printed by the user's program cannot pass for a marker.
     pause     pauseScript interrupts a running program (a signal, or node's own pause command).
     stop      stopScript, or cancelling the session job: both end the whole process group and remove the folder.

   Without Core there is one job slot, so there is no stepping: snapshotScript runs the program once to a line, prints
   the call stack and the local variables there, and quits. Same folder, same cleanup.

   Record shapes:
     Session { id, key, lang, tool (null for C until the session says which one it found), file, cwd, base, source,
               breakpoints [ { file, line | func, id, state ("set"|"moved"|"refused"), note } ], seq, pending {n: Action},
               launched, ended, view }
     View    { status ("starting"|"paused"|"fault"|"running"|"finished"|"stopped"|"killed"|"failed"), note,
               file, line, func, stack [ { file, line, func, lib } ], locals [ { name, value, type } ], localsOf,
               evals [ { expr, value } ], output, cut }
     Action  { n, kind, script, shown [debugger commands, for the bubble], purpose } */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("debug", function () { return window.MeridianDebug; });
(function (W) {
  "use strict";

  var LIMIT = 2;                      /* debug sessions at once; separate from the Console's limit */
  var HOME_DIR = ".meridian-debug";   /* under Termux's $HOME */
  var IDLE_SECS = 900;                /* a session with no action for this long ends itself */
  var WAIT_SECS = 20;                 /* how long one action job waits for the program to stop before it reports "running" */
  var SNAPSHOT_SECS = 60;             /* the longest the one-pass run may take */
  var FLOOD_BYTES = 67108864;         /* a session whose log grows past this is ended */
  var LINE_BYTES = 2000, HEAD_LINES = 40, TAIL_LINES = 220;   /* the size of one answer, in lines */
  var ANSWER_BYTES = 30000, ANSWER_HEAD = 5000, ANSWER_TAIL = 22000;   /* and in bytes: Core's job channel keeps the last 40 000 characters */
  var MAX_BREAKPOINTS = 40, MAX_OUTPUT = 60000;
  var STOPPED_BY_ANDROID = "Android stopped the session";
  var ANDROID_HINT = "Android's background-process limit ended the debugger. This is the system ending background work, not a crash of your program.";

  var LANGS = {
    python:     { exts: ["py"], label: "Python" },
    javascript: { exts: ["js", "mjs", "cjs"], label: "JavaScript" },
    c:          { exts: ["c"], label: "C" },
    cpp:        { exts: ["cc", "cpp", "cxx"], label: "C++" }
  };
  /* The programs each language needs and the Termux package of each. */
  var TOOLS = {
    pdb:   { bins: ["python3", "python"], pkg: "python", name: "pdb", sync: true },
    node:  { bins: ["node"], pkg: "nodejs", name: "node inspect", sync: false },
    lldb:  { bins: ["lldb"], pkg: "lldb", name: "lldb", sync: false },
    gdb:   { bins: ["gdb"], pkg: "gdb", name: "gdb", sync: true },
    clang: { bins: ["clang"], pkg: "clang", name: "clang" }
  };
  /* What the log shows when a debugger is ready for input, when the program has stopped, and when it has ended.
     node inspect and lldb do not wait for the program before they read the next command (and lldb throws away what it
     is sent while the program runs), so for them a step is written in two parts: the step, then, once the log shows the
     stop, the questions about the new state. pdb and gdb read the next command only after the program has stopped. */
  var SEES = {
    pdb:  { ready: "\\(Pdb\\) " },
    node: { ready: "Break on start in ", stop: "^([[:cntrl:]]|debug> )*([A-Za-z][A-Za-z ]* in .+:[0-9]+$|< Waiting for the debugger to disconnect)", end: "< Waiting for the debugger to disconnect" },
    lldb: { ready: "Current executable set", stop: "^Process [0-9]+ (stopped|exited)", end: "^Process [0-9]+ exited" },
    gdb:  { ready: "\\(gdb\\) " }
  };

  /* ---------- small helpers ---------- */
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function okId(id) { return /^[a-z0-9]{1,10}$/.test(String(id || "")); }
  function okLine(n) { n = Number(n); return n === Math.floor(n) && n >= 1 && n <= 10000000; }
  function okName(n) { return /^[A-Za-z_$][\w$.:]{0,80}$/.test(String(n || "")); }
  function okBin(b) { return /^[A-Za-z0-9_.\/+-]{1,200}$/.test(String(b || "")); }
  /* A source file the engine will debug. The shell side is quoted, so spaces, quotes and non-ASCII letters are fine.
     Line breaks and control characters are not: one line of text is one debugger command. */
  function okFile(p) { p = String(p || ""); return p.charAt(0) === "/" && p.length < 1024 && !/[\u0000-\u001f\u007f]/.test(p) && !/\/$/.test(p); }
  function dirOf(p) { var i = String(p).lastIndexOf("/"); return i <= 0 ? "/" : p.slice(0, i); }
  function baseOf(p) { var i = String(p).lastIndexOf("/"); return i < 0 ? String(p) : p.slice(i + 1); }
  function oneLine(s) { return String(s == null ? "" : s).replace(/[\r\n\u2028\u2029]+/g, " ").trim(); }
  function langOf(file) {
    var m = /\.([A-Za-z0-9+]+)$/.exec(String(file || ""));
    if (!m) return null;
    var ext = m[1].toLowerCase();
    for (var k in LANGS) if (LANGS[k].exts.indexOf(ext) >= 0) return k;
    return null;
  }
  function toolsFor(lang) {
    if (lang === "python") return { debuggers: ["pdb"], needs: [] };
    if (lang === "javascript") return { debuggers: ["node"], needs: [] };
    if (lang === "c" || lang === "cpp") return { debuggers: ["lldb", "gdb"], needs: ["clang"] };
    return null;
  }
  function randomKey() {
    var s = "";
    try { var a = new Uint8Array(4); (W.crypto || crypto).getRandomValues(a); for (var i = 0; i < a.length; i++) s += ("0" + a[i].toString(16)).slice(-2); }
    catch (e) { s = Math.floor(Math.random() * 0xffffffff).toString(16); }
    return ("00000000" + s).slice(-8);
  }

  /* ---------- what the program would do with the keyboard ---------- */
  /* A debug session has no keyboard: the debugger's own input is the pipe. A Python program that reads input would read
     the debugger's commands. This looks at the text the page has loaded and returns the reason, or ""; the session script
     checks the whole file again before it starts pdb. Neither sees input read by a module the program imports. */
  function readsInput(lang, source) {
    var src = String(source || ""), hit = null;
    if (lang === "python") {
      src = src.replace(/#.*$/gm, "");
      hit = /\b(input|raw_input)\s*\(|\bsys\s*\.\s*stdin\b|\bfileinput\b|\bgetpass\b/.exec(src);
    } else if (lang === "javascript") {
      src = src.replace(/\/\/.*$/gm, "");
      hit = /\bprocess\s*\.\s*stdin\b|require\s*\(\s*["'](node:)?readline["']\s*\)|from\s+["'](node:)?readline["']|\bprompt\s*\(/.exec(src);
    } else if (lang === "c" || lang === "cpp") {
      src = src.replace(/\/\/.*$/gm, "");
      hit = /\b(scanf|getchar|gets|getline|fgetc|getc)\s*\(|\bfgets\s*\([^;]*\bstdin\b|\bfread\s*\([^;]*\bstdin\b|\bread\s*\(\s*(0|STDIN_FILENO)\b|\b(std\s*::\s*)?cin\b/.exec(src);
    }
    if (!hit) return "";
    return "This program reads from the keyboard (" + oneLine(hit[0]).slice(0, 30) + "). A debug session has no keyboard: the debugger's own commands arrive on that input. " +
      (lang === "python" ? "Give the program its input another way (a file or fixed values), then debug it." : "Its input will be empty while it is debugged.");
  }

  /* ---------- sessions ---------- */
  function createSession(o) {
    o = o || {};
    if (!okId(o.id)) return { error: "Bad session id." };
    if (!okFile(o.file)) return { error: "The debugger needs the full path of one source file, without line breaks." };
    var lang = o.lang && LANGS[o.lang] ? o.lang : langOf(o.file);
    if (!LANGS[lang]) return { error: "The debugger handles Python (.py), JavaScript (.js, .mjs, .cjs), C (.c) and C++ (.cc, .cpp, .cxx) files." };
    if (lang === "python" && /;;|,/.test(o.file)) return { error: "pdb cannot take a path with ;; or a comma in it." };
    var tools = toolsFor(lang), tool = null;
    if (o.tool) { if (tools.debuggers.indexOf(o.tool) < 0) return { error: "That debugger does not handle " + LANGS[lang].label + "." }; tool = o.tool; }
    else if (tools.debuggers.length === 1) tool = tools.debuggers[0];
    if (o.bin && !okBin(o.bin)) return { error: "Bad tool path." };
    var src = String(o.source || ""), map = {}, all = src ? src.split(/\r?\n/) : [];
    if (all.length && all[all.length - 1] === "") all.pop();
    all.forEach(function (l, i) { map[i + 1] = l; });
    return {
      id: String(o.id), key: /^[0-9a-f]{8}$/.test(o.key || "") ? o.key : randomKey(),
      lang: lang, tool: tool, forced: !!o.tool, bin: o.bin || "", cflags: o.cflags === "-O0" ? "-O0" : "-g -O0",
      file: o.file, cwd: dirOf(o.file), base: baseOf(o.file), source: src, src: { total: all.length, map: map },
      breakpoints: [], seq: 0, pending: {}, launched: false, ended: false,
      view: { status: "starting", note: "", file: null, line: null, func: null, stack: [], locals: [], localsOf: "", evals: [], output: "", cut: 0 }
    };
  }
  function sdir(s) { return '"$HOME/' + HOME_DIR + "/" + (s.id || s) + '"'; }
  function prog(s) { return "md" + s.id; }                       /* the built program: its name is what pause signals */
  function alias(s) { return "src." + (s.lang === "cpp" ? "cpp" : "c"); }   /* C sources are built under a plain name */
  function ctl(s, word, rest) { return "__MD_" + word + "__:" + s.key + (rest == null ? "" : ":" + rest); }
  function mark(s, n, part) { return "__MD" + s.key + ":" + n + ":" + part + "__"; }
  function marker(s, n, part) {
    var tag = mark(s, n, part);
    if (s.tool === "pdb") return 'p "' + tag + '"';
    if (s.tool === "node") return 'exec "' + tag + '"';
    if (s.tool === "lldb") return "# " + tag;
    return "echo " + tag + "\\n";
  }

  /* ---------- the debugger's own words ---------- */
  var PDB_LOCALS = '!print("\\n".join("%s = %s" % (k, __import__("reprlib").repr(v)) for k, v in list(locals().items())[:80] ' +
    'if not k.startswith("__") and type(v).__name__ != "module"))';
  /* node inspect answers `exec` in the order it was asked but answers its own `bt` at once, so the stack is asked through
     exec too. It has no command that lists local variables: the engine reads candidate names from the source and asks the
     paused frame for each one; a name that is not in scope there is skipped. Values are cut short before they travel. */
  function nodeStack() {
    var out = [];
    for (var a = 1; a < 25; a += 6) out.push('exec (()=>{const o=Error.stackTraceLimit;Error.stackTraceLimit=40;const s=String(new Error().stack).split("\\n").filter(l=>!/^\\s*at eval \\(eval at /.test(l));Error.stackTraceLimit=o;' +
      'return "__MDS__"+encodeURIComponent(s.slice(' + a + ',' + (a + 6) + ').map(l=>l.slice(0,220)).join("\\n")).replace(/\'/g,"%27").slice(0,1900)})()');
    return out;
  }
  function nodeLocals(names) {
    names = (names || []).filter(function (n) { return /^[A-Za-z_$][\w$]{0,40}$/.test(n) && n !== "__mdf" && n !== "__mdo"; }).slice(0, 30);
    var out = [];
    /* three names to an answer, and each answer cut after encoding, so that every answer arrives whole */
    for (var a = 0; a < names.length || a === 0; a += 3) {
      var parts = names.slice(a, a + 3).map(function (n) { return 'try{__mdo.push("' + n + ' = "+__mdf(' + n + ',0))}catch(e){}'; });
      out.push('exec (()=>{const __mdf=(v,d)=>{try{if(v===null||v===undefined)return String(v);const t=typeof v;' +
        'if(t==="string")return JSON.stringify(v.length>80?v.slice(0,80)+"...":v);if(t==="function")return "[Function"+(v.name?" "+v.name:"")+"]";' +
        'if(t!=="object")return String(v);if(d>1)return Array.isArray(v)?"[...]":"{...}";' +
        'if(Array.isArray(v))return "["+v.slice(0,6).map(x=>__mdf(x,d+1)).join(", ")+(v.length>6?", ... "+v.length+" items":"")+"]";' +
        'const k=Object.keys(v);return "{"+k.slice(0,6).map(x=>x+": "+__mdf(v[x],d+1)).join(", ")+(k.length>6?", ... "+k.length+" keys":"")+"}"}' +
        'catch(e){return "[cannot show]"}};const __mdo=[];' + parts.join("") + 'return "__MDL__"+encodeURIComponent(__mdo.map(l=>l.slice(0,200)).join("\\n")).replace(/\'/g,"%27").slice(0,1900)})()');
    }
    return out;
  }
  /* What node printed for the questions above: strings of encoded text, each short enough to arrive whole. */
  function nodeItems(tag, lines) {
    var text = lines.join("\n"), out = [], re = new RegExp("'" + tag + "([A-Za-z0-9%\\-_.!~*()]*)'", "g"), m, any = false;
    while ((m = re.exec(text))) { any = true; if (!m[1]) continue; try { out = out.concat(decodeURIComponent(m[1].replace(/%[0-9A-Fa-f]?$/, "")).split("\n")); } catch (e) { } }
    return any ? out : null;
  }
  /* Names declared in JavaScript source: parameters, const/let/var, catch, class methods. */
  function jsNames(source) {
    var lines = String(source || "").split(/\r?\n/).slice(0, 4000), seen = Object.create(null), out = [];
    function add(n) { n = n.trim().replace(/^\.\.\./, "").replace(/(?<!\s)\s*=.*$/, ""); if (/^[A-Za-z_$][\w$]*$/.test(n) && !seen[n]) { seen[n] = 1; out.push(n); } }
    lines.forEach(function (l) {
      var m, re;
      re = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g; while ((m = re.exec(l))) add(m[1]);
      re = /\bfunction\b\s*\*?\s*[A-Za-z_$]?[\w$]*\s*\(([^)]*)\)/g; while ((m = re.exec(l))) m[1].split(",").forEach(add);
      re = /\(([^()]*)\)\s*=>/g; while ((m = re.exec(l))) m[1].split(",").forEach(add);
      re = /\b([A-Za-z_$][\w$]*)\s*=>/g; while ((m = re.exec(l))) add(m[1]);
      re = /\bcatch\s*\(\s*([A-Za-z_$][\w$]*)/g; while ((m = re.exec(l))) add(m[1]);
      m = /^\s*(?:async\s+|static\s+)*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/.exec(l);
      if (m && ["if", "for", "while", "switch", "catch", "function"].indexOf(m[1]) < 0) m[2].split(",").forEach(add);
    });
    return out;
  }

  /* node inspect knows a script by its URL, where spaces, quotes and non-ASCII letters are encoded. */
  function nodeName(s, b) { return JSON.stringify(encodeURI(baseOf(b.file === s.file || !b.file ? s.real || s.file : b.file)).replace(/[#?]/g, encodeURIComponent)); }
  function breakWords(s, b) {
    var t = s.tool, own = b.file === s.file || !b.file;
    if (b.func) {
      if (t === "pdb") return "b " + b.func;
      if (t === "node") return "sb(" + JSON.stringify(b.func + "()") + ")";
      if (t === "lldb") return "breakpoint set --name " + b.func;
      return "break " + b.func;
    }
    /* a bare line number means "in the file the program is paused in"; before the first step that is the program itself,
       under whatever name pdb gave it (a symlinked file is named by where it really is) */
    if (t === "pdb") return own && !s.real && !s.launched ? "b " + b.line : "b " + (own ? s.real || s.file : b.file) + ":" + b.line;
    /* a bare line number means "in the script the program is paused in", which needs no name at all */
    if (t === "node") return own && (!s.launched || s.view.file === s.file) ? "sb(" + b.line + ")" : "sb(" + nodeName(s, b) + ", " + b.line + ")";
    if (t === "lldb") return "breakpoint set --file " + (own ? alias(s) : JSON.stringify(baseOf(b.file))) + " --line " + b.line;
    return "break " + (own ? alias(s) : baseOf(b.file)) + ":" + b.line;
  }
  function clearWords(s, b) {
    var t = s.tool;
    if (t === "node") return b.func ? "cb(" + JSON.stringify(b.func + "()") + ")" : "cb(" + nodeName(s, b) + ", " + b.line + ")";
    if (!b.id) return null;
    if (t === "pdb") return "cl " + b.id;
    if (t === "lldb") return "breakpoint delete " + b.id;
    return "delete " + b.id;
  }
  function moveWords(s, kind) {
    var t = s.tool;
    if (kind === "continue") {
      if (!s.launched && t === "lldb") return "process launch -i /dev/null";
      if (!s.launched && t === "gdb") return "run < /dev/null";
      return t === "pdb" || t === "node" ? "c" : "continue";
    }
    if (kind === "over") return t === "pdb" || t === "node" ? "n" : "next";
    if (kind === "into") return t === "pdb" || t === "node" ? "s" : "step";
    return t === "pdb" ? "r" : t === "node" ? "o" : "finish";
  }
  function evalWords(s, expr) {
    var t = s.tool;
    if (t === "pdb") return "p " + expr;
    if (t === "node") return "exec " + expr;
    if (t === "lldb") return "expression -- " + expr;
    return "print " + expr;
  }
  function quitWords(tool) { return tool === "pdb" ? "q" : tool === "node" ? ".exit" : "quit"; }
  function report(s, n) {
    var t = s.tool, out = [marker(s, n, "stack")];
    if (t === "node") out = out.concat(nodeStack()); else out.push(t === "pdb" ? "w" : "bt 60");
    out.push(marker(s, n, "locals"));
    if (t === "pdb") out.push(PDB_LOCALS);
    else if (t === "node") out = out.concat(nodeLocals(jsNames(s.source)));
    else if (t === "lldb") out.push("frame variable");
    else { out.push("info args"); out.push("info locals"); }
    out.push(marker(s, n, "end"));
    return out;
  }
  /* What each button of a live session sends, for the bubble that starts the session. */
  function declared(tool) {
    var s = { tool: tool, launched: true };
    return [
      ["Continue", moveWords(s, "continue")], ["Step over", moveWords(s, "over")], ["Step into", moveWords(s, "into")],
      ["Step out", moveWords(s, "out")],
      ["Breakpoint", tool === "pdb" ? "b FILE:LINE" : tool === "node" ? "sb('FILE', LINE)" : tool === "lldb" ? "breakpoint set --file FILE --line LINE" : "break FILE:LINE"],
      ["Call stack", tool === "pdb" ? "w" : tool === "node" ? "exec new Error().stack" : "bt 60"],
      ["Local variables", tool === "pdb" ? "print(locals())" : tool === "node" ? "exec (each name from the file)" : tool === "lldb" ? "frame variable" : "info args, info locals"]
    ];
  }

  /* ---------- ending a debugger and everything under it ---------- */
  /* The debugger runs in its own process group, but lldb and gdb put the program they debug into another one, a program
     can start children of its own, and a child outlives a parent that was killed. So the debugger is started with a tag
     in its environment (MERIDIAN_DEBUG=<id>:), which everything it starts inherits, and ending a session ends every
     process that carries the session's tag, wherever it sits in the process tree. $p is the debugger's PID, $G the tag. */
  var KIDS = 'kids() { local c; for c in $(pgrep -P "$1" 2>/dev/null); do kids "$c"; echo "$c"; done; }; ' +
    'tagged() { grep -l -a -s -F -- "$G" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3; }';
  var ENDALL = 'all="$(kids "$p") $(tagged)"; kill -TERM -- "-$p" 2>/dev/null; kill -TERM "$p" 2>/dev/null; ' +
    'i=0; while kill -0 "$p" 2>/dev/null && [ $i -lt 10 ]; do sleep 0.1; i=$((i + 1)); done; ' +
    'for c in $all $(tagged); do kill -KILL -- "-$c" 2>/dev/null; kill -KILL "$c" 2>/dev/null; done; kill -KILL -- "-$p" 2>/dev/null; kill -KILL "$p" 2>/dev/null;';
  function tag(id) { return "MERIDIAN_DEBUG=" + id + ":"; }

  /* ---------- the session job ---------- */
  function launchLines(s, tool) {
    var b = q("./" + s.base), P = '"$D/' + prog(s) + '"';
    var e = "env " + tag(s.id) + " ";
    if (tool === "pdb") return e + '"$T" -u -m pdb ' + b;
    if (tool === "node") return e + 'NODE_INSPECT_RESUME_ON_START=0 "$T" inspect --port=0 ' + b;
    if (tool === "lldb") return e + '"$T" --no-use-colors -o "settings set auto-confirm true" -o "settings set target.max-children-count 16" -o "settings set target.max-string-summary-length 200" -- ' + P;
    return e + '"$T" -q -nx -ex "set confirm off" -ex "set pagination off" -ex "set width 0" -ex "set print elements 16" -ex "set print repeats 4" ' + P;
  }
  function findLine(bins) { return bins.map(function (b) { return "command -v " + b; }).join(" || "); }
  /* The part every run shares: tools, folder, pipe, log, build, and the debugger started in its own process group. */
  function preamble(s) {
    var L = [], isC = s.lang === "c" || s.lang === "cpp", K = s.key;
    L.push("D=" + sdir(s) + '; B="$HOME/' + HOME_DIR + '"; G=' + q(tag(s.id)));
    L.push("umask 077");
    if (s.bin) L.push("T=$(command -v " + q(s.bin) + "); U=" + s.tool);
    else if (s.tool && (!isC || s.forced)) L.push("T=$(" + findLine(TOOLS[s.tool].bins) + "); U=" + s.tool);
    else L.push("T=$(command -v lldb); U=lldb; if [ -n \"$T\" ] && ! timeout 3 \"$T\" --version >/dev/null 2>&1; then T=\"\"; fi; [ -n \"$T\" ] || { T=$(command -v gdb); U=gdb; }");
    L.push("if [ -n \"$T\" ] && ! timeout 3 \"$T\" --version >/dev/null 2>&1; then T=\"\"; fi");
    L.push('echo "__MD_TOOL__:' + K + ':$U:$T"');
    if (isC) { L.push("CC=$(command -v " + (s.lang === "cpp" ? "clang++" : "clang") + ")"); L.push("if [ -n \"$CC\" ] && ! timeout 3 \"$CC\" --version >/dev/null 2>&1; then CC=\"\"; fi"); L.push('echo "__MD_TOOL__:' + K + ':clang:$CC"'); }
    L.push('if [ -z "$T" ]' + (isC ? ' || [ -z "$CC" ]' : "") + '; then echo "' + ctl(s, "FAIL", "tools") + '"; exit 1; fi');
    /* Folders left by sessions whose own shell is no longer running (Android ended it, the phone restarted). A shell
       that has ended but was never collected by its parent still has a PID, and counts as not running. Whatever still
       carries such a session's tag is ended with it. */
    L.push('for O in "$B"/*; do [ -d "$O" ] || continue; o=$(cat "$O/sh" 2>/dev/null); ' +
      'if [ -n "$o" ]; then kill -0 "$o" 2>/dev/null && ! grep -q "^State:[[:space:]]*Z" "/proc/$o/status" 2>/dev/null && continue; ' +
      'elif [ -z "$(find "$O" -maxdepth 0 -mmin +2 2>/dev/null)" ]; then continue; fi; ' +
      'for c in $(grep -l -a -s -F -- "MERIDIAN_DEBUG=${O##*/}:" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3); do kill -KILL "$c" 2>/dev/null; done; rm -rf "$O"; done');
    L.push('if [ -e "$D" ]; then echo "' + ctl(s, "FAIL", "running") + '"; exit 1; fi');
    L.push('mkdir -p "$D" && echo $$ > "$D/sh" || { echo "' + ctl(s, "FAIL", "folder") + '"; exit 1; }');
    L.push(KIDS);
    L.push('fin() { p=$(cat "$D/pid" 2>/dev/null); if [ -n "$p" ]; then ' + ENDALL + ' fi; for c in $(tagged); do kill -KILL "$c" 2>/dev/null; done; rm -rf "$D"; rmdir "$B" 2>/dev/null; }');
    L.push("trap fin EXIT");
    L.push("trap 'exit 143' INT TERM HUP");
    L.push('mkfifo "$D/in" && : > "$D/out" || { echo "' + ctl(s, "FAIL", "pipe") + '"; exit 1; }');
    var rel = q("./" + s.base);
    L.push("cd " + q(s.cwd) + ' && [ -r ' + rel + ' ] || { echo "' + ctl(s, "FAIL", "file") + '"; exit 1; }');
    /* pdb reads its commands on the same input the program reads: a Python file that reads the keyboard is not started */
    if (s.lang === "python") L.push("if grep -v '^[[:space:]]*#' " + rel + " | grep -q -E '(^|[^A-Za-z0-9_.])(input|raw_input)[[:space:]]*\\(|sys[[:space:]]*\\.[[:space:]]*stdin' 2>/dev/null; then echo \"" + ctl(s, "FAIL", "input") + '"; exit 1; fi');
    /* pdb and node name a symlinked file by where it really is; breakpoints have to use that name */
    L.push('echo "__MD_REAL__:' + K + ':$(realpath -- ' + rel + ' 2>/dev/null || readlink -f -- ' + rel + ' 2>/dev/null)"');
    if (isC) {
      L.push('ln -s "$PWD"/' + q(s.base) + ' "$D/' + alias(s) + '"');
      L.push('"$CC" ' + s.cflags + ' -iquote . -o "$D/' + prog(s) + '" "$D/' + alias(s) + '" -lm 2>&1 || { echo "' + ctl(s, "FAIL", "build") + '"; exit 1; }');
    }
    L.push('exec 3<>"$D/in"');
    L.push('date +%s > "$D/last"');
    L.push("set -m");
    if (s.tool && (!isC || s.forced)) L.push(launchLines(s, s.tool) + ' <&3 >>"$D/out" 2>&1 &');
    else L.push('if [ "$U" = lldb ]; then ' + launchLines(s, "lldb") + ' <&3 >>"$D/out" 2>&1 & else ' + launchLines(s, "gdb") + ' <&3 >>"$D/out" 2>&1 & fi');
    L.push('P=$!; set +m; echo "$P" > "$D/pid"');
    L.push('echo "' + ctl(s, "READY") + '"');
    return L;
  }
  function purpose(s) {
    var isC = s.lang === "c" || s.lang === "cpp", t = s.tool ? TOOLS[s.tool].name : "lldb (or gdb when lldb is not installed)";
    return (isC ? "Builds " + s.base + " with debug information (-g -O0) into a private folder, then starts " : "Starts ") + t + " on " + s.base +
      " and keeps it waiting for your steps. The folder ~/" + HOME_DIR + "/" + s.id + " holds the debugger's pipe and log; it is removed, and the debugger and everything it started are ended, " +
      "when you press Stop, leave the Debugger, or leave it idle for " + Math.round(IDLE_SECS / 60) + " minutes.";
  }
  /* The long job of a live session. */
  function sessionScript(s, opt) {
    var idle = (opt && opt.idleSecs) || IDLE_SECS, flood = (opt && opt.floodBytes) || FLOOD_BYTES, L = preamble(s);
    L.push('while kill -0 "$P" 2>/dev/null; do');
    L.push("  sleep 1");
    L.push('  now=$(date +%s); last=$(cat "$D/last" 2>/dev/null); last=${last:-$now}');
    L.push('  if [ $((now - last)) -gt ' + idle + ' ]; then echo "' + ctl(s, "IDLE") + '"; : > "$D/stop"; break; fi');
    L.push('  if [ "$(wc -c < "$D/out")" -gt ' + flood + ' ]; then echo "' + ctl(s, "FLOOD") + '"; : > "$D/stop"; break; fi');
    L.push("done");
    L.push('if [ -f "$D/stop" ]; then fin; wait "$P" 2>/dev/null; echo "' + ctl(s, "STOPPED") + '"; else wait "$P"; echo "' + ctl(s, "EXIT") + ':$?"; fi');
    return L.join("\n");
  }

  /* ---------- action jobs ---------- */
  /* The shell that writes into the pipe and waits for the answer. plan = { n, ready, first [lines], second [lines] | null }.
     With `second`, the first lines are a step: the second lines are written once the log shows the program stopped.
     resume = { at, phase } continues waiting for an action that was still running when its job gave up. */
  function body(s, plan, wait, resume, once) {
    var L = [], n = plan.n, see = SEES[s.tool], tries = Math.max(1, Math.round(wait * 5));
    function say(lines) { return "printf '%s\\n' " + lines.map(q).join(" ") + ' > "$D/in"'; }
    /* what the debugger wrote since this action began; only its last part is searched, which is where a stop shows */
    L.push('w() { i=0; while [ $i -lt "$2" ]; do tail -c +"$((S + 1))" "$D/out" 2>/dev/null | tail -c 200000 | grep -a -q -E -- "$1" && return 0; kill -0 "$p" 2>/dev/null || return 2; sleep 0.2; i=$((i + 1)); done; return 1; }');
    /* the answer: at most HEAD + TAIL lines and at most ANSWER_BYTES, the end kept, because the end holds the stack and the variables */
    L.push('emit() { f="$D/a' + n + '"; tail -c +"$((S + 1))" "$D/out" 2>/dev/null | cut -b1-' + LINE_BYTES + ' > "$f"; l=$(wc -l < "$f"); echo "' + ctl(s, "BEGIN", n) + '"; ' +
      'if [ "$(wc -c < "$f")" -gt ' + ANSWER_BYTES + ' ]; then head -c ' + ANSWER_HEAD + ' "$f"; echo; echo "' + ctl(s, "CUT", "") + '$((l - $(head -c ' + ANSWER_HEAD + ' "$f" | wc -l) - $(tail -c ' + ANSWER_TAIL + ' "$f" | wc -l)))"; tail -c ' + ANSWER_TAIL + ' "$f"; ' +
      'elif [ "$l" -gt ' + (HEAD_LINES + TAIL_LINES) + ' ]; then head -n ' + HEAD_LINES + ' "$f"; echo; echo "' + ctl(s, "CUT", "") + '$((l - ' + (HEAD_LINES + TAIL_LINES) + '))"; tail -n ' + TAIL_LINES + ' "$f"; else cat "$f"; fi; rm -f "$f"; echo; }');
    if (resume) L.push("S=" + Number(resume.at));
    else {
      L.push('date +%s > "$D/last.n" && mv -f "$D/last.n" "$D/last"');
      if (plan.ready) {
        L.push("S=0");
        L.push("w " + q(see.ready) + ' 100 || { emit; echo "' + ctl(s, "NOTREADY", n) + '"; ' + (once ? "r=4; " : "exit 4; ") + "}");
        if (s.tool === "node") L.push("sleep 0.3");
      }
      L.push('S=$(wc -c < "$D/out")');
      L.push('echo "' + ctl(s, "AT", n) + ':$S"');
      L.push((once ? '[ "$r" = 4 ] || ' : "") + say(plan.first));
    }
    var end = once ? "" : " exit 0;";
    var phase1 = plan.second && !(resume && resume.phase === 2);
    if (phase1) {
      L.push((once ? 'if [ "$r" != 4 ]; then ' : "") + "w " + q(see.stop) + " " + tries + "; r=$?" + (once ? "; fi" : ""));
      L.push('if [ $r -eq 1 ]; then emit; echo "' + ctl(s, "RUNNING", n) + ':1";' + end + " fi");
      L.push('if [ $r -eq 0 ]; then if tail -c +"$((S + 1))" "$D/out" | tail -c 200000 | grep -a -q -E -- ' + q(see.end) + "; then r=3; else " + say(plan.second) + "; w " + q(mark(s, n, "end")) + " 40; r=$?; [ $r -eq 1 ] && r=5; fi; fi");
      L.push('if [ $r -ne 1 ] && [ $r -ne 4 ]; then emit; if [ $r -eq 2 ]; then echo "' + ctl(s, "GONE", n) + '"; else echo "' + ctl(s, "DONE", n) + '"; fi; fi');
    } else {
      L.push((once ? 'if [ "$r" != 4 ]; then ' : "") + "w " + q(mark(s, n, "end")) + " " + tries + "; r=$?" + (once ? "; fi" : ""));
      L.push('if [ $r -ne 4 ]; then emit; if [ $r -eq 1 ]; then echo "' + ctl(s, "RUNNING", n) + ":" + (plan.second ? 2 : 0) + '"; elif [ $r -eq 2 ]; then echo "' + ctl(s, "GONE", n) + '"; else echo "' + ctl(s, "DONE", n) + '"; fi; fi');
    }
    return L;
  }
  function head(s) {
    return ["D=" + sdir(s), 'p=$(cat "$D/pid" 2>/dev/null)',
      'if [ ! -p "$D/in" ] || [ -z "$p" ] || ! kill -0 "$p" 2>/dev/null; then echo "' + ctl(s, "GONE", 0) + '"; exit 3; fi'];
  }
  function actionScript(s, plan, opt) {
    return head(s).concat(body(s, plan, (opt && opt.waitSecs) || WAIT_SECS, opt && opt.resume)).join("\n");
  }

  function sameBreak(a, b) { return a.func ? a.func === b.func : !b.func && a.file === b.file && a.line === b.line; }
  /* Checks a breakpoint against the source before the debugger is asked. Returns the refusal, or "". */
  function breakRefusal(s, b) {
    if (b.func) return okName(b.func) ? "" : "A function breakpoint needs a plain function name.";
    if (!okLine(b.line)) return "A breakpoint needs a line number.";
    if (b.file && b.file !== s.file) { if (!okFile(b.file) || /["\\;]/.test(baseOf(b.file)) || (s.lang === "python" && /;;|,/.test(b.file))) return "That file name cannot be given to the debugger."; return ""; }
    if (s.src.total && b.line > s.src.total) return "Line " + b.line + " is past the end of the file (" + s.src.total + " lines).";
    var text = s.src.map[b.line];
    if (text !== undefined) {
      if (!text.trim()) return "Line " + b.line + " is empty: there is nothing to stop on.";
      if (s.lang === "python" ? /^\s*#/.test(text) : /^\s*\/\//.test(text)) return "Line " + b.line + " is only a comment: there is nothing to stop on.";
    }
    return "";
  }
  function plan(s, kind, shown, first, second, extra) {
    var n = ++s.seq, p = { n: n, kind: kind, shown: shown, first: first.map(function (f) { return typeof f === "function" ? f(n) : f; }), second: second ? second(n) : null };
    for (var k in (extra || {})) p[k] = extra[k];
    s.pending[n] = p;
    return p;
  }
  /* One thing the user does. Returns the Action { n, kind, script, shown, purpose } or { error }. */
  function action(s, kind, arg, opt) {
    if (!s.tool) return { error: "The session has not said which debugger it found yet." };
    if (s.ended) return { error: "This session has ended." };
    if (kind !== "start" && s.view.status === "running") return { error: "The program is running. Pause it first." };
    for (var k in s.pending) return { error: "The debugger is still answering the last step." };
    var sync = TOOLS[s.tool].sync, p, shown, why, b, w;
    var rep = function (n) { return report(s, n); };
    if (kind === "start") {
      if (s.launched) return { error: "This session has already started." };
      var bps = [], lines = [], refused = [];
      (arg && arg.breakpoints || []).slice(0, MAX_BREAKPOINTS).forEach(function (x) {
        b = { file: x.file || s.file, line: x.line ? Number(x.line) : undefined, func: x.func };
        var no = breakRefusal(s, b);
        if (no) { refused.push(no); return; }
        if (bps.some(function (y) { return sameBreak(y, b); })) return;
        b.state = "set"; b.note = ""; bps.push(b);
      });
      shown = [];
      if (s.tool === "node") shown.push("breakOnUncaught");
      if (s.tool === "lldb") shown.push("breakpoint set --name main");
      if (s.tool === "gdb") shown.push("break main");
      lines = shown.map(function (x, i) { return s.tool === "node" ? x : [function (n) { return marker(s, n, "sys" + i); }, x]; });
      lines = [].concat.apply([], lines);
      bps.forEach(function (x, i) { lines.push(function (n) { return marker(s, n, "brk" + i); }); lines.push(breakWords(s, x)); shown.push(breakWords(s, x)); });
      var launch = s.tool === "lldb" || s.tool === "gdb" ? moveWords(s, "continue") : null;
      if (launch) { lines.push(function (n) { return marker(s, n, "out"); }); lines.push(launch); shown.push(launch); }
      if (launch && !sync) p = plan(s, "start", shown, lines, rep, { bps: bps, ready: true });
      else p = plan(s, "start", shown, lines.concat([function (n) { return report(s, n); }]), null, { bps: bps, ready: true });
      p.first = [].concat.apply([], p.first);
      s.breakpoints = bps; s.launched = true; s.refused = refused;
      why = "Sets the breakpoints and stops at the first line of the program.";
    } else if (kind === "break") {
      b = { file: (arg && arg.file) || s.file, line: arg && arg.line ? Number(arg.line) : undefined, func: arg && arg.func };
      var no = breakRefusal(s, b);
      if (no) return { error: no };
      if (s.breakpoints.some(function (y) { return sameBreak(y, b); })) return { error: "That breakpoint is already set." };
      if (s.breakpoints.length >= MAX_BREAKPOINTS) return { error: "A session keeps at most " + MAX_BREAKPOINTS + " breakpoints." };
      b.state = "set"; b.note = "";
      w = breakWords(s, b); shown = [w];
      p = plan(s, "break", shown, [function (n) { return marker(s, n, "brk0"); }, w, function (n) { return marker(s, n, "end"); }], null, { bps: [b] });
      s.breakpoints.push(b);
      why = "Tells the debugger to stop there.";
    } else if (kind === "clear") {
      b = null;
      s.breakpoints.forEach(function (y) { if (sameBreak(y, { file: (arg && arg.file) || s.file, line: arg && Number(arg.line), func: arg && arg.func })) b = y; });
      if (!b) return { error: "There is no breakpoint there." };
      s.breakpoints = s.breakpoints.filter(function (y) { return y !== b; });
      w = b.state === "refused" ? null : clearWords(s, b);
      if (!w) return { n: 0, kind: "clear", script: null, shown: [], purpose: "" };
      shown = [w];
      p = plan(s, "clear", shown, [w, function (n) { return marker(s, n, "end"); }], null);
      why = "Removes the breakpoint.";
    } else if (kind === "continue" || kind === "over" || kind === "into" || kind === "out") {
      if (s.view.status !== "paused" && s.view.status !== "fault") return { error: "The program is not paused." };
      if (s.view.status === "fault" && s.tool === "pdb") return { error: "The program ended with this exception. You can still read the variables and evaluate expressions; press Stop when you are done." };
      w = moveWords(s, kind); shown = [w];
      if (sync) p = plan(s, kind, shown, [function (n) { return marker(s, n, "out"); }, w, rep], null);
      else p = plan(s, kind, shown, [function (n) { return marker(s, n, "out"); }, w], rep);
      p.first = [].concat.apply([], p.first);
      s.view.status = "running"; s.view.note = "";
      why = kind === "continue" ? "Runs until the next breakpoint or the end." : kind === "over" ? "Runs the current line." : kind === "into" ? "Steps into the function called on this line." : "Runs until the current function returns.";
    } else if (kind === "eval") {
      var e = oneLine(arg);
      if (!e) return { error: "Type an expression first." };
      if (e.length > 400) return { error: "That expression is too long." };
      if (s.view.status !== "paused" && s.view.status !== "fault") return { error: "The program is not paused." };
      w = evalWords(s, e); shown = [w];
      p = plan(s, "eval", shown, [function (n) { return marker(s, n, "eval"); }, w, function (n) { return marker(s, n, "end"); }], null, { expr: e });
      why = "Evaluates the expression in the paused program. An expression that calls a function or assigns a value changes the program.";
    } else if (kind === "refresh") {
      p = plan(s, "refresh", [], [rep], null);
      p.first = [].concat.apply([], p.first);
      shown = []; why = "Asks the debugger where the program is.";
    } else return { error: "Unknown debugger action." };
    p.script = actionScript(s, p, opt);
    return { n: p.n, kind: kind, script: p.script, shown: shown, purpose: why };
  }
  /* What an evaluation would send, for its bubble, without sending or recording anything. */
  function preview(s, expr) {
    var e = oneLine(expr);
    if (!s.tool || !e) return { error: "Type an expression first." };
    if (e.length > 400) return { error: "That expression is too long." };
    return { shown: [evalWords(s, e)], purpose: "Evaluates the expression in the paused program. An expression that calls a function or assigns a value changes the program." };
  }
  /* Fixes the debugger of a C or C++ session before it starts (after the tool check of the one-pass run). */
  function useTool(s, tool) {
    if (s.launched || toolsFor(s.lang).debuggers.indexOf(tool) < 0) return false;
    s.tool = tool; s.forced = true;
    return true;
  }
  /* Keeps waiting for an action whose job reported "running". */
  function collectScript(s, n, opt) {
    var p = s.pending[n];
    if (!p || p.at == null) return null;
    return actionScript(s, p, { waitSecs: (opt && opt.waitSecs) || WAIT_SECS, resume: { at: p.at, phase: p.phase || 1 } });
  }
  /* Interrupts a running program so that it stops where it is. */
  /* Why Pause cannot be used right now, or "". pdb stops cleanly on an interrupt only while it runs under Continue;
     during a single step the interrupt would land in the program as a KeyboardInterrupt. */
  function pauseRefusal(s) {
    if (!s.tool || s.view.status !== "running") return "The program is not running.";
    var kind = ""; for (var k in s.pending) kind = s.pending[k].kind;
    if (s.tool === "pdb" && kind !== "continue") return "pdb can pause a program only after Continue, not in the middle of a step. Wait for the step, or press Stop.";
    return "";
  }
  function pauseScript(s) {
    if (!s.tool || pauseRefusal(s)) return null;
    var L = head(s);
    if (s.tool === "pdb") L.push('kill -INT "$p"');
    else if (s.tool === "node") L.push("printf '%s\\n' pause > \"$D/in\"");
    else L.push("pkill -INT -x " + prog(s));
    L.push('echo "' + ctl(s, "PAUSED") + '"');
    return L.join("\n");
  }
  function stopLines(quit) {
    return [
      'p=$(cat "$D/pid" 2>/dev/null)',
      ': > "$D/stop" 2>/dev/null',
      'if [ -n "$p" ] && kill -0 "$p" 2>/dev/null; then',
      "  ( printf '%s\\n' " + q(quit) + ' > "$D/in" ) 2>/dev/null &',
      '  x=$!; i=0; while kill -0 "$p" 2>/dev/null && [ $i -lt 8 ]; do sleep 0.1; i=$((i + 1)); done; kill "$x" 2>/dev/null',
      "  " + ENDALL,
      "fi",
      'for c in $(tagged); do kill -KILL -- "-$c" 2>/dev/null; kill -KILL "$c" 2>/dev/null; done',
      'i=0; while [ -d "$D" ] && [ $i -lt 25 ]; do sleep 0.1; i=$((i + 1)); done',
      'rm -rf "$D"'
    ];
  }
  /* Ends one session: the debugger, everything it started, and the folder. Safe when the session is already gone. */
  function stopScript(s) {
    if (!s || !okId(s.id)) return null;
    return [KIDS, "D=" + sdir(s) + "; G=" + q(tag(s.id))].concat(stopLines(quitWords(s.tool || "gdb")), ['rmdir "$HOME/' + HOME_DIR + '" 2>/dev/null', 'echo "' + ctl(s, "STOPPED") + '"']).join("\n");
  }
  /* Ends every debug session on the phone and removes every folder. The page ends its own sessions one by one with
     stopScript; this is the whole-phone version, for a cleanup the owner asks for and for the tests. */
  function stopAllScript() {
    var L = [KIDS, 'B="$HOME/' + HOME_DIR + '"', '[ -d "$B" ] || { echo "__MD_SWEPT__:0"; exit 0; }', "n=0", 'for D in "$B"/*; do', '  [ -d "$D" ] || continue', '  G="MERIDIAN_DEBUG=${D##*/}:"'];
    stopLines("q").forEach(function (l) { L.push("  " + l); });
    L.push("  n=$((n + 1))", "done", 'rmdir "$B" 2>/dev/null', 'echo "__MD_SWEPT__:$n"');
    return L.join("\n");
  }

  /* ---------- reading source, read-only ---------- */
  var SRC_LINES = 200, SRC_BYTES = 160;   /* 32 000 bytes at most: one read arrives whole */
  /* Prints `count` lines of a file from line `from`, each cut to a length that travels whole, and the file's line count.
     file is the session's own file when it is left out. */
  function sourceScript(s, file, from, count) {
    file = file || s.file; from = Math.max(1, Math.floor(Number(from) || 1)); count = Math.min(SRC_LINES, Math.max(1, Math.floor(Number(count) || SRC_LINES)));
    if (!okFile(file)) return null;
    var f = q(file), K = s.key;
    return ['if [ ! -r ' + f + ' ] || [ -d ' + f + ' ]; then echo "__MD_SRC__:' + K + ':0:-1"; exit 0; fi',
      'echo "__MD_SRC__:' + K + ":" + from + ':$(grep -c "" < ' + f + ')"',
      "tail -n +" + from + " < " + f + " | head -n " + count + " | cut -b1-" + SRC_BYTES,
      'echo; echo "__MD_SRCEND__:' + K + '"'].join("\n");
  }
  /* Reads sourceScript's output: { ok, from, total, lines } or { ok: false, reason }. */
  function readSource(s, text) {
    var lines = clean(text).split("\n"), a = -1, b = -1, from = 0, total = 0, m;
    var re = new RegExp("^__MD_SRC__:" + s.key + ":(\\d+):(-?\\d+)$"), end = "__MD_SRCEND__:" + s.key;
    for (var i = 0; i < lines.length; i++) { if (a < 0 && (m = re.exec(lines[i].trim()))) { a = i; from = +m[1]; total = +m[2]; } else if (a >= 0 && lines[i].trim() === end) b = i; }
    if (a >= 0 && total < 0) return { ok: false, reason: "The file could not be read." };
    if (b < 0) return { ok: false, lost: true, reason: "The file's text did not arrive whole." };
    if (a < 0) return { ok: false, lost: true, reason: "The start of the file's text was lost on the way." };
    var got = lines.slice(a + 1, b);
    if (got.length && got[got.length - 1] === "") got.pop();
    got = got.slice(0, Math.max(0, total - from + 1));
    return { ok: true, from: from, total: total, lines: got };
  }
  /* Gives the engine the text of the session's own file, so breakpoints can be checked before the debugger is asked and
     node's local variables can be named. Lines can arrive in pieces. */
  function setSource(s, from, lines, total) {
    s.src.total = total;
    lines.forEach(function (l, i) { s.src.map[from + i] = l; });
    var out = [], n;
    for (n = 1; n <= total && n <= 6000; n++) if (s.src.map[n] !== undefined) out.push(s.src.map[n]);
    s.source = out.join("\n");
  }
  /* Source files under a folder (at most three levels down), for picking one. dir is a path or starts with $HOME or ~. */
  function listScript(dir) {
    dir = String(dir || "$HOME").replace(/^~(?=\/|$)/, "$HOME");
    var rest = dir.replace(/^\$HOME/, "");
    if (!/^(\$HOME|\/)/.test(dir) || /["`$\\\u0000-\u001f]/.test(rest)) return null;
    return 'cd "' + dir + '" 2>/dev/null || { echo "__MD_LIST__:"; exit 0; }\necho "__MD_LIST__:$PWD"\n' +
      "find . -maxdepth 3 -type f \\( -name '*.py' -o -name '*.js' -o -name '*.mjs' -o -name '*.cjs' -o -name '*.c' -o -name '*.cc' -o -name '*.cpp' -o -name '*.cxx' \\) " +
      "-not -path '*/.*' -not -path '*/node_modules/*' -not -path '*/__pycache__/*' 2>/dev/null | head -n 120\necho \"__MD_LISTEND__\"";
  }
  function parseList(text) {
    var lines = clean(text).split("\n"), dir = null, out = [], done = false;
    lines.forEach(function (l) {
      var m = /^__MD_LIST__:(.*)$/.exec(l);
      if (m) { dir = m[1]; return; }
      if (l === "__MD_LISTEND__") { done = true; return; }
      if (dir && !done && /^\.\//.test(l)) { var f = dir.replace(/\/$/, "") + "/" + l.slice(2); if (okFile(f) && langOf(f)) out.push(f); }
    });
    if (dir === null || !done) return { ok: false, reason: "The list did not arrive." };
    if (dir === "") return { ok: false, reason: "That folder could not be opened." };
    return { ok: true, dir: dir, files: out.sort() };
  }

  /* ---------- one pass without Core ---------- */
  /* Runs the program once to a line (or a function), prints the call stack and the local variables there, and quits. */
  function snapshotScript(s, where, opt) {
    if (!s.tool) return { error: "Pick the debugger first." };
    if (s.launched) return { error: "This session has already run." };
    var b = typeof where === "object" && where ? { file: s.file, line: where.line ? Number(where.line) : undefined, func: where.func } : { file: s.file, line: Number(where) };
    var no = breakRefusal(s, b);
    if (no) return { error: no };
    b.state = "set"; b.note = "";
    var secs = (opt && opt.secs) || SNAPSHOT_SECS, sync = TOOLS[s.tool].sync, w = breakWords(s, b), go = moveWords(s, "continue"), shown = [];
    var first = [];
    if (s.tool === "node") { first.push("breakOnUncaught"); shown.push("breakOnUncaught"); }
    first.push(function (n) { return marker(s, n, "brk0"); }, w, function (n) { return marker(s, n, "out"); }, go);
    shown.push(w, go);
    var p;
    if (sync) p = plan(s, "continue", shown, first.concat([function (n) { return report(s, n); }]), null, { bps: [b], ready: true });
    else p = plan(s, "continue", shown, first, function (n) { return report(s, n); }, { bps: [b], ready: true });
    p.first = [].concat.apply([], p.first);
    s.breakpoints = [b]; s.launched = true; s.snapshot = true; s.view.status = "running";
    var L = preamble(s).concat(['p=$P; r=0'], body(s, p, secs, null, true));
    /* how it ended: the debugger's own exit status when it died under the run (137 is a kill), 124 for the time limit */
    L.push('if [ $r -eq 2 ]; then wait "$P"; echo "' + ctl(s, "EXIT") + ':$?"; elif [ $r -eq 1 ]; then echo "' + ctl(s, "EXIT") + ':124"; else echo "' + ctl(s, "EXIT") + ':0"; fi');
    return { n: p.n, kind: "snapshot", script: L.join("\n"), shown: shown,
      purpose: (s.lang === "c" || s.lang === "cpp" ? "Builds " + s.base + " with debug information, runs it" : "Runs " + s.base) + " once under " + TOOLS[s.tool].name + " until " +
        (b.func ? b.func + "()" : "line " + b.line) + ", prints the call stack and the local variables there, and ends. Its private folder is removed when it ends. It waits at most " + secs + " seconds." };
  }

  /* ---------- reading what came back ---------- */
  function clean(text) {   /* not MeridianText.screen: a debugger's prompt writes over the program's own words, and here both are read */
    return String(text == null ? "" : text).replace(/\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, "").replace(/\u001b\[[0-9;?]*[ -\/]*[@-~]/g, "").replace(/\u001b[@-Z\\-_]/g, "").replace(/[\r\b]/g, "");
  }
  var PROMPT = { pdb: /^(\(Pdb\) )+/, node: /^(debug> )+/, lldb: /^(\(lldb\) )+/, gdb: /^(\(gdb\) )+/ };
  function unprompt(tool, l) { return PROMPT[tool] ? l.replace(PROMPT[tool], "") : l; }
  function isLib(file) { return !file || /^node:|^<|\/(site-packages|dist-packages|node_modules)\/|\/lib\/python\d|^\/usr\/|^\/lib|^\/system\/|\/data\/data\/com\.termux\/files\/usr\/(?!tmp\/)/.test(file); }   /* Termux's own files, not its tmp/ (where programs and tests may live) */
  function ownFile(s, f) { return f === alias(s) || baseOf(f) === alias(s) || (s.real && f === s.real) ? s.file : f; }

  function parseStack(s, lines) {
    var tool = s.tool, out = [], m;
    if (tool === "node") { lines = nodeItems("__MDS__", lines); if (!lines) return out; }
    lines.forEach(function (l) {
      if (tool === "pdb") {
        m = /^[> ] (.+)\((\d+)\)([^()\s]+)\(\)(?:->.*)?$/.exec(l);
        if (m && !/[\\/](bdb|pdb|runpy)\.py$/.test(m[1]) && !/^<(string|frozen [^>]+)>$/.test(m[1])) out.unshift({ file: ownFile(s, m[1]), line: +m[2], func: m[3] === "<module>" ? "(top level)" : m[3] });
      } else if (tool === "node") {
        m = /^\s*at (?:(.+?) \()?((?:file:\/\/)?\/[^()]*?|node:[^():]+):(\d+):\d+\)?$/.exec(l);
        if (m && !/^eval\b/.test(m[1] || "")) {
          var fn = (m[1] || "").replace(/^(?:Object|Module|process)\./, "").replace(/^async /, "").replace(/ \[as [^\]]+\]$/, "");
          var file = m[2].replace(/^file:\/\//, "");
          try { file = decodeURIComponent(file); } catch (e) { }
          out.push({ file: ownFile(s, file), line: +m[3], func: !fn || fn === "<anonymous>" ? "(top level)" : fn });
        }
      } else if (tool === "lldb") {
        m = /^[^\S\n]*(?:\*[^\S\n]*)?frame #\d+: \S+ (?:(\S+)`)?(.+?)(?: at (.+?):(\d+)(?::\d+)?)?$/.exec(l);
        if (m) out.push({ file: m[3] ? ownFile(s, m[3]) : "", line: m[4] ? +m[4] : 0, func: m[2].replace(/\(.*$/, "").replace(/ \+ \d+$/, ""), mod: m[1] || "" });
      } else {
        m = /^#\d+\s+(?:0x[0-9a-f]+ in )?(\S+) \(.*?\)(?: at (.+?):(\d+)| from (\S+))?$/.exec(l);
        if (m) out.push({ file: m[2] ? ownFile(s, m[2]) : "", line: m[3] ? +m[3] : 0, func: m[1], mod: m[4] || "" });
      }
    });
    /* a C program is built from one file here, so a frame anywhere else is library code */
    out.forEach(function (f) { f.lib = tool === "lldb" || tool === "gdb" ? f.file !== s.file : isLib(f.file); delete f.mod; });
    return out.slice(0, 80);
  }
  function parseLocals(s, lines) {
    var tool = s.tool, out = [], m;
    if (tool === "node") { lines = nodeItems("__MDL__", lines); if (!lines) return out; }
    lines.forEach(function (l) {
      if (tool === "lldb") m = /^\(([^)]+(?:\([^)]*\))?[^)]*)\) ([A-Za-z_]\w*) = (.*)$/.exec(l);
      else m = /^([A-Za-z_$][\w$]*) = (.*)$/.exec(l);
      if (!m) { if (out.length && tool !== "pdb" && tool !== "node" && /^\s+\S|^\}/.test(l) && out[out.length - 1].value.length < 300) out[out.length - 1].value += " " + l.trim(); return; }
      if (tool === "lldb") out.push({ name: m[2], value: m[3], type: m[1] });
      else out.push({ name: m[1], value: m[2] });
    });
    out.forEach(function (v) { if (v.value.length > 300) v.value = v.value.slice(0, 300) + " ..."; });
    return out.slice(0, 80);
  }
  /* What the lines after a step say about the program, apart from where it is. */
  function parseOut(s, lines) {
    var text = lines.join("\n"), t = s.tool, m;
    if (t === "pdb") {
      if ((m = /The program exited via sys\.exit\(\)\. Exit status: (.+)/.exec(text))) return { status: "finished", note: "The program exited with status " + oneLine(m[1]) + "." };
      if (/The program finished and will be restarted/.test(text)) return { status: "finished", note: "The program finished." };
      if (/Uncaught exception\. Entering post mortem debugging/.test(text)) {
        var e = /^([A-Za-z_][\w.]*(?:Error|Exception|Exit|Interrupt|Warning|Iteration)\b[^\n]*)$/m.exec(text) || /^([A-Za-z_][\w.]*: [^\n]*)$/m.exec(text.replace(/^Traceback[\s\S]*?(?=^\S)/m, ""));
        return { status: "fault", note: e ? e[1].slice(0, 300) : "The program raised an exception." };
      }
      if (/^Program interrupted\./m.test(text)) return { hint: "Paused." };
      if (/^--Return--$/m.test(text)) return { hint: "The function is about to return. Step once more to reach the caller." };
      if (/^--Call--$/m.test(text)) return { hint: "Entered the function." };
    } else if (t === "node") {
      if (/Waiting for the debugger to disconnect/.test(text)) return { status: "finished", note: "The program finished. node inspect does not report the exit status." };
      if (/EADDRINUSE|address already in use/.test(text)) return { status: "failed", note: "node inspect could not open its port." };
      if (/^exception in /m.test(text)) return { fault: "The program threw an exception that nothing catches." };
    } else if (t === "lldb") {
      if (/Process \d+ exited with status = 9 \(0x0+9\) killed/.test(text)) return { status: "killed", note: STOPPED_BY_ANDROID + ". " + ANDROID_HINT };
      if ((m = /Process \d+ exited with status = (-?\d+)/.exec(text))) return { status: "finished", note: "The program exited with status " + m[1] + "." };
      if ((m = /stop reason = signal (SIG[A-Z0-9]+)([^\n]*)/.exec(text))) return m[1] === "SIGINT" || m[1] === "SIGSTOP" ? { hint: "Paused." } : { fault: "The program received " + m[1] + (/^: /.test(m[2]) ? " (" + m[2].slice(2).trim() + ")" : "") + "." };
      if ((m = /stop reason = (EXC_[A-Z_]+[^\n]*)/.exec(text))) return { fault: "The program stopped: " + m[1] + "." };
      if ((m = /^error: (?!Command requires|invalid (?:process|thread|frame)|no modules|Process must be launched)([^\n]+)/m.exec(text))) return { warn: m[1] };
    } else if (t === "gdb") {
      if (/exited normally\]/.test(text)) return { status: "finished", note: "The program exited with status 0." };
      if ((m = /exited with code (\d+)\]/.exec(text))) return { status: "finished", note: "The program exited with status " + parseInt(m[1], 10) + "." };
      if (/Program terminated with signal SIGKILL/.test(text)) return { status: "killed", note: STOPPED_BY_ANDROID + ". " + ANDROID_HINT };
      if ((m = /Program terminated with signal (SIG[A-Z0-9]+), ([^\n.]*)/.exec(text))) return { status: "finished", note: "The program was ended by " + m[1] + " (" + m[2] + ")." };
      if ((m = /Program received signal (SIG[A-Z0-9]+), ([^\n.]*)/.exec(text))) return m[1] === "SIGINT" ? { hint: "Paused." } : { fault: "The program received " + m[1] + " (" + m[2] + ")." };
    }
    return {};
  }
  /* The debugger's answer to setting one breakpoint. */
  function parseBreak(s, b, lines) {
    var text = lines.join("\n"), t = s.tool, m;
    if (t === "pdb") {
      if ((m = /Breakpoint (\d+) at (.+):(\d+)/.exec(text))) { b.id = +m[1]; if (!b.func && +m[3] !== b.line) { b.state = "moved"; b.note = "pdb put it on line " + m[3] + "."; b.line = +m[3]; } else if (b.func) b.at = +m[3]; return; }
      if (/Blank or comment/.test(text)) { b.state = "refused"; b.note = "There is no code on that line."; return; }
      if (/End of file/.test(text)) { b.state = "refused"; b.note = "That line is past the end of the file."; return; }
      if ((m = /^\*\*\* (.+)$/m.exec(text))) { b.state = "refused"; b.note = m[1].slice(0, 200); return; }
    } else if (t === "lldb") {
      if ((m = /Breakpoint (\d+): no locations \(pending\)/.exec(text))) { b.id = +m[1]; b.state = "refused"; b.note = s.cflags.indexOf("-g") < 0 || /debug info|No debug/.test(text) ? "The program has no debug information: rebuild with -g." : "lldb found no code for that " + (b.func ? "name" : "line") + "."; return; }
      if ((m = /Breakpoint (\d+): where = .*? at (.+?):(\d+)/.exec(text))) { b.id = +m[1]; if (!b.func && +m[3] !== b.line) { b.state = "moved"; b.note = "lldb put it on line " + m[3] + ", the next line with code."; b.line = +m[3]; } return; }
      if ((m = /Breakpoint (\d+): (\d+) locations|Breakpoint (\d+): where = /.exec(text))) { b.id = +(m[1] || m[3]); if (!/ at \S+:\d+/.test(text) && s.cflags.indexOf("-g") < 0) { b.state = "refused"; b.note = "The program has no debug information: rebuild with -g."; } return; }
      if ((m = /^error: (.+)$/m.exec(text))) { b.state = "refused"; b.note = m[1].slice(0, 200); return; }
    } else if (t === "gdb") {
      if ((m = /Breakpoint (\d+) at 0x[0-9a-f]+: file (.+?), line (\d+)\./.exec(text))) { b.id = +m[1]; if (!b.func && +m[3] !== b.line) { b.state = "moved"; b.note = "gdb put it on line " + m[3] + ", the next line with code."; b.line = +m[3]; } return; }
      if ((m = /Breakpoint (\d+) at 0x[0-9a-f]+/.exec(text))) { b.id = +m[1]; b.state = "refused"; b.note = "The program has no debug information: rebuild with -g."; return; }
      if (/No symbol table is loaded|No debugging symbols/.test(text)) { b.state = "refused"; b.note = "The program has no debug information: rebuild with -g."; return; }
      if ((m = /^(No line \d+ in [^\n]*|No source file named [^\n]*|Function "[^"]*" not defined[^\n]*)/m.exec(text))) { b.state = "refused"; b.note = m[1].replace(/\bsrc\.(c|cpp)\b/, s.base); return; }
    } else if (t === "node") {
      if (/Could not resolve breakpoint/.test(text)) { b.state = "refused"; b.note = "node found no code there."; }
    }
  }
  /* Lines the debugger prints about itself, as opposed to what the program printed. */
  function isNoise(tool, l) {
    if (l.trim() === "") return true;
    if (tool === "pdb") return /^(> .+\(\d+\).*\(\)|-> |--Return--|--Call--|Breakpoint \d+ at |Deleted breakpoint|The program finished|The program exited via|Uncaught exception|Running 'cont'|Post mortem debugger|Program interrupted|\*\*\* |End of file$)/.test(l);
    if (tool === "node") return !/^< /.test(l) || /^< (Debugger (listening|attached|ending)|For help, see|Waiting for the debugger)|^< $/.test(l);
    if (tool === "lldb") return /^(Process \d+ |\* thread #|\s+frame #|[^\S\n]*(?:(?:->|-|>)[^\S\n]*)?\d+\s|\s+\^|Breakpoint \d+:|\d+ breakpoints? (cleared|deleted)|\d+: file = |target create|Current executable set|settings set|breakpoint |process launch|next$|step$|finish$|continue$|bt \d+$|frame variable$|expression -- |Return value:|WARNING: |error: |# )/.test(l);
    return /^(Breakpoint \d+|Starting program|Reading symbols|\[Thread debugging|Using host libthread|\[Inferior \d+|\[New |\[Detaching|Run till exit|Deleted breakpoint|Continuing\.|\d+\t|0x[0-9a-f]+ in |Value returned|Program received signal|Program terminated|The program no longer exists|warning: |[A-Za-z_]\w* \(.*\) at \S+:\d+$|#\d+ |No symbol|No line |No source file|\(No debugging symbols|Download failed|Enable debuginfod|debuginfod|This GDB supports|To make this setting permanent|Make breakpoint pending)/.test(l);
  }
  function evalValue(tool, lines) {
    var keep = lines.filter(function (l) { return l.trim() !== ""; });
    if (tool === "lldb") keep = keep.filter(function (l) { return !/^expression -- /.test(l); });
    var v = keep.join("\n").trim();
    if (tool === "gdb") v = v.replace(/^\$\d+ = /, "");
    if (tool === "lldb") v = v.replace(/^\((.+?)\) \$\d+ = /, "");
    return v.length > 2000 ? v.slice(0, 2000) + " ..." : v;
  }
  function addOutput(s, lines, cut) {
    var v = s.view, tool = s.tool, keep = [];
    lines.forEach(function (l) {
      if (isNoise(tool, l)) return;
      l = tool === "node" ? l.slice(2) : l;
      keep.push(l.length > 600 ? l.slice(0, 600) + " [line cut]" : l);
    });
    if (cut) { keep.push("[" + cut + " lines of output are not shown]"); v.cut += cut; }
    if (!keep.length) return;
    v.output += keep.join("\n") + "\n";
    if (v.output.length > MAX_OUTPUT) v.output = "[earlier output dropped]\n" + v.output.slice(v.output.length - MAX_OUTPUT * 3 / 4);
  }
  function setPlace(s, stack, own) {
    var v = s.view, top = stack[0] || null, mine = null;
    for (var i = 0; i < stack.length; i++) if (!stack[i].lib && stack[i].file) { mine = stack[i]; break; }
    v.stack = stack;
    var at = mine || top;
    v.file = at ? at.file || null : null; v.line = at ? at.line || null : null; v.func = at ? at.func : null;
    v.localsOf = top ? top.func : "";
    if (top && mine !== top && !own) v.inLib = top.func + (top.file ? " in " + baseOf(top.file) : "");
    else v.inLib = "";
  }

  /* Reads the output of one action job (or of the one-pass job). Returns { state, n }:
     state "done" | "running" (ask again with collectScript) | "gone" (the session is not there) | "partial" (not finished printing). */
  function readAnswer(s, text) {
    var K = s.key, v = s.view, lines = clean(text).split("\n"), begin = -1, endAt = -1, state = "partial", n = 0, m, i;
    var re = new RegExp("^__MD_([A-Z]+)__:" + K + "(?::(.*))?$");
    for (i = 0; i < lines.length; i++) {
      m = re.exec(lines[i].trim());
      if (!m) continue;
      var word = m[1], rest = m[2] || "";
      if (word === "AT") { var a = rest.split(":"); if (s.pending[+a[0]]) s.pending[+a[0]].at = +a[1]; }
      else if (word === "BEGIN") { begin = i; n = +rest; }
      else if (word === "DONE") { endAt = i; state = "done"; n = +rest; }
      else if (word === "RUNNING") { endAt = i; state = "running"; var r = rest.split(":"); n = +r[0]; if (s.pending[n]) s.pending[n].phase = +r[1] || 1; }
      else if (word === "GONE" || word === "NOTREADY") { endAt = i; state = word === "GONE" ? "gone" : "notready"; n = +rest || n; }
      else if (word === "TOOL") noteTool(s, rest);
      else if (word === "REAL" && okFile(rest) && !(s.lang === "python" && /;;|,/.test(rest))) s.real = rest;
    }
    if (state === "partial") { readSession(s, text); return { state: state, n: n }; }
    /* a live session that is already over does not pause or run again: the answer that was on its way when it ended may still
       show the program's output and its last place, but why the session ended stays */
    var over = s.over && !s.snapshot ? { status: v.status, note: v.note } : null;
    function keepEnd() { if (over && (v.status === "paused" || v.status === "running")) { v.status = over.status; v.note = over.note; } }
    var p = s.pending[n] || null;
    if (state === "notready") {
      var all = lines.slice(begin + 1, endAt).join("\n");
      v.status = "failed"; s.ended = true;
      v.note = /can't open file|No such file/.test(all) ? "The debugger could not open " + s.base + "." : /EADDRINUSE|address already in use/.test(all) ? "node inspect could not open its port." : "The debugger did not become ready." + (oneLine(all) ? " It said: " + oneLine(all).slice(0, 200) : "");
      if (p) delete s.pending[n];
      return { state: "done", n: n };
    }
    if (state === "gone") {
      if (p) delete s.pending[n];
      for (var g in s.pending) delete s.pending[g];
      readSession(s, lines.slice(endAt + 1).join("\n"));
      return { state: state, n: n };
    }
    if (state === "running") {
      v.status = "running";
      /* the answer's first lines were lost on the way, and with them the place to resume from: the step is given up */
      if (p && p.at == null) { delete s.pending[n]; v.status = "paused"; v.note = "The program printed too much for the step's answer to arrive whole. Press Refresh."; state = "done"; }
      keepEnd();
      readSession(s, lines.slice(endAt + 1).join("\n"));
      return { state: state, n: n };
    }
    /* the answer, cut into parts by the markers */
    var bodyLines = lines.slice(begin + 1, endAt), parts = [], cur = { part: "out", lines: [], cut: 0 };
    var mk = new RegExp("__MD" + K + ":(\\d+):([a-z0-9]+)__"), cutRe = new RegExp("^__MD_CUT__:" + K + ":(\\d+)$");
    if (begin < 0) cur.part = "lost";   /* the job channel dropped the start of a long answer: what is left is its end */
    bodyLines.forEach(function (raw) {
      var l = unprompt(s.tool, raw), c = cutRe.exec(raw.trim());
      if (c) { cur.cut += +c[1]; return; }
      var k = mk.exec(l);
      if (k && l.trim().replace(/^# |^'|'$/g, "").replace(/'$/, "") === k[0]) { parts.push(cur); cur = { part: k[2], lines: [], cut: 0 }; return; }
      cur.lines.push(l);
    });
    parts.push(cur);
    var sawStack = false, gotStack = null, out = {}, fault = "";
    parts.forEach(function (c) {
      if (c.part === "out" || c.part === "lost" || /^sys\d+$/.test(c.part)) {
        if (c.part !== "lost") { var o = parseOut(s, c.lines); for (var k2 in o) out[k2] = o[k2]; }
        addOutput(s, c.lines, c.cut);
      } else if (/^brk\d+$/.test(c.part)) {
        var b = p && p.bps ? p.bps[+c.part.slice(3)] : null;
        if (b) parseBreak(s, b, c.lines);
        /* node answers in its own order, so the program's output and its end can land in this part */
        var o2 = parseOut(s, c.lines); for (var k3 in o2) if (k3 !== "warn") out[k3] = o2[k3];
        if (s.tool === "node") addOutput(s, c.lines, c.cut);
      } else if (c.part === "stack") { sawStack = true; gotStack = parseStack(s, c.lines); if (c.cut) v.cut += c.cut; }
      else if (c.part === "locals") v.locals = parseLocals(s, c.lines);
      else if (c.part === "eval") { v.evals.push({ expr: p ? p.expr : "", value: evalValue(s.tool, c.lines) }); if (v.evals.length > 30) v.evals.shift(); }
      else if (c.part === "end" && s.tool === "node") {
        /* node answers a breakpoint when it gets round to it: a refusal can arrive after the end marker */
        if (/Could not resolve breakpoint/.test(c.lines.join("\n")) && p && p.bps) p.bps.forEach(function (b2) { if (b2.state === "set" && !b2.func) { b2.state = "refused"; b2.note = "node found no code there."; } });
      }
    });
    var moved = p && (p.kind === "start" || p.kind === "continue" || p.kind === "over" || p.kind === "into" || p.kind === "out" || p.kind === "refresh");
    if (out.status) {
      v.status = out.status; v.note = out.note;
      if (out.status === "fault") { if (gotStack && gotStack.length) setPlace(s, gotStack, true); }
      else { s.ended = true; v.stack = []; v.locals = []; v.localsOf = ""; v.inLib = ""; if (s.snapshot && p && p.bps && p.bps[0] && out.status === "finished") v.note += " It ended before it reached " + (p.bps[0].func ? p.bps[0].func + "()" : "line " + p.bps[0].line) + "."; }
    } else if (moved) {
      if (sawStack && gotStack.length) {
        setPlace(s, gotStack, false);
        fault = out.fault || "";
        v.status = fault ? "fault" : "paused";
        v.note = fault || (v.inLib ? "Paused inside " + v.inLib + ", outside your code. The marked line is where your code called it. Step out to come back." : "") || out.hint || out.warn || "";
        if (s.snapshot) v.note = (v.note ? v.note + " " : "") + "This is one run to the breakpoint: stepping needs Meridian Core.";
      } else if (sawStack && s.tool === "pdb") {
        /* pdb stands on its own wrapper after the last line of the program; one more step would start the program again */
        v.status = "finished"; v.note = "The program finished."; s.ended = true; v.stack = []; v.locals = []; v.localsOf = "";
      } else if (sawStack) {
        if (s.breakpoints.length && s.breakpoints.every(function (b3) { return b3.state === "refused"; }) && /no debug information/.test(s.breakpoints[0].note)) { v.status = "failed"; v.note = "The program has no debug information: rebuild with -g."; }
        else { v.status = "failed"; v.note = out.warn || "The debugger did not say where the program is."; }
        s.ended = v.status === "failed" && s.snapshot ? true : s.ended;
      } else { v.status = "paused"; v.note = "The debugger's answer did not arrive whole. Press Refresh to ask where the program is."; }
    } else if (out.warn) v.note = out.warn;
    keepEnd();
    if (p) delete s.pending[n];
    if (s.refused && s.refused.length) { v.note = (v.note ? v.note + " " : "") + s.refused.join(" "); s.refused = null; }
    readSession(s, lines.slice(endAt + 1).join("\n"));
    return { state: "done", n: n };
  }

  /* Reads the session job's own output (all of it so far, any number of times). Returns true when the view changed. */
  function readSession(s, text) {
    var v = s.view, was = v.status + "|" + v.note + "|" + s.tool, re = new RegExp("^__MD_([A-Z]+)__:" + s.key + "(?::(.*))?$");
    var lines = clean(text).split("\n"), seen = {}, build = [];
    lines.forEach(function (l) {
      var m = re.exec(l.trim());
      if (!m) { if (!/^__MD_|^exit \d+$|^\[earlier output trimmed\]$/.test(l.trim()) && l.trim()) build.push(l); return; }
      seen[m[1]] = m[2] == null ? "" : m[2];
      if (m[1] === "TOOL") noteTool(s, m[2] || "");
      if (m[1] === "READY") s.ready = true;
      if (m[1] === "REAL" && okFile(m[2]) && !(s.lang === "python" && /;;|,/.test(m[2]))) s.real = m[2];
    });
    if (s.over) return false;
    if ("FAIL" in seen) {
      var why = seen.FAIL; v.status = "failed"; s.ended = true; s.over = true;
      if (why === "tools") { var need = missing(s); v.note = need.reason; v.install = need.install; }
      else if (why === "build") { v.note = "The build failed. The compiler's messages are in the output."; v.output += build.join("\n") + "\n"; }
      else if (why === "running") v.note = "A session with this name is already running. Stop it first.";
      else if (why === "input") v.note = "This program reads from the keyboard (input() or sys.stdin). A debug session has no keyboard: pdb's own commands arrive on that input. Give the program its input another way (a file or fixed values), then debug it. Nothing was started.";
      else if (why === "file") v.note = "The file " + s.base + " could not be opened.";
      else v.note = "The session's private folder could not be prepared.";
    } else if ("IDLE" in seen) { v.status = "stopped"; v.note = "The session was idle for " + Math.round(IDLE_SECS / 60) + " minutes and was ended. Its folder is removed."; s.ended = true; s.over = true; }
    else if ("FLOOD" in seen) { v.status = "stopped"; v.note = "The program printed more than " + Math.round(FLOOD_BYTES / 1048576) + " MB, so the session was ended."; s.ended = true; s.over = true; }
    else if ("STOPPED" in seen) { if (v.status !== "finished" && v.status !== "failed") { v.status = "stopped"; v.note = "Stopped. The session's folder is removed."; } s.ended = true; s.over = true; }
    else if ("EXIT" in seen) {
      var code = parseInt(seen.EXIT, 10);
      s.over = true;
      if (code === 137) { v.status = "killed"; v.note = STOPPED_BY_ANDROID + ". " + ANDROID_HINT; }
      else if (s.snapshot && (v.status === "paused" || v.status === "fault" || v.status === "finished" || v.status === "failed")) { /* the one pass ends by design */ }
      else if (s.snapshot) { v.status = "stopped"; v.note = "The program did not reach the breakpoint within the time allowed, so the run was ended."; for (var k9 in s.pending) delete s.pending[k9]; }
      else if (v.status !== "finished" && v.status !== "failed" && v.status !== "stopped" && v.status !== "killed") { v.status = "stopped"; v.note = "The debugger ended" + (isNaN(code) || code === 0 ? "." : " (exit status " + code + ")."); }
      s.ended = true;
    }
    return was !== v.status + "|" + v.note + "|" + s.tool;
  }
  function noteTool(s, rest) {
    var a = String(rest).split(":");
    s.found = s.found || {}; s.found[a[0]] = a.slice(1).join(":");
    if (a[0] !== "clang" && a[1] && !s.tool && toolsFor(s.lang).debuggers.indexOf(a[0]) >= 0) s.tool = a[0];
  }
  /* Read-only: which of a language's tools are installed. For the one-pass run of a C program, where the debugger has to
     be known before the run is written. Prints __MD_TOOL__:probe:<tool>:<path or nothing>. */
  function probeScript(lang) {
    var t = toolsFor(lang);
    if (!t) return null;
    return t.debuggers.concat(t.needs).map(function (name) {
      var bins = name === "clang" && lang === "cpp" ? ["clang++"] : TOOLS[name].bins;
      return 'echo "__MD_TOOL__:probe:' + name + ':$(' + findLine(bins) + ' 2>/dev/null | head -n 1)"';
    }).join("\n");
  }
  /* Reads probeScript's output: { ok, tool } or { ok: false, missing, install, reason }; unknown when the check did not finish. */
  function parseProbe(lang, text) {
    var t = toolsFor(lang), f = {}, n = 0;
    if (!t) return { ok: false, reason: "This file type is not supported by the debugger." };
    clean(text).split("\n").forEach(function (l) { var m = /^__MD_TOOL__:probe:([a-z]+):(.*)$/.exec(l.trim()); if (m) { f[m[1]] = m[2].trim(); n++; } });
    if (n < t.debuggers.length + t.needs.length) return { ok: false, unknown: true, reason: "The tool check did not finish." };
    var need = missing({ lang: lang, found: f });
    if (need.missing.length) return { ok: false, missing: need.missing, packages: need.packages, install: need.install, reason: need.reason };
    return { ok: true, tool: t.debuggers.filter(function (d) { return f[d]; })[0] };
  }
  function missing(s) {
    var t = toolsFor(s.lang), f = s.found || {}, miss = [];
    var dbg = t.debuggers.filter(function (d) { return f[d]; })[0];
    if (!dbg) miss.push(s.forced ? s.tool : t.debuggers[0]);
    t.needs.forEach(function (n) { if (!f[n]) miss.push(n); });
    var pkgs = miss.map(function (n) { return TOOLS[n].pkg; });
    return { missing: miss, packages: pkgs, install: pkgs.length ? "pkg install -y " + pkgs.join(" ") : "",
      reason: miss.map(function (n) { return TOOLS[n].name; }).join(" and ") + (miss.length > 1 ? " are" : " is") + " not installed in Termux. Nothing was started." };
  }
  /* The session's job is gone and nothing said why: the whole job was taken away. On Android that is the system ending
     background work, not the user's program crashing. Returns true when the view changed. */
  function jobLost(s) {
    if (s.over) return false;
    s.over = true; s.ended = true; s.view.status = "killed"; s.view.note = STOPPED_BY_ANDROID + ". " + ANDROID_HINT;
    return true;
  }
  /* An action's job ended without its answer (Termux was closed, the job was replaced). The action is forgotten so the
     session is not stuck waiting; the page offers Refresh. */
  function forget(s, n) {
    if (!s.pending[n]) return false;
    delete s.pending[n];
    if (s.view.status === "running") { s.view.status = "paused"; s.view.note = "The last step's answer did not arrive. Press Refresh to ask the debugger where the program is."; }
    return true;
  }
  /* The user pressed Stop and the job was cancelled before it could say so. */
  function userStopped(s) {
    if (s.over) return false;
    s.over = true; s.ended = true;
    if (s.view.status !== "finished" && s.view.status !== "failed") { s.view.status = "stopped"; s.view.note = "Stopped. The session's folder is removed."; }
    return true;
  }

  /* ---------- entry point for Diagnose and the code check ---------- */
  var opener = null;
  /* MeridianDebug.open({ file, line, lang }) opens the debugger on a file, with a breakpoint on the line when one is given.
     Nothing runs: the page shows the session's bubble first. Returns true when the Debugger page took it. */
  function open(req) {
    req = req || {};
    var out = { file: String(req.file || ""), line: okLine(req.line) ? Number(req.line) : null, lang: LANGS[req.lang] ? req.lang : langOf(req.file) };
    if (!opener) return false;
    try { opener(out); } catch (e) { return false; }
    return true;
  }
  function onOpen(fn) { opener = typeof fn === "function" ? fn : null; }

  W.MeridianDebug = {
    LIMIT: LIMIT, HOME_DIR: HOME_DIR, IDLE_SECS: IDLE_SECS, WAIT_SECS: WAIT_SECS, SNAPSHOT_SECS: SNAPSHOT_SECS,
    STOPPED_BY_ANDROID: STOPPED_BY_ANDROID, ANDROID_HINT: ANDROID_HINT, LANGS: LANGS, TOOLS: TOOLS,
    langOf: langOf, toolsFor: toolsFor, readsInput: readsInput, createSession: createSession, purpose: purpose, declared: declared,
    sessionScript: sessionScript, action: action, collectScript: collectScript, pauseScript: pauseScript, pauseRefusal: pauseRefusal,
    stopScript: stopScript, stopAllScript: stopAllScript, snapshotScript: snapshotScript,
    readAnswer: readAnswer, readSession: readSession, jobLost: jobLost, userStopped: userStopped, forget: forget, preview: preview, useTool: useTool,
    sourceScript: sourceScript, readSource: readSource, setSource: setSource, listScript: listScript, parseList: parseList,
    probeScript: probeScript, parseProbe: parseProbe, open: open, onOpen: onOpen, util: { jsNames: jsNames, clean: clean, breakRefusal: breakRefusal, missing: missing }
  };
})(typeof window !== "undefined" ? window : globalThis);
