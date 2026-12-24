/* MERIDIAN_RECIPES  meridian-recipes.js: Parallel's Recipe Compiler (3.0.00).

   From "it worked once" to a recipe that is safe to run again: preconditions, steps, a rollback for every step that changes
   something, and a post-test that measures the result. The compiler needs no model:
     - every command is sorted: read (changes nothing), transient (stops something, stores nothing), change, or unknown
     - a change gets its rollback from the command itself: what it touches is saved first (a setting's value, a file's bytes,
       whether a package was there), and the undo puts exactly that back
     - a step with no rollback (an unknown command, or one that cannot be undone) is marked irreversible and needs its own yes
     - commands that would wreck the phone or run code from the internet unseen are refused or flagged, with the reason
     - the script is syntax-checked (bash -n) in Termux before the first run
     - a post-test is required: one is derived from the steps when it can be (the package is installed, the setting reads
       back, the file exists); otherwise the recipe stays a draft until you add one
   Running: preconditions must all pass; a failing step rolls back what ran before it, in reverse; a failing post-test rolls
   back everything. Three clean runs Core accepted, and no failure, make a recipe proven. A run Core refuses is not one of those three, and the skill is not stored. Core's Mind keeps a proven recipe only after it accepted the runs.
   Models are optional and only propose: the main model drafts steps from your words, the helper proposes an undo for a
   command the compiler does not know, the judge reviews the finished recipe. Nothing a model writes runs without the
   compiler's checks and your Run. */
