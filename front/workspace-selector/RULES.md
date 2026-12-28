# Workspace selector: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Shows readings and sends commands; holds no logic of its own.  
   Checked by: review (no tool).

## Its own

1. The port worked in is the one picked while it is a port, else the main model's port; the model on a port the owner picked answers, and no other one instead of it  
   Checked by: node tools/check/test_stations.js front/workspace-selector (workporttest.js)
