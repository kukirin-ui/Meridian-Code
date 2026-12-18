# Journal: rules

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

1. The same thing again within 10 minutes in the same build is one line with a count, numbers in the words aside  
   Checked by: JournalTest.theSameThingAgainWithinMinutesIsOneLineWithACount
2. Every line carries its build; this build's lines can be read apart from earlier builds'  
   Checked by: JournalTest.aRepeatAfterTheWindowOrInAnotherBuildIsANewLine
3. Text that looks like a secret is never written  
   Checked by: JournalTest.aSecretIsNeverWritten
4. The newest 20000 lines and 30 days are kept  
   Checked by: JournalTest.oldLinesAreTrimmed
