// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3283-3289 (fwTable)
/* ---------- 3.0.37 the Framework (Tweaks › Framework; docs/ports.json models: keep, idle, processes) ----------
   Each Chat port is kept always (never sleeps), on demand (Core starts it when a job needs it; it sleeps after its idle
   minutes) or by hand (only the owner starts and stops it). The table gives the defaults; the owner's choice is X.framework
   and reaches Core in prm.engine "framework". Chat writes how each port starts (~/.meridian/ports/<port>/start.sh, the exact
   script it runs, with its current settings) with every model job, and each server it starts launches
   ~/.meridian/ports/idle-watch.sh, which stops it after its idle minutes (ports/<port>/idle) without a request. */
function fwTable() { try { return (window.MeridianBus && MeridianBus.models && MeridianBus.models()) || null; } catch (e) { return null; } }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3290-3290 (fwPorts)
function fwPorts() { const t = fwTable(); return t ? Object.keys(t.servers).filter(function (p) { return t.servers[p].owner === "chat"; }).map(Number).sort() : [8080, 8081, 8082, 8089]; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3291-3297 (fwOf)
function fwOf(port) {
  const t = fwTable(), s = (t && t.servers[String(port)]) || {}, own = (X.framework || {})[String(port)] || {};
  const keep = /^(always|demand|manual)$/.test(own.keep) ? own.keep : /^(always|demand|manual)$/.test(s.keep) ? s.keep : "manual";
  let idle = /^\d{1,3}$/.test(String(own.idle)) ? Number(own.idle) : Number(s.idle) || 0;
  if (Number(port) === 8089 && window.MeridianPortWin) idle = Number(MeridianPortWin.semCfg(8089).idle) || 0;   /* 8086 puts the reranker to sleep */
  return { keep: keep, idle: keep === "demand" ? Math.min(720, idle) : 0 };
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3298-3298 (fwState)
function fwState() { const o = {}; fwPorts().forEach(function (p) { o[p] = fwOf(p); }); return o; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3299-3306 (fwSet)
function fwSet(port, k, v) {
  if (!X.framework || typeof X.framework !== "object") X.framework = {};
  const o = X.framework[String(port)] = Object.assign({}, X.framework[String(port)]);
  if (k === "keep" && /^(always|demand|manual)$/.test(v)) o.keep = v;
  if (k === "idle" && /^\d{1,3}$/.test(String(v))) { o.idle = Math.min(720, Number(v)); if (Number(port) === 8089 && window.MeridianPortWin) MeridianPortWin.semCfg(8089).idle = String(o.idle); }
  saveX(); brainSync();
  if (termuxFree()) termuxRun(fwIdleScript() + "echo OK", 40);
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3307-3308 (fwIdleScript)
/* each port's idle minutes, read by its watcher every minute (0 = never); 8089's by 8086 */
function fwIdleScript() { const fw = fwState(); return Object.keys(fw).map(function (p) { return 'mkdir -p "$HOME/.meridian/ports/' + p + '"; echo ' + fw[p].idle + ' > "$HOME/.meridian/ports/' + p + '/idle"\n'; }).join(""); }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3309-3325 (IDLE_WATCH)
const IDLE_WATCH = '#!/data/data/com.termux/files/usr/bin/sh\n'
  + '# written by Meridian Chat (Tweaks › Framework): stops the llama-server on port $1 after its idle minutes without a request\n'
  + '# (~/.meridian/ports/$1/idle, read every minute; 0 = never). $2 is its log: every request is a "POST /" line there.\n'
  + 'P="$1"; L="$2"; D="$HOME/.meridian/ports/$P"; mkdir -p "$D"\n'
  + 'O=$(cat "$D/watch.pid" 2>/dev/null); [ -n "$O" ] && [ "$O" != "$$" ] && kill -0 "$O" 2>/dev/null && exit 0\n'
  + 'echo $$ > "$D/watch.pid"; last=-1; quiet=0\n'
  + 'while sleep "${MERIDIAN_WATCH_S:-60}"; do\n'
  + '  S=""; for p in $(pgrep -x llama-server); do tr "\\0" " " < /proc/$p/cmdline 2>/dev/null | grep -q -- "--port $P " && S=$p; done\n'
  + '  [ -z "$S" ] && break\n'
  + '  I=$(cat "$D/idle" 2>/dev/null); case "$I" in ""|*[!0-9]*) I=0;; esac\n'
  + '  n=$(grep -c "POST /" "$L" 2>/dev/null); [ -n "$n" ] || n=0\n'
  + '  if [ "$I" = 0 ] || [ "$n" != "$last" ]; then last=$n; quiet=0; continue; fi\n'
  + '  curl -s -m 2 "http://127.0.0.1:$P/slots" 2>/dev/null | grep -q \'"is_processing":true\' && { quiet=0; continue; }\n'
  + '  quiet=$((quiet + 1))\n'
  + '  [ "$quiet" -ge "$I" ] && { kill "$S"; echo "$(date "+%F %T") port $P slept after $I idle minutes" >> "$D/sleep.log"; break; }\n'
  + 'done\n'
  + 'rm -f "$D/watch.pid"\n';

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3326-3327 (fwWatch)
/* the line every start of a Chat server ends with when it is up: its watcher, detached, one per port */
function fwWatch(port) { return 'W=$HOME/.meridian/ports/idle-watch.sh; [ -f "$W" ] && (setsid nohup sh "$W" ' + port + ' "$L" >/dev/null 2>&1 < /dev/null &); '; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3328-3329 (fwAlone)
/* the Lab measures one model alone (docs/ports.json processes: lab, exclusive): the other on-demand Chat ports stop first */
function fwAlone() { let c = Promise.resolve(); ROLE_KEYS.forEach(function (r) { if (fwOf(ROLES[r].port).keep === "demand") c = c.then(function () { return roleStop(r); }); }); return c; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3330-3341 (wakeWrite)
function wakeWrite() {
  const D = "$HOME/.meridian/ports", f = fixerModel();
  const b64 = function (t) { return sq(btoa(unescape(encodeURIComponent(t)))); };
  const put = function (port, sc) { return 'mkdir -p "' + D + '/' + port + '"; printf %s ' + b64("#!/data/data/com.termux/files/usr/bin/sh\n# written by Meridian Chat: how port " + port + " starts; Core runs it when a job needs this port (Tweaks › Framework)\n" + sc + "\n") + ' | base64 -d > "' + D + '/' + port + '/start.sh"\n'; };
  const drop = function (port) { return 'rm -f "' + D + '/' + port + '/start.sh"\n'; };
  let out = 'rm -rf "$HOME/.meridian/engine"; mkdir -p "' + D + '"; printf %s ' + b64(IDLE_WATCH) + ' | base64 -d > "' + D + '/idle-watch.sh"\n';
  try {
    out += f && !f.missing ? put(MAIN_PORT, meshScript(f, { kill: killPort(MAIN_PORT) })) : drop(MAIN_PORT);
    ROLE_KEYS.forEach(function (r) { const m = roleModel(r); out += m ? put(ROLES[r].port, roleScript(r, m)) : drop(ROLES[r].port); });
  } catch (e) { return ""; }
  return out + fwIdleScript();
}
