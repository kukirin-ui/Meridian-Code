/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

const JOB_NAMES = { en: { 1: "Talk", 2: "Quick questions", 3: "Code and reasoning", 4: "Hard thinking" } };
const WEAK_RX = /\bESCALATE\b|\bI (do not|don't) know\b|\bI('m| am) not sure\b|\bI can(no|')t (help|answer|do that)\b|\bnisam siguran\b|\bne znam\b|\bnemam informacij/i;

function jobName(j) { return (JOB_NAMES[uiLang()] || JOB_NAMES.en)[j]; }
function defaultJobs(pb) { return pb <= 1 ? [1] : pb <= 2.5 ? [1, 2] : pb <= 6 ? [2, 3] : pb <= 16 ? [3, 4] : [4]; }
function jobsOf(m) { return (m.jobs && m.jobs.length) ? m.jobs.map(Number) : defaultJobs(paramsOf(m)); }
/* 2.4.5: which models are in the mesh. A conversation keeps its own choice (c.meshOn, saved when a box is ticked inside it);
   without one, each model's own "on" is the default for new chats. The level router reads only meshUsable(). */
function meshChat() { return curChat(); }
function modelOn(m) { const c = meshChat(), o = c && c.meshOn; return o && Object.prototype.hasOwnProperty.call(o, m.id) ? !!o[m.id] : !!m.on; }
function meshUsable() { return meshModels().filter(function (m) { return modelOn(m) && !m.missing; }); }
function meshRoute(text, hasImg, hasFiles, minLevel, skip) {
  let on = meshUsable().filter(function (m) { return !(skip || []).includes(m.id); });
  if (!on.length) return null;
  if (X.mesh.lock) { const lk = on.find(function (m) { return m.id === X.mesh.lock; }); if (lk) return { m: lk, why: "locked", need: 0 }; }
  /* 3.0.32 the Master (moe.js): it answers while active; when it is off, the model on line 1 does */
  if (MeridianPage.need("catalog.moe")) { const ms = MeridianPage.need("catalog.moe").route(on); if (ms) return ms; }
  const need = Math.min(4, Math.max(minLevel || 0, meshNeed(text, hasImg, hasFiles)));
  const sorted = on.slice().sort(bySize);
  const fit = sorted.filter(function (m) { return jobsOf(m).indexOf(need) >= 0; });
  let pick = fit.find(function (m) { return m.id === X.mesh.loaded; })      /* already loaded and does this job: no reload, fastest */
    || fit[0]
    || sorted.find(function (m) { return Math.max.apply(null, jobsOf(m)) >= need; })
    || sorted[sorted.length - 1];
  return { m: pick, why: jobName(need) ? jobName(need).toLowerCase() : "level " + need, need: need };
}
function line2For(pick, text, hasImg, hasFiles) {
  if (!pick || !pick.m || hasImg) return null;
  const l2 = roleModel("helper"); if (!l2 || l2.missing || l2.id === pick.m.id) return null;
  /* by size, not by number: the bigger of the two takes hard turns, the smaller one easy turns. Line 1 is Parallel's fixer
     and should be the primary answer model, so a smaller auxiliary model handles lightweight turns while the primary stays loaded */
  const n = meshNeed(text, hasImg, hasFiles), p2 = paramsOf(l2), p1 = paramsOf(pick.m);
  if (p2 > p1) return n >= 3 ? l2 : null;
  if (p2 < p1) return n <= 1 && !hasFiles ? l2 : null;
  return null;
}
function meshNext(cur, skip) {
  const pb = paramsOf(cur);
  return meshUsable().filter(function (m) { return m.id !== cur.id && paramsOf(m) > pb && !(skip || []).includes(m.id); }).sort(bySize)[0] || null;
}
function meshWeak(reply, need) {
  const r = String(reply || "").replace(/(?<!\n)(?:\n+[^\S\n]*—[^\n]*)+\s*$/, "").trim();
  if (!r) return true;   /* nothing left after the repeated rules were taken out */
  if (WEAK_RX.test(r)) return true;
  if (/^(Failed|Error|HTTP \d)/i.test(r)) return true;
  return need >= 3 && r.length < 40;
}
function anyRoleUp() { const p = pipeState(); return ROLE_KEYS.some(function (r) { return !!p.up[r]; }); }
/* after a seat changed in Ports: stop what is no longer picked. The stops are one chain. If one returns false,
   the next role is not stopped. A role that did stop stays down: nothing here starts it again.
   A role that did not stop is put back to the model that is still running, but only when that model is
   still in the list. A missing id is never written into a seat, and no other model is chosen instead.
   chatFire("ports") rewrites start scripts and means the whole change landed. It runs only when every
   stop returned true. chatFire("engine") is the snapshot of what is actually up, sent once at the end,
   including when the result is only partial. roleStop itself does not publish. */
function pipeSync() {
  const p = pipeState();
  const jobs = [];
  ROLE_KEYS.forEach(function (r) {
    const m = roleModel(r);
    if (p.up[r] && (!m || p.up[r] !== m.id)) jobs.push(r);
  });
  if (!jobs.length) { chatFire("engine"); chatFire("ports"); return Promise.resolve({ ok: true, partial: false, stopped: [], still: [] }); }
  const stopped = [], still = [];
  return jobs.reduce(function (c, r) {
    return c.then(function (prev) {
      if (prev === false) { still.push(r); seatBack(r); return false; }
      return roleStop(r).then(function (ok) {
        if (ok === false) { still.push(r); seatBack(r); return false; }
        stopped.push(r);
        return true;
      });
    });
  }, Promise.resolve(true)).then(function (ok) {
    const result = { ok: ok === true, partial: stopped.length > 0 && ok !== true, stopped: stopped.slice(), still: still.slice() };
    p.sync = result; saveX();
    if (result.ok) { chatFire("engine"); chatFire("ports"); return result; }
    chatFire("engine");
    if (typeof paint === "function") paint();
    return result;
  });
}
function seatBack(r) {
  const p = pipeState();
  const running = p.up[r];
  if (running && pipeModel(running)) p[r] = running;
  else if (!pipeModel(p[r])) p[r] = "";
  saveX();
}
