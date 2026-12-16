# Game bubble: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. The bubble over a game and the shell runner: Android code compiled into Gaming; frame stats use the named `FrameCompleted` header, SurfaceFlinger capture/dump is lifecycle-managed and exact-layer filtered, and FPS probes are single-flight, cancellable and stale-result safe.  
   Checked by: `gradle :hardware:game-bubble:test` (`FrameStatsParserTest`, `SurfaceFlingerStatsParserTest`, `ShellProcessCancellationTest`) and supported-device FPS/Binder lifecycle validation. Hosted CI must not be used.
