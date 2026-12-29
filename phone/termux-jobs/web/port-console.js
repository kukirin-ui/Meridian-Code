/* Port-console shell protocols owned by the phone/Termux layer, not by a Chat page. */
(function (W) {
  "use strict";
  function quote(v) {
    try { if (typeof W.sq === "function") return W.sq(v); } catch (e) { /* no quoter: the quotes are added here */ }
    return "'" + String(v).replace(/'/g, "'\\''") + "'";
  }
  function shellScript(port, cwd, cmd) {
    var n = Number(port);
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error("port");
    var p = "$HOME/.meridian/ports/" + n, env = p + "/.shell.env", out = p + "/.shell.out";
    return 'mkdir -p ' + p + '; cd ' + (cwd ? quote(cwd) : p) + ' 2>/dev/null || cd ' + p + '\n[ -f ' + env + ' ] && . ' + env + ' 2>/dev/null\n'
      + 'PD=' + p + '; [ -x $PD/bin/llama-server ] && export PATH="$PD/bin:$PATH"\n'
      + '{\n' + String(cmd || "") + '\n} > ' + out + ' 2>&1 < /dev/null; RC=$?\ntail -n 300 ' + out + '\necho "@@RC $RC"; echo "@@CWD $(pwd)"\n'
      + 'export -p 2>/dev/null | grep -vE "^export (PATH|PWD|OLDPWD|SHLVL|_)=" > ' + env + '\n';
  }
  function pollScript(wins, tick, api) {
    wins = Array.isArray(wins) ? wins : []; api = api || {};
    var parts = [], wantStatus = false;
    wins.forEach(function (w) {
      if (!w || w.min) return;
      var port = Number(w.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) return;
      if (w.page === "home" && typeof api.logPath === "function") {
        var log = api.logPath(port);
        if (log) parts.push('echo "@@LOG ' + port + '"; tail -n 80 ' + log + ' 2>/dev/null | cut -c1-240');
      }
      if (w.page === "build" && typeof api.buildLog === "function") {
        var bl = api.buildLog(port);
        if (bl && bl.state && bl.log) parts.push('echo "@@BLD ' + port + '"; head -n 1 ' + bl.state + ' 2>/dev/null; tail -n 40 ' + bl.log + ' 2>/dev/null | cut -c1-240');
      }
      if (w.page === "state" || w.page === "build" || w.page === "home") wantStatus = true;
    });
    if (wantStatus && Number(tick) % 4 === 0 && typeof api.statusScript === "function") {
      var status = api.statusScript();
      parts.push('echo "@@ST"', String(status || ""));
    }
    return parts.length ? parts.join("\n") + '\necho "@@END"' : "";
  }
  function parsePoll(out) {
    var cur = null, buf = {}, status = [], hasStatus = false;
    String(out || "").split("\n").forEach(function (line) {
      var m = line.match(/^@@(LOG|BLD) (\d+)$/);
      if (m) { cur = m[1] + m[2]; buf[cur] = []; return; }
      if (line === "@@ST" || line === "@@END") { if (line === "@@ST") { cur = "ST"; hasStatus = true; } else cur = null; return; }
      if (cur === "ST") status.push(line); else if (cur) buf[cur].push(line);
    });
    var logs = {}, builds = {};
    Object.keys(buf).forEach(function (key) {
      var port = key.slice(3), value = buf[key].join("\n");
      if (key.indexOf("LOG") === 0) logs[port] = value; else builds[port] = value;
    });
    return { logs: logs, builds: builds, status: status.join("\n"), hasStatus: hasStatus };
  }
  W.MeridianPortConsole = { shellScript: shellScript, pollScript: pollScript, parsePoll: parsePoll };
  if (typeof module !== "undefined" && module.exports) module.exports = W.MeridianPortConsole;
})(typeof window !== "undefined" ? window : globalThis);
