# Pack: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. Loads the real card pack whole, as the old engine did.  
   Checked by: gradle :library:model-context:test (SameAsOldEngineTest load)
2. The Career Library's 30 profession cards (P-01..P-30) are unassessed, each linked into one ONE_TREE slot; only each family's own content is imported, never the package's repeated template; a rerun changes nothing.  
   Checked by: node tools/check/test_stations.js library/pack (careertest.js); tools/career_library_import.py (reads back what it wrote).
3. Chat's Knowledge Tree search finds a family's workflows and questions, and the prompt says they are authored, not assessed.  
   Checked by: node tools/check/test_stations.js library/pack (careertest.js).
