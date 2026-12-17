# Link: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Only the family's seven settings keys are shared, from the one list  
   Checked by: FamilyPrefsRulesTest.theKeysAreTheOneList, onlyTheSevenKeysPass
2. The newest copy wins, Core's first; an unchanged write is not made  
   Checked by: FamilyPrefsRulesTest.theNewestCopyWinsAndCoreFirst, anUnchangedWriteIsNotMade

3. CoreAsync must use the shared `BoundedCalls` factory for every async Binder lane; queue saturation must return busy and never create unbounded threads or pending work. Bridge payloads must be bounded before JSON parsing or native dialog display.  
   Checked by: `bus/link/test/coreasynccontract-test.js` and `BoundedCallsTest`.
