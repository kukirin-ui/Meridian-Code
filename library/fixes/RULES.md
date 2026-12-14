# Fix library: rules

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

1. A fix is stored once, merged, found and counted.  
   Checked by: gradle :library:fixes:test (FixLibraryTest storedOnceMergedFoundCounted)
2. A proven fix retires the lesson it contradicts and refuses it later; it is written to the knowledge tree once and linked.  
   Checked by: gradle :library:fixes:test (FixLibraryTest aProvenFixRetiresTheLessonItContradictsAndRefusesItLater, aProvenFixIsWrittenToTheKnowledgeTreeOnceAndLinked)
3. Below the cap, a write in STORAGE_CRITICAL removes nothing.  
   Checked by: gradle :library:fixes:test (FixLibraryTest belowTheCapACriticalStorageWriteRemovesNothing)
