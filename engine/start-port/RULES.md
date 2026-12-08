# Start a port: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Running it twice is safe: the second run changes nothing the first did not.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. A port starts only from its own preset and its own build; another port's build or Termux's is never taken instead (NOBUILD)  
   Checked by: StartPortTest.aPortNeverUsesAnotherBuild
2. A flag the build refuses is a wrong preset (BADFLAG): one start, nothing dropped, no second try  
   Checked by: StartPortTest.aRefusedFlagIsAWrongPresetNotSomethingToDrop
3. A preset is read, never run: a value with ; $( or anything outside its form is refused before a start (BADPRESET); Core checks the same rules  
   Checked by: StartPortTest.aPresetIsReadNeverRun
4. This preset's model already answering is UP; anything else on the port is stopped first; no other port is touched  
   Checked by: StartPortTest.theSameModelAlreadyAnsweringIsUpAnotherIsReplaced
5. Every way out has its own last line and exit code (READY, UP, FAIL, SLOW, MISSING, BADPRESET, BADFLAG, NOBUILD)  
   Checked by: StartPortTest.aPortStartsFromItsPreset, howItEndsWhenItCannotStart
6. The shipped presets are valid and read back the same  
   Checked by: StartPortTest.theShippedPresetsAreValid
