/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */
   /* at most 6 commands run one after another before the owner speaks again */
/* Me mode: the first ```termux block of an answer to the owner's own message. Not when web results or attached files
   were in that turn: text from a page or a file must never start a command by itself. */
function meAutoCmd(reply, ctx, att) {
  if (!X.me || (ctx && ctx.web) || (att && att.length)) return null;
  const bj = buildJob(reply); if (bj) return bj;
  const taint = meTainted ? "the last output came from the internet" : "";
  const f = String(reply || "").match(/```file[ \t]+([^\s`]+)[ \t]*\n([\s\S]*?)```/i);
  if (f) { const j = meFileJob(f[1], f[2]); if (j && taint) { j.hold = true; j.why = taint; } return j; }
  const m = String(reply || "").match(/```termux[ \t]*\n([\s\S]*?)```/i);
  if (!(m && m[1].trim())) return null;
  return taint ? { cmd: m[1].trim(), hold: true, why: taint } : m[1].trim();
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
    chk ? 'if ! command -v ' + tool + ' >/dev/null 2>&1; then echo "NOT CHECKED: ' + tool + ' is not installed (pkg install ' + ({ python3: "python", node: "nodejs", clang: "clang", "clang++": "clang", bash: "bash" }[tool] || tool) + ')"; elif ! OUT=$( ' + chk + ' 2>&1 ); then echo "CHECK FAILED (' + ext + '): $T"; echo "$OUT" | tail -40; echo "The file was not written. Fix it and send the whole file again."; exit 1; fi' : 'echo "No checker for .' + (ext || "(none)") + ': not checked"',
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
function meLog(cmd, how) {
  try { const k = "meridian-chat-melog", a = JSON.parse(localStorage.getItem(k) || "[]"); a.push({ t: Date.now(), cmd: String(cmd).slice(0, 2000), how: how }); localStorage.setItem(k, JSON.stringify(a.slice(-300))); } catch (e) { }
}
/* job: a ```termux command, or { cmd, label, hold } from meFileJob (the label is what the owner, the log and the model see) */
function runTermux(job, auto) {
  const J = typeof job === "object" && job ? job : { cmd: String(job || "") };
  const cmd = String(J.cmd || "").trim(), label = J.label || cmd; if (!cmd) return;
  if (busy) { toast("Wait for the answer to finish"); return; }
  const free = !!(X.me && !(J.hold != null ? J.hold : meHold(cmd)));
  (free ? Promise.resolve(true) : mfConfirm((X.me ? "Me mode holds this one" + (J.why ? " (" + J.why + ")" : ", it cannot be undone") + ":" : "Run this in Termux?") + "\n\n" + label, { ok: "Run", danger: !!X.me })).then(function (ok) {
    meLog(label, !ok ? "declined" : free ? (auto ? "auto" : "tap, me mode") : "confirmed");
    if (!ok) return;
    const j = jobStart(cmd);
    if (!j.id) { toast(termuxWhy(j.r)); return; }
    toast("Running in Termux…"); let n = 0;
    const t = setInterval(function () {
      n++; const st = jobStatusOf(j.id);
      if ((!st || !st.done) && n < 240) return;
      clearInterval(t);
      if (!st || !st.done) jobCancel(j.id);
      const out = st && st.done ? String(st.out || "").slice(-6000) : "(no answer from Termux after 2 minutes)";
      const code = st && st.code != null ? st.code : "?", passed = jobPassed(code, out);
      const row = trainOutcome(passed, String(out).trim().split("\n").filter(Boolean).slice(-2).join(" | ").slice(0, 200), jobTrace(J), "termux exit " + code + " · " + String(label).slice(0, 150));
      const normal = function (note) {
        draft = "Output of `" + label + "` (exit " + code + "):\n```\n" + out + "\n```\nContinue with this output.";
        meFromRun = true; meTainted = meTainted || (!J.label && ME_NET.test(cmd));   /* a file job's own text is Meridian's, not the internet's */
        xShown = "Ran in Termux: " + label + " (exit " + code + ")" + (note ? " · teacher: " + note : "");
        doSend();
      };
      /* Teacher on failure: only in Me mode (its fix runs without a tap, under the same holds) and for an answer that is a row */
      if (!passed && row && X.me && X.teacher && teacherSeat()) teacherRescue(row, label, out, code).then(function (r) { if (!r || !r.ok) normal(r && r.why); });
      else normal("");
    }, 500);
  });
}
function buildJob(reply) {
  const m = String(reply || "").match(/```build[ \t]+([a-z+#]+)[ \t]*\n([\s\S]*?)```/i);
  if (!m || !m[2].trim()) return null;
  const lang = BUILD_LANG[m[1].toLowerCase()] || "", request = m[2].trim();
  return { build: true, lang: lang, request: request, label: "build " + (lang || m[1]) + ": " + request.split("\n")[0].slice(0, 80), hold: false };
}
function builds() { try { return JSON.parse(localStorage.getItem(BUILDS_KEY) || "{}"); } catch (e) { return {}; } }
function buildsSave(b) { try { const k = Object.keys(b); if (k.length > 30) k.slice(0, k.length - 30).forEach(function (x) { delete b[x]; }); localStorage.setItem(BUILDS_KEY, JSON.stringify(b)); } catch (e) { } }
function runBuild(job, auto) {
  if (!job || !job.build) return;
  if (busy) { toast("Wait for the answer to finish"); return; }
  if (!job.lang) { toast("Parallel builds Python, Bash, JavaScript, TypeScript, C, C++, Go, Rust, Lua or Ruby"); return; }
  const go = X.me && auto ? Promise.resolve(true) : mfConfirm("Ask Parallel to write and test this program (" + job.lang + ")?\n\n" + job.request.slice(0, 500), { ok: "Build" });
  go.then(function (ok) {
    meLog(job.label, !ok ? "declined" : X.me && auto ? "auto" : "confirmed");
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
  if (go && cur && cur.id === go.chat && !busy && X.me && go.auto) {
    if (++meChain > 6) { toast("Me mode: 6 steps in a row, tap Send to go on"); return; }
    draft = go.text; meFromRun = true; xShown = "Built in Parallel: " + go.label; doSend();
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
