# Fix audit: rules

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

1. Every fix attempt is kept in a tamper-evident chain; a changed row is found  
   Checked by: node tools/check/test_stations.js fixer/audit (auditquotatest.js)
2. A full page storage drops the oldest rows to Termux instead of refusing a run  
   Checked by: node tools/check/test_stations.js fixer/audit (auditquotatest.js)
3. No repair is sent and no Sandbox run starts without the audit  
   Checked by: node tools/check/test_stations.js fixer/sandbox (sandboxauditcontracttest.js), fixer/flow (fixlooptest.js)
