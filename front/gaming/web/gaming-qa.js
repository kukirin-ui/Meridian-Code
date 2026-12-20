/* Gaming's Self-Test check (CLAUDE2-TASKS-8), through MeridianQA (front/shell meridian-qa.js).
   gaming.telemetry: the live readings Gaming's telemetry view shows (MeridianTelemetry, Core's one reader) are live: two
   readings Core makes one after the other differ in time and in at least one value (CPU, temperature, memory). */
(function (W) {
  "use strict";
  var Q = W.MeridianQA;
  if (!Q) return;
  function next(T) { return new Promise(function (done) { T.next(done); }); }
  function hot(r) { var z = (r && r.zones) || [], m = null; z.forEach(function (x) { if (typeof x.t === "number" && (m == null || x.t > m)) m = x.t; }); return m; }
  Q.add("gaming.telemetry", function () {
    var T = W.MeridianTelemetry;
    if (!T || typeof T.next !== "function") return { ok: false, said: "the telemetry view's readings (MeridianTelemetry) are not in this page" };
    T.want(true, "selftest");
    return next(T).then(function (a) {
      return next(T).then(function (b) {
        T.want(false, "selftest");
        if (!a || !b) return { blocked: true, said: "Core made no reading within 8 s. To unblock: open Core once so its helper and readings run, then run again." };
        var diff = ["cpuPct", "cpu", "memAvail", "load1"].filter(function (k) { return a[k] != null && b[k] != null && a[k] !== b[k]; });
        if (hot(a) !== hot(b)) diff.push("temperature");
        var line = "CPU " + (b.cpuPct != null ? Math.round(b.cpuPct) + " %" : "?") + ", hottest zone " + (hot(b) != null ? hot(b) + " °C" : "?") + ", free RAM " + (b.memAvail ? Math.round(b.memAvail / 1024) + " MB" : "?");
        return b.at !== a.at && diff.length ? { ok: true, said: "two readings " + Math.round((b.at - a.at) / 100) / 10 + " s apart differ in " + diff.join(", ") + " (" + line + ")" }
          : { ok: false, said: "the readings did not change between two looks (" + line + ")" };
      });
    });
  }, { maxMs: 25000 });
})(window);
