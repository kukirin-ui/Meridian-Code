# Termux jobs: rules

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

1. An answer goes only to the job whose number it carries; an answer for a job that is not running is dropped.  
   Checked by: TermuxJobsTest.anAnswerGoesOnlyToItsOwnJobAndALimitStopsOnlyItsOwn, RunCommandTest.anAnswerReachesOnlyItsJob.
2. A time limit stops only its own job.  
   Checked by: TermuxJobsTest.aJobPastItsOwnLimitIsStoppedAndTheNextStarts, RealShellTest.
3. Only a job's owner can stop it.  
   Checked by: TermuxJobsTest.onlyTheOwnerStopsAJob.
4. A full slot is a line, not an error: higher priority first, then oldest; past the line's limit a job is refused with why.  
   Checked by: TermuxJobsTest.aFullSlotIsALineNotAnError, slotsLimitsAndRefusals.
5. The extras sent to Termux and the reading of its answer are the old Core's.  
   Checked by: RunCommandTest.
