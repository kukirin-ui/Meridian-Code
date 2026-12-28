# Apps: rules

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

1. Android code compiled into Chat, Gaming, NullCloud and Parallel  
   Checked by: CI: those apps' builds
2. openScreen opens only Meridian's own apps (com.meridian.*), at meridian://open/<a short screen name>.  
   Checked by: gradle :phone:apps:test (GateTest.aScreenOpensOnlyAMeridianAppAtAShortName) and node tools/check/test_stations.js front/chat (starterstest.js)
3. An empty name is not an installed app. Developer options are not the whole of Settings. A link opens only as http or https.  
   Checked by: gradle :phone:apps:test (GateTest)
