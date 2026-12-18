# Governor: rules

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

1. A job that can never fit is refused with why; one that does not fit now waits with what holds the share  
   Checked by: GovernorTest
2. A higher job pauses only lower jobs that can pause, lowest and newest first; a build is never paused  
   Checked by: GovernorTest.aHigherJobPausesLowerJobsThatCanPauseAndNeverABuild
3. Waiting jobs are served by rank, then age; a paused job goes on when there is room  
   Checked by: GovernorTest
4. Heat, a low battery and no Wi-Fi hold back the work they should  
   Checked by: GovernorTest
