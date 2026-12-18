# Clock: rules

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

1. One beat each second on the wall clock's second; never twice in one second; jobs of one period are spread by name.
   Checked by: node tools/check/test_stations.js kernel/clock (clocktest.js).
2. A hidden page runs only jobs that asked to run hidden, and with none keeps no timer at all; back on screen, a job whose turn passed runs once at once.
   Checked by: node tools/check/test_stations.js kernel/clock (clocktest.js).
3. A job's error is kept on the roster and never stops the others.
   Checked by: node tools/check/test_stations.js kernel/clock (clocktest.js).
4. It is loaded right after kernel/page in every app.
   Checked by: `tools/check/pageload.js` (a page that uses it before it is loaded throws at start-up).
5. No page keeps a setInterval of its own; the list of files still waiting (`conf/own-timers.json`) only shrinks.
   Checked by: `tools/check/clockuse.py --check` (in check.py).
