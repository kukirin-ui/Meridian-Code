# Profiles: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Behaves exactly as the old code: moved unchanged, its old JVM test passes  
   Checked by: GamePostureTest (restore command, DND words, the Termux watcher and its leave step)
2. One plan for a profile's screen settings (ProfilePlan: brightness 10..255, timeout at least 15 s, only what the profile
  names), applied by standalone Gaming with Android's API and by Core through its helper; the owner's settings are saved
  once a game.  
  Checked by: gradle :hardware:profiles:test (ProfilePlanTest); node tools/check/test_stations.js front/gaming (profileplantest.js)
