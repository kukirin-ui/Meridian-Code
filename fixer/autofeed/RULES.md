# Autofeed: rules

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

1. Code on request's errors are fixed by the Fixer's templates before any model, and the report keeps the route  
   Checked by: node tools/check/test_stations.js fixer/autofeed (fixerroutetest.js)
2. What the Fixer knows about an error comes from knowledge.find only; the Sandbox's verdict goes back to exactly the cards a seat had read, once per seat, and only when a patch really ran  
   Checked by: node tools/check/test_stations.js fixer/autofeed (knowledgeasktest.js)
3. The templates, the debugger and the Reasoner always come first; only the model seats are ordered by knowledge.choose, the first drawn seat always tries, and a benchmark learns nothing  
   Checked by: node tools/check/test_stations.js fixer/autofeed (knowledgeasktest.js)
