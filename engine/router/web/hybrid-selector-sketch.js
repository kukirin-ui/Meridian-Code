/**
 * Sketch only — not wired into the live router.
 * Consumes a capability object from hardware/capability-probe.
 * Returns a recommendation, never a hard claim of tokens/sec.
 */
(function (root) {
  "use strict";

  function select(capability, thermalLimitC) {
    capability = capability || {};
    var backends = capability.backends || {};
    var thermal = capability.thermalC || {};
    var hot = thermal.status === "observed" && thermal.value >= (thermalLimitC || 48);

    var rec = {
      prefill: "cpu",
      decode: "cpu",
      reason: "default cpu",
      evidenceRequired: true
    };

    if (hot) {
      rec.reason = "thermal headroom low — stay on cpu";
      return rec;
    }

    if (backends.npu && backends.npu.status === "observed" && backends.npu.value === true) {
      rec.prefill = "npu";
      rec.decode = "cpu";
      rec.reason = "npu present — prefer for prefill (measure required)";
      return rec;
    }

    if (backends.vulkan && backends.vulkan.status === "observed" && backends.vulkan.value === true) {
      rec.prefill = "vulkan";
      rec.reason = "vulkan present — candidate for prefill (measure required)";
      return rec;
    }

    return rec;
  }

  var api = { select: select };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MeridianHybridSelector = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
