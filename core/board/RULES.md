# Board: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. A probe's report replaces all facts of its station; what it no longer reports is gone  
   Checked by: BoardTest.whatIsNoLongerReportedIsGone
2. A station's probe reports only its own facts and never touches another station's  
   Checked by: BoardTest.oneOwnerNeverTouchesAnothersFacts
3. A check that fails is shown as a failed fact, and the station's other facts turn unknown, never stay ok  
   Checked by: BoardTest.aFailedCheckIsAFactAndTheOthersTurnUnknown
4. A probe that throws or breaks the rules never stops the others  
   Checked by: BoardTest.aProbeThatThrowsDoesNotStopTheOthers, aReportThatBreaksTheRulesIsTheProbesFailedCheck
5. No loop of its own: a probe looks again only when its last look is older than its maxAge, or when its station pokes it  
   Checked by: BoardTest.aFreshLookIsNotRepeated
6. Every station that can break has a probe, or is on the waiting list, which only shrinks  
   Checked by: tools/check/probes.py --check
