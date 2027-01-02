/**
 * Sketch: turn a capability object into a Mind card payload.
 * Evidence tier is OBSERVED. Caller is responsible for actual mind.put.
 */
(function (root) {
  "use strict";

  function toCard(capability, deviceId) {
    capability = capability || {};
    return {
      kind: "card",
      title: "device-capability",
      body: JSON.stringify(capability),
      trust: "OBSERVED",
      tags: ["capability", "device", deviceId || "unknown"],
      meta: {
        schema: capability.schema || "meridian.capability.v1",
        source: "hardware/capability-probe",
        at: Date.now()
      }
    };
  }

  var api = { toCard: toCard };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MeridianCapabilityCard = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
