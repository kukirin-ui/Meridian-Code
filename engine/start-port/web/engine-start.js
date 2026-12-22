/* engine/start-port: the page's one way to start a port. Connected, Core manages the ports: the page hands it the port's
   preset (Core writes ~/.meridian/ports/PORT/preset.env) and asks it to wake the port (Core's WorkService "wake": the Fit,
   then engine/start-port's start.sh from that preset); Core owns starting (its fit check, leases and arbitration).
   Standalone (2026-12-13, the suite's rule: every app does on its own what it can): without Core, Chat starts its own
   model on 8080 itself, through its own Termux link, with the very same start.sh and preset; nothing else, because the
   other ports and the memory check are Core's. The answer says STANDALONE so the page can say so.
   The output is given back with the lines the page's callers already read: READY PORT N also says NCTX N. */
(function (W) {
  "use strict";
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  /* the Termux lines that write a port's preset */
  function writePreset(port, preset) { return 'mkdir -p "$HOME/.meridian/ports/' + Number(port) + '" && printf %s ' + "'" + b64(preset) + "'" + ' | base64 -d > "$HOME/.meridian/ports/' + Number(port) + '/preset.env"\n'; }
  function lines(res) {
    var out = String(res.out != null ? res.out : res.text || ""), r = out.match(/^READY \d+ (\d+|\?)$/m);
    if (r && r[1] !== "?") out += "\nNCTX " + r[1];
    if (/^UP \d+$/m.test(out)) out += "\nREADY";   /* already running with this very preset */
    var bad = out.match(/^(BADPRESET|BADFLAG|NOBUILD|BADMODEL|ARCH_UNKNOWN|SLOW|FAIL|NOFIT|TIGHT|UNKNOWN|NOWAKE|NOCORE)( .*)?$/m);
    return Object.assign({}, res, { out: out, ok: /^READY/m.test(out), end: bad ? bad[0] : "", why: res.why || (res.ok === false && res.err) || "" });
  }
  var STANDALONE_PORT = 8080;   /* Chat's own model */
  function start(port, preset, maxSec) {
    port = Number(port);
    var J = W.MeridianJobs;
    if (J && J.available()) {
      return W.MeridianEngineSetup.install().then(function () {
        return J.run("termux", { script: writePreset(port, preset) + "echo WROTE" }, { timeoutMs: 60000 });
      }).then(function (w) {
        if (!/WROTE/.test(String(w.text || ""))) return lines({ ok: false, out: "", err: w.err || "Core did not write the preset" });
        return J.run("wake", { job: String(port), on: true },   /* on: with this preset, also when another model answers there */
          { timeoutMs: (maxSec || 900) * 1000 }).then(function (r) { return lines({ ok: r.ok, out: r.text, err: r.err }); });
      }, function (e) { return lines({ ok: false, out: "", err: String(e.message || e) }); });
    }
    if (port === STANDALONE_PORT && typeof W.termuxRun === "function" && W.MeridianEngineSetup) {
      return W.MeridianEngineSetup.install().then(function () {
        var sc = writePreset(port, preset) + 'sh "$HOME/.meridian/engine/start-port/script/start.sh" "$HOME/.meridian/ports/' + port + '/preset.env"';
        return W.termuxRun(sc, Math.round((maxSec || 900) * 2));   /* polls of 500 ms */
      }).then(function (r) { return lines({ ok: r.ok, out: String(r.out || "") + "\nSTANDALONE", err: r.ok ? "" : String(r.out || "") }); },
        function (e) { return lines({ ok: false, out: "", err: String(e.message || e) }); });
    }
    var why = port === STANDALONE_PORT ? "Termux is not linked: tap Connect at the top right, then start the model again."
      : "Without Meridian Core, Chat starts only its own model on " + STANDALONE_PORT + ". Port " + port + " needs Meridian Core: install or open it, then start again.";
    return Promise.resolve(lines({ ok: false, out: "NOCORE " + why, why: why }));
  }
  W.MeridianEngine = Object.assign(W.MeridianEngine || {}, { start: start, writePreset: writePreset });
})(window);
