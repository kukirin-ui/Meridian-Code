/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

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
function tcLinked() { try { return window.MeridianFamilyUi && MeridianFamilyUi.termux ? MeridianFamilyUi.termux() === "on" : String(MeridianPhone.termuxLinked()) === "1"; } catch (e) { return false; } }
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
  if (r === "missing") return "Termux is not installed. Get it from F-Droid.";
  if (r === "busy") return "Termux is still running another job. Try again when it finishes.";
  if (r === "setup" || r === "refused" || r === "permission" || r === "asked") { needTermux(); return "Termux is not connected. Tap Connect at the top right."; }
  if (r === "asleep") return "Termux was asleep. Open Termux once, then try again.";
  return "Termux did not take the job (" + (r || "no answer") + ").";
}
/* 3.0.34 a short read job is in flight (the live window, a port window): a job that meets it waits for it */
function jobReading() { return startReads > 0 || !!((window.MeridianLive && MeridianLive.polling()) || (window.MeridianPortWin && MeridianPortWin.polling())); }
function jobKeep(id, st) { if (!id || JOBS.done[id]) return; JOBS.done[id] = st; const ks = Object.keys(JOBS.done); if (ks.length > 40) delete JOBS.done[ks[0]]; jobShow(); }
function jobPeek() {
  let st = null; try { st = JSON.parse(MeridianPhone.jobStatus() || "{}"); } catch (e) { }
  if (st && st.done && JOBS.cur && !JOBS.done[JOBS.cur]) jobKeep(JOBS.cur, st);
  return st;
}
/* start a job; {r, id}: id 0 when Termux did not take it */
function jobStart(script, quiet) {
  let r = ""; try { r = String(MeridianPhone.startJob(script)); } catch (e) { r = "error"; }
  const ok = r === "ok" || r === "open";
  if (ok && quiet) { JOBS.quiet[JOBS.cur] = true; jobShow(); }
  return { r: r, id: ok ? JOBS.cur : 0 };
}
/* this job's status: its kept answer once it ended; a job replaced before its answer was kept is reported as lost */
function jobStatusOf(id) {
  if (JOBS.done[id]) return JOBS.done[id];
  if (id !== JOBS.cur) return { done: true, out: "", code: "?", lost: true };
  const st = jobPeek();
  return JOBS.done[id] || st;
}
/* stop this job, only if it is still the one in the slot */
function jobCancel(id) {
  if (!id || id !== JOBS.cur || JOBS.done[id]) return;
  try { MeridianPhone.cancelJob(); } catch (e) { }
  jobKeep(id, { done: true, out: "", code: 143, stopped: true });
}
/* the owner pressed Stop: whatever runs now */
function jobGiveUp() { if (JOBS.cur && !JOBS.done[JOBS.cur]) jobCancel(JOBS.cur); else { try { MeridianPhone.cancelJob(); } catch (e) { } } }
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
  if (!label && !starting.length) { if (el) el.style.display = "none"; clearInterval(jobPillT); jobPillT = 0; return; }
  if (!el) {
    el = document.createElement("div"); el.id = "mjobpill"; el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 64px);transform:translateX(-50%);z-index:9998;"
      + "padding:7px 14px;border-radius:999px;background:rgba(14,18,32,.92);border:1px solid rgba(120,200,255,.35);color:#cfe8ff;"
      + "font:500 13px/1.2 system-ui,sans-serif;pointer-events:none;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis";
    document.body.appendChild(el);
  }
  const paintPill = function () {
    const i = JOBS.cur, run = i && !JOBS.done[i] && !JOBS.quiet[i] && JOBS.label[i];
    if (!run && !starting.length) { jobShow(); return; }
    /* a model that loads in the background (startDetached) is shown for as long as it loads, not only while its launch runs */
    const s0 = starting[0];
    el.textContent = run ? "Termux: " + JOBS.label[i] + " · " + Math.round((Date.now() - JOBS.t0[i]) / 1000) + " s"
      : "Loading the model on " + s0.port + " · " + Math.round((Date.now() - s0.t0) / 1000) + " s" + (starting.length > 1 ? " (+" + (starting.length - 1) + ")" : "");
    el.style.display = "";
  };
  paintPill(); if (!jobPillT) jobPillT = setInterval(paintPill, 1000);
}
/* run a Termux job and wait for its output (one job at a time, like loading a model). A job that meets a short read in
   the slot waits for it (up to 30 s) instead of failing; a job that runs past maxPolls is stopped, only if it is ours. */
function termuxRun(script, maxPolls, tries, quiet) {
  return new Promise(function (resolve) {
    const j = jobStart(script, quiet);
    if (j.r === "busy" && (tries || 0) < 60 && jobReading()) { setTimeout(function () { termuxRun(script, maxPolls, (tries || 0) + 1, quiet).then(resolve); }, 500); return; }
    if (!j.id) { resolve({ ok: false, out: termuxWhy(j.r) }); return; }
    let n = 0;
    const t = setInterval(function () {
      n++; const st = jobStatusOf(j.id);
      if ((!st || !st.done) && n < (maxPolls || 400)) return;
      clearInterval(t);
      if (!st || !st.done) jobCancel(j.id);
      resolve({ ok: !!(st && st.done && !st.lost), out: st && st.done ? String(st.out || "") : "" });
    }, 500);
  });
}
function termuxFree() { return !busy && !roleBusy && !benchBusy && !autoSizing && !(typeof fitUi === "object" && fitUi.busy); }
