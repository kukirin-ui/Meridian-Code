# Model catalog: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. A MoE model fits by the part that must stay in real RAM (engine/fit's estimate), within the 6 GB budget; RAM Plus never counts  
   Checked by: node tools/check/test_stations.js engine/model-catalog (moetest.js)
2. Without Core's estimate the fit says it is not known; there is no second formula  
   Checked by: node tools/check/test_stations.js engine/model-catalog (moetest.js)
3. 50 GB of MoE files needs 11 GB RAM and 60 GB free storage; else the 20 GB tier  
   Checked by: node tools/check/test_stations.js engine/model-catalog (moetest.js)
