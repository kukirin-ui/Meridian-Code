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
  /* why a start did not happen, in a sentence a person can act on. The start's own words (TIGHT 5484 5711) are for the engines;
     one place words them for every page (Core's PortStarts.words says the same). "": no reason known here */
  function gb(mb) { return (Number(mb) / 1024).toFixed(1) + " GB"; }
  function why(port, name, out) {
    var m = String(out || "").match(/^(NOFIT|TIGHT|UNKNOWN|NOWAKE|MISSING|BADPRESET|BADFLAG|NOBUILD|ARCH_UNKNOWN|BADMODEL|SLOW|FAIL|NOCORE)(?: ([^\n]*))?$/m);
    if (!m) return "";
    var rest = String(m[2] || "").trim(), w = rest.split(" "), busy = (rest.match(/BUSY=([\d,]+)/) || [])[1] || "";
    var room = busy ? " Port " + busy.split(",").join(", ") + " is answering now and was left alone: try again when it is done." : " Stop another model or close some apps, then try again.";
    if (m[1] === "NOFIT") return /^the Governor:/.test(rest) ? name + " was not started: Core's Governor says " + rest.slice(13).trim().replace(/\.$/, "") + "." : name + " needs " + (w[0] ? gb(w[0]) : "more memory") + (w[1] ? " and " + gb(w[1]) + " is free." : ".") + room;
    if (m[1] === "TIGHT") return name + " needs " + gb(w[0]) + " of the " + gb(w[1]) + " that is free, and the phone would have too little left." + room;
    if (m[1] === "UNKNOWN") return rest === "NO_MEMORY_READING" ? "The free memory could not be read. Open Core once, then try again." : "Core cannot tell how much memory " + name + " needs, and it does not guess.";
    if (m[1] === "NOWAKE") return "Port " + port + " has no settings yet. Choose its model in Models › Ports.";
    if (m[1] === "MISSING") return name + ": the file is not on the phone.";
    if (m[1] === "BADPRESET") return "The setting " + rest + " of port " + port + " is not valid. Set it again in Models › llama.cpp.";
    if (m[1] === "BADFLAG") return "This port's llama.cpp does not know the option " + rest + ". Take it out, or build llama.cpp again.";
    if (m[1] === "NOBUILD") return "Port " + port + " runs only its own build, and it is not ready yet: llama.cpp › " + port + " › Build › Build now.";
    if (m[1] === "ARCH_UNKNOWN") return name + ": this port's llama.cpp does not know its architecture, " + (w[0] || "?") + ". Build › GPU or CPU build › Build now.";
    if (m[1] === "BADMODEL") return name + " cannot do this port's job (" + rest.replace(/^\d+ /, "") + "), so it was stopped again.";
    if (m[1] === "SLOW") return name + " is still loading after its time limit. Look again in a minute.";
    if (m[1] === "NOCORE") return rest || "Port " + port + " needs Meridian Core: install or open it, then start again.";
    return name + " ended while it was loading. This port's window shows its log.";
  }
  var STANDALONE_PORT = 8080;   /* Chat's own model */
  /* A model the free memory is short for: what other apps hold moves to the phone's virtual RAM (nothing is closed), as much as
     is missing, and the start is asked once more. The Fit then measures again, so it still never starts one that does not fit. */
  var MARGIN = 640, REACH = 3072;   /* MB beside the model: what the Fit and the Governor keep, and a little; more than REACH short is not worth the wait */
  /* what is missing, from the Fit's words (TIGHT 5484 5711) or the Governor's (it needs 5.4 GB RAM and 4.8 GB is free (other apps
     use the rest)); null when it is about something else: heat, the battery, a model of our own that holds the memory */
  function short(out) {
    var m = String(out || "").match(/^(?:NOFIT|TIGHT) (\d+) (\d+)/m); if (m) return { need: Number(m[1]), free: Number(m[2]) };
    m = String(out || "").match(/^NOFIT the Governor: it needs ([\d.]+) (GB|MB) RAM and ([\d.]+) (GB|MB) is free \(other apps/m);
    return m ? { need: Math.ceil(m[1] * (m[2] === "GB" ? 1024 : 1)) + 52, free: Math.floor(m[3] * (m[4] === "GB" ? 1024 : 1)) } : null;
  }
  function start(port, preset, maxSec) {
    return startOnce(port, preset, maxSec).then(function (r) {
      var m = short(r.out), S = W.MeridianStopApps;
      if (!m || !S || !S.move) return r;
      var want = m.need + MARGIN;
      if (want - m.free > REACH) return r;
      return S.move(want).then(function (v) { return v && v.ok && v.n && v.after > v.before ? startOnce(port, preset, maxSec) : r; }, function () { return r; });
    });
  }
  function startOnce(port, preset, maxSec) {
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
    if (port === STANDALONE_PORT && MeridianEngines.has("run", "script") && W.MeridianEngineSetup) {
      return W.MeridianEngineSetup.install().then(function () {
        var sc = writePreset(port, preset) + 'sh "$HOME/.meridian/engine/start-port/script/start.sh" "$HOME/.meridian/ports/' + port + '/preset.env"';
        return MeridianEngines.script(sc, maxSec || 900, { from: "models" });
      }).then(function (r) { return lines({ ok: r.ok, out: String(r.out || "") + "\nSTANDALONE", err: r.ok ? "" : String(r.out || "") }); },
        function (e) { return lines({ ok: false, out: "", err: String(e.message || e) }); });
    }
    var why = port === STANDALONE_PORT ? "Termux is not linked: tap Connect at the top right, then start the model again."
      : "Without Meridian Core, Chat starts only its own model on " + STANDALONE_PORT + ". Port " + port + " needs Meridian Core: install or open it, then start again.";
    return Promise.resolve(lines({ ok: false, out: "NOCORE " + why, why: why }));
  }
  W.MeridianEngine = Object.assign(W.MeridianEngine || {}, { start: start, writePreset: writePreset, why: why });
})(window);
