/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- 3.0.37 the Framework (Tweaks › Framework; docs/ports.json models: keep, idle, processes) ----------
   Each Chat port is kept always (never sleeps), on demand (Core starts it when a job needs it; it sleeps after its idle
   minutes) or by hand (only the owner starts and stops it). The table gives the defaults; the owner's choice is X.framework
   and reaches Core in prm.engine "framework". Chat writes how each port starts (~/.meridian/ports/<port>/start.sh, the exact
   script it runs, with its current settings) with every model job, and each server it starts launches
   ~/.meridian/ports/idle-watch.sh, which stops it after its idle minutes (ports/<port>/idle) without a request. */
function fwTable() { try { return (window.MeridianBus && MeridianBus.models && MeridianBus.models()) || null; } catch (e) { return null; } }
function fwPorts() { const t = fwTable(); return t && t.servers ? Object.keys(t.servers).filter(function (p) { return t.servers[p].role !== "search"; }).map(Number).sort() : []; }
function rerankPort() { try { return window.MeridianBus && MeridianBus.model ? MeridianBus.model("rerank") : 0; } catch (e) { return 0; } }
function fwOf(port) {
  const t = fwTable(), s = (t && t.servers[String(port)]) || {}, own = (X.framework || {})[String(port)] || {};
  const keep = /^(always|demand|manual)$/.test(own.keep) ? own.keep : /^(always|demand|manual)$/.test(s.keep) ? s.keep : "manual";
  let idle = /^\d{1,3}$/.test(String(own.idle)) ? Number(own.idle) : Number(s.idle) || 0;
  if (rerankPort() && Number(port) === rerankPort() && window.MeridianPortWin) idle = Number(MeridianPortWin.semCfg(port).idle) || 0;   /* the search index puts the reranker to sleep */
  return { keep: keep, idle: keep === "demand" ? Math.min(720, idle) : 0 };
}
function fwState() { const o = {}; fwPorts().forEach(function (p) { o[p] = fwOf(p); }); return o; }
function fwSet(port, k, v) {
  if (!X.framework || typeof X.framework !== "object") X.framework = {};
  const o = X.framework[String(port)] = Object.assign({}, X.framework[String(port)]);
  if (k === "keep" && /^(always|demand|manual)$/.test(v)) o.keep = v;
  if (k === "idle" && /^\d{1,3}$/.test(String(v))) { o.idle = Math.min(720, Number(v)); if (rerankPort() && Number(port) === rerankPort() && window.MeridianPortWin) MeridianPortWin.semCfg(port).idle = String(o.idle); }
  saveX(); brainSync();
  if (termuxFree()) termuxRun(fwIdleScript() + "echo OK", 40);
}
/* each port's idle minutes, read by its watcher every minute (0 = never); the reranker's by the search index */
function fwIdleScript() { const fw = fwState(); return Object.keys(fw).map(function (p) { return 'mkdir -p "$HOME/.meridian/ports/' + p + '"; echo ' + fw[p].idle + ' > "$HOME/.meridian/ports/' + p + '/idle"\n'; }).join(""); }
/* the line every start of a Chat server ends with when it is up: its watcher, detached, one per port */
function fwWatch(port) { return 'W=$HOME/.meridian/ports/idle-watch.sh; [ -f "$W" ] && (setsid nohup sh "$W" ' + port + ' "$L" >/dev/null 2>&1 < /dev/null &); '; }
/* the Lab measures one model alone (docs/ports.json processes: lab, exclusive): the other on-demand Chat ports stop first */
function fwAlone() { let c = Promise.resolve(); ROLE_KEYS.forEach(function (r) { if (fwOf(ROLES[r].port).keep === "demand") c = c.then(function () { return roleStop(r); }); }); return c; }
/* what every job writes first: the idle watcher and each port's minutes (small). The start scripts are written per port,
   by the start itself (startDetached) and after a change (fwSyncSoon): writing all of them into every job made a load
   longer than the 100,000 characters Termux takes (3.0.38: "That command is too long to run from here"). */
function wakeWrite() {
  const D = "$HOME/.meridian/ports";
  return 'mkdir -p "' + D + '"; printf %s ' + sq(btoa(unescape(encodeURIComponent(IDLE_WATCH)))) + ' | base64 -d > "' + D + '/idle-watch.sh"\n' + fwIdleScript();
}
function fwSyncSoon() {
  clearTimeout(fwSyncT);
  fwSyncT = setTimeout(function () {
    if (!termuxFree()) { fwSyncSoon(); return; }
    const f = fixerModel(), jobs = [];
    try {
      jobs.push(f && !f.missing ? MeridianEngine.writePreset(MAIN_PORT, MeridianPreset.forModel(MAIN_PORT, f)) : 'rm -f "$HOME/.meridian/ports/' + MAIN_PORT + '/preset.env"\n');
      ROLE_KEYS.forEach(function (r) { const m = roleModel(r); jobs.push(m ? MeridianEngine.writePreset(ROLES[r].port, MeridianPreset.forModel(ROLES[r].port, m)) : 'rm -f "$HOME/.meridian/ports/' + ROLES[r].port + '/preset.env"\n'); });
    } catch (e) { return; }
    jobs.reduce(function (c, j) { return c.then(function () { return termuxRun(j + "echo OK", 40); }); }, termuxRun(wakeWrite() + "echo OK", 40));
  }, 2000);
}
