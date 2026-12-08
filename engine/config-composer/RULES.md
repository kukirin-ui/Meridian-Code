# Configuration composer: rules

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

1. A model's settings are composed as the old Chat composed them: its own, else the owner's defaults; saved settings move once; flash attention off by default on an Xclipse GPU  
   Checked by: ComposerTest.sameAsOld (meshTune, meshTuneFor, portTune cut from the old code unchanged and run in node; 2,500 cases)
2. A seat's role preset fills only cores and threads the model leaves empty, only on a 10-core Xclipse phone  
   Checked by: ComposerTest.sameAsOld
3. Sampling per request is the makers' (conf/model-cards.json) except what the owner typed  
   Checked by: ComposerTest.sameAsOld
4. Presets carry only run options that still exist; imported text is cut to 120 units  
   Checked by: ComposerTest.sameAsOld
5. Auto-tune's context step fits 85% of the RAM available and the trained context  
   Checked by: ComposerTest.sameAsOld (with memory-estimator's estimate)
