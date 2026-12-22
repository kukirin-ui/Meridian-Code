/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */
   /* at most 6 commands run one after another before the owner speaks again */
/* Me mode: the first ```termux block of an answer to the owner's own message. Not when web results or attached files
   were in that turn: text from a page or a file must never start a command by itself. */

function jobPassed(code, out) { return String(code) === "0" && !/CHECK FAILED/.test(String(out || "")); }
/* what the answer that proposed a job holds of it: a file's path, or a command's first line */
function jobTrace(J) {
  const w = String(J && J.label || "").match(/^write (\S+)/);
  return w ? w[1] : String(J && J.cmd || "").trim().split("\n")[0].slice(0, 80);
}

let meChain = 0;
let meFromRun = false;
let meTainted = false;
let mePendingTaint = "";
/* 3.0.00: a command that reads the internet brings in text nobody checked; the command the model writes after it waits for a tap */
const ME_NET = /\b(curl|wget|git\s+(clone|pull|fetch)|pip3?\s+(install|download)|npm\s+(i|install)|pkg\s+(install|upgrade)|apt(-get)?\s+(install|upgrade)|lynx|w3m|aria2c|ssh|scp|nc|ncat|socat|telnet|ftp|sftp|rsync|dig|nslookup|(?<![-\w])host(?!\S)|whois)\b/i;
/* commands that read file contents into the chat: their output is untrusted text too */
const ME_FILE_READ = /\b(cat|head|tail|grep|egrep|fgrep|rg|jq|less|more|strings|base64|xxd|od|sed|awk|diff|cmp|sort|uniq|cut|tr|tac|nl|rev|fold|fmt|expand|unexpand|paste|join|comm|tee|git\s+(show|diff|log|blame|shortlog|reflog))\b/i;
/* a filter after a pipe (ls | head, ps | grep llama) only passes on what the command before it said; it reads no file of its own */
const ME_FILTER = /(?<!\|)\|[ \t]*(?:e?f?grep(?:[ \t]+-[^\s|;&]+)*[ \t]+(?:'[^'\n]*'|"[^"\n]*"|[^\s|;&'"-][^\s|;&]*)|(?:head|tail|sort|uniq|cut|tr|tac|nl|rev|fold|fmt|sed|awk|jq|less|more|wc)(?:[ \t]+(?:-[^\s|;&]+|\d+|'[^'\n]*'|"[^"\n]*"))*)[ \t]*(?=$|[|;&\n)])/g;
function meCmdTaint(cmd) {
  const s = String(cmd || "");
  if (ME_NET.test(s)) return "fetch";
  if (ME_FILE_READ.test(s.replace(ME_FILTER, " "))) return "file";
  return "";
}
function chatHasUntrusted(c) {
  if (meTainted) return true;
  if (!c) return false;
  if (c.untrusted) return true;
  if (!Array.isArray(c.messages)) return false;
  for (let i = 0; i < c.messages.length; i++) {
    const m = c.messages[i];
    if (!m) continue;
    const hasWeb = Array.isArray(m.web) ? m.web.length > 0 : !!m.web;
    const hasAtt = Array.isArray(m.att) ? m.att.length > 0 : !!m.att;
    if (hasWeb || hasAtt || m.fromFile || m.fromFetch || m.fromUntrusted || m.fromWeb || m.fromShare || m.fromAurora || m.fromNullCloud || m.teacher) return true;
  }
  return false;
}
/* extract only top-level fenced blocks of kind ("termux" | "file" | "build"): starts at column 0, outside any outer fence
   (tracking fence character and length so a 4-backtick outer fence is not broken by a 3-backtick inner fence) and outside > quotes */
