# Bench

every reading of the phone, read once in Core and given to the apps (Gaming shows them): bench.

- Kind: service · state: built · after: -

## Files

Gaming's bench: the CPU, GPU and memory runs with the heat stop (GamingBench), and the bench card's signature in the Android key store (BenchKey). Moved from front/gaming unchanged.

- `src/android/java/com/meridian/shell/BenchKey.java`
- `src/android/java/com/meridian/shell/GamingBench.java`

## Thermal safety contract

- A heat-limited run must stop when the hottest valid thermal reading reaches the configured limit.
- Missing, empty, unreadable, malformed, or entirely non-finite sensor samples are **unknown**, never 0 °C. Unknown state fails closed and aborts the run.
- `ThermalLimit` owns the shared policy; Android sysfs parsing only supplies validated readings. Consumers must not implement a second thermal guard.
- Regression coverage: `src/test/java/com/meridian/shell/ThermalLimitTest.java` covers empty/invalid samples and below/at/above threshold behavior.
