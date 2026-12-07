// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 41-42 (SECRET_NAME)
  /* ---------- redaction: a snapshot never keeps a secret ---------- */
  var SECRET_NAME = /KEY|TOKEN|SECRET|PASS|CREDENTIAL|AUTH|COOKIE|SESSION/i;

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 43-49 (SECRET_PAT)
  var SECRET_PAT = [
    [/\bgsk_[A-Za-z0-9]{16,}/g, "[redacted]"], [/\bsk-[A-Za-z0-9_-]{16,}/g, "[redacted]"], [/\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}/g, "[redacted]"], [/\bgh[pousr]_[A-Za-z0-9]{16,}/g, "[redacted]"],
    [/\bgithub_pat_[A-Za-z0-9_]{16,}/g, "[redacted]"], [/\bAIza[0-9A-Za-z_-]{24,}/g, "[redacted]"], [/\bhf_[A-Za-z0-9]{16,}/g, "[redacted]"],
    [/\bxox[baprs]-[A-Za-z0-9-]{10,}/g, "[redacted]"], [/(Bearer\s+)[A-Za-z0-9._~+\/-]{12,}=*/gi, "$1[redacted]"],
    [/(:\/\/[^\/\s:@]+:)[^@\s\/]+(@)/g, "$1[redacted]$2"], [/((?:api[_-]?key|token|password|passwd|secret)["']?\s*[:=]\s*["']?)[^\s"'&]{6,}/gi, "$1[redacted]"],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[redacted private key]"]
  ];

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 50-55 (redact)
  function redact(t) {
    t = String(t == null ? "" : t);
    t = t.replace(/^((?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=)(.+)$/gm, function (a, pre, name) { return SECRET_NAME.test(name) ? pre + "[redacted]" : a; });
    SECRET_PAT.forEach(function (p) { t = t.replace(p[0], p[1]); });
    return t;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 57-58 (ERR_LINE)
  /* ---------- reading the error: the earliest relevant failure, and what cascaded from it ---------- */
  var ERR_LINE = /\b(?:error|fatal|failed|failure|cannot|can't|couldn't|denied|not found|no such|undefined reference|exception|killed|segmentation fault|aborted|unable to|refused|timed out|not permitted|unresolved|invalid|unknown|panic)\b|^E: |Traceback \(most recent call last\)/i;

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 59-71 (readError)
  function readError(out) {
    var lines = bodyOf(out).split("\n"), firstIx = -1, later = 0, key = "";
    for (var i = 0; i < lines.length; i++) { if (ERR_LINE.test(lines[i]) && !/^\s*(?:warning|note|info)\b/i.test(lines[i])) { if (firstIx < 0) firstIx = i; else later++; } }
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 72-72 (SIGNALS)
  var SIGNALS = { 2: "SIGINT", 4: "SIGILL", 6: "SIGABRT", 7: "SIGBUS", 9: "SIGKILL", 11: "SIGSEGV", 13: "SIGPIPE", 15: "SIGTERM" };

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 73-81 (signalOf)
  function signalOf(code, body) {
    if (code != null && code > 128 && SIGNALS[code - 128]) return SIGNALS[code - 128];
    if (/(^|\n)Killed\s*$/.test(body)) return "SIGKILL";
    if (/Segmentation fault/.test(body)) return "SIGSEGV";
    if (/(^|\n)Aborted/.test(body)) return "SIGABRT";
    if (/Illegal instruction/.test(body)) return "SIGILL";
    if (/Bus error/.test(body)) return "SIGBUS";
    return null;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 83-88 (newId)
  /* ---------- snapshot ---------- */
  function newId(store) {
    var n = 0; try { n = Number(store.getItem("md-diag-seq") || 0) || 0; } catch (e) { }
    n++; try { store.setItem("md-diag-seq", String(n)); } catch (e) { }
    return "PH-" + ("000" + n).slice(-4);
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 89-100 (snapshot)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 102-110 (EVIDENCE)
  /* ---------- the probe script: evidence + the checks of the families in play, one batch, all read-only ---------- */
  var EVIDENCE = [
    ["ev.arch", "uname -m"], ["ev.kernel", "uname -r"], ["ev.os", "getprop ro.build.version.release"], ["ev.sdk", "getprop ro.build.version.sdk"],
    ["ev.termux", "echo \"${TERMUX_VERSION:-unknown}\""], ["ev.pwd", "pwd"],
    ["ev.df.home", "df -k \"$HOME\" | tail -n 1"], ["ev.df.prefix", "df -k \"$PREFIX\" | tail -n 1"],
    ["ev.mem", "grep -E 'MemTotal|MemAvailable|SwapFree' /proc/meminfo"],
    ["ev.env", "env | grep -E '^(PATH|PREFIX|HOME|TMPDIR|LD_LIBRARY_PATH|LD_PRELOAD|CC|CXX|CFLAGS|CXXFLAGS|LDFLAGS|PYTHONPATH|VIRTUAL_ENV|NODE_PATH|LANG|SHELL)='"],
    ["ev.secrets", "env | cut -d= -f1 | grep -iE 'KEY|TOKEN|SECRET|PASS|CREDENTIAL' | head -n 20"]
  ];
