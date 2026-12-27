# Template repair: rules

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

1. Gives the same localization, error class, budget, candidates (whole programs), tries and learned priors as the old meridian-repair.js on 108 real programs.  
   Checked by: gradle :fixer:template-repair:test (RepairSameAsOldTest)
2. A repair counts only when the program ran and printed what it should; a duel's winner also has to give every known answer on a new input. What nothing decides is handed to the owner, never guessed.  
   Checked by: node tools/check/test_stations.js fixer/template-repair (dueltest.js)
3. An expert or a circle that falls over does not stop the others.  
   Checked by: dueltest.js
4. The school stays above 90 %, with no repair that is right only for its own run.  
   Checked by: dueltest.js (a sample), node tools/bench/fixer/run.js (all of it)
