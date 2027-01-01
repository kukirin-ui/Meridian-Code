# Capability probe: rules

## For every station

1. Uses only the stations named in `after` in station.json.
   Checked by: tools/check/check.py (once the station is built).
2. Keeps its own files only in its own folder.
   Checked by: tools/check/check.py.

## Its own

1. Never invents a capability. An unreadable or unprobed value is reported as unknown, never as a guessed default.
   Checked by: future CapabilityProbeTest (JVM) + node test that feeds partial readings.
2. Evidence tier is at most OBSERVED until a full Self-Test run confirms the same numbers twice. Only then may it become VERIFIED.
   Checked by: kernel/trust rules + future ledger integration test.
3. Probe results must be consumable by engine/fit and engine/router without those stations needing to know the probe internals.
   Checked by: contract test that fit/router accept the published shape.
4. Thermal and RAM readings reuse the hysteresis and parsing rules already enforced by hardware/memory-guard. No duplicate parsing logic.
   Checked by: shared test fixtures.
5. AVF and backend detection failures are not errors; they simply select the degraded path and are logged.
   Checked by: probe unit tests for missing features.
