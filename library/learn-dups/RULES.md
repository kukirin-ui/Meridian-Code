# Card look-alikes: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. The same input gives the same output: no clock and no randomness unless they are passed in.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. Counts the same look-alike pairs as the old code, with the same fingerprints  
   Checked by: LearnDupsTest.sameAsOld (the old code compiled unchanged, 400 random card sets)
2. Cards with the same fingerprint and pairs the owner marked as different are never counted  
   Checked by: LearnDupsTest.lookAlikesAreCountedSameCardsAndMarkedPairsAreNot
