# Capability probe — open work

- [x] Pure probe logic (JS + JVM) that accepts raw readings and emits the capability object. Never invents values.
- [x] Node and JUnit tests covering unknown preservation, valid readings, degraded flags.
- [x] Android bridge skeleton (`CapabilityBridge.collect`) — RAM via ActivityManager, AVF via PackageManager. Thermal / NPU / page size left as TODOs.
- [x] Fit contract sketch (`engine/fit/web/capability-contract.js`) that consumes the capability object and returns a hint.
- [ ] Mind card writer (library/mind contract).
- [ ] Wire bridge + probe into Core start / Self-Test and prefer the cards in engine/fit and engine/router.
- [ ] Device evidence on at least two SoCs before marking the station built.

## Already on this branch
- web/capability-probe.js
- test/capabilityprobetest.js
- src/main/java/.../CapabilityProbe.java
- src/test/java/.../CapabilityProbeTest.java
- src/android/java/.../CapabilityBridge.java
- engine/router/web/hybrid-selector-sketch.js
- engine/fit/web/capability-contract.js
- fixer/sandbox/web/isolation-note.md
