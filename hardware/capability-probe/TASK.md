# Capability probe — open work

- [ ] Implement the pure probe logic (JVM-testable) that accepts raw readings and emits the capability object.
- [ ] Android bridge that collects the real readings (PackageManager for AVF, /proc, thermal zones, optional elevation for privileged checks).
- [ ] Mind card writer (library/mind contract).
- [ ] Wire into engine/fit and engine/router so they prefer the probe cards over hard-coded S26 assumptions.
- [ ] Self-Test entry that re-runs the probe and compares against previous OBSERVED cards.
- [ ] Device evidence on at least two SoCs (S26 + one Snapdragon or MediaTek) before marking the station built.
