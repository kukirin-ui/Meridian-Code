/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- 3.0.37 the Framework (Tweaks › Framework; engine/router/conf/jobs.json and ports/: keep, idle, processes) ----------
   Each Chat port is kept always (never sleeps), on demand (Core starts it when a job needs it; it sleeps after its idle
   minutes) or by hand (only the owner starts and stops it). The table gives the defaults; the owner's choice is X.framework
   and reaches Core in prm.engine "framework". Chat writes how each port starts (~/.meridian/ports/<port>/start.sh, the exact
   script it runs, with its current settings) with every model job, and each server's keeper (start.sh, meridian-hold)
   stops it after its idle minutes (ports/<port>/idle) without a request. */

/* after a seat or a setting changed: each port's start.sh is written again (one short job per port, when Termux is free),
   so Core wakes it with what the owner set now */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("residency.alone", function () { return fwAlone; });
MeridianPage.provide("residency.syncSoon", function () { return fwSyncSoon; });
let fwSyncT = 0;

function fwSet(port, k, v) {
  if (!X.framework || typeof X.framework !== "object") X.framework = {};
  const o = X.framework[String(port)] = Object.assign({}, X.framework[String(port)]);
  if (k === "keep" && /^(always|demand|manual)$/.test(v)) o.keep = v;
  if (k === "idle" && /^\d{1,3}$/.test(String(v))) { o.idle = Math.min(720, Number(v)); if (rerankPort() && Number(port) === rerankPort() && MeridianPage.need("chat.portwin")) MeridianPage.need("chat.portwin").semCfg(port).idle = String(o.idle); }
  saveX(); chatFire("engine");
  if (termuxFree()) MeridianEngines.script(fwIdleScript() + "echo OK", 20, { from: "models" });
}
/* the Lab measures one model alone. Demand ports stop in one chain. A false stop does not stop the next
   port, and ready() must not load a model or report the test as started. The engine snapshot is published
   once, after the chain, not after each port. */
function fwAlone() {
  const roles = ROLE_KEYS.filter(function (r) { return fwOf(ROLES[r].port).keep === "demand"; });
  return roles.reduce(function (c, r) {
    return c.then(function (prev) {
      if (prev === false) return false;
      return roleStop(r).then(function (ok) { return ok !== false; });
    });
  }, Promise.resolve(true)).then(function (ok) {
    if (roles.length) chatFire("engine");
    return ok;
  });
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
    jobs.reduce(function (c, j) { return c.then(function () { return MeridianEngines.script(j + "echo OK", 20, { from: "models" }); }); }, MeridianEngines.script(wakeWrite() + "echo OK", 20, { from: "models" }));
  }, 2000);
}
/* a seat or a setting changed elsewhere (chatFire("ports")): the ports' start scripts are written again */
chatOn("ports", fwSyncSoon);
