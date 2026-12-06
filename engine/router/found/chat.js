// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2549-2557 (meshNeed)
function meshNeed(text, hasImg, hasFiles) {
  const t = String(text || "").trim();
  if (!t && hasImg) return 2;
  if (GREET_RX.test(t)) return 1;
  if (t.length > 1500) return 4;
  if (HARD_RX.test(t) || hasFiles || CODE_RX.test(t) || REASON_RX.test(t) || t.length > 220) return 3;
  if (t.split(/\s+/).length <= 3 && !/\?/.test(t)) return 1;
  return 2;
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2543-2543 (meshLevel)
function meshLevel(m) { const j = jobsOf(m); return Math.max.apply(null, j); }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2563-2563 (bySize)
function bySize(a, b) { return paramsOf(a) - paramsOf(b); }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2562-2562 (meshUsable)
function meshUsable() { return meshModels().filter(function (m) { return modelOn(m) && !m.missing; }); }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2564-2578 (meshRoute)
function meshRoute(text, hasImg, hasFiles, minLevel, skip) {
  let on = meshUsable().filter(function (m) { return !(skip || []).includes(m.id); });
  if (!on.length) return null;
  if (X.mesh.lock) { const lk = on.find(function (m) { return m.id === X.mesh.lock; }); if (lk) return { m: lk, why: "locked", need: 0 }; }
  /* 3.0.32 the Master (moe.js): it answers while active; when it is off, the model on line 1 does */
  if (window.MeridianMoE) { const ms = MeridianMoE.route(on); if (ms) return ms; }
  const need = Math.min(4, Math.max(minLevel || 0, meshNeed(text, hasImg, hasFiles)));
  const sorted = on.slice().sort(bySize);
  const fit = sorted.filter(function (m) { return jobsOf(m).indexOf(need) >= 0; });
  let pick = fit.find(function (m) { return m.id === X.mesh.loaded; })      /* already loaded and does this job: no reload, fastest */
    || fit[0]
    || sorted.find(function (m) { return Math.max.apply(null, jobsOf(m)) >= need; })
    || sorted[sorted.length - 1];
  return { m: pick, why: jobName(need) ? jobName(need).toLowerCase() : "level " + need, need: need };
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2589-2598 (line2For)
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

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2599-2602 (meshNext)
function meshNext(cur, skip) {
  const pb = paramsOf(cur);
  return meshUsable().filter(function (m) { return m.id !== cur.id && paramsOf(m) > pb && !(skip || []).includes(m.id); }).sort(bySize)[0] || null;
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2604-2610 (meshWeak)
function meshWeak(reply, need) {
  const r = String(reply || "").replace(/(\n\s*—[^\n]*)+\s*$/, "").trim();
  if (!r) return true;   /* nothing left after the repeated rules were taken out */
  if (WEAK_RX.test(r)) return true;
  if (/^(Failed|Error|HTTP \d)/i.test(r)) return true;
  return need >= 3 && r.length < 40;
}