function meTopBlocks(reply, kind) {
  const lines = String(reply || "").split("\n");
  const out = [];
  let outerCh = "", outerLen = 0, active = null, body = [];
  const openRe = kind === "build"
    ? /^```build[ \t]+([a-z+#]+)[ \t]*$/i
    : kind === "file"
      ? /^```file[ \t]+([^`\s]+)[ \t]*$/i
      : /^```termux[ \t]*$/i;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (active) {
      if (/^```[ \t]*$/.test(l)) {
        out.push({ arg: active[1] || "", body: body.join("\n") });
        active = null; body = [];
      } else body.push(l);
      continue;
    }
    if (outerCh) {
      const closeRe = outerCh === "`" ? new RegExp("^ {0,3}`{" + outerLen + ",}[ \t]*$") : new RegExp("^ {0,3}~{" + outerLen + ",}[ \t]*$");
      if (closeRe.test(l)) { outerCh = ""; outerLen = 0; }
      continue;
    }
    if (/^[ \t]*>/.test(l)) continue;
    const m = openRe.exec(l);
    if (m) { active = m; body = []; continue; }
    const fo = /^[ \t]*(`{3,}|~{3,})/.exec(l);
    if (fo) { outerCh = fo[1][0]; outerLen = fo[1].length; }
  }
  return out;
}
/* 3.0.00: files that hold keys, the shell's start-up, Termux's settings and the daily push script wait for a tap */
const ME_SENSITIVE = /(^|\/)\.[^\/]+(\/|$)|key|token|secret|passw|credential|learn_daily\.sh$/i;
/* 3.0.00 a ```file block: written to ~/.meridian/sandbox/<time>/, checked by its type, and copied over the target only if
   the check passes, after the old file is copied to ~/.meridian/backup/<time>/ (that copy is the undo). The content goes as
   base64, so no quoting in it can break the shell. A target outside the home folder waits for the owner's tap. */
const ME_CHECKS = {
  py: 'python3 -m py_compile "$F"', sh: 'bash -n "$F" && { command -v shellcheck >/dev/null 2>&1 && shellcheck -S error "$F" || true; }', bash: 'bash -n "$F"',
  js: 'node --check "$F"', mjs: 'node --check "$F"', cjs: 'node --check "$F"', json: 'python3 -m json.tool "$F" >/dev/null',
  c: 'clang -fsyntax-only "$F"', cpp: 'clang++ -fsyntax-only "$F"', cc: 'clang++ -fsyntax-only "$F"', cxx: 'clang++ -fsyntax-only "$F"',
  java: 'javac -encoding UTF-8 -d "$S" "$F"', go: 'gofmt -e "$F"', rs: 'rustc --edition 2021 --crate-type lib --emit=metadata --out-dir "$S" "$F"',
  rb: 'ruby -c "$F"', lua: 'luac -p "$F"', php: 'php -l "$F"',
  ts: 'tsc --pretty false --noEmit --target ES2020 --module commonjs --strict false --skipLibCheck "$F"',
  tsx: 'tsc --pretty false --noEmit --target ES2020 --module commonjs --strict false --skipLibCheck --jsx preserve "$F"',
  kt: 'kotlinc -d "$S" "$F"', html: '', md: '', txt: ''
};
let xShown = null;
/* 3.0.00 Me mode: the owner's message is the owner's permission. A ```termux block runs without a tap, except what
   cannot be undone (deleting, flashing, wiping, rebooting, force or main pushes, piping a download into a shell). */
const ME_HOLD = /(^|\n|[;&|(]|\b(then|do|else|xargs|exec|sudo|su\s+-c)\s)[^\S\n]*(rm|rmdir|unlink|shred|truncate)(\s|$)|\bfind\b[^\n]*\s-(delete|exec\s+rm)\b|\bmv\b[^\n]*\/dev\/null|\bgit\s+(push|reset\s+--hard|clean\s+-\w*f)\b|\b(mkfs|fastboot|flash\w*|wipe|reboot|shutdown|poweroff)\b|\bdd\s+\S*of=|>\s*\/dev\/(block|sd)|\bgit\s+push\b[^\n]*(\s-f\b|--force|\bmain\b|\bmaster\b)|\b(curl|wget)\b[^|\n]*\|\s*(ba|z)?sh\b|\bchmod\s+-R\s+777\s+\/|\bpm\s+(uninstall|clear)\b|\bsu\b/i;
/* 3.0.32 Me mode runs by itself only commands that read: every simple command of the line must be on this list (with
   its own limits), and the line may not write anywhere (no > or >> except to /dev/null, no tee, no $( ) or backticks,
   no subshells). Anything else, including what the old hold list missed (\rm, /system/bin/rm, env rm, busybox rm,
   python -c, : > file, rsync --delete, git checkout -- .), waits for one tap. A denylist can never be complete. */
const ME_READ = { ls: 1, cat: 1, head: 1, tail: 1, wc: 1, grep: 1, egrep: 1, fgrep: 1, rg: 1, echo: 1, printf: 1, pwd: 1, cd: 1, which: 1, type: 1,
  file: 1, stat: 1, du: 1, df: 1, free: 1, uptime: 1, uname: 1, date: 1, whoami: 1, id: 1, ps: 1, pgrep: 1, nproc: 1, lscpu: 1,
  getprop: 1, sort: 1, uniq: 1, cut: 1, tr: 1, jq: 1, tree: 1, realpath: 1, readlink: 1, dirname: 1, basename: 1, md5sum: 1,
  sha1sum: 1, sha256sum: 1, cmp: 1, diff: 1, seq: 1, true: 1, sleep: 1, test: 1, "[": 1, mkdir: 1, ping: 1, nslookup: 1,
  "termux-info": 1, "termux-battery-status": 1, "termux-wifi-connectioninfo": 1, find: 1, git: 1, pkg: 1, apt: 1,
  dpkg: 1, pip: 1, pip3: 1, npm: 1, curl: 1, ip: 1, ss: 1, netstat: 1 };
const ME_SUB = {
  find: function (a) { return !a.some(function (x) { return /^-(delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/.test(x); }); },
  git: function (a) { return /^(status|log|diff|show|rev-parse|ls-files|blame|describe|shortlog|reflog)$/.test(a[0] || "") || (a[0] === "branch" && a.slice(1).every(function (x) { return /^(-a|-r|-v|-vv|--list|--show-current)$/.test(x); })) || (a[0] === "remote" && /^(-v)?$/.test(a.slice(1).join(" "))); },
  pkg: function (a) { return /^(list-installed|list-all|show|search|files)$/.test(a[0] || ""); },
  apt: function (a) { return /^(list|show|search|policy)$/.test(a[0] || ""); },
  dpkg: function (a) { return /^(-l|-L|-s|--list|--listfiles|--status)$/.test(a[0] || ""); },
  pip: function (a) { return /^(list|show|freeze|--version|-V)$/.test(a[0] || ""); },
  pip3: function (a) { return /^(list|show|freeze|--version|-V)$/.test(a[0] || ""); },
  npm: function (a) { return /^(ls|list|view|-v|--version)$/.test(a[0] || ""); },
  curl: function (a) { return !a.some(function (x) { return /^(-[a-zA-Z]*[oOTdFKu][a-zA-Z]*|--output|--remote-name\S*|--upload-file|--data\S*|--form\S*|--json|--config|--user|-X|--request)$/.test(x) || /^--?(output|data|form|upload|json|config)=/.test(x); }); },
  ip: function (a) { return /^(a|addr|address|r|route|link|-br|-4|-6)$/.test(a[0] || "") && !a.some(function (x) { return /^(add|del|delete|set|flush|change|replace)$/.test(x); }); },
  mkdir: function (a) { return a.length > 0; },
  ping: function (a) { return a.indexOf("-c") >= 0; },
  sleep: function (a) { return a.length === 1 && Number(a[0]) <= 30; }
};
/* ---------- 3.0.00 builds: a ```build <language> block asks Parallel to write, test and deliver a program, through Core ----------
   Any model (local or online) writes the block; Chat sends {kind: "codegen"} to Parallel's cmd port with MeridianBus.work
   (Core opens Parallel; the apps stay closed to keep memory free). Parallel answers on Chat's cmd port: codegen-progress as
   it moves, codegen-result with wake (Core brings Chat back) and release (Core closes Parallel again). The result comes back
   to the model like a command's output, and the answer that asked for the build gets its outcome (pass when the Sandbox ran
   the tests with exit 0). Me mode: the owner's message is the permission; otherwise the owner confirms. */
const BUILD_LANG = { python: "python", py: "python", bash: "bash", sh: "bash", shell: "bash", javascript: "javascript", js: "javascript", node: "javascript",
  typescript: "typescript", ts: "typescript", c: "c", cpp: "cpp", "c++": "cpp", go: "go", golang: "go", rust: "rust", rs: "rust", lua: "lua", ruby: "ruby", web: "web", webapp: "web", html: "web", app: "web" };
const BUILDS_KEY = "meridian-chat-builds";
/* "open NullCloud", "otvori nullcloud", "nullcloud recept https://…", "spoji me s NullCloudom" … */
const NC_ACTIONS = [
  ["recipe", /recep|recipe/i], ["bullets", /bullet|natuknic/i], ["keypoints", /key ?points?|klju[čc]n/i],
  ["howto", /how.?to|upute|korak/i], ["facts", /fact|[čc]injenic|knowledge|znanj/i], ["about", /what.{0,10}about|o [čc]emu/i],
  ["translate", /translat|prevedi|prijevod/i], ["eli5", /eli5|simple|jednostavn/i], ["claims", /claim|tvrdnj/i], ["summary", /summar|sa[žz]m|sa[žz]etak/i]
];

function meAutoCmd(reply, ctx, att) {
  if (!X.me || (ctx && (ctx.web || ctx.untrusted || ctx.fromFetch || ctx.fromFile)) || (att && att.length)) return null;
  const tainted = meTainted || (typeof curChat === "function" && chatHasUntrusted(curChat()));
  const taint = tainted ? "this chat has untrusted outside text" : "";
  const bj = buildJob(reply);
  if (bj) { if (tainted) { bj.hold = true; bj.why = taint; bj.fromUntrusted = true; } return bj; }
  const fs = meTopBlocks(reply, "file");
  if (fs.length) { const j = meFileJob(fs[0].arg, fs[0].body); if (j && tainted) { j.hold = true; j.why = taint; j.fromUntrusted = true; } return j; }
  const ts = meTopBlocks(reply, "termux");
  const cmd = ts.length ? ts[0].body.trim() : "";
  if (!cmd) return null;
  return tainted ? { cmd: cmd, hold: true, why: taint, fromUntrusted: true } : cmd;
}
function meFileJob(target, content) {
  target = String(target || "").trim(); content = String(content || "");
  if (content.length > 200000) return { cmd: "echo 'File too big for one block (over 200 KB): split it'; exit 2", label: "write " + target + " (refused: over 200 KB)", hold: false };
  const home = /^(~\/|\$HOME\/|\/data\/data\/com\.termux\/files\/home\/)/.test(target) || !/^\//.test(target);
  const tgt = target.replace(/^~\//, "$HOME/").replace(/^(?![\/$])/, "$HOME/");
  const ext = (target.match(/\.([a-z0-9]+)$/i) || [])[1] || "", chk = ME_CHECKS[ext.toLowerCase()] || "";
  const name = target.split("/").pop().replace(/[^\w.\-]/g, "_") || "file";
  const tool = (chk.match(/^(\w[\w+]*)/) || [])[1] || "";
  let b64 = ""; try { b64 = btoa(unescape(encodeURIComponent(content))); } catch (e) { return null; }
  const q = function (s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; };
  const cmd = [
    'S="$HOME/.meridian/sandbox/$(date +%Y%m%d-%H%M%S)-$$"; B="$HOME/.meridian/backup/$(date +%Y%m%d-%H%M%S)"; T=' + q(tgt).replace(/^'\$HOME\//, '"$HOME"\'/') + '; F="$S/' + name + '"',
    'mkdir -p "$S" && printf %s ' + q(b64) + ' | base64 -d > "$F" || { echo "WRITE FAILED"; exit 3; }',
    chk ? 'if ! command -v ' + tool + ' >/dev/null 2>&1; then echo "NOT CHECKED: ' + tool + ' is not installed (pkg install ' + ({ python3: "python", node: "nodejs", clang: "clang", "clang++": "clang", bash: "bash", javac: "openjdk-21", gofmt: "golang", rustc: "rust", ruby: "ruby", luac: "lua54", php: "php" }[tool] || tool) + ')"; elif ! OUT=$( ' + chk + ' 2>&1 ); then echo "CHECK FAILED (' + ext + '): $T"; echo "$OUT" | tail -40; echo "The file was not written. Fix it and send the whole file again."; exit 1; fi' : 'echo "No checker for .' + (ext || "(none)") + ': not checked"',
    'mkdir -p "$(dirname "$T")"; if [ -e "$T" ]; then mkdir -p "$B" && cp -p "$T" "$B/" && echo "Backup: $B/$(basename "$T")"; fi',
    'cp "$F" "$T" && echo "' + (chk ? "CHECK OK" : "WRITTEN") + ': $T ($(wc -c < "$T") bytes)"'
  ].join("\n");
  const sens = ME_SENSITIVE.test(target.replace(/^(~|\$HOME|\/data\/data\/com\.termux\/files\/home)\//, ""));
  return { cmd: cmd, label: "write " + target + (chk ? " (checked in the sandbox)" : " (no checker for this type)"), hold: !home || sens, why: !home ? "outside the home folder" : sens ? "a hidden, key or start-up file" : "" };
}
/* the line split into simple commands, each a list of words; null when it uses something that is never read-only */
function meWords(line) {
  const out = []; let cmd = [], w = "", has = false, q = "";
  const end = function () { if (has) cmd.push(w); w = ""; has = false; };
  const next = function () { end(); if (cmd.length) out.push(cmd); cmd = []; };
  const s = String(line || "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i], d = s[i + 1];
    if (q === "'") { if (c === "'") q = ""; else w += c; continue; }
    if (c === "`" || (c === "$" && (d === "(" || d === "{"))) return null;   /* a command or a variable inside: not known */
    if (q === '"') { if (c === '"') q = ""; else if (c === "\\" && d != null) { w += d; i++; } else w += c; continue; }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    if (c === "\\") { if (d === "\n") { i++; continue; } return null; }       /* \rm and other escapes: held */
    if (c === "#" && !has) { while (i < s.length && s[i] !== "\n") i++; next(); continue; }
    if (c === " " || c === "\t") { end(); continue; }
    if (c === "\n" || c === ";" || c === "|" || c === "&") {
      if (c === "&" && (s.slice(i - 1, i + 3) === "2>&1" || s.slice(i - 2, i + 2) === "2>&1")) { w += c; has = true; continue; }
      next(); continue;
    }
    if (c === ">" || c === "<") {
      /* only output thrown away: >/dev/null, 2>/dev/null, &>/dev/null, 2>&1 */
      const rest = s.slice(i).match(/^(>>?|<)\s*(\S*)/);
      const pre = (w === "2" || w === "&") ? (w = "", has = false, true) : false;
      if (c === ">" && rest && (rest[2] === "/dev/null" || (pre && rest[2] === "&1"))) { i += rest[0].length - 1; continue; }
      return null;
    }
    if ((c === "(" || c === ")" || c === "{" || c === "}") && !has) return null;
    w += c; has = true;
  }
  if (q) return null;
  next();
  return out;
}
function meSafe(cmd) {
  const cmds = meWords(cmd);
  if (!cmds || !cmds.length) return false;
  return cmds.every(function (words) {
    let i = 0; while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) i++;   /* VAR=x before the program */
    const prog = words[i], args = words.slice(i + 1);
    if (!prog || prog.indexOf("/") >= 0) return false;
    if (args.length === 1 && args[0] === "--version" && /^[a-z][a-z0-9.+-]*$/.test(prog) && !/^(reboot|shutdown|poweroff|halt|init|fastboot|su|sudo)$/.test(prog)) return true;   /* python3 --version */
    if (!ME_READ.hasOwnProperty(prog)) return false;
    return ME_SUB[prog] ? ME_SUB[prog](args) : true;
  });
}
function meHold(cmd) { return ME_HOLD.test(String(cmd || "")) || !meSafe(cmd); }
/* The same Termux job as Run. A command that needs a tap is not started here.
   The caller waits for the real exit. A stop cancels the job. An empty id is not a result. */
function toolExec(cmd, stop) {
  const j = jobStart(String(cmd || ""), true);
  if (!j || !j.id) return Promise.resolve({ started: false, stopped: false, code: null, out: "", why: typeof termuxWhy === "function" ? (termuxWhy(j && j.r) || "Termux did not take the job") : "Termux did not take the job" });
  return new Promise(function (resolve) {
    let n = 0;
    const t = window.MeridianClock.every(1, function () {
      n++;
      const halt = userStop || (typeof stop === "function" && stop());
      if (halt) { t.stop(); jobCancel(j.id); resolve({ started: true, stopped: true, code: 143, out: "", why: "Stopped by you." }); return; }
      const st = jobStatusOf(j.id);
      if (st && st.lost) { t.stop(); resolve({ started: false, stopped: false, code: null, out: "", why: "That job is no longer running in this chat." }); return; }
      if ((!st || !st.done) && n < 120) return;
      t.stop();
      if (!st || !st.done) { jobCancel(j.id); resolve({ started: false, stopped: false, code: null, out: "", why: "Termux did not answer within 2 minutes" }); return; }
      if (st.stopped) { resolve({ started: true, stopped: true, code: st.code, out: String(st.out || "").slice(-6000), why: "Stopped by you." }); return; }
      const raw = String(st.out || "");
      if (/Meridian Core is needed|Meridian Core did not take the request/.test(raw)) {
        resolve({ started: false, stopped: false, code: null, out: "", why: raw.replace(/\nexit .*$/, "").trim() || "Meridian Core did not take the job" });
        return;
      }
      resolve({ started: true, stopped: false, code: st.code, out: raw.slice(-6000), why: "" });
    }, { name: "agent.tool", hidden: true });
  });
}
function safeTermux(reply) {
  const out = [], seen = {}, blocks = meTopBlocks(reply, "termux");
  for (let i = 0; i < blocks.length; i++) {
    const c = String(blocks[i].body || "").trim();
    if (!c || seen[c] || meHold(c)) continue;
    seen[c] = 1; out.push(c);
    if (out.length >= 3) break;
  }
  return out;
}
function meLog(cmd, how) {
  try { const k = "meridian-chat-melog", a = JSON.parse(localStorage.getItem(k) || "[]"); a.push({ t: Date.now(), cmd: String(cmd).slice(0, 2000), how: how }); localStorage.setItem(k, JSON.stringify(a.slice(-300))); } catch (e) { }
}
/* job: a ```termux command, or { cmd, label, hold } from meFileJob (the label is what the owner, the log and the model see) */
function runTermux(job, auto) {
  const J = typeof job === "object" && job ? job : { cmd: String(job || "") };
  const cmd = String(J.cmd || "").trim(), label = J.label || cmd; if (!cmd) return;
  if (busy) { toast("Wait for the answer to finish"); return; }
  /* hard-hold: any message in the current turn's context that came from a fetch or file forces confirm */
  function turnHasUntrusted(c) {
    return chatHasUntrusted(c);
  }
  const untrusted = !!(J.fromUntrusted || (typeof curChat === "function" && turnHasUntrusted(curChat())));
  const free = !untrusted && !!(X.me && !(J.hold != null ? J.hold : meHold(cmd)));
  /* Run-button path: native dialog already asks, so skip the page confirm to avoid asking twice */
  const pageConfirm = J.nativeOnly ? Promise.resolve(true) : (free ? Promise.resolve(true) : mfConfirm((X.me ? "Me mode holds this one" + (J.why ? " (" + J.why + ")" : ", it cannot be undone") + ":" : "Run this in Termux?") + "\n\n" + label, { ok: "Run", danger: !!X.me }));
  pageConfirm.then(function (ok) {
    meLog(label, !ok ? "declined" : free ? (auto ? "auto" : "tap, me mode") : "confirmed");
    if (!ok) return;
    const j = jobStart(cmd);
    if (!j.id) { toast(termuxWhy(j.r)); return; }
    toast("Running in Termux…"); let n = 0;
    const t = window.MeridianClock.every(1, function () {
      n++; const st = jobStatusOf(j.id);
      if ((!st || !st.done) && n < 120) return;
      t.stop();
      if (!st || !st.done) jobCancel(j.id);
      const out = st && st.done ? String(st.out || "").slice(-6000) : "(no answer from Termux after 2 minutes)";
      const code = st && st.code != null ? st.code : "?";
      /* Core never started it. The same words as toolExec. Not an exit, and not a result for the model. */
      if (st && st.done && /Meridian Core is needed|Meridian Core did not take the request/.test(out)) {
        toast(String(out).replace(/\nexit .*$/, "").trim() || "Meridian Core did not take the job");
        return;
      }
      const passed = jobPassed(code, out);
      const row = trainOutcome(passed, String(out).trim().split("\n").filter(Boolean).slice(-2).join(" | ").slice(0, 200), jobTrace(J), "termux exit " + code + " · " + String(label).slice(0, 150));
      const normal = function (note) {
        draft = "Output of `" + label + "` (exit " + code + "):\n```\n" + out + "\n```\nContinue with this output.";
        const cmdTaint = !J.label ? meCmdTaint(cmd) : "";
        meFromRun = true; mePendingTaint = cmdTaint; meTainted = meTainted || !!cmdTaint;   /* a file job's own text is Meridian's, not the internet's */
        if (cmdTaint && typeof curChat === "function") { const cc = curChat(); if (cc) cc.untrusted = true; }
        xShown = "Ran in Termux: " + label + " (exit " + code + ")" + (note ? " · teacher: " + note : "");
        chatCall("send");
      };
      /* Teacher on failure: only in Me mode on a clean turn/command (never after untrusted text) and for an answer that is a row */
      if (!passed && row && X.me && X.teacher && teacherSeat() && !untrusted && !meTainted && !(!J.label && meCmdTaint(cmd))) chatCall("rescue", row, label, out, code).then(function (r) { if (!r || !r.ok) normal(r && r.why); });
      else normal("");
    }, { name: "agent.run", hidden: true });
  });
}
/* the model's own build block only: a fence that opens at the start of a line, outside any other fence and outside a
   quote; one mentioned in prose, quoted (> ...), or inside another code block is text, not a request (GROK-TASKS-4) */
function buildJob(reply) {
  const bs = meTopBlocks(reply, "build");
  if (!bs.length || !bs[0].body.trim()) return null;
  const rawLang = bs[0].arg, lang = BUILD_LANG[rawLang.toLowerCase()] || "", request = bs[0].body.trim();
  return { build: true, lang: lang, request: request, label: "build " + (lang || rawLang) + ": " + request.split("\n")[0].slice(0, 80), hold: false };
}
function builds() { try { return JSON.parse(localStorage.getItem(BUILDS_KEY) || "{}"); } catch (e) { return {}; } }
function buildsSave(b) { try { const k = Object.keys(b); if (k.length > 30) k.slice(0, k.length - 30).forEach(function (x) { delete b[x]; }); localStorage.setItem(BUILDS_KEY, JSON.stringify(b)); } catch (e) { } }
function runBuild(job, auto) {
  if (!job || !job.build) return;
  if (busy) { toast("Wait for the answer to finish"); return; }
  if (!job.lang) { toast("Parallel builds Python, Bash, JavaScript, TypeScript, C, C++, Go, Rust, Lua or Ruby"); return; }
  const untrusted = !!(job.fromUntrusted || job.hold || meTainted || (typeof curChat === "function" && chatHasUntrusted(curChat())));
  const free = !untrusted && !!(X.me && auto);
  const go = free ? Promise.resolve(true) : mfConfirm("Ask Parallel to write and test this program (" + job.lang + ")?\n\n" + job.request.slice(0, 500), { ok: "Build" });
  go.then(function (ok) {
    meLog(job.label, !ok ? "declined" : free ? "auto" : "confirmed");
    if (!ok) return;
    if (!window.MeridianBus || typeof MeridianBus.work !== "function") { toast("Building in Parallel needs Meridian Core"); return; }
    const c = curChat(), id = "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const r = MeridianBus.work("parallel", { kind: "codegen", id: id, from: "chat", request: job.request.slice(0, 8000), lang: job.lang, ts: Date.now() });
    if (!r || !r.ok) { toast("Core did not take the build" + (r && (r.why || r.err) ? ": " + String(r.why || r.err).slice(0, 120) : "")); return; }
    const b = builds(); b[id] = { chat: c ? c.id : "", label: job.label, lang: job.lang, request: job.request.slice(0, 2000), at: Date.now(), auto: !!auto }; buildsSave(b);
    if (c) { c.messages.push({ role: "assistant", seat: "Parallel", build: id, ts: Date.now(), content: "_Parallel · writing and testing it…_" }); c.updated = Date.now(); saveChats(chats); }
    paint();
  });
}
/* Parallel's answers on Chat's cmd port: progress updates the build's line, the result replaces it and goes on to the model */
function buildInbox() {
  if (!window.MeridianBus) return;
  let list = [];
  try { MeridianBus.inbox("cmd.chat").forEach(function (e) { if (e.data && (e.data.kind === "codegen-progress" || e.data.kind === "codegen-result")) { list.push(e.data); MeridianBus.take("cmd.chat", e.key); } }); } catch (e) { return; }
  if (!list.length) return;
  const b = builds(); let go = null;
  list.forEach(function (m) {
    const p = b[m.id]; if (!p) return;
    const c = chats.find(function (x) { return x.id === p.chat; }); if (!c) return;
    const line = c.messages.find(function (x) { return x.build === m.id; });
    if (m.kind === "codegen-progress") { if (line && !line.done) line.content = "_Parallel · " + String(m.text || "working").slice(0, 300) + "_"; return; }
    const head = m.ok ? "**Parallel built it:** the Sandbox ran its tests with exit 0" + (m.rounds ? " (" + m.rounds + " run" + (m.rounds === 1 ? "" : "s") + ")" : "") + "."
      : "**Parallel could not make it work yet**" + (m.rounds ? " after " + m.rounds + " Sandbox run" + (m.rounds === 1 ? "" : "s") : "") + ".";
    const where = m.saved ? "\n\nSaved in Termux: `" + m.saved + "` (" + (m.paths || []).length + " file" + ((m.paths || []).length === 1 ? "" : "s") + ")." : m.saveErr ? "\n\nNot saved: " + m.saveErr : "";
    const why = !m.ok ? "\n\n" + [m.note].concat(m.failures || []).filter(Boolean).join("\n\n").slice(0, 2500) : "";
    if (line) { line.content = head + where + why; line.done = true; line.ok = !!m.ok; }
    else c.messages.push({ role: "assistant", seat: "Parallel", build: m.id, done: true, ok: !!m.ok, ts: Date.now(), content: head + where + why });
    c.updated = Date.now();
    trainOutcome(!!m.ok, m.ok ? "" : String((m.failures || [])[0] || m.note || "").slice(0, 200), p.request.split("\n")[0].slice(0, 80), "parallel sandbox " + m.id + ": " + (m.ok ? "tests passed" : "failed"));
    delete b[m.id];
    /* the model goes on with the result, in the chat that asked, like a command's output */
    const shown = (m.files || []).map(function (f) { return f.path + "\n```" + (m.lang || "") + "\n" + String(f.text).replace(/\n+$/, "") + "\n```"; }).join("\n\n");
    go = { chat: c.id, auto: p.auto, label: p.label, text: "Result of building `" + (m.lang || p.lang) + "` in Parallel (" + (m.ok ? "works: its tests passed in the Sandbox" : "does not work yet") + (m.saved ? ", saved in " + m.saved : "") + "):\n"
      + (m.ok ? "" : why.trim() + "\n") + (shown ? shown.slice(0, 12000) + (shown.length > 12000 ? "\n(more in the folder)" : "") + "\n" : "") + "Continue with this result." };
  });
  buildsSave(b); saveChats(chats); paint();
  const cur = curChat();
  if (go && cur && cur.id === go.chat && !busy && X.me && go.auto && !chatHasUntrusted(cur)) {
    if (++meChain > 6) { toast("Me mode: 6 steps in a row, tap Send to go on"); return; }
    draft = go.text; meFromRun = true; xShown = "Built in Parallel: " + go.label; chatCall("send");
  }
}
function nullcloudCommand(text) {
  const t = String(text || "");
  if (!/null\s?cloud/i.test(t)) return null;
  const url = (t.match(/https?:\/\/\S+/i) || [""])[0];
  let action = "";
  const rest = t.replace(url, " ");
  for (let i = 0; i < NC_ACTIONS.length; i++) if (NC_ACTIONS[i][1].test(rest)) { action = NC_ACTIONS[i][0]; break; }
  return { url: url, action: action };
}
