/**
 * Pure device capability probe.
 * Never invents a value. Unreadable or missing input stays "unknown".
 * Output shape is stable for engine/fit and engine/router.
 */
(function (root) {
  "use strict";

  function unknown() { return { value: null, status: "unknown" }; }
  function observed(v) { return { value: v, status: "observed" }; }

  function num(raw) {
    if (raw == null || raw === "" || isNaN(Number(raw))) return unknown();
    var n = Number(raw);
    if (!isFinite(n) || n < 0) return unknown();
    return observed(n);
  }

  function boolish(raw) {
    if (raw === true || raw === "true" || raw === 1 || raw === "1") return observed(true);
    if (raw === false || raw === "false" || raw === 0 || raw === "0") return observed(false);
    return unknown();
  }

  function str(raw) {
    if (typeof raw !== "string" || !raw.trim()) return unknown();
    return observed(raw.trim());
  }

  /**
   * @param {object} raw  readings collected elsewhere (memory-guard, PackageManager, etc.)
   * @returns {object} capability
   */
  function probe(raw) {
    raw = raw || {};
    var ramTotal = num(raw.ramTotalMb);
    var ramFree = num(raw.ramFreeMb);
    var avf = boolish(raw.avfSupported);
    var vulkan = boolish(raw.vulkanPresent);
    var opencl = boolish(raw.openclPresent);
    var npu = boolish(raw.npuPresent);
    var thermalC = num(raw.thermalC);
    var processLimit = num(raw.processLimit);
    var page16k = boolish(raw.page16k);
    var soc = str(raw.socFamily);

    var ramPressure = unknown();
    if (ramTotal.status === "observed" && ramFree.status === "observed" && ramTotal.value > 0) {
      var usedPct = ((ramTotal.value - ramFree.value) / ramTotal.value) * 100;
      if (usedPct >= 0 && usedPct <= 100) ramPressure = observed(Math.round(usedPct));
    }

    return {
      schema: "meridian.capability.v1",
      ram: { totalMb: ramTotal, freeMb: ramFree, usedPct: ramPressure },
      avf: avf,
      backends: { vulkan: vulkan, opencl: opencl, npu: npu, cpu: observed(true) },
      thermalC: thermalC,
      processLimit: processLimit,
      page16k: page16k,
      socFamily: soc,
      degraded: {
        labsAvf: avf.status === "observed" && avf.value === true ? observed(false) : observed(true),
        largeModels: (ramTotal.status === "observed" && ramTotal.value < 8000) ? observed(true) : unknown()
      }
    };
  }

  var api = { probe: probe };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MeridianCapabilityProbe = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
