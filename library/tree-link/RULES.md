# Tree link: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. A sandbox pass becomes knowledge but not phone-verified; a lesson is not a knowledge card; trust never downgrades and a mirror never promotes.  
   Checked by: gradle :library:tree-link:test (TreeLinkTest)
2. A card's block is found by its marker, kept when richer, replaced when mismatched; a failed write keeps the link and can be retried.  
   Checked by: gradle :library:tree-link:test (TreeLinkTest)
