# Speed predictor: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. The same input gives the same output: no clock and no randomness unless they are passed in.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. Bytes per token, the phone's measured points, the per-backend figure and each prediction are the old speed-predict.js's  
   Checked by: SpeedTest.sameAsOld (speed-predict.js run whole and unchanged in node; 2,000 random phones)
2. A MoE model reads its shared weights and only the k of E experts; a name like 35B-A3B is the fallback  
   Checked by: SpeedTest.sameAsOld
3. A model's own newest measurement wins; else the median of the others' newest, never a search model's  
   Checked by: SpeedTest.sameAsOld
