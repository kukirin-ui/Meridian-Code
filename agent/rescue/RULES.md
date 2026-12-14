# Rescue: rules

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

1. When no local model answers: the reason, then the closest library card, or exactly what is missing  
   Checked by: node tools/check/test_stations.js agent/rescue (rescuetest.js)
2. Only an online seat with a key on this phone teaches; never a local or custom seat; with online models off nothing goes out and the answer says why  
   Checked by: node tools/check/test_stations.js agent/rescue (rescuetest.js)
3. The rescue log keeps the last 200, the first line of each reason only  
   Checked by: node tools/check/test_stations.js agent/rescue (rescuetest.js)
