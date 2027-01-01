# Capability probe — open work

- [x] Pure probe logic (JS + JVM) that accepts raw readings and emits the capability object. Never invents values.
- [x] Node and JUnit tests covering unknown preservation, valid readings, degraded flags.
- [ ] Android bridge that collects the real readings (PackageManager for AVF, /proc, thermal zones, optional elevation).
- [ ] Mind card writer (library/mind contract).
- [ ] Wire into engine/fit and engine/router so they prefer the probe cards over hard-coded S26 assumptions.
- [ ] Self-Test entry that re-runs the probe and compares against previous OBSERVED cards.
- [ ] Device evidence on at least two SoCs (S26 + one Snapdragon or MediaTek) before marking the station built.

## Already on this branch
- web/capability-probe.js
- test/capabilityprobetest.js
- src/main/java/.../CapabilityProbe.java
- src/test/java/.../CapabilityProbeTest.java
- engine/router/web/hybrid-selector-sketch.js (consumer sketch)
- fixer/sandbox/web/isolation-note.md
