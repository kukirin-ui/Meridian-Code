# Settings to flags: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. The same input gives the same output: no clock and no randomness unless they are passed in.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. The options line, load mode, thinking flags, memory lines, speculative lines, environment and core pinning are the old Chat code's, character for character  
   Checked by: FlagsTest.sameAsOld (the old functions cut from chat.js and ports-page.js unchanged, run in node on 2,500 composed settings)
2. The draft model is the smallest same-family model of 1.5B or less with a vocabulary within 128 tokens; never an adapter, a projector or a search model  
   Checked by: FlagsTest.theDraftModelSameAsOld (600 scenarios)
3. The owner's extra options never reach the shell: ; &  
   Checked by: backquote $ < > backslash and line breaks become spaces | FlagsTest.theOwnersExtraOptionsCannotReachTheShell
4. Settings saved before 3.0.37 move once; a negative CPU mask is none (the old loop never ended on it)  
   Checked by: FlagsTest.theOldSettingsMoveOnceAndANegativeMaskIsNone
