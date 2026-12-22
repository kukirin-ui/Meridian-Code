# Facts: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. A Fact is made only from what a probe saw; only the Board (care/pulse) adds the owner and the times.  
   Checked by: gradle :care:pulse:test (BoardTest)
2. These two classes use nothing but `java.util`.  
   Checked by: `after` is empty, so the Gradle build of this station fails otherwise.