(function (W) {
  "use strict";
  if (W.MeridianRecipes) return;
  var KEY = "m-recipes", ST = "$HOME/.meridian/recipes", STC = "/data/local/tmp/.meridian/recipes";

  function load() { try { return JSON.parse(W.localStorage.getItem(KEY) || "[]") || []; } catch (e) { return []; } }
  function save(list) {   /* what storage holds (C7): only a full storage drops the oldest draft, never a proven recipe */
    for (;;) {
      try { W.localStorage.setItem(KEY, JSON.stringify(list)); return true; }
      catch (e) {
        if (!(e && (e.name === "QuotaExceededError" || e.code === 22))) return false;
        var i = -1; for (var k = list.length - 1; k >= 0; k--) if (list[k].status !== "proven") { i = k; break; }
        if (i < 0) return false; list.splice(i, 1);
      }
    }
  }
  function sq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  /* a path for the shell: ~ and $HOME must still expand (they do not inside single quotes), anything else stays literal */
  function qp(p) {
    p = String(p).replace(/^(['"])(.*)\1$/, "$2");
    var home = /^~(\/|$)/.test(p) ? p.replace(/^~/, "") : /^\$HOME(\/|$)/.test(p) ? p.replace(/^\$HOME/, "") : null;
    var dq = function (x) { return x.replace(/(["\\$`])/g, "\\$1"); };
    return home != null ? "\"$HOME" + dq(home) + "\"" : "\"" + dq(p) + "\"";
  }
  function id() {
    var r = ""; try { r = Array.prototype.map.call(W.crypto.getRandomValues(new Uint8Array(4)), function (x) { return (x % 36).toString(36); }).join(""); } catch (e) { r = Math.random().toString(36).slice(2, 6); }
    return "r" + Date.now().toString(36) + r;
  }
  /* a word as it goes back into a command: plain ones stay readable, anything else is quoted */
  function wq(s) { return /^[\w@%+=:,.\/-]+$/.test(s) ? s : sq(s); }

  /* ---------------------------------------------------------------- the shell's own grammar, as far as a command can be judged
     cut(cmd): the simple commands of a line in order, each { w: [{ t: text, dyn: the shell still decides it }], to: [files it writes to] },
     and subs: the text of every command substitution. null: something this does not read (a loop, a here-document, a subshell); what it
     cannot read is never called harmless. */
  function cut(cmd) {
    var s = String(cmd), i = 0, out = [], subs = [], cur = { w: [], to: [] }, word = null, redir = null, bad = false;
    function add(t, dyn) { if (!word) word = { t: "", dyn: false }; word.t += t; if (dyn) word.dyn = true; }
    function endWord() { if (!word) return; if (redir) { if (redir !== "<") cur.to.push(word); redir = null; } else cur.w.push(word); word = null; }
    function endCmd() { endWord(); if (redir) bad = true; if (cur.w.length || cur.to.length) out.push(cur); cur = { w: [], to: [] }; }
    function sub() {   /* at "$(" or "<(": its text, to be judged on its own */
      var d = 1, j = i + 2, q = "";
      for (; j < s.length && d; j++) { var c = s.charAt(j); if (q) { if (c === "\\" && q === '"') j++; else if (c === q) q = ""; } else if (c === "'" || c === '"') q = c; else if (c === "\\") j++; else if (c === "(") d++; else if (c === ")") d--; }
      if (d) { bad = true; i = s.length; return; }
      subs.push(s.slice(i + 2, j - 1)); i = j;
    }
    function dollar() {
      var rest = s.slice(i), m;
      if (rest.slice(0, 3) === "$((") { bad = true; i += 3; return; }
      if (rest.slice(0, 2) === "$(") { sub(); add("$( )", true); return; }
      m = /^\$(\{HOME\}|HOME(?!\w))/.exec(rest); if (m) { add("$HOME", !!(word && word.t)); i += m[0].length; return; }
      m = /^\$(\{[^}`$(]*\}|\w+|[?#@*!$-])/.exec(rest); if (m) { add(m[0], true); i += m[0].length; return; }
      add("$", false); i++;
    }
    while (i < s.length && !bad) {
      var c = s.charAt(i);
      if (c === "'") { var e = s.indexOf("'", i + 1); if (e < 0) { bad = true; break; } add(s.slice(i + 1, e).replace(/^(~|\$HOME)(?=\/|$)/, "./$1")); i = e + 1; continue; }
      if (c === '"') {
        i++; add("");
        while (i < s.length && s.charAt(i) !== '"') {
          var k = s.charAt(i);
          if (k === "\\" && /["\\$`]/.test(s.charAt(i + 1))) { add(s.charAt(i + 1)); i += 2; }
          else if (k === "$") dollar(); else if (k === "`") { bad = true; break; } else { add(k); i++; }
        }
        if (s.charAt(i) !== '"') bad = true; i++; continue;
      }
      if (c === "\\") { if (s.charAt(i + 1) === "\n") { i += 2; continue; } add(s.charAt(i + 1)); i += 2; continue; }
      if (c === "$") { dollar(); continue; }
      if (c === "`" || c === "(" || c === ")") { bad = true; break; }
      if (c === "#" && !word) { while (i < s.length && s.charAt(i) !== "\n") i++; continue; }
      if (c === " " || c === "\t" || c === "\r") { endWord(); i++; continue; }
      if (c === "\n" || c === ";") { endCmd(); i++; continue; }
      if (c === "|" || c === "&") {
        if (c === "&" && s.charAt(i + 1) === ">") { endWord(); redir = ">"; i += s.charAt(i + 2) === ">" ? 3 : 2; continue; }
        if (c === "&" && s.charAt(i + 1) !== "&") cur.bg = true;
        endCmd(); i += s.charAt(i + 1) === c ? 2 : 1; continue;
      }
      if (c === "<" || c === ">") {
        if (word && /^\d$/.test(word.t)) word = null; else endWord();
        var n = s.slice(i);
        if (/^<<|^<>/.test(n)) { bad = true; break; }
        if (/^[<>]\(/.test(n)) { sub(); add("( )", true); continue; }
        var dup = /^[<>]&(\d|-)/.exec(n); if (dup) { i += dup[0].length; continue; }
        redir = c === "<" ? "<" : ">"; i += /^>[>|]/.test(n) ? 2 : 1; continue;
      }
      if (/[*?[\]{}]/.test(c)) { add(c, true); i++; continue; }
      add(c); i++;
    }
    endCmd();
    if (bad || !out.length) return null;
    var keyword = /^(if|then|else|elif|fi|for|while|until|do|done|case|esac|function|select|\{|\}|!)$/;
    if (out.some(function (x) { return x.w.length && keyword.test(x.w[0].t); })) return null;
    return { all: out, subs: subs };
  }
  function texts(c) { return c.w.map(function (x) { return x.t; }); }

  /* ---------------------------------------------------------------- what can never run, and what needs a warning
     The first list is a net for the worst, not a proof that the rest is safe: what the compiler does not know is "unknown" and asks. */
  var REFUSE = [
    [/\bdd\b[^|]*\bof=["']?\/dev\//, "writes straight to a device"],
    [/\bmkfs(\.\w+)?\b/, "formats a filesystem"],
    [/:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, "a fork bomb"],
    [/>\s*["']?\/dev\/(block|sd[a-z]|mmcblk)/, "writes over a disk"]
  ];
  var NET = /\b(curl|wget|aria2c)\b/, RUNS = /\|\s*((sudo|env|exec|busybox|command)\s+)*(\S*\/)?((ba|z|da|k|mk|a)?sh|python[\d.]*|perl|node|ruby|php)\b|\b(eval|source)\b|(^|[;&|]\s*)\.\s+\S|<\(|\b(ba|z|da|k|mk)?sh\s+-\w*c\b/;
  var FLAG = [
    [{ test: function (c) { return NET.test(c) && RUNS.test(c); } }, "runs code from the internet without showing it"],
    [/\b(reboot|shutdown|svc\s+power)\b/, "restarts or powers off the phone"],
    [/\bpm\s+(uninstall|clear)\b/, "removes an app or its data"],
    [/\b(su|tsu|sudo|doas)\b/, "asks for root"]
  ];
  var TREES = /^(|\/|~|\/sdcard|\/storage(\/(emulated(\/0)?|self(\/primary)?))?|\/mnt(\/sdcard)?|\/data(\/(data(\/com\.termux(\/files(\/(home|usr))?)?)?|user(\/0(\/com\.termux(\/files(\/(home|usr))?)?)?)?|local(\/tmp)?|app|media(\/0)?))?|\/root|\/home(\/[^\/]+)?|\/etc|\/usr|\$PREFIX|\$\{PREFIX\}|~\/\.meridian)$|^\/(system|vendor|product|odm|apex|dev|proc|sys|boot|metadata)(\/|$)/;
  /* a path with what it means the same as: "$HOME", ~/, a doubled or last slash, /., and everything in it (/*) */
  function place(t) { t = String(t).replace(/^\$HOME(?=\/|$)/, "~").replace(/\/{2,}/g, "/").replace(/(\/(\*|\.|\.\[!?\.?\]?\*))+$/, "").replace(/(.)\/$/, "$1"); return t === "" || t === "*" ? "/" : t; }
  function wreck(cmd, deep) {
    var c = cut(cmd); if (!c) {   /* not readable: the plain text decides */
      return /\brm\s+(-\S+\s+)*["']?(\/|~|\$HOME|\/sdcard|\/storage\/emulated\/0)["']?\/?(\s|$|\*|;)/.test(cmd) && /\brm\s[^;|&]*(-\w*[rRf]|--(recursive|force))/.test(cmd) ? "deletes a whole storage root" : "";
    }
    for (var i = 0; i < c.all.length; i++) {
      var w = texts(c.all[i]); while (w.length && /^(sudo|su|tsu|doas|env|exec|command|nohup|time|busybox|toybox|nice|timeout|\d+[smh]?|\w+=.*)$/.test(w[0])) w.shift();
      var name = String(w[0] || "").replace(/^.*\//, ""), opts = w.slice(1).filter(function (x) { return /^-/.test(x); }).join(" "), rest = w.slice(1).filter(function (x) { return !/^-/.test(x); });
      var root = rest.some(function (x) { return TREES.test(place(x)); }), star = rest.some(function (x) { return /\/\*$/.test(x) && TREES.test(place(x)); });
      if (name === "rm" && (root && /(^| )-\w*[rR]|--recursive/.test(opts) || star)) return "deletes a whole storage root";
      if (name === "find" && root && w.some(function (x, k) { return x === "-delete" || /^-(exec|ok)(dir)?$/.test(x) && /^(\S*\/)?(rm|shred|unlink)$/.test(w[k + 1] || ""); })) return "deletes a whole storage root";
      if (name === "chmod" && rest.length > 1 && rest.slice(1).some(function (x) { return TREES.test(place(x)); }) && (/^[0-7]*[2367]$/.test(rest[0]) || /(^|,)([ugo]*[ao][ugo]*|)\+[rXxst]*w/.test(rest[0]) || /(^| )-\w*R|--recursive/.test(opts))) return "opens a whole tree to everyone, or changes all of it";
      if (/^(ba|z|da|k|mk)?sh$/.test(name) && !deep) { var k2 = w.findIndex(function (x) { return /^-\w*c$/.test(x); }); if (k2 > 0 && w[k2 + 1]) { var r1 = wreck(w[k2 + 1], true); if (r1) return r1; } }
      if (name === "eval" && !deep) { var r2 = wreck(w.slice(1).join(" "), true); if (r2) return r2; }
    }
    for (var j = 0; j < c.subs.length; j++) { var r3 = deep === 5 ? "" : wreck(c.subs[j], typeof deep === "number" ? deep + 1 : 1); if (r3) return r3; }
    return "";
  }
  function screen(cmd) {
    cmd = String(cmd == null ? "" : cmd);
    for (var i = 0; i < REFUSE.length; i++) if (REFUSE[i][0].test(cmd)) return { refuse: REFUSE[i][1] };
    var w = wreck(cmd); if (w) return { refuse: w };
    for (var j = 0; j < FLAG.length; j++) if (FLAG[j][0].test(cmd)) return { flag: FLAG[j][1] };
    return {};
  }

  /* ---------------------------------------------------------------- does it only read? Every command of the line must */
  var READS = /^(ls|cat|head|tail|grep|egrep|fgrep|stat|wc|du|df|echo|printf|pwd|which|type|uname|getprop|id|whoami|printenv|sha256sum|md5sum|sha1sum|diff|cmp|test|\[|true|false|ps|top|free|uptime|ping|nslookup|cut|tr|basename|dirname|realpath|readlink|pgrep|pidof|seq|rev|nproc|apt-cache|dpkg-query|strings|od|xxd|base64|file|termux-info)$/;
  function has(w, re) { return w.slice(1).some(function (x) { return re.test(x); }); }
  function reads(c) {
    if (c.bg || c.to.some(function (f) { return f.dyn || !/^\/dev\/(null|stdout|stderr)$/.test(f.t); })) return false;
    var w = texts(c), a = w[0], b = w[1] || "";
    if (!a || c.w[0].dyn) return false;
    if (READS.test(a)) return !(a === "file" && has(w, /^(-C|--compile)$/)) && !(a === "xxd" && has(w, /^-r/)) && !(a === "printf" && b === "-v");
    if (a === "command") return /^-[vV]$/.test(b);
    if (a === "rg") return !has(w, /^--pre(=|$)/);
    if (a === "sort") return !has(w, /^(-\w*o|--output|--compress-program)/);
    if (a === "uniq") return w.slice(1).filter(function (x) { return !/^-/.test(x); }).length < 2;
    if (a === "find") return !has(w, /^-(exec|execdir|ok|okdir|delete|fprint\w*|fls)$/);
    if (a === "awk") return !has(w, /system\s*\(|getline|[|>]|^-(f|i|-file|-include)|@/);
    if (a === "sed") return has(w, /^(-n|--quiet|--silent)$/) && !has(w, /^-(\w*i|-in-place|f|-file)/) && w.slice(1).filter(function (x) { return !/^-/.test(x); }).slice(0, 1).every(function (x) { return /^[\d$,\s;pq]+$/.test(x) || /^\/[^\/]*\/p$/.test(x); });
    if (a === "date") return !has(w, /^(-\w*s|--set)/);
    if (a === "env") return w.length === 1;
    if (a === "dpkg") return /^(-[sLlSpI]|--(status|listfiles|list|search|print-architecture|get-selections|compare-versions|info|version))$/.test(b);
    if (a === "pkg") return /^(list-installed|list-all|search|show|files)$/.test(b);
    if (a === "ip") return !has(w, /^(add|del|delete|set|flush|change|replace|append)$/);
    if (a === "curl") return w.slice(1).every(function (x, i, l) { return /^-[sSfILkv46]+$|^--(silent|show-error|fail|head|location|max-time|connect-timeout)$|^-m$|^https?:\/\//.test(x) || /^\d+$/.test(x) && /^(-m|--max-time|--connect-timeout)$/.test(l[i - 1] || ""); });
    if (a === "dumpsys") return !has(w, /^(set|reset|unplug|enable|disable|force-idle|unforce|step|clear|write|whitelist|tempwhitelist|motion|--reset|--write|--enable|--disable|--clear)$/) && w.slice(1).every(function (x) { return !/=|^\+/.test(x); });
    if (a === "settings") return /^(get|list)$/.test(b);
    if (a === "device_config") return /^(get|list)$/.test(b);
    if (a === "cmd") return /^(get|list|status|query\S*)$/.test(w[2] || "");
    if (a === "pm") return /^(list|path)$/.test(b);
    return false;
  }
  function harmless(cmd, depth) {
    var c = cut(cmd); depth = depth || 0;
    return !!c && depth < 6 && c.all.every(reads) && c.subs.every(function (x) { return harmless(x, depth + 1); });
  }

  /* ---------------------------------------------------------------- what a file command writes to
     The target is worked out where the command runs (cp a dir puts it in dir/a) and kept in the step's folder, so the undo reads the same
     path. "had" or "new" is written last, after the copy is whole: an undo that finds neither changes nothing. */
  var KEEP = "keep() { if [ -e \"$1\" ] || [ -L \"$1\" ]; then cp -a -- \"$1\" \"$2/f\" && echo had > \"$2/s\"; else echo new > \"$2/s\"; fi; }";
  var BACK = "back() { t=$(cat \"$1/t\") || return 1; case \"$(cat \"$1/s\" 2>/dev/null)\" in"
    + " new) rm -rf -- \"$t\" ;;"
    + " had) rm -rf -- \"$t.meridian-undo\"; cp -a -- \"$1/f\" \"$t.meridian-undo\" && rm -rf -- \"$t\" && mv -- \"$t.meridian-undo\" \"$t\" ;;"
    + " *) echo \"no saved copy of $t\"; return 1 ;; esac; }";
  function at(path, from, whole) {   /* t = where it lands */
    return "t=" + qp(path) + "; " + (from == null || whole ? "" : "[ -d \"$t\" ] && t=\"${t%/}/$(basename -- " + qp(from) + ")\"; ");
  }
  function saveAll(dir, list) {
    return KEEP + "\n" + list.map(function (x, i) { var d = dir + "/" + (i + 1); return "mkdir -p " + d + " && { " + at(x.path, x.from, x.whole) + "printf %s \"$t\" > " + d + "/t && keep \"$t\" " + d + "; }"; }).join(" && ");
  }
  function backAll(dir, list) { return BACK + "\nb=0; " + list.map(function (x, i) { return "back " + dir + "/" + (i + 1) + " || b=1"; }).reverse().join("; ") + "; [ $b = 0 ]"; }
  /* the letters a command may carry here; an option that takes a word or changes where things land is not one of them */
  var OPTS = { rm: "rRfvdi", cp: "aRrfpPvuLHdxnT", mv: "fnuvT", ln: "sfnvrT", mkdir: "pv", chmod: "Rvcf", tee: "a", install: "vpDT" };
  var LONG = { recursive: "r", force: "f", verbose: "v", archive: "a", parents: "p", symbolic: "s", append: "a", "no-clobber": "n", "no-target-directory": "T", preserve: "p", update: "u" };
  function operands(name, w) {   /* { o: "letters", p: [paths] }, or null for an option not known here */
    var o = "", p = [], end = false;
    for (var i = 1; i < w.length; i++) {
      var x = w[i];
      if (end || !/^-./.test(x)) { p.push(x); continue; }
      if (x === "--") { end = true; continue; }
      if ((name === "install" || name === "mkdir") && x === "-m") { i++; continue; }
      var letters = x.slice(0, 2) === "--" ? LONG[x.slice(2)] : x.slice(1);
      if (!letters || letters.split("").some(function (l) { return OPTS[name].indexOf(l) < 0; })) return null;
      o += letters;
    }
    return { o: o, p: p };
  }
  /* a sed or perl program that only edits text: s///, or an address with d, a, i or c. e and w run and write. */
  function plainEdit(tool, x) {
    var m = /^(\d+|\$|\/(?:\\.|[^\/\\])*\/)?(,(\d+|\$|\/(?:\\.|[^\/\\])*\/))?\s*/.exec(x), r = tool === "sed" ? x.slice(m[0].length) : x;
    if (/^s[^\w\s\\]/.test(r)) {
      var d = r.charAt(1), n = 0, i = 2; for (; i < r.length && n < 2; i++) { if (r.charAt(i) === "\\") i++; else if (r.charAt(i) === d) n++; }
      return n === 2 && (tool === "sed" ? /^[gIi\d]*$/ : /^[gimsx]*$/).test(r.slice(i)) && !(tool === "perl" && /[$@]\{|[$@]\W*\(|\(\?\??\{|@\w/.test(r));
    }
    return tool === "sed" && (r === "d" || /^[aic]\s*\\?[^\n]*$/.test(r));
  }

  /* ---------------------------------------------------------------- one command, sorted, with its rollback */
  var TRANSIENT = /^(kill|pkill|killall|termux-wake-lock|termux-wake-unlock|sleep|clear|sync)$/;
  var PKG = /^[a-z0-9][a-z0-9+.-]*(=[\w.:~+-]+)?$/, KEYNAME = /^[\w.:\/-]+$/, APP = /^[A-Za-z]\w*(\.\w+)+$/;
  var INST = "inst() { dpkg-query -W -f='${Status}' \"$1\" 2>/dev/null | grep -q 'ok installed' || dpkg -s \"$1\" >/dev/null 2>&1; }; ";
  function classify(raw, n) {
    var cmd = String(raw || "").trim(), s = { cmd: cmd, n: n }, sc = screen(cmd), dir = "$D/" + n;
    if (sc.refuse) { s.kind = "refused"; s.why = "Refused: " + sc.refuse + "."; return s; }
    if (sc.flag) s.flag = sc.flag;
    if (!cmd || /^#[^\n]*$/.test(cmd)) { s.kind = "read"; return s; }
    function unknown(why) { s.kind = "unknown"; s.why = why || "The compiler does not know how to undo this command."; return s; }
    var c = cut(cmd); if (!c) return unknown("The compiler does not read this kind of shell line, so it cannot know what it changes.");
    var clean = c.subs.every(function (x) { return harmless(x, 1); });
    if (clean && c.all.every(reads)) { s.kind = "read"; return s; }
    /* only the last command of the line may change something: a step has one change, and one undo */
    if (!c.all.slice(0, -1).every(reads)) return unknown("It does several things at once. Give each change its own step, so each one gets its own rollback.");
    var last = c.all[c.all.length - 1], w = texts(last), name = w[0] || "", fixed = !last.w.some(function (x) { return x.dyn; }) && !last.to.some(function (x) { return x.dyn; });
    if (last.bg) return unknown("It goes on in the background, so the recipe cannot know how it ended.");
    if (TRANSIENT.test(name) && clean && !last.to.length || name === "am" && /^(force-stop|kill)$/.test(w[1] || "") && fixed) { s.kind = "transient"; s.why = "Stops or pauses something; nothing stored changes."; return s; }
    var quiet = last.to.every(function (x) { return x.t === "/dev/null"; });
    /* packages */
    if (/^(pkg|apt|apt-get)$/.test(name) && quiet) {
      if (/^(update|upgrade|full-upgrade|dist-upgrade)$/.test(w[1] || "")) { s.kind = "change"; s.irreversible = true; s.why = "Package upgrades cannot be rolled back to the old versions."; return s; }
      var add = /^(install|add)$/.test(w[1] || ""), del = /^(uninstall|remove|purge)$/.test(w[1] || "");
      if ((add || del) && fixed && c.all.length === 1) {
        var pk = w.slice(2).filter(function (x) { return !/^(-y|--yes|--assume-yes)$/.test(x); });
        if (!pk.length || !pk.every(function (p) { return PKG.test(p); })) return unknown("A package name or an option here is not one the compiler knows.");
        pk = pk.map(function (p) { return p.replace(/=.*/, ""); });
        s.kind = "change"; s.what = (add ? "installs " : "removes ") + pk.join(", ");
        s.save = INST + "mkdir -p " + dir + " && : > " + dir + "/list && for p in " + pk.join(" ") + "; do " + (add ? "inst \"$p\" ||" : "! inst \"$p\" ||") + " echo \"$p\" >> " + dir + "/list || exit 1; done";
        s.undo = "[ -f " + dir + "/list ] && { [ ! -s " + dir + "/list ] || pkg " + (add ? "uninstall" : "install") + " -y $(cat " + dir + "/list); }";   /* the names were checked: no spaces, no wildcards */
        s.post = pk.map(function (p) { return INST + (add ? "" : "! ") + "inst " + p; });
        if (w[1] === "purge") s.flag = s.flag || "also removes the package's own settings, which the undo does not bring back";
        return s;
      }
      return unknown();
    }
    /* Android's settings (Core's shell) */
    if (/^(settings|device_config|cmd|svc|pm)$/.test(name) && quiet) {
      if (!fixed || c.all.length !== 1) return unknown("Its words depend on the shell, so the compiler cannot know what to save.");
      var core = function (what, save, undo, post) { s.kind = "change"; s.via = "core"; s.what = what; s.save = "mkdir -p " + dir + " && " + save; s.undo = undo; if (post) s.post = [post]; return s; };
      var v = "v=$(cat " + dir + "/v) || exit 1; ";
      if (name === "settings" && w[1] === "put" && /^(system|secure|global)$/.test(w[2] || "") && KEYNAME.test(w[3] || "") && w.length === 5
        || name === "device_config" && w[1] === "put" && KEYNAME.test(w[2] || "") && KEYNAME.test(w[3] || "") && w.length === 5) {
        var k = w[2] + " " + w[3];
        return core("sets " + (name === "settings" ? "" : "device_config ") + w[2] + "/" + w[3], name + " get " + k + " > " + dir + "/v",
          v + "if [ \"$v\" = null ] || [ -z \"$v\" ]; then " + name + " delete " + k + "; else " + name + " put " + k + " \"$v\"; fi", "[ \"$(" + name + " get " + k + ")\" = " + sq(w[4]) + " ]");
      }
      var u = w.indexOf("--user"), user = "";
      if (u > 0) { if (!/^(\d+|current)$/.test(w[u + 1] || "")) return unknown(); user = " --user " + w[u + 1]; w = w.slice(0, u).concat(w.slice(u + 2)); }
      if (name === "cmd" && w[1] === "appops" && w[2] === "set" && w.length === 6 && APP.test(w[3]) && /^\w+$/.test(w[4]) && /^(allow|ignore|deny|default|foreground)$/.test(w[5])) {
        var op = user + " " + w[3] + " " + w[4];
        return core("changes " + w[4] + " for " + w[3], "{ cmd appops get" + op + " | grep -oE '(allow|ignore|deny|default|foreground)' | head -n1 > " + dir + "/v; }",
          v + "cmd appops set" + op + " \"${v:-default}\"", w[5] === "default" ? "" : "cmd appops get" + op + " | grep -q " + w[5]);
      }
      if (name === "svc" && /^(wifi|data|bluetooth)$/.test(w[1] || "") && /^(enable|disable)$/.test(w[2] || "") && w.length === 3) {
        var key = { wifi: "wifi_on", data: "mobile_data", bluetooth: "bluetooth_on" }[w[1]], on = w[2] === "enable";   /* already so before the recipe: the undo leaves it */
        return core(w[2] + "s " + w[1], "settings get global " + key + " > " + dir + "/v", v + "case \"$v\" in 0) " + (on ? "svc " + w[1] + " disable" : ":") + " ;; [12]) " + (on ? ":" : "svc " + w[1] + " enable") + " ;; *) svc " + w[1] + " " + (on ? "disable" : "enable") + " ;; esac");
      }
      if (name === "svc" && w[1] === "nfc" && /^(enable|disable)$/.test(w[2] || "") && w.length === 3) { s.kind = "change"; s.via = "core"; s.undo = "svc nfc " + (w[2] === "enable" ? "disable" : "enable"); s.what = w[2] + "s nfc"; return s; }
      if (name === "pm" && /^(disable-user|enable)$/.test(w[1] || "") && w.length === 3 && APP.test(w[2])) {
        var off = w[1] === "disable-user", was = "pm list packages -d" + user + " | grep -qx " + sq("package:" + w[2]);
        return core(w[1] + " " + w[2], "if " + was + "; then echo off; else echo on; fi > " + dir + "/v", v + "[ \"$v\" = " + (off ? "off" : "on") + " ] || pm " + (off ? "enable" : "disable-user") + user + " " + w[2], (off ? "" : "! ") + was);
      }
      return unknown();
    }
    /* files: only paths known before the command runs (no variables but $HOME, no wildcards, no command substitution); otherwise the undo
       could point at another file than the command did */
    var writes = last.to.filter(function (x) { return x.t !== "/dev/null"; }), list = null;
    if (writes.some(function (x) { return x.dyn; })) return unknown("Its path depends on the shell (a variable or a wildcard), so the compiler cannot know what to save.");
    if (writes.length) {
      if (!clean || !reads({ w: last.w, to: [] })) return unknown("It writes a file and does something else as well. Give each change its own step.");
      list = writes.map(function (x) { return { path: x.t }; });
    } else if (OPTS[name] || name === "sed" || name === "perl") {
      if (!fixed) return unknown("Its path depends on the shell (a variable or a wildcard), so the compiler cannot know what to save.");
      if (name === "sed" || name === "perl") {
        var prog = [], files = [], inPlace = false, strange = false;
        for (var i = 1; i < w.length; i++) {
          if (name === "sed" ? /^(-i\S*|--in-place\S*)$/.test(w[i]) : /^-p?i(\.\w+)?$|^-pi(\.\w+)?e$|^-p$/.test(w[i])) { if (/i/.test(w[i])) inPlace = true; if (/e$/.test(w[i]) && name === "perl") prog.push(w[++i] || ""); }
          else if (w[i] === "-e") prog.push(w[++i] || ""); else if (/^-[Er]$|^--regexp-extended$/.test(w[i]) && name === "sed") continue; else if (/^-./.test(w[i])) strange = true; else files.push(w[i]);
        }
        if (name === "sed" && !prog.length && files.length) prog.push(files.shift());
        if (!inPlace || strange || !prog.length || !files.length || !prog.every(function (x) { return plainEdit(name, x); })) return unknown("This " + name + " program may do more than change text, so the compiler does not say it can undo it.");
        list = files.map(function (f) { return { path: f }; });
      } else {
        var o = operands(name, w); if (!o || !o.p.length) return unknown("An option here is not one the compiler knows.");
        var p = o.p, whole = /T/.test(o.o) || name === "ln" && /n/.test(o.o), src = p.slice(0, -1), dst = p[p.length - 1];
        if (name === "rm") {
          s.kind = "change"; s.flag = s.flag || "deletes files"; s.what = "deletes " + p.join(", ");
          s.save = saveAll(dir, p.map(function (x) { return { path: x }; })); s.undo = backAll(dir, p);
          s.post = p.map(function (x) { return "test ! -e " + qp(x); }); return s;
        }
        if (name === "mkdir") {   /* the folders that were not there, deepest first; the undo takes away only empty ones */
          s.kind = "change"; s.what = "makes " + p.join(", "); s.post = p.map(function (x) { return "test -d " + qp(x); });
          s.save = "mkdir -p " + dir + " && : > " + dir + "/new && for d in " + p.map(qp).join(" ") + "; do while [ ! -e \"$d\" ]; do printf '%s\\n' \"$d\" >> " + dir + "/new || exit 1; d=$(dirname -- \"$d\"); done; done";
          s.undo = "b=0; while IFS= read -r d; do [ ! -d \"$d\" ] || rmdir -- \"$d\" || b=1; done < " + dir + "/new && [ $b = 0 ]"; return s;
        }
        if (name === "chmod") {
          if (p.length < 2 || !/^([0-7]{3,4}|[ugoa]*[-+=][rwxXst]*(,[ugoa]*[-+=][rwxXst]*)*)$/.test(p[0])) return unknown();
          var tree = /R/.test(o.o) ? "" : " -maxdepth 0", fs = p.slice(1);
          s.kind = "change"; s.what = "changes who may use " + fs.join(", "); s.post = fs.map(function (x) { return "test -e " + qp(x); });
          s.save = "mkdir -p " + dir + " && find -H " + fs.map(function (x) { return qp(x.replace(/^-/, "./-")); }).join(" ") + tree + " ! -type l -exec stat -c '%a %n' {} + > " + dir + "/modes";
          s.undo = "b=0; while IFS= read -r l; do chmod -- \"${l%% *}\" \"${l#* }\" || b=1; done < " + dir + "/modes && [ $b = 0 ]"; return s;
        }
        if (name === "tee") list = p.map(function (x) { return { path: x }; });
        else {
          if (p.length < 2) return unknown("The compiler needs to see both ends of this command.");
          list = src.map(function (f) { return { path: dst, from: f, whole: whole }; });
          if (name === "mv") {
            s.kind = "change"; s.what = "moves " + src.join(", ") + " to " + dst; s.save = saveAll(dir, list); s.post = src.map(function (f) { return "test ! -e " + qp(f); });
            s.undo = BACK + "\nb=0; " + src.map(function (f, i) { var d = dir + "/" + (i + 1), q = qp(f);
              /* still at its old place: it was never moved, and what was at the other end is untouched */
              return "if [ -f " + d + "/s ]; then t=$(cat " + d + "/t); if [ -e " + q + " ] || [ -L " + q + " ]; then :; elif mv -- \"$t\" " + q + "; then [ \"$(cat " + d + "/s)\" = new ] || back " + d + " || b=1; else b=1; fi; else b=1; fi"; }).reverse().join("; ") + "; [ $b = 0 ]";
            return s;
          }
        }
      }
    }
    if (list && list.length) {
      s.kind = "change"; s.save = saveAll(dir, list); s.undo = backAll(dir, list); s.what = "changes " + list.map(function (x) { return x.path; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).join(", ");
      s.post = list.map(function (x) { return "test -e " + qp(x.path); }).filter(function (x, i, l) { return l.indexOf(x) === i; });
      return s;
    }
    return unknown();
  }

  /* ---------------------------------------------------------------- a recipe from steps */
  function side(v) { return v === "core" ? "core" : "termux"; }
  function compile(o) {
    var r = { id: o.id || id(), title: String(o.title || "Recipe").slice(0, 120), intent: String(o.intent || "").slice(0, 600), source: o.source || "hand",
      pre: (o.pre || []).map(function (c, i) { return { name: (c.name || "Check " + (i + 1)), script: String(c.script || c), via: side(c.via) }; }),
      steps: [], post: [], issues: [], status: "draft", proofs: { ok: 0, fail: 0 }, at: Date.now() };
    (o.steps || []).forEach(function (c, i) {
      var st = classify(typeof c === "string" ? c : c.cmd, i + 1);
      if (c && typeof c === "object") {
        if (c.via && (st.kind === "unknown" || st.kind === "read")) st.via = side(c.via);
        /* an undo that came with the step is judged like any other command: one that is refused or warned about is no undo */
        if (c.undo && (st.kind === "unknown" || st.irreversible)) {
          var su = screen(c.undo);
          if (su.refuse || su.flag) r.issues.push({ level: "warn", step: i + 1, text: "Step " + (i + 1) + "'s own undo was not taken: it " + (su.refuse || su.flag) + "." });
          else { st.undo = String(c.undo); st.undoFrom = c.undoFrom || "given"; st.kind = "change"; st.irreversible = /model/.test(st.undoFrom); if (st.irreversible) st.why = "its undo comes from a model and no run has proven it"; else delete st.why; }
        }
      }
      st.via = side(st.via);
      if (st.kind === "refused") r.issues.push({ level: "refuse", step: i + 1, text: st.why });
      if (st.kind === "unknown" || st.irreversible) { st.irreversible = true; r.issues.push({ level: "confirm", step: i + 1, text: "Step " + (i + 1) + " cannot be rolled back: " + (st.why || "no undo") }); }
      if (st.flag) r.issues.push({ level: "warn", step: i + 1, text: "Step " + (i + 1) + " " + st.flag + "." });
      r.steps.push(st);
    });
    /* the post-test: given, else derived from the steps */
    r.post = (o.post || []).map(function (c, i) { return { name: c.name || "Test " + (i + 1), script: String(c.script || c), via: side(c.via) }; });
    /* a check is a command too: a given one that would wreck the phone is refused, and one that does more than read needs the owner's yes */
    r.pre.concat(r.post).forEach(function (c) {
      var sc = screen(c.script);
      if (sc.refuse) r.issues.push({ level: "refuse", text: "The check \"" + c.name + "\" " + sc.refuse + "." });
      else if (sc.flag || !harmless(c.script)) { r.asks = true; r.issues.push({ level: "confirm", text: "The check \"" + c.name + "\" does more than read" + (sc.flag ? ": it " + sc.flag : "") + ": " + c.script.slice(0, 200) }); }
    });
    if (!r.post.length) r.steps.forEach(function (s) { (s.post || []).forEach(function (p) { r.post.push({ name: "After step " + s.n, script: p, via: s.via }); }); });
    if (!r.post.length) r.issues.push({ level: "draft", text: "No post-test: add one that proves the result, then the recipe can run." });
    if (!r.steps.length) r.issues.push({ level: "draft", text: "No steps." });
    r.ready = !r.issues.some(function (x) { return x.level === "refuse" || x.level === "draft"; });
    return r;
  }

  /* ---------------------------------------------------------------- running (run: {termux(script, cb), core(script, cb)}, like the Doctor's) */
  function exitOf(out) {
    /* null: the runner did not answer. A body with no "exit N" line is the same: the code was not reported, so it is not 0. */
    if (out == null) return -1;
    var m = ("\n" + String(out)).match(/\nexit (-?\d+)\s*$/);
    return m ? Number(m[1]) : -1;
  }
  function body(out) { return String(out || "").replace(/\n?exit -?\d+\s*$/, "").trim(); }
  function one(run, via, script, cb) {
    var f = run && run[via]; if (typeof f !== "function") { cb(null); return; }
    try { f(script, function (o) { cb(o == null ? null : String(o)); }); } catch (e) { cb(null); }
  }
  function stateDir(via, runId) { return (via === "core" ? STC : ST) + "/" + runId; }
  /* the run's folder holds copies of the owner's files: nobody else reads it, and without it nothing runs */
  function wrap(via, runId, script) { return "D=" + stateDir(via, runId) + "; (umask 077; mkdir -p \"$D\" && chmod 700 \"$D\") || exit 1\n" + script; }
  /* the syntax check: every script the recipe can run, through bash -n in Termux */
  function lint(r, run, cb) {
    var all = r.pre.concat(r.post).map(function (x) { return x.script; }).concat(r.steps.map(function (s) { return [s.save, s.cmd, s.undo].filter(Boolean).join("\n"); }));
    var b64 = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(all.join("\n")))) : "";
    one(run, "termux", "f=\"${TMPDIR:-$HOME}/rcl.$$\"; printf %s " + sq(b64) + " | base64 -d > \"$f\" && bash -n \"$f\"; c=$?; rm -f \"$f\"; exit $c", function (o) {   /* the runner adds the exit line itself: the script must end with bash -n's own code */
      cb(o == null ? { ok: false, why: "Termux did not answer, so the syntax could not be checked." } : exitOf(o) === 0 ? { ok: true } : { ok: false, why: "Syntax: " + body(o).split("\n").slice(0, 3).join(" ") });
    });
  }
  function execute(r, run, opts, done) {
    opts = opts || {}; var log = [], runId = id(), ran = [], stuck = [], say = function (t) { log.push(t); if (opts.onLog) try { opts.onLog(t); } catch (e) { } };
    if (!r.ready) { done({ ok: false, log: ["Not ready: " + r.issues.map(function (x) { return x.text; }).join(" ")] }); return; }
    if ((r.asks || r.steps.some(function (s) { return s.irreversible; })) && !opts.confirmIrreversible) { done({ ok: false, needConfirm: true, log: ["This recipe has steps that cannot be rolled back, or checks that do more than read. Confirm them to run."] }); return; }
    function rollback(why, cb) {
      say("Rolling back (" + why + ")…");
      var list = ran.slice().reverse();
      (function next() {
        var s = list.shift(); if (!s) { cb(); return; }
        if (!s.undo) { say("  step " + s.n + ": nothing to undo" + (s.irreversible ? " (it could not be undone)" : "")); next(); return; }
        one(run, s.via, wrap(s.via, runId, s.undo), function (o) {
          var x = exitOf(o); if (x !== 0) stuck.push({ n: s.n, via: s.via });
          say("  step " + s.n + (x === 0 ? " undone" : " NOT undone (exit " + x + "): " + body(o).split("\n").slice(-2).join(" "))); next();
        });
      })();
    }
    /* notCounted: a precondition that does not hold says the phone is not ready, not that the recipe is wrong */
    function finish(ok, why, notCounted) {
      var mind = W.MeridianMind && MeridianMind.available && MeridianMind.available();
      if (notCounted || !mind) { ended(ok, why, notCounted, mind, null); return; }
      W.MeridianEngines.ask("knowledge", "outcome", { action: "recipe:" + r.id, reward: ok ? 1 : 0, evidence: (ok ? "post-test passed" : why || "failed").slice(0, 200) }, { from: "recipes" })
        .then(function (a) { return a; }, function (e) { return { state: "failed", why: String(e && e.message || e || "no answer").slice(0, 160) }; })
        .then(function (a) { ended(ok, why, notCounted, mind, a); });
    }
    /* told: what Core said to the outcome (null: it was not asked). One that waits for Core is on its way, not refused. */
    function ended(ok, why, notCounted, mind, told) {
      /* A precondition that does not hold is the phone, not the recipe: Core is not told it failed.
         A run Core refuses is not one of the three that make a recipe proven, and the skill is not stored. */
      var kept = !told || told.state === "done";
      if (!notCounted && ok && kept) r.proofs.ok += 1;
      else if (!notCounted && !ok) r.proofs.fail += 1;
      r.lastRun = Date.now();
      r.status = r.proofs.ok >= 3 && !r.proofs.fail ? "proven" : r.proofs.ok ? "tested" : r.status;
      store(r);
      if (ok && kept && mind && r.status === "proven") {
        W.MeridianEngines.ask("knowledge", "keep", { note: { kind: "skill", title: "Recipe: " + r.title, body: describe(r), trust: "SOURCE", tags: ["recipe", r.id] }, evidence: r.proofs.ok + " runs passed their post-test" }, { from: "recipes" }).then(null, function () { });
      }
      if (!kept) why = ((ok ? "The post-test passed." : why || "failed") + " Core did not keep that: " + (told.why || "no answer")).slice(0, 300);
      var reported = !!(ok && kept);
      say(reported ? "Done: the post-test passed." : ok ? "Not recorded: the post-test passed, and Core did not take it." : "Not done: " + why);
      if (stuck.length) {   /* the saved copies are the only way back: they stay, and the owner is told where */
        var where = stuck.map(function (x) { return stateDir(x.via, runId) + "/" + x.n; }).filter(function (x, i, l) { return l.indexOf(x) === i; });
        why = (why || "failed") + ". Step " + stuck.map(function (x) { return x.n; }).join(", ") + " could not be put back; what was saved stays in " + where.join(", ");
        say("Kept: " + where.join(", "));
        done({ ok: false, log: log, why: why, kept: where }); return;
      }
      var clean = function () { one(run, "termux", "rm -rf " + ST + "/" + runId, function () { done({ ok: reported, log: log, why: why || "" }); }); };
      if (r.steps.concat(r.post).some(function (s) { return s.via === "core"; })) one(run, "core", "rm -rf " + STC + "/" + runId, clean); else clean();
    }
    (function pre(i) {
      if (i >= r.pre.length) { step(0); return; }
      var c = r.pre[i]; one(run, c.via, c.script, function (o) {
        if (exitOf(o) !== 0) { say("Precondition failed: " + c.name + (o == null ? " (no answer)" : "")); finish(false, "precondition " + c.name, true); return; }
        say("Precondition holds: " + c.name); pre(i + 1);
      });
    })(0);
    function step(i) {
      if (i >= r.steps.length) { post(0); return; }
      var s = r.steps[i];
      var go = function () { one(run, s.via, wrap(s.via, runId, s.cmd), function (o) {
        ran.push(s);
        if (exitOf(o) !== 0) { say("Step " + s.n + " failed (exit " + exitOf(o) + "): " + body(o).split("\n").slice(-2).join(" ")); rollback("step " + s.n + " failed", function () { finish(false, "step " + s.n + " failed"); }); return; }
        say("Step " + s.n + ": " + (s.what || s.cmd)); step(i + 1);
      }); };
      /* no whole copy, no step: an undo without one would only make it worse */
      if (s.save) one(run, s.via, wrap(s.via, runId, s.save), function (o) {
        if (exitOf(o) === 0) { go(); return; }
        say("Step " + s.n + " did not run: what it changes could not be saved first (exit " + exitOf(o) + "): " + body(o).split("\n").slice(-2).join(" "));
        rollback("step " + s.n + " was not started", function () { finish(false, "step " + s.n + " could not be saved first"); });
      }); else go();
    }
    function post(i) {
      if (i >= r.post.length) { finish(true); return; }
      var c = r.post[i]; one(run, c.via, wrap(c.via, runId, c.script), function (o) {
        if (exitOf(o) !== 0) { say("Post-test failed: " + c.name); rollback("the post-test failed", function () { finish(false, "post-test " + c.name); }); return; }
        say("Post-test holds: " + c.name); post(i + 1);
      });
    }
  }
  function describe(r) {
    return r.intent + "\nPreconditions: " + r.pre.map(function (p) { return p.script; }).join(" ; ")
      + "\nSteps:\n" + r.steps.map(function (s) { return s.n + ". " + s.cmd + (s.undo ? "   [undo: " + s.undo + "]" : s.kind === "read" ? "" : "   [no undo]"); }).join("\n")
      + "\nPost-test: " + r.post.map(function (p) { return p.script; }).join(" ; ");
  }
  function store(r) { var l = load().filter(function (x) { return x.id !== r.id; }); l.unshift(r); save(l); return r; }

  /* ---------------------------------------------------------------- the models: they propose, the compiler decides */
  var C = function () { return W.MeridianCodegen || null; };
  function jsonIn(t) { var m = String(t || "").match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch (e) { return null; } }
  function draftFrom(text) {   /* main model: words -> {title, intent, pre, steps, post} */
    if (!C() || !C().ask) return Promise.resolve({ ok: false, why: "No model: write or pick the steps yourself." });
    return C().ask([{ role: "system", content: "You turn a phone or Termux task into a recipe. Answer JSON only: {\"title\":\"\",\"intent\":\"\",\"pre\":[\"shell check that must exit 0 before\"],\"steps\":[\"one shell command each\"],\"post\":[\"shell test that exits 0 when it worked\"]}. Termux commands; Android settings only with settings/cmd/svc/device_config. No sudo, no root." }, { role: "user", content: String(text) }], {}).then(function (a) {
      var j = jsonIn(a && a.text); if (!j || !Array.isArray(j.steps)) return { ok: false, why: "The model's answer was not a recipe." };
      var r = compile({ title: j.title, intent: j.intent || text, pre: j.pre || [], steps: j.steps, post: j.post || [], source: "model" });
      return { ok: true, recipe: r, model: a.model || "" };
    });
  }
  function undoFor(r) {   /* helper model: an undo for each step the compiler could not roll back; each one is checked again */
    var need = r.steps.filter(function (s) { return s.irreversible && s.kind === "unknown"; });
    if (!need.length || !C() || !C().askJob) return Promise.resolve(r);
    return need.reduce(function (p, s) {
      return p.then(function () {
        return C().askJob("helper", "helper", [{ role: "system", content: "Give the single shell command that exactly undoes the given command on Android/Termux, or NONE if it cannot be undone. Answer JSON only: {\"undo\":\"...\",\"why\":\"...\"}" }, { role: "user", content: s.cmd }], { slot: "worker-shell" }).then(function (a) {
          var j = jsonIn(a && a.text); if (!j || !j.undo || /^none$/i.test(j.undo)) return;
          var sc = screen(j.undo); if (sc.refuse || sc.flag) return;
          s.undo = String(j.undo); s.undoFrom = "helper model (unproven)"; s.kind = "change"; s.why = "its undo comes from the helper model and no run has proven it";
          /* a model's word does not take the owner's question away: the step still asks, it only has something to try */
          r.issues = r.issues.filter(function (x) { return x.step !== s.n || x.level !== "confirm"; });
          r.issues.push({ level: "confirm", step: s.n, text: "Step " + s.n + "'s undo comes from the helper model, and no run has proven it: " + s.undo.slice(0, 200) });
        });
      });
    }, Promise.resolve()).then(function () { return r; });
  }
  function review(r) {   /* judge model: risks, missing preconditions, whether the post-test proves the intent */
    if (!C() || !C().askJob) return Promise.resolve({ ok: false, notes: [] });
    return C().askJob("judge", "judge", [{ role: "system", content: "Review this recipe. Answer JSON only: {\"ok\":true|false,\"notes\":[\"short issue\"]}. Look for: a missing precondition, a post-test that does not prove the intent, a risky step, a wrong undo." }, { role: "user", content: r.title + "\n" + describe(r) }], { slot: "judge" }).then(function (a) {
      var j = jsonIn(a && a.text); return j ? { ok: !!j.ok, notes: (j.notes || []).map(String).slice(0, 12) } : { ok: false, notes: [] };
    });
  }

  W.MeridianRecipes = { classify: classify, compile: compile, lint: lint, run: execute, describe: describe, list: load, store: store,
    remove: function (rid) { save(load().filter(function (x) { return x.id !== rid; })); }, get: function (rid) { return load().filter(function (x) { return x.id === rid; })[0] || null; },
    draftFrom: draftFrom, undoFor: undoFor, review: review, screen: screen };
})(typeof window !== "undefined" ? window : globalThis);
