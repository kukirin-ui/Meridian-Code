// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3153-3169 (termuxRun)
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

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 1678-1692 (jobRun)
/* a Termux job with its exit code (runTermux's own path sends the output on to the model; the teacher's does not) */
function jobRun(cmd, polls) {
  return new Promise(function (resolve) {
    const j = jobStart(cmd);
    if (!j.id) { resolve({ done: false, out: termuxWhy(j.r), code: "?" }); return; }
    let n = 0;
    const t = setInterval(function () {
      n++; const st = jobStatusOf(j.id);
      if ((!st || !st.done) && n < (polls || 240)) return;
      clearInterval(t);
      if (!st || !st.done) jobCancel(j.id);
      resolve({ done: !!(st && st.done), out: st && st.done ? String(st.out || "").slice(-6000) : "(no answer from Termux after 2 minutes)", code: st && st.code != null ? st.code : "?" });
    }, 500);
  });
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3095-3101 (jobStart)
/* start a job; {r, id}: id 0 when Termux did not take it */
function jobStart(script, quiet) {
  let r = ""; try { r = String(MeridianPhone.startJob(script)); } catch (e) { r = "error"; }
  const ok = r === "ok" || r === "open";
  if (ok && quiet) { JOBS.quiet[JOBS.cur] = true; jobShow(); }
  return { r: r, id: ok ? JOBS.cur : 0 };
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3102-3108 (jobStatusOf)
/* this job's status: its kept answer once it ended; a job replaced before its answer was kept is reported as lost */
function jobStatusOf(id) {
  if (JOBS.done[id]) return JOBS.done[id];
  if (id !== JOBS.cur) return { done: true, out: "", code: "?", lost: true };
  const st = jobPeek();
  return JOBS.done[id] || st;
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3109-3114 (jobCancel)
/* stop this job, only if it is still the one in the slot */
function jobCancel(id) {
  if (!id || id !== JOBS.cur || JOBS.done[id]) return;
  try { MeridianPhone.cancelJob(); } catch (e) { }
  jobKeep(id, { done: true, out: "", code: 143, stopped: true });
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3115-3116 (jobGiveUp)
/* the owner pressed Stop: whatever runs now */
function jobGiveUp() { if (JOBS.cur && !JOBS.done[JOBS.cur]) jobCancel(JOBS.cur); else { try { MeridianPhone.cancelJob(); } catch (e) { } } }

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3117-3128 (jobLabel)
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

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3131-3152 (jobShow)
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
