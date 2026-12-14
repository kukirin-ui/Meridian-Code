# Folder guard: rules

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

1. Reports what is missing and what does not belong; never moves or deletes a file.  
   Checked by: FolderGuardTest.onDiskToo (the stray file is still there after the check).
2. The phone's ~/.meridian holds only config, data, state, cache, run, keys and releases; the first five only one folder
   per known station.  
   Checked by: FolderGuardTest.aTidyPhoneHasNothingToReport, theOldLooseFilesAreFound, whatIsMissingIsFound.
3. A station's own folder is its own business: the guard does not look inside.  
   Checked by: FolderGuardTest.aStationsOwnFolderIsItsOwnBusiness.
