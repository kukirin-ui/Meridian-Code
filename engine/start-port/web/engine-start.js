/* engine/start-port: the page's one way to start a port. The preset is written to ~/.meridian/ports/PORT/preset.env and
   start.sh starts from it, detached (the page reads its output while it loads, startDetached). Its lines are given back
   with the ones the page's callers already read: READY PORT N also says NCTX N. */
(function (W) {
  "use strict";
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function start(port, preset, maxSec) {
    port = Number(port);
    var P = '"$HOME/.meridian/ports/' + port + '/preset.env"';
    var sc = 'mkdir -p "$HOME/.meridian/ports/' + port + '" && printf %s ' + "'" + b64(preset) + "'" + ' | base64 -d > ' + P + '\n'
      + 'sh "$HOME/.meridian/engine/start-port/script/start.sh" ' + P;
    return W.MeridianEngineSetup.install().then(function () { return startDetached(port, sc, maxSec); }, function (e) { return { ok: false, out: String(e.message || e), why: String(e.message || e) }; })
      .then(function (res) {
        var out = String(res.out || ""), r = out.match(/^READY \d+ (\d+|\?)$/m);
        if (r && r[1] !== "?") out += "\nNCTX " + r[1];
        if (/^UP \d+$/m.test(out)) out += "\nREADY";   /* already running with this very preset */
        var bad = out.match(/^(BADPRESET|BADFLAG|NOBUILD|BADMODEL|ARCH_UNKNOWN|SLOW|FAIL)( .*)?$/m);
        if (bad && !res.why) res.why = "";
        return Object.assign({}, res, { out: out, ok: !!(r || /^UP \d+$/m.test(out)), end: bad ? bad[0] : "" });
      });
  }
  /* the Termux lines that write a port's preset (for Core's wake, without starting it) */
  function writePreset(port, preset) { return 'mkdir -p "$HOME/.meridian/ports/' + Number(port) + '" && printf %s ' + "'" + b64(preset) + "'" + ' | base64 -d > "$HOME/.meridian/ports/' + Number(port) + '/preset.env"\n'; }
  W.MeridianEngine = Object.assign(W.MeridianEngine || {}, { start: start, writePreset: writePreset });
})(window);
