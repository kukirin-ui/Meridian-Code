/* engine/bench-runner: the page's one way to measure a preset. Core runs it (a Termux job through Core's WorkService)
   when Core is there, else the page's own Termux link: bench.sh starts the preset exactly as the port would (start-port),
   sends one prompt, reads llama-server's own timings and the process's memory, and stops what it started.
   Answer: { ok, pp, tg, anonMb, fileMb, temp (Core's reading of the CPU), promptN, peakMb, draft, accepted, why, out, card }
   card: the promise of the run's build card in Core's Mind (bench-card.js, DUPLICATES.md C5) */
(function (W) {
  "use strict";
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  var RES = /^RESULT (\d+) pp=([0-9.]+) tg=([0-9.]+) anon=(\d+) file=(\d+)(?: temp=(?:[0-9.]+|-))?(?: pn=(\d+) peak=(\d+) draft=(\d+) acc=(\d+))?$/m;
  /* the phone's temperature when the run ended: Core's reading (MeridianTelemetry), null without one */
  function cpuNow() { var d = W.MeridianTelemetry ? MeridianTelemetry.now() : null; return d && d.cpu != null ? d.cpu : null; }
  function read(out, err) {
    out = String(out || ""); var m = out.match(RES);
    if (!m) { var last = out.replace(/\n?exit \d+\s*$/, "").trim().split("\n").pop() || err || "no answer from Termux"; return { ok: false, why: last, out: out }; }
    return { ok: true, pp: +m[2], tg: +m[3], anonMb: +m[4], fileMb: +m[5], temp: cpuNow(), promptN: +(m[6] || 0), peakMb: +(m[7] || 0), draft: +(m[8] || 0), accepted: +(m[9] || 0), out: out };
  }
  /* every run, worked or not, becomes the Mind's build card (BuildCard, method "server": this is the serving path, with
     the server's own RAM); the answer carries the card's promise as card */
  function keep(preset, r) {
    var C = W.MeridianBenchCard; if (!C) return r;
    var conf = C.fromPreset(preset), bytes = 0;
    try { (typeof meshModels === "function" ? meshModels() : []).forEach(function (m) { if (m && String(m.file || "").replace(/^.*\//, "") === conf.model) bytes = m.bytes || 0; }); } catch (e) { }
    r.card = C.put(Object.assign(conf, { method: "server", modelBytes: bytes, ok: r.ok, why: r.ok ? "" : r.why, pp: r.pp, tg: r.tg, rssMb: r.anonMb, tempC: r.temp }));
    return r;
  }
  function line(port, preset, promptLines) {
    var F = '"$HOME/.meridian/ports/' + port + '/bench.env"';
    var sc = 'mkdir -p "$HOME/.meridian/ports/' + port + '" && printf %s ' + "'" + b64(preset) + "'" + ' | base64 -d > ' + F + '\n'
      + 'sh "$HOME/.meridian/engine/bench-runner/script/bench.sh" ' + F + (promptLines ? " " + Number(promptLines) : "");
    return sc;
  }
  function bench(port, preset, promptLines, maxSec) {
    port = Number(port); var sc = line(port, preset, promptLines);
    var J = W.MeridianJobs;
    return W.MeridianEngineSetup.install().then(function () {
      if (J && J.available()) return J.run("termux", { script: sc, jobKind: "test" }, { timeoutMs: (maxSec || 1200) * 1000 }).then(function (r) { return keep(preset, read(r.text, r.err)); });
      return MeridianEngines.script(sc, maxSec || 1200, { from: "models", kind: "test" }).then(function (r) { return keep(preset, read(r.out, "")); });
    }, function (e) { return { ok: false, why: String(e.message || e), out: "" }; });
  }
  W.MeridianEngine = Object.assign(W.MeridianEngine || {}, { bench: bench, benchLine: line, benchRead: read, benchKeep: keep });
})(window);
