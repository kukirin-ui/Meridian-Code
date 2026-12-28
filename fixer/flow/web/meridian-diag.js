/* Meridian Diagnostics: the diagnostic engine of Parallel.
   It does not guess a fix from one matching line. It works like a technician:
     1. snapshot  - a structured record of the failure and of the phone (what could not be collected is listed, never invented)
     2. classify  - what kind of failure this is (primary family) and what contributed to it (contributing families)
     3. method    - each family brings ordered read-only checks; each check returns pass / fail / unknown with its raw output
     4. finding   - ranked causes; "high" only when a check confirmed it (or the program's own message states the cause
                    outright), "medium" when the error points to it but no check could confirm it, "low" for a plausible alternative. A plausible explanation is never called a confirmed cause.
     5. ladder    - fixes from the smallest (inspect) to the strongest (advanced recovery), each with what it changes, why, risk,
                    permissions, a verification and an undo where one exists.
   The engine has no DOM and runs nothing itself: the page runs the probe script it builds (read-only, every check under a
   timeout) and hands the output back. Families register themselves (MeridianDiag.register), so a new diagnostic method is a
   new entry, not a change to the engine. The same records (Snapshot, Check, Finding, Fix, Case) are what the unknown-error
   investigation and the learning layer read and write.
   Record shapes:
     Snapshot { v, id, at, cmd, cwd, out, exit (number|null), signal (string|null), keyLine, firstLine, cascade,
                facts { arch, os, sdk, kernel, termux, storageHomeKb, storagePrefixKb, memAvailKb, memTotalKb, swapFreeKb,
                        tool, toolPath, toolVersion, env {NAME: value}, secretNames [..], perms [..] },
                missing [ "what could not be collected and why" ] }
     Check    { id, family, label, cmd, timeout, result ("pass"|"fail"|"unknown"), out, rc, note }
     Finding  { primary, contributing [..], causes [ { id, family, text, confidence, confirmed, stated, evidence [..] } ] }
                (confirmed = a check proved it; stated = the program's own message names the cause outright)
     Fix      { id, level ("inspect"|"repair"|"reconfigure"|"advanced"), title, changes, why, risk, perms, cmd, verify, undo, undoCmd, manual }
     Case     { id (snapshot id), at, fixId, cmd, verified (true|false|null), device { arch, os, sdk, termux }, level "local" } */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("diag", function () { return window.MeridianDiag; });
