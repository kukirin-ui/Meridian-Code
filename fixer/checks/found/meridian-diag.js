// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 229-279 (readOnlyCommand)
  /* ---------- finding and ladder ---------- */
  function readOnlyCommand(script) {
    if (!String(script || "").trim()) return true;
    var text = String(script).replace(/\r/g, "");
    var executableText = text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "");
    if (/\b(?:pkg\s+(?:install|uninstall|upgrade|update|remove)|apt(?:-get)?\s+(?:install|upgrade|remove|purge)|pip(?:3)?\s+install|npm\s+(?:install|uninstall)|chmod|chown|rm|mv|cp|touch|kill|pkill|termux-wake-lock|termux-wake-unlock|settings\s+put|device_config\s+(?:put|delete)|git\s+(?:push|pull|reset|checkout|switch|commit|stash))\b/i.test(executableText)) return false;
    if (/\bfind\b[^\n]*(?:-delete|-exec|-ok)\b/i.test(text)) return false;
    var allowed = /^(?:ls|cat|head|tail|pwd|id|type|command|find|grep|git|ip|ping|getprop|df|free|ps|uname|date|file|du|awk|sed|cut|tr|wc|which|ss|netstat|whoami|env|printenv|strings|od|hexdump|echo|printf|mount|logcat|dmesg|node|npm|pip|gh|pkg|apt|apt-cache|dpkg|vulkaninfo|gradlew|test|true|false)$/i;
    function segments(line) {
      var out = [], part = "", quote = "", escaped = false;
      for (var k = 0; k < line.length; k++) {
        var ch = line[k], next = line[k + 1];
        if (escaped) { part += ch; escaped = false; continue; }
        if (ch === "\\" && quote !== "'") { part += ch; escaped = true; continue; }
        if (quote) { part += ch; if (ch === quote) quote = ""; continue; }
        if (ch === "'" || ch === '"') { quote = ch; part += ch; continue; }
        if (ch === "|" || ch === ";" || (ch === "&" && next === "&")) {
          if (part.trim()) out.push(part.trim()); part = "";
          if (ch === "&") k++;
          continue;
        }
        part += ch;
      }
      if (part.trim()) out.push(part.trim());
      return out;
    }
    var lines = text.split(/\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/#.*$/, "").trim(); if (!line) continue;
      if (/^(?:for\b|while\b|until\b|if\b|then\b|else\b|elif\b|fi\b|do\b|done\b|case\b|esac\b|\{|\}|[A-Za-z_][A-Za-z0-9_]*=)/.test(line)) continue;
      if (/^python -c 'import sys; print\(sys\.executable\); print\(sys\.prefix\)'$/.test(line)) continue;
      var parts = segments(line);
      for (var j = 0; j < parts.length; j++) {
        var part = parts[j].trim().replace(/^!\s*/, "").replace(/^\(+/, "").trim(); if (!part) continue;
        var words = part.split(/\s+/), first = words[0].replace(/^["']|["']$/g, "");
        if (first === "command" && words[1] === "-v") continue;
        if (!allowed.test(first) && first !== "./gradlew") return false;
        if (/^python3?$/.test(first) && !/^python3?\s+-c\s+[\'"]?import sys; print\(sys\.executable\); print\(sys\.prefix\)[\'"]?$/.test(part)) return false;
        if (first === "git" && !/^(?:status|log|remote|diff)\b/.test(words[1] || "") && !(words[1] === "config" && words[2] === "--get")) return false;
        if (first === "node" && words[1] !== "--version" && words[1] !== "-v") return false;
        if (first === "npm" && words[1] !== "--version" && words[1] !== "-v" && words[1] !== "ls") return false;
        if (first === "pip" && words[1] !== "check" && words[1] !== "--version") return false;
        if (first === "gh" && !(words[1] === "auth" && words[2] === "status")) return false;
        if (first === "pkg" && !/^(?:search|show)\b/.test(words[1] || "")) return false;
        if (first === "apt" && !/^list\b/.test(words[1] || "")) return false;
        if (first === "apt-cache" && !/^(?:show|search)\b/.test(words[1] || "")) return false;
        if (first === "dpkg" && !/^-s$/.test(words[1] || "")) return false;
      }
    }
    return true;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 206-214 (planChecks)
  /* the checks of the primary family first, then of the contributing ones: that is the order of the investigation */
  function planChecks(snap, cls, extra) {
    var ctx = ctxFor(snap, cls, extra), list = [], seen = {};
    [cls.primary].concat(cls.contributing).forEach(function (id) {
      var fam = BY_ID[id]; if (!fam || !fam.checks) return;
      (fam.checks(ctx) || []).forEach(function (c) { if (!c || seen[c.id] || list.length >= 14) return; seen[c.id] = 1; c.family = id; c.timeout = CHECK_TIMEOUT; list.push(c); });
    });
    return list;
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 215-227 (judgeChecks)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 111-123 (probeScript)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 124-138 (parseProbe)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag.js lines 139-160 (applyEvidence)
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
