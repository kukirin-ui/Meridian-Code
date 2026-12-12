# Setup: rules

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

1. A fresh phone is unchanged and nothing is installed without setup; checking twice on a finished phone is the same and all OK.  
   Checked by: gradle :update:setup:test (InventoryTest aFreshPhoneIsUnchangedAndNothingIsInstalled, checkTwiceOnAFinishedPhoneIsTheSameAndAllOk)
2. A changed binary is old and a leftover is only listed; a changed preset makes only that port old.  
   Checked by: gradle :update:setup:test (InventoryTest aChangedBinaryIsOldAndALeftoverIsOnlyListed, aChangedPresetMakesOnlyThatPortOld)
3. The recorded inventory becomes setup steps; the build follows the recipe and records it.  
   Checked by: gradle :update:setup:test (InventoryTest theRecordedInventoryBecomesSetupSteps, theBuildFollowsTheRecipeAndRecordsIt)
4. A fresh install opens setup; a finished setup opens Core in EZ Mode.  
   Checked by: gradle :update:setup:test (InventoryTest aFreshInstallOpensSetupAndAFinishedSetupOpensEzMode)
