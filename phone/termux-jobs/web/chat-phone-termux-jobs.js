/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

let termuxCwd = "$HOME";
let termuxState = { status:"idle", lines:[], file:null, text:"", err:"" };
let tc = { line: "", step: "", poll: 0 };
/* 3.0.39 fix: one Termux slot, many callers: every job gets a number and a caller reads and stops only its own.
   Before, a caller waiting for its job read whatever job was in the slot. When its own job had ended and another caller's
   had started, it waited on that one and at its own time limit stopped it: SIGTERM, "exit 143" on loads, the search model
   and builds, and "Termux is still running another job" while the slot was taken by short reads. The bridge's startJob is
   wrapped once (like the Watch does) so that every start is counted, whoever makes it; a job's answer is kept by its
   number from the moment it ends until its caller reads it. */
const JOBS = { seq: 0, cur: 0, done: {}, label: {}, t0: {}, quiet: {} };
/* the pill: what Termux is doing now and for how long, so a tap that has to wait is never silent */
let jobPillT = 0;

function cleanTermux(s){
  return String(s||"").replace(/\u001b\[[0-9;]*[A-Za-z]/g,"").split("\n").map(function(l){ return l.replace(/\r$/,""); }).filter(function(l){
    const t=l.trim();
    if(!t) return false;
    if(/^exit -?\d+$/.test(t)) return false;
    if(/^Script (started|done) on /.test(t)) return false;
    if(/^\[COMMAND_EXIT/.test(t)) return false;
    if(/^(ls|bash): /.test(t)) return false;
    return true;
  });
}
function termuxSafe(name){
  if(!name || name.indexOf("..")>=0 || /[\n\r]/.test(name)) return false;
  const bare = name.endsWith("/") ? name.slice(0,-1) : name;
  return bare.length>0 && bare.indexOf("/")<0;
}
function termuxJoin(name){
  const label = String(name||"").replace(/\/$/,"");
  if(termuxCwd==="$HOME") return "$HOME/"+label;
  return termuxCwd.replace(/\/$/,"")+"/"+label;
}
function loadTermux(){
  termuxState = { status:"reading", lines:[], file:null, text:"", err:"" };
  paint();
  setTimeout(function(){
    let raw="";
    try{ raw = String(MeridianPhone.entries(termuxCwd)); }
    catch(e){ raw = String(e&&e.message||e); }
    if(termuxCwd!=="$HOME" && (/outside the Termux home/.test(raw) || /No such file or directory/.test(raw))){
      termuxCwd="$HOME";
      loadTermux();
      return;
    }
    const lines = cleanTermux(raw).filter(termuxSafe);
    const bad = /exit 1/.test(raw) || /not installed/.test(raw) || /outside the Termux home/.test(raw) || /already running/.test(raw);
    termuxState = { status:"ready", lines: bad && !lines.length ? [] : lines, file:null, text:"", err: bad ? raw : "" };
    if(xsheet==="tfiles") paint();
  }, 20);
}
function openTermuxFile(path){
  termuxState.status="reading";
  paint();
  setTimeout(function(){
    let text="";
    try{ text = String(MeridianPhone.readFile(path)); }
    catch(e){ text = String(e&&e.message||e); }
    text = text.replace(/\n?exit -?\d+\s*$/,"");
    if(text.indexOf("\u0000")>=0) text = "This file is not text, so it is not shown.";
    termuxState.status="ready";
    termuxState.file=path;
    termuxState.text=text.slice(0,80000);
    if(xsheet==="tfiles") paint();
  }, 20);
}
function termuxBody(){
  const st = termuxState;
  let h = '<p class="x-muted">Files under the Termux home. Chat lists and reads them; it does not change or install anything. A folder name ends with /.</p>'
    + '<div class="x-cardh"><b class="x-path">' + esc(termuxCwd) + '</b></div>'
    + '<div class="x-btns">' + (termuxCwd !== "$HOME" ? '<button type="button" class="x-btn ghost" id="tx-up">Up</button>' : '')
    + '<button type="button" class="x-btn ghost" id="tx-refresh">Refresh</button><button type="button" class="x-btn ghost" id="tx-allow">Allow Termux</button></div>';
  if (st.status === "reading" || st.status === "idle") return h + '<p class="x-muted">Reading…</p>';
  if (st.file) return h + '<div class="x-card"><div class="x-cardh"><b class="x-path">' + esc(st.file) + '</b></div><pre class="x-pre">' + esc(st.text) + '</pre>'
    + '<div class="x-btns"><button type="button" class="x-btn ghost" id="tx-back">Back to the list</button></div></div>';
  if (st.err && !st.lines.length) h += '<p class="x-warn">' + esc(String(st.err).split("\n")[0]) + '</p>';
  const names = st.lines.filter(function (n) { return n.endsWith("/"); }).sort().concat(st.lines.filter(function (n) { return !n.endsWith("/"); }).sort());
  return h + (names.length ? names.map(function (n) { return '<button type="button" class="x-txrow" data-tx="' + esc(n) + '">' + svg(n.endsWith("/") ? "folder" : "file") + '<b>' + esc(n) + '</b></button>'; }).join("") : '<p class="x-muted">Empty.</p>');
}
/* Chat opens like any app; the Connect Termux sheet comes up the first time something needs Termux and it is not there */
function needTermux() { if (xsheet === "tconnect" || document.hidden) return; tc.step = ""; xsheet = "tconnect"; paint(); }
/* connected = Termux really answered a job (the shared shell measures it); the old "linked" flag alone says nothing */
function tcLinked() { try { return MeridianPage.need("shell.familyui") && MeridianPage.need("shell.familyui").termux ? MeridianPage.need("shell.familyui").termux() === "on" : String(MeridianPhone.termuxLinked()) === "1"; } catch (e) { return false; } }
function tcDone() {
  if (tc.poll) { clearInterval(tc.poll); tc.poll = 0; }
  tc.step = "done";
  if (xsheet === "tconnect") { xsheet = null; toast("Termux connected"); }
  paint();
}
function termuxText(path) {
  let t = ""; try { t = String(MeridianPhone.readFile(path)); } catch (e) { t = String(e && e.message || e); }
  return t.replace(/\n?exit -?\d+\s*$/, "");
}
/* Why Termux did not take a job, in words that say what to do. Only a link problem opens Connect. */
function termuxWhy(r) {
  r = String(r || "");
  if (r === "missing") return "Termux is not installed. Get it from GitHub (Core › Setup installs it for you) or F-Droid, not the Play Store.";
  if (r === "busy") return "Termux is still running another job. Try again when it finishes.";
  if (r === "setup" || r === "refused" || r === "permission" || r === "asked") { needTermux(); return "Termux is not connected. Tap Connect at the top right."; }
  if (r === "asleep") return "Termux was asleep. Open Termux once, then try again.";
  return "Termux did not take the job (" + (r || "no answer") + ").";
}
/* 3.0.34 a short read job is in flight (the live window, a port window): a job that meets it waits for it */
function jobReading() { return !!((MeridianPage.need("chat.live") && MeridianPage.need("chat.live").polling()) || (MeridianPage.need("chat.portwin") && MeridianPage.need("chat.portwin").polling())); }
function jobKeep(id, st) { if (!id || JOBS.done[id]) return; JOBS.done[id] = st; const ks = Object.keys(JOBS.done); if (ks.length > 40) delete JOBS.done[ks[0]]; jobShow(); }
function jobPeek() {
  if (JOBS.live && JOBS.live[JOBS.cur]) return null;   /* the slot's answer is not a Core job's */
  let st = null; try { st = JSON.parse(MeridianPhone.jobStatus() || "{}"); } catch (e) { }
  if (st && st.done && JOBS.cur && !JOBS.done[JOBS.cur]) jobKeep(JOBS.cur, st);
  return st;
}
/* Core runs the job when it is there (its TermuxJobs: every job by number, a full slot is a line, only its owner stops
   it); the phone bridge's one slot is the way only when Core is not installed. */
function jobByCore() { return !!(window.MeridianJobs && MeridianJobs.available()); }
/* start a job; {r, id}: id 0 when Termux did not take it */
function jobStart(script, quiet, jobKind) {
  if (jobByCore()) {
    const id = ++JOBS.seq; JOBS.cur = id; JOBS.t0[id] = Date.now(); JOBS.label[id] = jobLabel(script); JOBS.live = JOBS.live || {}; JOBS.core = JOBS.core || {};
    if (quiet) JOBS.quiet[id] = true;
    JOBS.live[id] = { done: false, out: "", code: -1 };
    const req = { script: String(script) };
    if (jobKind) req.jobKind = String(jobKind);
    MeridianJobs.run("termux", req, {
      prefix: "chat-termux", timeoutMs: 6 * 3600 * 1000,
      onStart: function (cid) { JOBS.core[id] = cid; },
      onProgress: function (r) { if (r && r.text != null) JOBS.live[id].out = String(r.text); }
    }).then(function (r) {
      const code = r.ok ? r.code : (JOBS.done[id] && JOBS.done[id].stopped ? 143 : (r.code || 1));
      const out = r.ok ? r.text : (r.text || r.err || "");
      delete JOBS.live[id]; delete JOBS.core[id];
      jobKeep(id, { done: true, out: String(out) + "\nexit " + code, code: code });   /* the same shape as the bridge's jobStatus */
    });
    jobShow();
    return { r: "ok", id: id };
  }
  let r = ""; try { r = String(MeridianPhone.startJob(script)); } catch (e) { r = "error"; }
  const ok = r === "ok" || r === "open";
  if (ok && quiet) { JOBS.quiet[JOBS.cur] = true; jobShow(); }
  return { r: r, id: ok ? JOBS.cur : 0 };
}
/* this job's status: its kept answer once it ended; a job replaced before its answer was kept is reported as lost */
function jobStatusOf(id) {
  if (JOBS.done[id]) return JOBS.done[id];
  if (JOBS.live && JOBS.live[id]) return JOBS.live[id];
  if (id !== JOBS.cur) return { done: true, out: "", code: "?", lost: true };
  const st = jobPeek();
  return JOBS.done[id] || st;
}
/* stop this job: a Core job by its own number; a bridge job only if it is still the one in the slot */
function jobCancel(id) {
  if (!id || JOBS.done[id]) return;
  if (JOBS.live && JOBS.live[id]) {
    const cid = JOBS.core && JOBS.core[id]; if (cid) MeridianJobs.cancel(cid);
    jobKeep(id, { done: true, out: "", code: 143, stopped: true }); return;
  }
  if (id !== JOBS.cur) return;
  try { MeridianPhone.cancelJob(); } catch (e) { }
  jobKeep(id, { done: true, out: "", code: 143, stopped: true });
}
/* the owner pressed Stop: whatever runs now */
function jobGiveUp() {
  if (JOBS.live) { const ids = Object.keys(JOBS.live); if (ids.length) { ids.forEach(function (i) { jobCancel(+i); }); return; } }
  if (JOBS.cur && !JOBS.done[JOBS.cur]) jobCancel(JOBS.cur); else { try { MeridianPhone.cancelJob(); } catch (e) { } }
}
/* what a job is, in a few words, from its script (the pill at the bottom says it while it runs) */
function jobLabel(sc) {
  sc = String(sc || "");
  if (/cat start\.end|@@LOG|@@BLD|@@ST/.test(sc)) return "";
  if (/start\.sh/.test(sc)) { const p = sc.match(/\.meridian\/ports\/(\d+)/); return "starting the model" + (p ? " on " + p[1] : ""); }
  if (/search-up\.sh/.test(sc)) return "starting the search model";
  if (/llama-bench/.test(sc)) return "speed test";
  if (/\.gguf/.test(sc) && /find /.test(sc)) return "finding models";
  if (/cmake|ninja|make /.test(sc)) return "building llama.cpp";
  if (/pkill|kill /.test(sc) && sc.length < 400) return "stopping";
  return "a Termux job";
}
function jobShow() {
  let el = document.getElementById("mjobpill");
  const id = JOBS.cur, running = id && !JOBS.done[id], label = running && !JOBS.quiet[id] ? JOBS.label[id] : "";
  if (!label) { if (el) el.style.display = "none"; if (jobPillT && jobPillT.stop) jobPillT.stop(); jobPillT = 0; return; }
  if (!el) {
    el = document.createElement("div"); el.id = "mjobpill"; el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 64px);transform:translateX(-50%);z-index:9998;"
      + "padding:7px 14px;border-radius:999px;background:rgba(14,18,32,.92);border:1px solid rgba(120,200,255,.35);color:#cfe8ff;"
      + "font:500 13px/1.2 system-ui,sans-serif;pointer-events:none;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis";
    document.body.appendChild(el);
  }
  const paintPill = function () {
    const i = JOBS.cur, run = i && !JOBS.done[i] && !JOBS.quiet[i] && JOBS.label[i];
    if (!run) { jobShow(); return; }
    el.textContent = "Termux: " + JOBS.label[i] + " · " + Math.round((Date.now() - JOBS.t0[i]) / 1000) + " s";
    el.style.display = "";
  };
  paintPill(); if (!jobPillT) jobPillT = window.MeridianClock.every(1, paintPill, { name: "phone.job-pill" });
}
/* A Termux script and its whole answer; every wait on one goes through here (run.script for the engines, termuxRun for this
   app's own pages). A job that meets a short read in the slot waits for it (up to 30 s) instead of failing; one that runs past
   its seconds is stopped, only if it is ours. o: { seconds, quiet, kind, signal } -> { state, code, out, why }; state:
     ran      it ended by itself: its code and output
     refused  it never started: why says what to do
     stopped  somebody stopped it        late  no answer in its seconds        lost  replaced before its answer was read */
function termuxJob(script, o) {
  return new Promise(function (resolve) {
    let n = 0, t = null, cap = Math.max(1, Math.ceil(o.seconds)), over = false;
    function end(state, st, why) { if (over) return; over = true; if (t) t.stop(); resolve({ state: state, code: st && typeof st.code === "number" ? st.code : null, out: st ? String(st.out || "") : "", why: why || "" }); }
    (function go(tries) {
      if (o.signal && o.signal.aborted) { end("stopped", null, "Stopped."); return; }
      const j = jobStart(script, o.quiet, o.kind);
      if (j.r === "busy" && tries < 60 && jobReading()) { setTimeout(function () { go(tries + 1); }, 500); return; }
      if (!j.id) { end("refused", null, termuxWhy(j.r)); return; }
      if (o.signal) o.signal.addEventListener("abort", function () { if (!over) { jobCancel(j.id); end("stopped", null, "Stopped."); } });
      t = window.MeridianClock.every(1, function () {
        n++; const st = jobStatusOf(j.id);
        if ((!st || !st.done) && n < cap) return;
        if (!st || !st.done) { jobCancel(j.id); end("late", null, "Termux did not answer within " + (cap >= 120 ? Math.round(cap / 60) + " minutes" : cap + " seconds")); return; }
        if (st.lost) { end("lost", null, "That job is no longer running in this chat."); return; }
        if (st.stopped) { end("stopped", st, "Stopped."); return; }
        const m = /^(Meridian Core is needed|Meridian Core did not take the request)[\s\S]*$/.exec(String(st.out || ""));
        if (m) { end("refused", null, m[0].replace(/\nexit [\s\S]*$/, "").trim()); return; }   /* Core never started it: not an exit */
        end("ran", st);
      }, { name: "phone.termux", hidden: true });
    })(0);
  });
}
function scriptAsk(q, ctx) {
  return termuxJob(String(q.script || ""), { seconds: Math.max(1, ctx.left() - 3), quiet: q.quiet === true, kind: q.kind, signal: ctx.signal }).then(function (r) { r.verdict = r.state; r.evidence = r.state === "ran" ? "Termux ran it, exit " + r.code : ""; return r; });
}
MeridianEngines.answer("run", "script", scriptAsk);
/* the same for this app's own pages; maxPolls: half seconds */
function termuxRun(script, maxPolls, tries, quiet, jobKind) {
  return termuxJob(script, { seconds: (maxPolls || 400) / 2, quiet: quiet, kind: jobKind }).then(function (r) { return { ok: r.state === "ran" || r.state === "stopped" && r.code != null, out: r.state === "refused" ? r.why : r.out }; });
}
