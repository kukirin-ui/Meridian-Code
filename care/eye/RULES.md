# Eye: rules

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

1. A repair is a rule of style, and stays only when the page measures better with it: the fault is gone and no other kind has grown.  
   Checked by: care/eye/test/eyetest.js (a repair that helps; one that brings another fault)
2. Two looks have to find a fault before anything is done, and a hidden page is not looked at.  
   Checked by: care/eye/test/eyetest.js
3. Nothing the owner writes or reads as an answer is looked at or written down.  
   Checked by: care/eye/test/eyetest.js (code and an answer are left alone)
4. What is kept belongs to one version of the app.  
   Checked by: care/eye/test/eyetest.js