(function (W) {
  "use strict";
  var V = 1, CHECK_TIMEOUT = 5, TOTAL_TIMEOUT = 20, OUT_CAP = 1500;
  var LEVELS = ["inspect", "repair", "reconfigure", "advanced"];
  var FAMILIES = [], BY_ID = {};

  /* ---------- small helpers ---------- */
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function bodyOf(out) { return String(out || "").replace(/\r/g, "").replace(/\n?exit -?\d+\s*$/, ""); }
  function exitOf(out) { var m = ("\n" + String(out || "")).match(/\nexit (-?\d+)\s*$/); return m ? Number(m[1]) : null; }
  function safePath(p) { return !!p && p.length < 300 && !/[\n\r\0]/.test(p); }
  function num(s) { var n = parseInt(String(s || "").replace(/[^\d-]/g, ""), 10); return isNaN(n) ? null : n; }
  function mb(kb) { return kb == null ? "?" : kb >= 1048576 ? (kb / 1048576).toFixed(1) + " GB" : Math.round(kb / 1024) + " MB"; }
  function first(cmd) {
    var c = String(cmd || "").trim(), was;
    do { was = c; c = c.replace(/^(?:(?:sudo|time|nohup|env|command|exec|nice(?:\s+-n?\s*-?\d+)?|timeout(?:\s+-\S+)*\s+\d\S*)\s+|\w+=\S*\s+)(?=\S)/, ""); } while (c !== was);   /* sudo env FOO=1 python: one after the other */
    return (c.split(/\s+/)[0] || "").replace(/^.*\//, ""); }
  /* a shell keyword (if, for, while…) is not a program: never "check that 'if' is installed" */
  function toolOk(t) { return /^[A-Za-z0-9._+-]{1,40}$/.test(t || "") && !/^(?:if|then|else|elif|fi|for|while|until|do|done|case|esac|function|select|time|coproc|in)$/.test(t); }

  /* ---------- redaction: a snapshot never keeps a secret ---------- */
  /* the family's one sanitizer (core/secrets) knows the shapes and the names; here only a shell's NAME=value is read, however short it is */
  function redact(t) {
    var S = null; try { S = MeridianPage.need("secrets"); } catch (e) { /* no secret filter: the text is not shown */ }
    if (!S) return "[not shown: the secret filter is not loaded]";
    t = String(t == null ? "" : t);
    t = t.replace(/(^|[^A-Za-z0-9_])((?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=)((?:"(?:\\[\s\S]|[^"\\])*"|'[^']*'|\\[\s\S]|[^\s;&|"'\\])+)/gm, function (a, before, pre, name) { return S.secretName(name) ? before + pre + S.MARK : a; });
    return S.mask(t);
  }

  /* ---------- reading the error: the earliest relevant failure, and what cascaded from it ---------- */
  var ERR_LINE = /\b(?:error|fatal|failed|failure|cannot|can't|couldn't|denied|not found|no such|undefined reference|exception|killed|segmentation fault|aborted|unable to|refused|timed out|not permitted|unresolved|invalid|unknown|panic)\b|^E: |Traceback \(most recent call last\)/i;
  var NOT_ERROR = /^\s*(?:warning|note|info)\b|^\s*\[(?:info|debug|warn(?:ing)?|trace)\]|^\s*debug:|^\W*(?:\w+\W+){0,4}(?:0|no) (?:errors?|failed|failures?)\b(?!.*\b[1-9]\d* (?:errors?|failed|failures?)\b)/i;
  function readError(out) {
    var lines = bodyOf(out).split("\n"), firstIx = -1, later = 0, key = "";
    for (var i = 0; i < lines.length; i++) { if (ERR_LINE.test(lines[i]) && !NOT_ERROR.test(lines[i])) { if (firstIx < 0) firstIx = i; else later++; } }
    /* a Python traceback: the cause is the exception line that closes the first traceback, not "Traceback" itself */
    var tb = -1; for (i = 0; i < lines.length; i++) if (/^Traceback \(most recent call last\)/.test(lines[i])) { tb = i; break; }
    if (tb >= 0) { for (i = tb + 1; i < lines.length; i++) if (lines[i].trim() && !/^\s/.test(lines[i]) && !/^Traceback|^During handling|^The above exception/.test(lines[i])) { key = lines[i].trim(); break; } }
    /* Node.js: the "SyntaxError: …" / "TypeError [ERR_X]: …" line above the stack; the closing "Node.js v26.1.0" names only the version */
    var node = false; for (i = lines.length - 1; i >= 0; i--) if (/^Node\.js v\d/.test(lines[i].trim())) { node = true; break; }
    if (!key && node) { for (i = 0; i < lines.length; i++) if (/^(?:Uncaught\s+)?(?:[A-Z]\w*)?(?:Error|Exception)(?:\s\[[\w-]+\])?:/.test(lines[i].trim())) { key = lines[i].trim(); break; } }
    if (!key && firstIx >= 0) key = lines[firstIx].trim();
    if (!key) { for (i = lines.length - 1; i >= 0; i--) if (lines[i].trim() && !/^Node\.js v\d/.test(lines[i].trim())) { key = lines[i].trim(); break; } }
    return { firstLine: firstIx >= 0 ? lines[firstIx].trim() : "", keyLine: key.slice(0, 400), cascade: later };
  }
  var SIGNALS = { 2: "SIGINT", 3: "SIGQUIT", 4: "SIGILL", 5: "SIGTRAP", 6: "SIGABRT", 7: "SIGBUS", 8: "SIGFPE", 9: "SIGKILL", 11: "SIGSEGV", 13: "SIGPIPE", 14: "SIGALRM", 15: "SIGTERM", 31: "SIGSYS" };
  /* a shell's own word for it: alone at a line's start, or after "bash: line 3: 1234 " and the like; not inside a sentence */
  function says(body, what) { return new RegExp("^(?:[^\\n]{0,200}?(?::|\\d)\\s+)?" + what + "\\b(?:\\s*(?:\\(|$)|\\s{2,})", "m").test(body); }
  function signalOf(code, body) {
    if (code != null && code > 128 && SIGNALS[code - 128]) return SIGNALS[code - 128];
    if (code === 0) return null;   /* it ended well: the words are its own output */
    if (/(^|\n)Killed\s*$/.test(body)) return "SIGKILL";
    if (says(body, "Segmentation fault")) return "SIGSEGV";
    if (/(^|\n)Aborted/.test(body)) return "SIGABRT";
    if (says(body, "Illegal instruction")) return "SIGILL";
    if (says(body, "Bus error")) return "SIGBUS";
    return null;
  }

  /* ---------- snapshot ---------- */
  function newId(store) {
    var n = 0; try { n = Number(store.getItem("md-diag-seq") || 0) || 0; } catch (e) { /* no stored count: this id starts at one */ }
    n++; try { store.setItem("md-diag-seq", String(n)); } catch (e) { /* the next id may not be stored */ }
    return "PH-" + ("000" + n).slice(-4);
  }
  /* in: { cmd, out, cwd, exitKnown } ; exitKnown=false means the text was pasted without an exit status */
  function snapshot(inp, store, now) {
    /* commands run through eval: the shell numbers lines inside its own wrapper, which mean nothing to the user */
    var out = redact(String(inp.out || "")).replace(/^((?:ba|z|da)?sh): eval: line \d+: /gm, "$1: ").replace(/ from `(\w+)' command on line \d+/g, " from the `$1' command"), body = bodyOf(out), code = inp.exitKnown === false ? null : exitOf(out), re = readError(out);
    var s = { v: V, id: newId(store || { getItem: function () { return 0; }, setItem: function () { } }), at: now || new Date().toISOString(),
      cmd: redact(String(inp.cmd || "").trim()), cwd: String(inp.cwd || ""), out: out.slice(-16000), exit: code, signal: signalOf(code, body),
      keyLine: re.keyLine, firstLine: re.firstLine, cascade: re.cascade, facts: { env: {}, secretNames: [], perms: [] }, missing: [] };
    if (code == null) s.missing.push("exit status: the process left none (pasted text, or Android ended the process)");
    if (!s.cmd) s.missing.push("command: not given, only its output");
    if (!s.cwd) s.missing.push("working folder: not known for this error");
    return s;
  }

  /* ---------- the probe script: evidence + the checks of the families in play, one batch, all read-only ---------- */
  var EVIDENCE = [
    ["ev.arch", "uname -m"], ["ev.kernel", "uname -r"], ["ev.os", "getprop ro.build.version.release"], ["ev.sdk", "getprop ro.build.version.sdk"],
    ["ev.termux", "echo \"${TERMUX_VERSION:-unknown}\""], ["ev.pwd", "pwd"],
    ["ev.df.home", "df -k \"$HOME\" | tail -n 1"], ["ev.df.prefix", "df -k \"$PREFIX\" | tail -n 1"],
    ["ev.mem", "grep -E 'MemTotal|MemAvailable|SwapFree' /proc/meminfo"],
    ["ev.env", "env | grep -E '^(PATH|PREFIX|HOME|TMPDIR|LD_LIBRARY_PATH|LD_PRELOAD|CC|CXX|CFLAGS|CXXFLAGS|LDFLAGS|PYTHONPATH|VIRTUAL_ENV|NODE_PATH|LANG|SHELL)='"],
    ["ev.secrets", "env | cut -d= -f1 | grep -iE 'KEY|TOKEN|SECRET|PASS|CREDENTIAL' | head -n 20"]
  ];
  /* opts: { prelude (shell lines run first), total (seconds for the whole batch), bare (no phone evidence, only the checks) } */
  function probeScript(snap, checks, opts) {
    opts = opts || {};
    var L = ["S=$(date +%s)", "HAS_TIMEOUT=$(command -v timeout 2>/dev/null)", `md() { id=$1; t=\${3:-${CHECK_TIMEOUT}}; if [ $(( $(date +%s) - S )) -ge ${opts.total || TOTAL_TIMEOUT} ]; then echo "@@MD \${id}"; echo "@@SKIP"; return; fi; echo "@@MD \${id}"; if [ -z "\${HAS_TIMEOUT}" ]; then echo "@@SKIP"; echo "@@TIMEOUT_UNAVAILABLE"; return; fi; o=$(timeout $t sh -c "\${2}" 2>&1 < /dev/null); rc=$?; printf '%s\\n' "\${o}" | head -c ${opts.cap || OUT_CAP}; echo; echo "@@RC \${rc}"; }`];
    if (opts.prelude) L.push(opts.prelude);
    if (snap.cwd && safePath(snap.cwd)) L.push("cd " + (/^\$HOME/.test(snap.cwd) ? "\"$HOME\"" + q(snap.cwd.slice(5)) : q(snap.cwd)) + " 2>/dev/null || echo '@@NOCWD'");
    if (!opts.bare) EVIDENCE.forEach(function (e) { L.push("md " + e[0] + " " + q(e[1])); });
    var t = first(snap.cmd);
    if (!opts.bare && toolOk(t)) { L.push("md ev.tool.path " + q("command -v " + t)); L.push("md ev.tool.version " + q("(" + t + " --version || " + t + " -V || " + t + " version) 2>&1 | head -n 2")); }
    (checks || []).forEach(function (c) { if (c.cmd) L.push("md " + c.id + " " + q(c.cmd) + (c.timeout && c.timeout !== CHECK_TIMEOUT ? " " + Number(c.timeout) : "")); });
    L.push("echo '@@END'");
    return L.join("\n");
  }
  function parseProbe(out) {
    var res = {}, cur = null, buf = [], ended = false, nocwd = false, timeoutUnavailable = false;
    String(out || "").replace(/\r/g, "").split("\n").forEach(function (l) {
      var m;
      if ((m = l.match(/^@@MD (\S+)/))) { cur = m[1]; buf = []; res[cur] = { out: "", rc: null, state: "cut" }; return; }
      if (l === "@@NOCWD") { nocwd = true; return; }
      if (l === "@@TIMEOUT_UNAVAILABLE") { timeoutUnavailable = true; return; }
      if (l === "@@END") { ended = true; cur = null; return; }
      if (!cur) return;
      if (l === "@@SKIP") { res[cur].state = "skipped"; cur = null; return; }
      if ((m = l.match(/^@@RC (-?\d+)/))) { res[cur].rc = Number(m[1]); res[cur].out = redact(buf.join("\n").trim()); res[cur].state = Number(m[1]) === 124 ? "timeout" : "done"; cur = null; return; }
      buf.push(l);
    });
    return { sections: res, ended: ended, nocwd: nocwd, timeoutUnavailable: timeoutUnavailable };
  }
  /* fill the snapshot's facts from the probe; whatever did not come back is listed as missing */
  function applyEvidence(snap, probe) {
    var S = probe ? probe.sections : {}, f = snap.facts;
    function get(id, what) { var r = S[id]; if (!r || r.state !== "done" || (r.rc !== 0 && !r.out)) { snap.missing.push(what + ": " + (!r ? "not collected" : r.state === "timeout" ? "the check timed out" : r.state === "skipped" ? "skipped, the time limit for checks was reached" : "the check failed")); return null; } return r.out; }
    if (!probe) { if (!snap.missing.some(function (m) { return /^checks: not run/.test(m); })) snap.missing.push("phone and environment facts: Termux did not answer, so no check could run"); return snap; }
    if (probe.nocwd) snap.missing.push("working folder: " + snap.cwd + " could not be entered, checks ran from the home folder");
    if (probe.timeoutUnavailable) snap.missing.push("timeout utility is unavailable; diagnostic checks were skipped to prevent unbounded execution");
    f.arch = get("ev.arch", "CPU architecture"); f.kernel = get("ev.kernel", "kernel"); f.os = get("ev.os", "Android version"); f.sdk = get("ev.sdk", "Android API level");
    f.termux = get("ev.termux", "Termux version"); if (f.termux === "unknown") { f.termux = null; snap.missing.push("Termux version: not exported in this shell"); }
    var pwd = get("ev.pwd", "folder the checks ran in"); if (pwd) f.pwd = pwd;
    var d = get("ev.df.home", "free storage (home)"); if (d) { var c = d.trim().split(/\s+/); f.storageHomeKb = num(c[3]); }
    d = get("ev.df.prefix", "free storage (Termux system)"); if (d) { c = d.trim().split(/\s+/); f.storagePrefixKb = num(c[3]); }
    var m = get("ev.mem", "memory");
    if (m) { f.memTotalKb = num((m.match(/MemTotal:\s*(\d+)/) || [])[1]); f.memAvailKb = num((m.match(/MemAvailable:\s*(\d+)/) || [])[1]); f.swapFreeKb = num((m.match(/SwapFree:\s*(\d+)/) || [])[1]); }
    var e = get("ev.env", "environment variables"); if (e) e.split("\n").forEach(function (l) { var i = l.indexOf("="); if (i > 0) f.env[l.slice(0, i)] = l.slice(i + 1).slice(0, 300); });
    var sn = S["ev.secrets"]; if (sn && sn.state === "done" && sn.out) f.secretNames = sn.out.split("\n").filter(Boolean);
    var t = first(snap.cmd);
    if (toolOk(t)) { f.tool = t; var tp = S["ev.tool.path"]; f.toolPath = tp && tp.state === "done" && tp.rc === 0 ? tp.out.split("\n")[0] : null;
      var tv = S["ev.tool.version"]; f.toolVersion = tv && tv.state === "done" && tv.out && f.toolPath ? tv.out.split("\n")[0].slice(0, 120) : null;
      if (!f.toolPath) snap.missing.push("version of " + t + ": it is not on PATH"); }
    return snap;
  }

  function looksLikeCommand(text) {
    var t = String(text || "").trim().replace(/^\$\s+/, ""); if (!t || t.split("\n").length > 2) return "";
    if (!/^[A-Za-z0-9_.\/~+-]+(?:\s|$)/.test(t)) return "";
    if (/\b(error|fatal|failed|cannot|denied|not found|no such|traceback|exception|killed|refused|unable)\b|^E: /i.test(t)) return "";
    if (/^(exit|Killed|Aborted|Segmentation)\b/.test(t)) return "";
    var first = t.split(/\s+/)[0].replace(/^.*\//, "").replace(/^\$HOME\//, "");
    var known = /^(?:bash|sh|zsh|fish|python|python3|pip|pip3|node|npm|npx|git|curl|wget|ssh|scp|sftp|pkg|apt|apt-get|dpkg|clang|clang\+\+|gcc|g\+\+|cc|make|cmake|ninja|java|javac|adb|termux-setup-storage|termux-wake-lock|termux-wake-unlock|llama-server|llama-cli|ls|cat|head|tail|grep|find|sed|awk|sort|uniq|cut|tr|wc|pwd|cd|echo|printf|export|unset|source|test|\[|true|false|sleep|date|uname|df|free|ps|top|kill|pkill|chmod|chown|mkdir|rmdir|cp|mv|rm|touch|tar|unzip|zip|file|which|type|command|env|xargs|tee|jq|sqlite3|htop|nano|vim|vi|less|more|whoami|id|printenv|getprop|ping|ip|ss|netstat|openssl|base64|sha256sum|md5sum|hexdump|od|strings|proot-distro|gh|cargo|rustc|go|php|ruby|perl|lua)$/i.test(first);
    var explicitPath = /^(?:\.\.?\/|\/|~\/|\$HOME\/)/.test(t);
    var shellBuiltin = /^(?:cd|echo|printf|export|unset|source|alias|eval|exec|read|set|shift|trap|umask|wait|jobs|fg|bg|exit|return|break|continue|test|true|false)(?:\s|$)/.test(t);
    if (!known && !explicitPath && !shellBuiltin) return "";
    if (/^[a-z]+(?:\s+[a-z]+){2,}[.!?]$/i.test(t) && !explicitPath) return "";
    /* an error message pasted as a command: the classifier knows it (this used D., a name nothing defined, so the check never ran) */
    try { if (classify(snapshot({ cmd: "", out: t, exitKnown: false }, { getItem: function () { return 0; }, setItem: function () {} })).primary !== "unknown") return ""; } catch (e) { /* the classifier may fail: the line stays a command */ }
    return t.replace(/\n/g, " ");
  }
  /* ---------- classification ---------- */
  function register(fam) { if (BY_ID[fam.id]) { FAMILIES[FAMILIES.indexOf(BY_ID[fam.id])] = fam; } else FAMILIES.push(fam); BY_ID[fam.id] = fam; return fam; }
  /* every family that shows signs is kept, with its matches; the primary is the kind of failure the user saw (a build that
     failed, a crash, a refused push), the contributing families are what lies under it (a missing header, no space) */
  function classify(snap) {
    var body = bodyOf(snap.out), hits = [];
    FAMILIES.forEach(function (fam) {
      var score = 0, found = [];
      (fam.signs || []).forEach(function (s) {
        var m = body.match(s.re); if (!m) return;
        if (s.when && !s.when(snap, m)) return;
        score += s.w || 1; found.push({ kind: s.kind || "", m: m, line: (m[0] || "").split("\n")[0].trim().slice(0, 200) });
      });
      if (fam.also) { var extra = fam.also(snap, body); if (extra) { score += extra.w || 1; found.push({ kind: extra.kind || "", m: extra.m || [], line: extra.line || "" }); } }
      if (score > 0) hits.push({ id: fam.id, layer: fam.layer || "root", score: score, found: found });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    /* the surface family leads (it is what the user was doing), unless it is known only from the command line (the "context"
       hint, for example "the command runs llama.cpp") while a root family matched the error text itself */
    var said = function (h) { return h.found.some(function (f) { return f.kind !== "context"; }); }, rootHit = hits.some(function (h) { return h.layer !== "surface" && said(h); });
    var surface = hits.filter(function (h) { return h.layer === "surface" && (said(h) || !rootHit); })[0], primary = surface || hits[0] || null;
    return { primary: primary ? primary.id : "unknown", contributing: hits.filter(function (h) { return h !== primary; }).map(function (h) { return h.id; }).slice(0, 3), hits: hits };
  }
  function ctxFor(snap, cls, extra) {
    var c = { snap: snap, cmd: snap.cmd, body: bodyOf(snap.out), tool: first(snap.cmd), facts: snap.facts, cls: cls, found: {}, maps: (extra && extra.maps) || {} };
    cls.hits.forEach(function (h) { c.found[h.id] = h.found; });
    c.kind = function (fam, kind) { var a = c.found[fam] || []; for (var i = 0; i < a.length; i++) if (a[i].kind === kind) return a[i]; return null; };
    c.cap = function (fam, kind) { var k = c.kind(fam, kind); if (!k) return ""; for (var i = 1; i < k.m.length; i++) if (k.m[i]) return String(k.m[i]); return ""; };
    return c;
  }
  /* the checks of the primary family first, then of the contributing ones: that is the order of the investigation */
  function planChecks(snap, cls, extra) {
    var ctx = ctxFor(snap, cls, extra), list = [], seen = {};
    [cls.primary].concat(cls.contributing).forEach(function (id) {
      var fam = BY_ID[id]; if (!fam || !fam.checks) return;
      (fam.checks(ctx) || []).forEach(function (c) { if (!c || seen[c.id] || list.length >= 14) return; seen[c.id] = 1; c.family = id; c.timeout = CHECK_TIMEOUT; list.push(c); });
    });
    return list;
  }
  function judgeChecks(checks, probe, snap) {
    var S = probe ? probe.sections : {};
    return checks.map(function (c) {
      var r = S[c.id], o = { id: c.id, family: c.family, label: c.label, cmd: c.cmd || "", timeout: c.timeout, out: "", rc: null, result: "unknown", note: "" };
      if (c.fact) { var v = c.fact(snap); o.result = v.result; o.note = v.note || ""; o.out = v.out || ""; return o; }   /* judged from the snapshot, no command */
      if (!r) { o.note = probe ? "not collected" : "Termux did not answer"; return o; }
      if (r.state !== "done") { o.note = r.state === "timeout" ? "timed out after " + CHECK_TIMEOUT + " s" : r.state === "skipped" ? "skipped, time limit reached" : "the output was cut off"; return o; }
      o.out = r.out; o.rc = r.rc;
      var j = c.judge ? c.judge(r.out, r.rc, snap) : (r.rc === 0 ? "pass" : "fail");
      if (j && typeof j === "object") { o.result = j.result; o.note = j.note || ""; } else o.result = j || "unknown";
      return o;
    });
  }

  /* ---------- finding and ladder ---------- */
  /* whether a command only reads: Core's one guard decides (fixer/checks ReadOnlyGuard, asked as fixer.readonly), so the
     doctor and Core never disagree. Three answers: true (it only reads), false (Core says it changes something) and null
     (Core did not answer: not installed, still starting, busy past its deadline). Until Core says true, the command is shown
     for review before it runs, never run as a check; a null is asked again (recheck) before the step runs. */
  function readOnlyVerdict(script) {
    if (!String(script || "").trim()) return true;
    try {
      var d = window.MeridianData;
      var s = d && typeof d.call === "function" ? d.call("fixer.readonly", JSON.stringify({ script: String(script) })) : null;
      var o = s ? JSON.parse(s) : null;
      if (!o || o.ok === false) return null;
      return o.readOnly === true;
    } catch (e) { return null; }
  }
  function readOnlyCommand(script) { return readOnlyVerdict(script) === true; }
  var NOT_READ_ONLY = "This command is not on the read-only allowlist; review the command before running it.";
  var NO_ANSWER = "Meridian Core did not answer, so it is not known yet whether this command only reads. Core is asked again before the step runs.";
  /* a step whose command Core could not judge (guard "unknown"): ask again. Read-only now: it is a check again, as it was
     written. Returns the step's guard after the question: "" (read-only), "changes" or "unknown". */
  function recheck(f) {
    if (!f || f.guard !== "unknown") return f && f.guard || "";
    var v = readOnlyVerdict(f.cmd);
    if (v === true) { f.level = "inspect"; f.changes = f.asWritten.changes; f.risk = f.asWritten.risk; delete f.guard; delete f.asWritten; return ""; }
    if (v === false) { f.guard = "changes"; f.changes = NOT_READ_ONLY; return "changes"; }
    return "unknown";
  }

  var CONF = { high: 0, medium: 1, low: 2 };
  var UNDO_CMD = /^(?:pkg uninstall -y |python -m pip uninstall -y |npm uninstall |chmod [-+]x |rm ~\/bin\/|rm ~\/\.ssh\/id_ed25519|mv |git stash pop$|git config --global --unset|proot-distro remove |gh auth logout$|rm -r ~\/\.venv$)/;
  function analyse(snap, cls, checks, extra) {
    var ctx = ctxFor(snap, cls, extra), by = {}; checks.forEach(function (c) { by[c.id] = c; });
    ctx.check = function (id) { return by[id] || { result: "unknown", out: "", note: "not run" }; };
    ctx.is = function (id, r) { return ctx.check(id).result === r; };
    var causes = [];
    [cls.primary].concat(cls.contributing).forEach(function (id) {
      var fam = BY_ID[id]; if (!fam || !fam.causes) return;
      (fam.causes(ctx) || []).forEach(function (c) { if (!c) return; c.family = id; c.stated = !!c.stated; c.confirmed = c.confidence === "high" && !c.stated; c.evidence = (c.evidence || []).filter(Boolean); causes.push(c); });
    });
    /* Evidence guard: methods may declare checks that must pass to support a HIGH cause,
       and checks whose PASS result disproves that cause. Unknown checks never count as proof. */
    causes = causes.filter(function (cause) {
      var requires = Array.isArray(cause.requiresChecks) ? cause.requiresChecks : [];
      var contradicts = Array.isArray(cause.contradictsChecks) ? cause.contradictsChecks : [];
      var missingSupport = requires.some(function (rule) { var id = typeof rule === "string" ? rule : rule.id, expected = typeof rule === "string" ? "pass" : rule.result; return !by[id] || by[id].result !== expected; });
      var contradiction = contradicts.some(function (id) { return by[id] && by[id].result === "pass"; });
      if (contradiction) return false;
      if (cause.confidence === "high" && missingSupport) { cause.confidence = "medium"; cause.confirmed = false; cause.evidence.push("Confidence reduced: one or more required checks did not pass."); }
      return true;
    });
    if (!causes.length) causes.push({ id: "unrecognised", family: cls.primary, confidence: "low", confirmed: false,
      text: cls.primary === "unknown" ? "No diagnostic method recognises this error yet. Nothing is claimed about its cause." : "The kind of failure is recognised, but the checks could not narrow down a cause.",
      evidence: [snap.keyLine ? "error line: " + snap.keyLine : "", snap.cascade ? snap.cascade + " further error lines followed the first one" : ""].filter(Boolean) });
    causes.sort(function (a, b) { return CONF[a.confidence] - CONF[b.confidence]; });
    var seen = {}; causes = causes.filter(function (c) { if (seen[c.id]) return false; seen[c.id] = 1; return true; }).slice(0, 3);
    var finding = { primary: cls.primary, contributing: cls.contributing, causes: causes };
    var fixes = [], fseen = {};
    function add(f) { if (!f || !f.title) return; var k = f.cmd || f.title; if (fseen[k]) return; fseen[k] = 1; if (LEVELS.indexOf(f.level) < 0) f.level = "inspect";
      f.id = snap.id + "-F" + (fixes.length + 1);
      /* an undo that is one plain command can be run from the ladder; anything else stays a written instruction */
      if (f.level === "inspect" && f.cmd) { var ro = readOnlyVerdict(f.cmd);
        if (ro !== true) { f.asWritten = { changes: f.changes, risk: f.risk }; f.level = "repair"; f.guard = ro === false ? "changes" : "unknown"; f.changes = ro === false ? NOT_READ_ONLY : NO_ANSWER; if (!f.risk || f.risk === "none") f.risk = "low"; } }
      if (f.undo && UNDO_CMD.test(f.undo) && !/[()]/.test(f.undo)) f.undoCmd = f.undo; if (f.verify == null) f.verify = f.level === "inspect" ? "" : (snap.cmd || ""); fixes.push(f); }
    causes.forEach(function (c) { var fam = BY_ID[c.family]; if (fam && fam.fixes) (fam.fixes(ctx, c) || []).forEach(add); });
    if (extra && extra.legacy) add(extra.legacy);                       /* the rule the Console already knew, as one rung */
    if (!fixes.length) add({ level: "inspect", title: "Show the state around the error", changes: "Nothing. It only prints.", why: "No method knows this error yet, so the next step is to look: whether the tool exists, broken packages, free space.", risk: "none", perms: "none",
      cmd: (toolOk(ctx.tool) ? "command -v " + ctx.tool + " || echo 'not on PATH'\n" : "") + "dpkg --audit | head -n 5\ndf -h \"$HOME\" | tail -n 1\nfree -h 2>/dev/null | head -n 3", undo: "" });
    function commandLines(cmd) { return String(cmd || "").split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
    function subset(a, b) { return a.length <= b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }
    for (var i = fixes.length - 1; i >= 0; i--) {
      var ai = commandLines(fixes[i].cmd), duplicate = -1;
      for (var j = 0; j < i; j++) { var aj = commandLines(fixes[j].cmd); if (ai.length && aj.length && (subset(ai, aj) || subset(aj, ai))) { duplicate = j; if (ai.length > aj.length) fixes[j].cmd = fixes[i].cmd; break; } }
      if (duplicate >= 0) fixes.splice(i, 1);
    }
    fixes.sort(function (a, b) { return LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level); });
    return { finding: finding, fixes: fixes };
  }

  /* ---------- history: the last 30 diagnostics, for replay ---------- */
  var HKEY = "md-diag-v1", HMAX = 30;
  function histLoad(store) { try { var a = JSON.parse(store.getItem(HKEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function histSave(store, rec) {
    var a = histLoad(store).filter(function (r) { return r && r.snapshot && r.snapshot.id !== rec.snapshot.id; });
    a.unshift(rec); a = a.slice(0, HMAX);
    for (var n = 0; n < 6; n++) { try { store.setItem(HKEY, JSON.stringify(a)); return true; } catch (e) { a.pop(); if (!a.length) return false; } }   /* storage full: drop the oldest */
    return false;
  }
  function caseOf(rec, fix, verified) { var f = rec.snapshot.facts; return { id: rec.snapshot.id, at: new Date().toISOString(), fixId: fix.id, cmd: fix.cmd, verified: verified, device: { arch: f.arch || null, os: f.os || null, sdk: f.sdk || null, termux: f.termux || null }, level: "local" }; }

  W.MeridianDiag = { version: V, LEVELS: LEVELS, register: register, families: function () { return FAMILIES.slice(); }, family: function (id) { return BY_ID[id] || null; },
    redact: redact, readError: readError, snapshot: snapshot, classify: classify, planChecks: planChecks, probeScript: probeScript, parseProbe: parseProbe,
    applyEvidence: applyEvidence, judgeChecks: judgeChecks, analyse: analyse, recheck: recheck, history: { load: histLoad, save: histSave }, caseOf: caseOf,
    util: { q: q, bodyOf: bodyOf, exitOf: exitOf, mb: mb, first: first, toolOk: toolOk, safePath: safePath, num: num, readOnlyCommand: readOnlyCommand, looksLikeCommand: looksLikeCommand } };
})(typeof window !== "undefined" ? window : globalThis);
