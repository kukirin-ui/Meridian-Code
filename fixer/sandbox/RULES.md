# Sandbox: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. The Sandbox refuses to run without the audit service and records the start before it runs  
   Checked by: node tools/check/test_stations.js fixer/sandbox (sandboxauditcontracttest.js)
2. Eight places in four pairs by language; no language waits behind another's queue, and no more programs work at once than there are fast cores  
   Checked by: sandboxpairstest.js
3. Sessions wait until their memory fits the budget (85 % of free real RAM, RAM Plus only when switched on)  
   Checked by: tools/check/test_pages.js (Sandbox memory)
