# Pulse: rules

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

1. Answers exactly as the old Beat.java did, for judge, span, sentence and mark.  
   Checked by: PulseSameAsOldTest (old code compiled unchanged, 11,500 recorded answers).
2. Only a station with a cadence (daily, weekly) can be LATE or NEVER, and only when the phone was on for one and a half
   periods.  
   Checked by: PulseTest.cadenceNodes, nodesWithoutCadenceAreNeverLate.
3. The same failure is not written twice within 10 minutes; a station that ends well keeps its last error known.  
   Checked by: PulseTest.theStoreKeepsTheLastBeatAndTheLastError, PulseSameAsOldTest.mark.
