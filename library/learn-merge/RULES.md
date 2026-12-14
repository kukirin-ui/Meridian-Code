# Learn merge: rules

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

1. Only passed work trains; a row with a key, token or password is left out (the family's one list of secret shapes).  
   Checked by: node tools/check/test_stations.js library/learn-merge (mergetest.js)
2. No row is added twice; a slot's new version is written only past its minimum; older versions and the exports are never deleted.  
   Checked by: node tools/check/test_stations.js library/learn-merge (mergetest.js)
3. It runs from Meridian's own place and needs no repository clone: Core runs ~/.meridian/engine/learn-merge/script/merge.py and never an old folder.  
   Checked by: LearnRowsTest.mergeRunsFromMeridiansOwnPlace; tools/build/termux_bundle.py --check (the script and its secret shapes are in Core's bundle)
4. When it cannot run, Core's start-up check says so (setup's inventory item engine:learn-merge) and setup installs it.  
   Checked by: InventoryTest.learnMergeIsAnItem
