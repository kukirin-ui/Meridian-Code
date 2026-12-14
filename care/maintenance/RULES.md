# Maintenance: rules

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

1. Each upkeep step is scored in the moment (heat, battery, charging, a game in front) and the plan says which run now.  
   Checked by: gradle :care:maintenance:test (CareRunTest stepsInTheMoment, binsAndPlan)
2. A file is removed only when the owner allows it, only an old one, and only with a proof Termux answers.  
   Checked by: gradle :care:maintenance:test (CareRunTest onlyOldFilesGo, proofsAndTermuxAnswer)
3. The script it fetches is the maintenance script and nothing else.  
   Checked by: gradle :care:maintenance:test (SearchStarterTest theFetchedFileIsTheMaintenanceScript)
4. Termux missing and Termux:API missing are repaired by Core's one-tap Termux install (Android asks the owner to confirm
   each install); notifications open Android's notification settings for Core; Termux's permission is asked on Core's
   own screen. None of these runs by itself.  
   Checked by: SelfCheckTest (each is auto false); Maintenance (src/android, compiled with Core; no JVM test)
