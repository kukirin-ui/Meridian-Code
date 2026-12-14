# Diagnosis tools: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Both tools only read: analyze.py runs the installed analysers on a folder with timeouts, monitor.py reads the phone's state; neither uses the network.  
   Checked by: node tools/check/test_stations.js fixer/diag-tools (diagtoolstest.js runs test_analyze.py and test_monitor.py)
2. Parallel's copy of the tools is exactly these two files, with a version from their SHA-256.  
   Checked by: tools/gen/gendiag.py --check (tools/check/check.py); diagtoolstest.js unpacks both and compares the bytes
