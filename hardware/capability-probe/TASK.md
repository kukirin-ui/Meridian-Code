# Capability probe — open work

- [x] Pure probe logic (JS + JVM) that accepts raw readings and emits the capability object. Never invents values.
- [x] Node and JUnit tests covering unknown preservation, valid readings, degraded flags.
- [x] Android bridge skeleton (`CapabilityBridge.collect`) — RAM via ActivityManager, AVF via PackageManager. Thermal / NPU / page size left as TODOs.
- [x] Fit contract sketch (`engine/fit/web/capability-contract.js`) + Node tests.
- [x] Mind card sketch (`web/mind-card.js`) that turns a capability object into an OBSERVED card payload + Node test.
- [x] Self-Test entry sketch (`web/selftest-entry.js`) that compares two capability objects and reports drift + Node test.
- [ ] Wire bridge + probe into Core start / Self-Test and prefer the cards in engine/fit and engine/router.
- [ ] Actual mind.put call from the Android bridge (needs Core context).
- [ ] Device evidence on at least two SoCs before marking the station built.

## Already on this branch
- web/capability-probe.js
- web/mind-card.js
- web/selftest-entry.js
- test/capabilityprobetest.js
- test/mindcardtest.js
- test/selftestentrytest.js
- src/main/java/.../CapabilityProbe.java
- src/test/java/.../CapabilityProbeTest.java
- src/android/java/.../CapabilityBridge.java
- engine/router/web/hybrid-selector-sketch.js
- engine/fit/web/capability-contract.js
- engine/fit/test/capabilitycontracttest.js
- fixer/sandbox/web/isolation-note.md
- docs/GROK-PRINCIPAL-MAX-PR.md
