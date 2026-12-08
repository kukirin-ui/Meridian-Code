/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function jobName(j) { return (JOB_NAMES[uiLang()] || JOB_NAMES.en)[j]; }
function defaultJobs(pb) { return pb <= 1 ? [1] : pb <= 2.5 ? [1, 2] : pb <= 6 ? [2, 3] : pb <= 16 ? [3, 4] : [4]; }
function jobsOf(m) { return (m.jobs && m.jobs.length) ? m.jobs.map(Number) : defaultJobs(paramsOf(m)); }
/* 2.4.5: which models are in the mesh. A conversation keeps its own choice (c.meshOn, saved when a box is ticked inside it);
   without one, each model's own "on" is the default for new chats. The level router reads only meshUsable(). */
function meshChat() { return curChat(); }
function modelOn(m) { const c = meshChat(), o = c && c.meshOn; return o && Object.prototype.hasOwnProperty.call(o, m.id) ? !!o[m.id] : !!m.on; }
function meshUsable() { return meshModels().filter(function (m) { return modelOn(m) && !m.missing; }); }
function bySize(a, b) { return paramsOf(a) - paramsOf(b); }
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
  const r = String(reply || "").replace(/(\n\s*—[^\n]*)+\s*$/, "").trim();
  if (!r) return true;   /* nothing left after the repeated rules were taken out */
  if (WEAK_RX.test(r)) return true;
  if (/^(Failed|Error|HTTP \d)/i.test(r)) return true;
  return need >= 3 && r.length < 40;
}
/* ---------- 2.6.13: the fix ladder (its seats in Tweaks › Ports, kept by Tweaks › Framework) ----------
   Parallel's Diagnose fixes in up to three steps, a model of its own for each on its own llama-server:
     FIXER   8080  the model that answers, or the one picked: three candidates
     HELPER  8081  any model picked: the fixer's failed attempts plus the debugger's view; it looks at the problem anew
     JUDGE   8082  any model picked: both attempts, what each did, the debugger's view; it writes the last fix
   A step runs only when the one before failed the Sandbox (f_k = F(x,e); h = H(x,e,f*,D); j = J(x,e,f*,h,D)).
   Every model runs with its own full llama.cpp settings (its card in Tweaks). 3.0.37: Core starts a line a job needs
   (the Framework below), from ~/.meridian/ports/<port>/start.sh, which Chat writes with every model job. */
/* 3.0.30 the servers come from the one table (docs/ports.json models, MeridianBus.models()): Chat starts its helper and judge
   on the ports named there; any model size (the owner's choice, no limit) */
function rolePort(name, fallback) { try { const m = window.MeridianBus && MeridianBus.models(); const p = m && Object.keys(m.servers).find(function (k) { return m.servers[k].owner === "chat" && m.servers[k].name === name; }); return p ? Number(p) : fallback; } catch (e) { return fallback; } }
function pipeState() {
  if (!X.pipe || typeof X.pipe !== "object") X.pipe = {};
  const p = X.pipe;
  if (p.v !== 2) { delete p.reader; delete p.rt; p.helper = ""; p.judge = ""; p.up = {}; p.sig = {}; p.nctx = {}; p.ran = {}; p.v = 2; }
  ["up", "sig", "nctx", "ran"].forEach(function (k) { if (!p[k] || typeof p[k] !== "object") p[k] = {}; });
  if (typeof p.fixer !== "string") p.fixer = "";
  return p;
}
function pipeModel(id) { return id ? meshModels().find(function (m) { return m.id === id; }) || null : null; }
/* the fixer: the one picked, else the model chosen to answer (locked), else the one loaded */
function fixerModel() { const p = pipeState(); return pipeModel(p.fixer) || pipeModel(X.mesh.lock) || pipeModel(X.mesh.loaded) || null; }
/* a helper or judge: picked, its file there, and not the fixer itself (the fixer looks again on its own then) */
function roleModel(r) { const m = pipeModel(pipeState()[r]), f = fixerModel(), spec = ROLES[r]; return m && !m.missing && spec && !(f && f.id === m.id) ? m : null; }
function anyRoleUp() { const p = pipeState(); return ROLE_KEYS.some(function (r) { return !!p.up[r]; }); }
/* after a seat changed in Ports: stop what is no longer picked; the rest starts when it is loaded or when Core starts it
   for a job (the Framework) */
function pipeSync() {
  const p = pipeState();
  let chain = Promise.resolve();
  ROLE_KEYS.forEach(function (r) {
    const m = roleModel(r);
    if (p.up[r] && (!m || p.up[r] !== m.id)) chain = chain.then(function () { return roleStop(r); });
  });
  chain.then(function () { brainSync(); fwSyncSoon(); });
}
