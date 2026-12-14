# Flow: rules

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

1. Diagnose finds the family and the cause of a failure as the old engine did, on the 240-case corpus and held-out cases  
   Checked by: node tools/check/test_stations.js fixer/flow (corpustest.js, diagenginetest.js, mbdtreetest.js)
2. Every step Diagnose labels a check is read-only by Core's one guard (fixer.readonly); a step that runs project code is not a check  
   Checked by: node tools/check/test_stations.js fixer/flow (diagenginetest.js, judged by ReadOnlyGuard); fixer/checks ReadOnlyGuardTest
3. The fix ladder: templates first, then the seats; a repeated change is not run again; no step overruns its time  
   Checked by: node tools/check/test_stations.js fixer/flow (fixlooptest.js, diagtimeoutguard.js, modelintelligencetest.js)
