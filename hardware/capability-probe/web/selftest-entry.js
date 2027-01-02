/**
 * Self-Test entry sketch.
 * Compares a fresh probe result against a previous OBSERVED card body.
 * Reports drift; never upgrades trust by itself.
 */
(function (root) {
  "use strict";

  function compare(previous, fresh) {
    previous = previous || {};
    fresh = fresh || {};
    var drift = [];

    function check(path, a, b) {
      var av = a && a.status === "observed" ? a.value : undefined;
      var bv = b && b.status === "observed" ? b.value : undefined;
      if (av !== undefined && bv !== undefined && av !== bv) {
        drift.push({ path: path, was: av, now: bv });
      }
    }

    check("ram.totalMb", previous.ram && previous.ram.totalMb, fresh.ram && fresh.ram.totalMb);
    check("avf", previous.avf, fresh.avf);
    check("backends.npu", previous.backends && previous.backends.npu, fresh.backends && fresh.backends.npu);
    check("socFamily", previous.socFamily, fresh.socFamily);

    return {
      ok: drift.length === 0,
      drift: drift,
      trust: "OBSERVED",
      note: drift.length ? "capability drift detected" : "no drift"
    };
  }

  var api = { compare: compare };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MeridianCapabilitySelfTest = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
