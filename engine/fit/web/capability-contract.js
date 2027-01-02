/**
 * Contract sketch: how engine/fit can consume a capability object.
 * Not wired into the live fit path. Never invents a fit answer.
 */
(function (root) {
  "use strict";

  function hint(capability) {
    capability = capability || {};
    var ram = capability.ram || {};
    var total = ram.totalMb || {};
    var degraded = capability.degraded || {};

    var result = {
      preferSmallerModels: false,
      labsAvfAvailable: false,
      reason: "no capability data",
      evidenceRequired: true
    };

    if (degraded.largeModels && degraded.largeModels.status === "observed" && degraded.largeModels.value === true) {
      result.preferSmallerModels = true;
      result.reason = "low RAM — prefer smaller models";
    } else if (total.status === "observed" && total.value >= 8000) {
      result.reason = "RAM looks sufficient (measure required)";
    }

    if (capability.avf && capability.avf.status === "observed" && capability.avf.value === true) {
      result.labsAvfAvailable = true;
    }

    return result;
  }

  var api = { hint: hint };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MeridianFitCapability = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
