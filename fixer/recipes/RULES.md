# Recipes: rules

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

1. Every command is sorted read, transient, change or unknown; a phone-wrecking command is refused  
   Checked by: node tools/check/test_stations.js fixer/recipes (recipestest.js)
2. A change gets its rollback from the command; a failing post-test rolls every step back in reverse  
   Checked by: node tools/check/test_stations.js fixer/recipes (recipestest.js, real bash)
3. A step with no rollback needs its own yes; a failed precondition runs and counts nothing; three clean runs make it proven  
   Checked by: node tools/check/test_stations.js fixer/recipes (recipestest.js)
