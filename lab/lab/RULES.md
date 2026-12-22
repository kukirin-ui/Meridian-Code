# Lab: rules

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

1. Generated HAL and driver files pass Android Lab's checks and an injected fault is found  
   Checked by: node tools/check/test_stations.js lab/lab (labstest.js)
2. The test engine's tests have ids, areas and names; another module adds a test once; the knowledge part runs only reading commands  
   Checked by: node tools/check/test_stations.js lab/lab (labstest.js)

4. lab.case says where each finding is from, starts no job, approves nothing and claims no stage above the static checks.  
   Checked by: node tools/check/test_stations.js lab/lab (caseasktest.js)

3. Long-running Lab kit install/build/backup must run through the shared Termux job owner and expose Stop; no detached `setsid` process or Lab-specific scheduler.  
   Checked by: `labstest.js` verifies Core `MeridianJobs.run/wait/cancel`, the shared phone-bridge fallback, Stop UI and absence of detached kit launch commands.
