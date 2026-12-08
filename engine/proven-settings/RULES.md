# Proven settings: rules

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

Written when the station is built: each rule with the test that checks it.

## Its own

1. Keeps no database of record: results go to library/mind as cards with outcomes; local files are scratch  
   Checked by: not checked yet (written when the station is built)
2. Never sets a card's trust: Mind applies kernel/trust to the evidence  
   Checked by: not checked yet
3. Never changes a preset by itself  
   Checked by: not checked yet
