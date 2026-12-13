# Organism: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Every function appears once, every need is a function, no loop  
   Checked by: RegistryTest.everyFunctionOnceAndEveryNeedExists; tools/check.py (organism --check)
2. It answers where a function runs, what it needs, who needs it and what blocks it  
   Checked by: RegistryTest.coreKnowsWhereEachRunsWhatItNeedsAndWhoNeedsIt
3. The atlas is the map of the system as it is: bus/organism/conf/atlas.json holds only the eight categories and what each
  area is for; tools/registry.py draws docs/ATLAS.md from it and every station.json (each station, where it runs, what it
  does, what it waits for), and tools/check.py fails while the map is stale. No function body is written in two files
  (tools/dups.py, run by tools/check.py).  
  Checked by: python3 tools/test_check.py (a stale atlas, a function written twice)
