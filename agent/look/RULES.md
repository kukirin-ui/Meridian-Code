# Project reader: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Running it twice is safe: the second run changes nothing the first did not.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. Only a folder inside Termux's home or the shared storage is read, never the whole of either, also through a link  
   Checked by: agent/look/test/looktest.js
2. The folder that was checked is the one that is read  
   Checked by: agent/look/test/looktest.js
3. What it says comes from the project's files; it never asks a model  
   Checked by: agent/look/test/looktest.js
